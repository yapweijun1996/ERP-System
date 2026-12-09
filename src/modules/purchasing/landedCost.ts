import { and, asc, eq, sql } from 'drizzle-orm';
import Decimal from 'decimal.js';
import type { DB } from '../../data/db';
import type { Scope } from '../../data/repo';
import {
  account,
  glEntry,
  goodsReceipt,
  landedCost,
  landedCostLine,
  purchaseOrder,
  purchaseOrderLine,
} from '../../data/schema';

import {
  capitalizeFifoLandedCostWithin, lockValuationWithin, recordValuationWithin, valuationAccountWithin,
} from '../inventory/valuation';

export class LandedCostError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LandedCostError';
  }
}

export interface CreateLandedCostInput {
  docNo: string;
  goodsReceiptId: number;
  costDate: string;
  allocationBasis: 'value' | 'quantity';
  freightAmount?: string | number;
  dutyAmount?: string | number;
  handlingAmount?: string | number;
  otherAmount?: string | number;
}

function required(value: string | undefined, label: string) {
  const normalized = value?.trim();
  if (!normalized) throw new LandedCostError(`${label} is required.`);
  return normalized;
}

function nonnegative(value: string | number | undefined, label: string) {
  let amount: Decimal;
  try { amount = new Decimal(value ?? 0); } catch {
    throw new LandedCostError(`${label} must be a valid decimal.`);
  }
  if (!amount.isFinite() || amount.lt(0)) {
    throw new LandedCostError(`${label} cannot be negative.`);
  }
  return amount.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

/** Allocate whole currency cents with largest remainders. This avoids both floating
 * point drift and the "last line goes negative" bug a repeated round-half-up strategy
 * can create when many small lines share one cent. */
function allocateCurrency(total: Decimal, weights: Decimal[]) {
  const denominator = weights.reduce((sum, value) => sum.plus(value), new Decimal(0));
  if (denominator.lte(0)) throw new LandedCostError('Allocation basis total must be greater than zero.');
  const totalCents = BigInt(total.mul(100).toFixed(0));
  const raw = weights.map((weight, index) => {
    const exact = new Decimal(totalCents.toString()).mul(weight).div(denominator);
    const floor = BigInt(exact.floor().toFixed(0));
    return { index, floor, remainder: exact.minus(floor.toString()) };
  });
  let remaining = totalCents - raw.reduce((sum, row) => sum + row.floor, 0n);
  const ranked = [...raw].sort((a, b) => {
    const byRemainder = b.remainder.comparedTo(a.remainder);
    return byRemainder || a.index - b.index;
  });
  for (let i = 0; remaining > 0n; i += 1, remaining -= 1n) {
    ranked[i % ranked.length].floor += 1n;
  }
  return raw
    .sort((a, b) => a.index - b.index)
    .map((row) => new Decimal(row.floor.toString()).div(100));
}

async function accountId(exec: DB, scope: Scope, code: string) {
  const [row] = await exec.select({ id: account.id }).from(account).where(and(
    eq(account.masterFn, scope.masterFn),
    eq(account.companyFn, scope.companyFn),
    eq(account.code, code),
  ));
  if (!row) throw new LandedCostError(`Account ${code} is not configured.`);
  return row.id;
}

export async function createLandedCostWithin(exec: DB, scope: Scope, input: CreateLandedCostInput) {
  const docNo = required(input.docNo, 'Landed cost number');
  if (!Number.isSafeInteger(input.goodsReceiptId) || input.goodsReceiptId <= 0) {
    throw new LandedCostError('goodsReceiptId must be a positive integer.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.costDate)) {
    throw new LandedCostError('costDate must use YYYY-MM-DD.');
  }
  if (input.allocationBasis !== 'value' && input.allocationBasis !== 'quantity') {
    throw new LandedCostError('allocationBasis must be value or quantity.');
  }
  const freight = nonnegative(input.freightAmount, 'freightAmount');
  const duty = nonnegative(input.dutyAmount, 'dutyAmount');
  const handling = nonnegative(input.handlingAmount, 'handlingAmount');
  const other = nonnegative(input.otherAmount, 'otherAmount');
  const totalAdded = freight.plus(duty).plus(handling).plus(other);
  if (totalAdded.lte(0)) throw new LandedCostError('At least one landed-cost component is required.');

  const [receipt] = await exec.select({
    id: goodsReceipt.id,
    orderId: goodsReceipt.orderId,
  }).from(goodsReceipt).where(and(
    eq(goodsReceipt.masterFn, scope.masterFn),
    eq(goodsReceipt.companyFn, scope.companyFn),
    eq(goodsReceipt.id, input.goodsReceiptId),
  ));
  if (!receipt) throw new LandedCostError('Goods receipt is unavailable in this company.');
  const [order] = await exec.select({
    id: purchaseOrder.id,
    supplierId: purchaseOrder.supplierId,
    status: purchaseOrder.status,
    currency: purchaseOrder.currency,
  }).from(purchaseOrder).where(and(
    eq(purchaseOrder.masterFn, scope.masterFn),
    eq(purchaseOrder.companyFn, scope.companyFn),
    eq(purchaseOrder.id, receipt.orderId),
  ));
  if (!order || order.status !== 'received') {
    throw new LandedCostError('Landed cost requires a received purchase order.');
  }
  const sourceLines = await exec.select({
    id: purchaseOrderLine.id,
    lineNo: purchaseOrderLine.lineNo,
    productId: purchaseOrderLine.productId,
    qty: purchaseOrderLine.qty,
    goodsValue: purchaseOrderLine.netAmount,
  }).from(purchaseOrderLine).where(and(
    eq(purchaseOrderLine.masterFn, scope.masterFn),
    eq(purchaseOrderLine.companyFn, scope.companyFn),
    eq(purchaseOrderLine.orderId, order.id),
  )).orderBy(asc(purchaseOrderLine.lineNo));
  if (!sourceLines.length) throw new LandedCostError('The received order has no lines to allocate.');

  const goodsValue = sourceLines.reduce(
    (sum, line) => sum.plus(line.goodsValue), new Decimal(0),
  ).toDecimalPlaces(2);
  if (goodsValue.lte(0)) throw new LandedCostError('The received goods value must be greater than zero.');
  const weights = sourceLines.map((line) => new Decimal(
    input.allocationBasis === 'value' ? line.goodsValue : line.qty,
  ));
  const allocated = allocateCurrency(totalAdded, weights);

  const [created] = await exec.insert(landedCost).values({
    masterFn: scope.masterFn,
    companyFn: scope.companyFn,
    docNo,
    goodsReceiptId: receipt.id,
    orderId: order.id,
    supplierId: order.supplierId,
    costDate: input.costDate,
    currency: order.currency,
    allocationBasis: input.allocationBasis,
    goodsValue: goodsValue.toFixed(2),
    freightAmount: freight.toFixed(2),
    dutyAmount: duty.toFixed(2),
    handlingAmount: handling.toFixed(2),
    otherAmount: other.toFixed(2),
    totalAddedCost: totalAdded.toFixed(2),
  }).returning({
    id: landedCost.id,
    docNo: landedCost.docNo,
    status: landedCost.status,
    version: landedCost.version,
    goodsValue: landedCost.goodsValue,
    totalAddedCost: landedCost.totalAddedCost,
  });
  await exec.insert(landedCostLine).values(sourceLines.map((line, index) => ({
    masterFn: scope.masterFn,
    companyFn: scope.companyFn,
    landedCostId: created.id,
    lineNo: line.lineNo,
    purchaseOrderLineId: line.id,
    productId: line.productId,
    receivedQty: line.qty,
    goodsValue: new Decimal(line.goodsValue).toFixed(2),
    allocatedAmount: allocated[index].toFixed(2),
  })));
  return { ...created, lines: sourceLines.length };
}

export async function allocateLandedCostWithin(exec: DB, scope: Scope, landedCostId: number) {
  const [header] = await exec.select().from(landedCost).where(and(
    eq(landedCost.masterFn, scope.masterFn),
    eq(landedCost.companyFn, scope.companyFn),
    eq(landedCost.id, landedCostId),
  )).for('update');
  if (!header || header.status !== 'draft') {
    throw new LandedCostError('Only a draft landed cost can be allocated.');
  }
  const lines = await exec.select().from(landedCostLine).where(and(
    eq(landedCostLine.masterFn, scope.masterFn),
    eq(landedCostLine.companyFn, scope.companyFn),
    eq(landedCostLine.landedCostId, header.id),
  )).orderBy(asc(landedCostLine.lineNo)).for('update');
  if (!lines.length) throw new LandedCostError('The landed cost has no allocation lines.');
  const lineTotal = lines.reduce(
    (sum, line) => sum.plus(line.allocatedAmount), new Decimal(0),
  );
  if (!lineTotal.eq(header.totalAddedCost)) {
    throw new LandedCostError('Allocation lines do not equal the landed-cost total.');
  }

  const linesByProduct = new Map<number, typeof lines>();
  for (const line of lines) {
    const productLines = linesByProduct.get(line.productId) ?? [];
    productLines.push(line);
    linesByProduct.set(line.productId, productLines);
  }

  let capitalized = new Decimal(0);
  let fifoExpense = new Decimal(0);
  for (const [productId, productLines] of [...linesByProduct].sort(([left], [right]) => left - right)) {
    const position = await lockValuationWithin(exec, scope, productId);
    const onHand = position.qty;
    if (position.method !== 'fifo' && onHand.lte(0)) {
      throw new LandedCostError(`Product ${productId} has no on-hand quantity to revalue.`);
    }
    const before = position.unitCost;
    let addedValue = new Decimal(0);
    for (const line of productLines) {
      const allocated = new Decimal(line.allocatedAmount);
      if (position.method === 'fifo') {
        const held = await capitalizeFifoLandedCostWithin(exec, scope, productId, {
          id: header.goodsReceiptId, lineId: line.purchaseOrderLineId,
        }, allocated);
        addedValue = addedValue.plus(held);
        fifoExpense = fifoExpense.plus(allocated.minus(held));
      } else if (position.method === 'average') {
        addedValue = addedValue.plus(allocated);
      }
    }
    if (position.method === 'average' || addedValue.gt(0)) {
      await recordValuationWithin(exec, scope, position, {
        productId, qty: 0, valuation: { carriedValue: addedValue, journalRef: header.docNo },
      });
      capitalized = capitalized.plus(addedValue);
    }
    const after = addedValue.gt(0) ? position.value.plus(addedValue).div(onHand) : before;
    await exec.update(landedCostLine).set({
      onHandQtyAtAllocation: onHand.toFixed(4),
      averageCostBefore: before.toFixed(8),
      averageCostAfter: after.toFixed(8),
      updatedAt: sql`now()`,
    }).where(and(
      eq(landedCostLine.masterFn, scope.masterFn),
      eq(landedCostLine.companyFn, scope.companyFn),
      eq(landedCostLine.landedCostId, header.id),
      eq(landedCostLine.productId, productId),
    ));
  }

  const inventoryId = capitalized.gt(0) ? await valuationAccountWithin(exec, scope, '1400') : null;
  const accrualId = await accountId(exec, scope, '2300');
  await exec.insert(glEntry).values([
    ...(inventoryId ? [{
      ...scope, journalRef: header.docNo, accountId: inventoryId,
      debit: capitalized.toFixed(2), credit: '0', memo: 'Capitalized landed cost',
    }] : []),
    ...(fifoExpense.gt(0) ? [{
      ...scope, journalRef: header.docNo, accountId: await valuationAccountWithin(exec, scope, '5000'),
      debit: fifoExpense.toFixed(2), credit: '0', memo: 'Landed cost of issued inventory',
    }] : []),
    ...(!capitalized.plus(fifoExpense).eq(lineTotal) ? [{
      ...scope, journalRef: header.docNo, accountId: await valuationAccountWithin(exec, scope, '5800'),
      debit: lineTotal.minus(capitalized).minus(fifoExpense).toFixed(2), credit: '0', memo: 'Standard cost landed expense',
    }] : []),
    {
      masterFn: scope.masterFn,
      companyFn: scope.companyFn,
      journalRef: header.docNo,
      accountId: accrualId,
      debit: '0',
      credit: header.totalAddedCost,
      memo: 'Landed cost accrual',
    },
  ]);
  const [allocated] = await exec.update(landedCost).set({
    status: 'allocated',
    version: sql`${landedCost.version} + 1`,
    allocatedAt: sql`now()`,
    updatedAt: sql`now()`,
  }).where(and(
    eq(landedCost.masterFn, scope.masterFn),
    eq(landedCost.companyFn, scope.companyFn),
    eq(landedCost.id, header.id),
  )).returning({
    landedCostId: landedCost.id,
    status: landedCost.status,
    version: landedCost.version,
    totalAddedCost: landedCost.totalAddedCost,
  });
  return allocated;
}

export function createLandedCost(db: DB, scope: Scope, input: CreateLandedCostInput) {
  return db.transaction((tx) => createLandedCostWithin(tx, scope, input));
}

export function allocateLandedCost(db: DB, scope: Scope, landedCostId: number) {
  return db.transaction((tx) => allocateLandedCostWithin(tx, scope, landedCostId));
}
