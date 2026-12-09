import { and, eq } from 'drizzle-orm';
import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import type { DB } from '../../data/db';
import {
  account,
  company,
  currency,
  glEntry,
  goodsReceipt,
  landedCost,
  landedCostLine,
  master,
  product,
  purchaseOrder,
  purchaseOrderLine,
  stockLevel,
  stockMovement,
  stockValuationLayer,
  supplier,
  warehouse,
} from '../../data/schema';
import { issueStock, receiveStock } from '../inventory/stock';
import { listStockValuationSummaryWithin, setInventoryCostingWithin } from '../inventory/valuation';
import { freshDb, TEST_SCOPE as SCOPE } from '../../test/helpers';
import {
  allocateLandedCost,
  createLandedCost,
  LandedCostError,
} from './landedCost';

async function fixture(db: DB, fifo = false) {
  const [vendor] = await db.insert(supplier).values({
    masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn,
    code: 'LC-SUP', name: 'Fictional Freight Parts Supplier',
  }).returning({ id: supplier.id });
  const [location] = await db.insert(warehouse).values({
    masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn,
    code: 'LC-WH', name: 'Landed Cost Warehouse',
  }).returning({ id: warehouse.id });
  const items = await db.insert(product).values([
    {
      masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn,
      sku: 'LC-A', name: 'Landed Item A', uom: 'unit', standardCost: '10.0000',
    },
    {
      masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn,
      sku: 'LC-B', name: 'Landed Item B', uom: 'unit', standardCost: '10.0000',
    },
  ]).returning({ id: product.id });
  const [order] = await db.insert(purchaseOrder).values({
    masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn,
    docNo: 'PO-LC-1', supplierId: vendor.id, status: 'received',
    orderDate: '2026-06-01', currency: 'SGD',
    netAmount: '400.00', taxAmount: '36.00', totalAmount: '436.00',
  }).returning({ id: purchaseOrder.id });
  const lines = await db.insert(purchaseOrderLine).values([
    {
      masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn,
      orderId: order.id, lineNo: 1, productId: items[0].id, qty: '10', unitCost: '10',
      netAmount: '100', taxCode: 'SR', taxRate: '9', taxAmount: '9',
    },
    {
      masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn,
      orderId: order.id, lineNo: 2, productId: items[1].id, qty: '30', unitCost: '10',
      netAmount: '300', taxCode: 'SR', taxRate: '9', taxAmount: '27',
    },
  ]).returning();
  const [receipt] = await db.insert(goodsReceipt).values({
    masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn,
    docNo: 'GR-LC-1', orderId: order.id, warehouseId: location.id,
    receivedDate: '2026-06-03',
  }).returning({ id: goodsReceipt.id });
  if (fifo) {
    await db.insert(master).values({ masterFn: SCOPE.masterFn, name: 'Landed Cost Group', loginCode: 'LANDED' });
    await db.insert(currency).values({ code: 'SGD', name: 'Singapore Dollar', symbol: 'S$' });
    await db.insert(company).values({ ...SCOPE, name: 'Landed cost company', currency: 'SGD', country: 'SG', taxRegime: 'GST' });
    await db.transaction(tx => setInventoryCostingWithin(tx, SCOPE, 'fifo'));
    for (const line of lines) {
      await receiveStock(db, SCOPE, {
        productId: line.productId, warehouseId: location.id, qty: Number(line.qty),
        refType: 'goods_receipt', refId: receipt.id,
        valuation: { sourceLineId: line.id, acquisitionValue: line.netAmount, offset: '2115', journalRef: 'GR-LC-1' },
      });
    }
  } else {
    await db.insert(stockLevel).values([
      {
        masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn,
        productId: items[0].id, warehouseId: location.id, qty: '20',
      },
      {
        masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn,
        productId: items[1].id, warehouseId: location.id, qty: '30',
      },
    ]);
  }
  await db.insert(account).values([
    { masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn, code: '1400', name: 'Inventory', type: 'asset' },
    { masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn, code: '2300', name: 'Landed Cost Accrual', type: 'liability' },
  ]).onConflictDoNothing();
  return { receiptId: receipt.id, items, warehouseId: location.id };
}

describe('landed cost', () => {
  it('allocates exact cents by value, revalues inventory and posts balanced GL without quantity movement', async () => {
    const db = await freshDb();
    const fx = await fixture(db);
    const draft = await createLandedCost(db, SCOPE, {
      docNo: 'LC-1', goodsReceiptId: fx.receiptId, costDate: '2026-06-05',
      allocationBasis: 'value', freightAmount: '7.01', dutyAmount: '3',
    });
    expect(draft).toMatchObject({ status: 'draft', goodsValue: '400.00', totalAddedCost: '10.01', lines: 2 });
    const draftLines = await db.select().from(landedCostLine)
      .where(eq(landedCostLine.landedCostId, draft.id));
    expect(draftLines.map((line) => line.allocatedAmount)).toEqual(['2.50', '7.51']);
    expect(await db.select().from(glEntry)).toHaveLength(0);

    const allocated = await allocateLandedCost(db, SCOPE, draft.id);
    expect(allocated).toMatchObject({ status: 'allocated', version: 2, totalAddedCost: '10.01' });
    const costRows = await db.select({ id: product.id, averageCost: product.averageCost })
      .from(product).where(and(
        eq(product.masterFn, SCOPE.masterFn), eq(product.companyFn, SCOPE.companyFn),
      ));
    expect(costRows).toEqual([
      { id: fx.items[0].id, averageCost: '10.12500000' },
      { id: fx.items[1].id, averageCost: '10.25033333' },
    ]);
    const valuationIncrease = new Decimal(costRows[0].averageCost!).minus(10).mul(20)
      .plus(new Decimal(costRows[1].averageCost!).minus(10).mul(30))
      .toDecimalPlaces(2);
    expect(valuationIncrease.toFixed(2)).toBe('10.01');
    const legs = await db.select().from(glEntry).where(eq(glEntry.journalRef, 'LC-1'));
    expect(legs.map((leg) => [leg.debit, leg.credit])).toEqual([['10.01', '0.00'], ['0.00', '10.01']]);
    expect(await db.select().from(stockMovement)).toHaveLength(0);
  });

  it('capitalizes only the open quantities from the selected FIFO receipt', async () => {
    const db = await freshDb();
    const fx = await fixture(db, true);
    for (const [index, qty] of [5, 30].entries()) {
      await issueStock(db, SCOPE, {
        productId: fx.items[index].id, warehouseId: fx.warehouseId, qty,
        valuation: { offset: '5000', journalRef: 'LC-FIFO-ISSUE' },
      });
    }
    await receiveStock(db, SCOPE, {
      productId: fx.items[1].id, warehouseId: fx.warehouseId, qty: 30,
      valuation: { acquisitionValue: '600.00', offset: '2115', journalRef: 'GR-NEWER' },
    });
    const draft = await createLandedCost(db, SCOPE, {
      docNo: 'LC-FIFO', goodsReceiptId: fx.receiptId, costDate: '2026-06-05',
      allocationBasis: 'value', freightAmount: '40.04',
    });
    await allocateLandedCost(db, SCOPE, draft.id);
    const layers = await db.select().from(stockValuationLayer).orderBy(stockValuationLayer.id);
    expect(layers.filter(row => row.remainingQty !== null).map(row => [row.remainingQty, row.remainingValue]))
      .toEqual([['5.0000', '55.01'], ['0.0000', '0.00'], ['30.0000', '600.00']]);
    const entries = await db.select({ code: account.code, debit: glEntry.debit, credit: glEntry.credit })
      .from(glEntry).innerJoin(account, eq(glEntry.accountId, account.id))
      .where(eq(glEntry.journalRef, 'LC-FIFO')).orderBy(account.code);
    expect(entries).toEqual([
      { code: '1400', debit: '5.01', credit: '0.00' },
      { code: '2300', debit: '0.00', credit: '40.04' },
      { code: '5000', debit: '35.03', credit: '0.00' },
    ]);
    const { data: [summary] } = await listStockValuationSummaryWithin(db, SCOPE, { cursor: 0 });
    expect(summary).toMatchObject({ inventoryValue: '655.01', glValue: '655.01', difference: '0.00' });
  });

  it('uses deterministic largest-remainder rounding and rejects duplicate allocation', async () => {
    const db = await freshDb();
    const fx = await fixture(db);
    const draft = await createLandedCost(db, SCOPE, {
      docNo: 'LC-QTY', goodsReceiptId: fx.receiptId, costDate: '2026-06-05',
      allocationBasis: 'quantity', otherAmount: '0.01',
    });
    const lines = await db.select().from(landedCostLine)
      .where(eq(landedCostLine.landedCostId, draft.id));
    expect(lines.map((line) => line.allocatedAmount)).toEqual(['0.00', '0.01']);
    await allocateLandedCost(db, SCOPE, draft.id);
    await expect(allocateLandedCost(db, SCOPE, draft.id)).rejects.toThrow(LandedCostError);
    expect(await db.select().from(glEntry).where(eq(glEntry.journalRef, 'LC-QTY'))).toHaveLength(2);
  });

  it('rejects another tenant receipt and rolls every effect back when a product has no stock', async () => {
    const db = await freshDb();
    const fx = await fixture(db);
    await expect(createLandedCost(db, { masterFn: SCOPE.masterFn, companyFn: 'OTHER' }, {
      docNo: 'LC-FOREIGN', goodsReceiptId: fx.receiptId, costDate: '2026-06-05',
      allocationBasis: 'value', freightAmount: '10',
    })).rejects.toThrow('unavailable in this company');
    await db.delete(stockLevel).where(eq(stockLevel.productId, fx.items[1].id));
    const draft = await createLandedCost(db, SCOPE, {
      docNo: 'LC-NO-STOCK', goodsReceiptId: fx.receiptId, costDate: '2026-06-05',
      allocationBasis: 'value', freightAmount: '10',
    });
    await expect(allocateLandedCost(db, SCOPE, draft.id)).rejects.toThrow('has no on-hand quantity');
    const [header] = await db.select().from(landedCost).where(eq(landedCost.id, draft.id));
    expect(header.status).toBe('draft');
    const items = await db.select({ averageCost: product.averageCost }).from(product)
      .where(and(eq(product.masterFn, SCOPE.masterFn), eq(product.companyFn, SCOPE.companyFn)));
    expect(items.every((item) => item.averageCost == null)).toBe(true);
    expect(await db.select().from(glEntry).where(eq(glEntry.journalRef, 'LC-NO-STOCK'))).toHaveLength(0);
  });
});
