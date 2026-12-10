import { resolveWarehouseWithin } from '../inventory/warehouse';
// Sales — confirm order: the full cross-module flow in ONE transaction.
//   sales_order + lines → issue stock per line → invoice → balanced gl_entry.
// Any failure (e.g. a line with insufficient stock) rolls the ENTIRE chain back: no order,
// no lines, no stock movements, no invoice, no ledger postings. See docs/DATA_MODEL.md §4.
import Decimal from 'decimal.js';
import { and, eq, sql } from 'drizzle-orm';
import type { DB } from '../../data/db';
import type { Scope } from '../../data/repo';
import { getEffectiveTaxRate } from '../../data/repo';
import { issueStockWithin } from '../inventory/stock';
import { assertCustomerCreditWithin } from './creditControl';
import {
  account,
  customer,
  glEntry,
  invoice,
  salesDelivery,
  salesDeliveryLine,
  salesOrder,
  salesOrderApproval,
  salesOrderLine,
} from '../../data/schema';

export interface OrderLineInput {
  lineType?: 'stock' | 'non_stock';
  productId?: number | null;
  description?: string;
  uom?: string;
  warehouseId: number;
  qty: number;
  unitPrice: number;
  taxCode: string;
}
export interface ConfirmOrderInput {
  docNo: string;
  customerId: number;
  orderDate: string; // YYYY-MM-DD
  currency: string;
  lines: OrderLineInput[];
}
export interface ConfirmDraftOrderInput {
  salesOrderId: number;
  warehouseId?: number;
}

export class PostingError extends Error {
  constructor(message: string) { super(message); this.name = 'PostingError'; }
}

export class InvalidSalesOrderStateError extends Error {
  constructor(message: string) { super(message); this.name = 'InvalidSalesOrderStateError'; }
}

const money = (n: number) => n.toFixed(2);

async function accountIdByCode(exec: DB, scope: Scope, code: string): Promise<number> {
  const [a] = await exec
    .select({ id: account.id })
    .from(account)
    .where(and(eq(account.masterFn, scope.masterFn), eq(account.companyFn, scope.companyFn), eq(account.code, code)));
  if (!a) throw new PostingError(`Account ${code} not configured`);
  return a.id;
}

interface OrderToPost {
  id: number;
  docNo: string;
  customerId: number;
  salespersonUserId: number | null;
  orderDate: string;
  currency: string;
  net: number;
  tax: number;
  total: number;
  version: number;
}

interface IssueLine {
  orderLineId: number;
  lineNo: number;
  productId: number;
  warehouseId: number;
  qty: number;
}

async function postOrderWithin(
  exec: DB,
  scope: Scope,
  order: OrderToPost,
  lines: IssueLine[],
  bumpVersion: boolean,
  lineCount = lines.length,
) {
  if (lineCount === 0) throw new PostingError(`Sales order ${order.docNo} has no lines`);
  if (!new Decimal(money(order.net)).plus(money(order.tax)).eq(money(order.total))) {
    throw new PostingError('Sales invoice journal must balance.');
  }
  const creditWarning = await assertCustomerCreditWithin(
    exec,
    scope,
    order.customerId,
    order.currency,
    order.total,
  );
  let delivery: { id: number } | undefined;
  const deliveryDocNo = lines.length ? `DO-${order.docNo}` : null;
  const movementIds: number[] = [];
  if (lines.length) {
    [delivery] = await exec.insert(salesDelivery).values({
      masterFn: scope.masterFn,
      companyFn: scope.companyFn,
      docNo: deliveryDocNo!,
      orderId: order.id,
      status: 'draft',
      deliveryDate: order.orderDate,
    }).returning({ id: salesDelivery.id });
    await exec.insert(salesDeliveryLine).values(lines.map((line) => ({
      masterFn: scope.masterFn,
      companyFn: scope.companyFn,
      deliveryId: delivery!.id,
      lineNo: line.lineNo,
      orderLineId: line.orderLineId,
      productId: line.productId,
      warehouseId: line.warehouseId,
      deliveredQty: String(line.qty),
    })));
    // Lock stock rows in a deterministic order so concurrent orders containing
    // the same products in different line order do not create a lock cycle.
    const orderedLines = [...lines].sort((left, right) =>
      left.productId - right.productId || left.warehouseId - right.warehouseId);
    for (const line of orderedLines) {
      const issue = await issueStockWithin(exec, scope, {
        productId: line.productId,
        warehouseId: line.warehouseId,
        qty: line.qty,
        valuation: { offset: '5000', journalRef: deliveryDocNo!, sourceLineId: line.orderLineId },
        refType: 'sales_delivery',
        refId: delivery.id,
      });
      movementIds.push(issue.movementId);
    }
  }

  const warehouseIds = [...new Set(lines.map(line => line.warehouseId))];
  await exec.update(salesOrder).set({
    warehouseId: warehouseIds.length === 1 ? warehouseIds[0] : undefined,
    status: 'confirmed',
    version: bumpVersion ? order.version + 1 : order.version,
    updatedAt: sql`now()`,
  }).where(and(
    eq(salesOrder.masterFn, scope.masterFn),
    eq(salesOrder.companyFn, scope.companyFn),
    eq(salesOrder.id, order.id),
  ));

  const invDocNo = `INV-${order.docNo}`;
  const [inv] = await exec.insert(invoice).values({
    masterFn: scope.masterFn,
    companyFn: scope.companyFn,
    docNo: invDocNo,
    orderId: order.id,
    customerId: order.customerId,
    salespersonUserId: order.salespersonUserId,
    status: 'unpaid',
    invoiceDate: order.orderDate,
    currency: order.currency,
    netAmount: money(order.net),
    taxAmount: money(order.tax),
    totalAmount: money(order.total),
  }).returning({ id: invoice.id });

  const arId = await accountIdByCode(exec, scope, '1100');
  const revId = await accountIdByCode(exec, scope, '4000');
  const taxId = await accountIdByCode(exec, scope, '2200');
  await exec.insert(glEntry).values([
    { masterFn: scope.masterFn, companyFn: scope.companyFn, journalRef: invDocNo, accountId: arId, debit: money(order.total), credit: '0', memo: 'AR' },
    { masterFn: scope.masterFn, companyFn: scope.companyFn, journalRef: invDocNo, accountId: revId, debit: '0', credit: money(order.net), memo: 'Revenue' },
    { masterFn: scope.masterFn, companyFn: scope.companyFn, journalRef: invDocNo, accountId: taxId, debit: '0', credit: money(order.tax), memo: 'Output tax' },
  ]);
  if (delivery) {
    await exec.update(salesDelivery).set({
      invoiceId: inv.id,
      status: 'delivered',
      version: 2,
      updatedAt: sql`now()`,
    }).where(and(eq(salesDelivery.masterFn, scope.masterFn), eq(salesDelivery.companyFn, scope.companyFn), eq(salesDelivery.id, delivery.id)));
  }

  return {
    orderId: order.id,
    deliveryId: delivery?.id ?? null,
    deliveryDocNo,
    invoiceId: inv.id,
    invDocNo,
    net: order.net,
    tax: order.tax,
    total: order.total,
    lines: lineCount,
    movementIds,
    ...(creditWarning ? { creditWarning } : {}),
  };
}

/**
 * Composable core, run on a caller-supplied execution context (`exec` may be a db OR
 * a transaction handle — PgTransaction extends PgDatabase, so both satisfy `DB`, same
 * convention as inventory/stock.ts's issueStockWithin). MUST be called inside a
 * transaction so a failure rolls the whole unit of work back — callers choose the
 * transaction boundary. src/modules/crm/convertOpportunityToSalesOrder.ts composes
 * this with an opportunity-stage update in ONE transaction; confirmSalesOrder below
 * is the standalone entry point that owns its own boundary.
 */
export async function confirmSalesOrderWithin(exec: DB, scope: Scope, input: ConfirmOrderInput) {
  const [buyer] = await exec.select({
    id: customer.id,
    salespersonUserId: customer.ownerUserId,
  }).from(customer).where(and(
    eq(customer.masterFn, scope.masterFn),
    eq(customer.companyFn, scope.companyFn),
    eq(customer.id, input.customerId),
  ));
  if (!buyer) throw new PostingError(`Customer ${input.customerId} not found`);
  if (!Array.isArray(input.lines) || input.lines.length === 0) {
    throw new PostingError('A sales order requires at least one line.');
  }
  // 1. Header (totals filled in after lines).
  const [order] = await exec.insert(salesOrder).values({
    masterFn: scope.masterFn, companyFn: scope.companyFn,
    docNo: input.docNo, customerId: buyer.id,
    salespersonUserId: buyer.salespersonUserId,
    status: 'draft', orderDate: input.orderDate, currency: input.currency,
  }).returning({ id: salesOrder.id, version: salesOrder.version });

  let netTotal = 0;
  let taxTotal = 0;
  const issueLines: IssueLine[] = [];

  // 2. Lines: snapshot tax and accumulate totals. Stock is issued only after
  // every line has been persisted so this follows the same finalization path
  // as confirming an already-existing draft.
  let lineNo = 0;
  for (const ln of input.lines) {
    lineNo += 1;
    const lineType = ln.lineType ?? (ln.productId == null ? 'non_stock' : 'stock');
    if (lineType !== 'stock' && lineType !== 'non_stock') {
      throw new PostingError(`Line ${lineNo} type must be stock or non_stock.`);
    }
    if (lineType === 'stock' && (!Number.isSafeInteger(ln.productId) || Number(ln.productId) <= 0)) {
      throw new PostingError(`Line ${lineNo} must reference a product.`);
    }
    if (lineType === 'non_stock' && ln.productId != null) {
      throw new PostingError(`Line ${lineNo} non-stock rows cannot reference a product.`);
    }
    const description = (ln.description || (lineType === 'non_stock' ? '' : `Product ${ln.productId}`)).trim();
    const uom = (ln.uom || 'unit').trim();
    if (!description) throw new PostingError(`Line ${lineNo} description is required.`);
    if (!uom) throw new PostingError(`Line ${lineNo} UoM is required.`);
    if (!Number.isFinite(ln.qty) || ln.qty <= 0 || !Number.isFinite(ln.unitPrice) || ln.unitPrice < 0) {
      throw new PostingError(`Line ${lineNo} quantity and unit price are invalid.`);
    }
    const taxRow = await getEffectiveTaxRate(exec, scope, ln.taxCode, input.orderDate);
    if (!taxRow) throw new PostingError(`No tax rule for ${ln.taxCode} on ${input.orderDate}`);
    const rate = Number(taxRow.rate);
    const net = Math.round(ln.qty * ln.unitPrice * 100) / 100;
    const tax = Math.round(net * rate) / 100;

    const [orderLine] = await exec.insert(salesOrderLine).values({
      masterFn: scope.masterFn, companyFn: scope.companyFn,
      orderId: order.id, lineNo,
      lineType,
      productId: lineType === 'stock' ? Number(ln.productId) : null,
      description,
      uom,
      qty: String(ln.qty), unitPrice: String(ln.unitPrice),
      netAmount: money(net), taxCode: ln.taxCode, taxRate: String(rate), taxAmount: money(tax),
    }).returning({ id: salesOrderLine.id });

    if (lineType === 'stock') {
      if (!Number.isSafeInteger(ln.warehouseId) || ln.warehouseId <= 0) {
        throw new PostingError(`Line ${lineNo} warehouse is invalid.`);
      }
      issueLines.push({
        orderLineId: orderLine.id,
        lineNo,
        productId: Number(ln.productId),
        warehouseId: ln.warehouseId,
        qty: ln.qty,
      });
    }

    netTotal += net;
    taxTotal += tax;
  }
  const grandTotal = Math.round((netTotal + taxTotal) * 100) / 100;

  // 3. Finalize header totals.
  await exec.update(salesOrder).set({
    netAmount: money(netTotal), taxAmount: money(taxTotal), totalAmount: money(grandTotal),
    updatedAt: sql`now()`,
  }).where(eq(salesOrder.id, order.id));

  return postOrderWithin(exec, scope, {
    id: order.id,
    docNo: input.docNo,
    customerId: input.customerId,
    salespersonUserId: buyer.salespersonUserId,
    orderDate: input.orderDate,
    currency: input.currency,
    net: netTotal,
    tax: taxTotal,
    total: grandTotal,
    version: order.version,
  }, issueLines, false, input.lines.length);
}

/**
 * Confirm an existing draft order. The row lock serializes competing confirm
 * requests; the second request observes `confirmed` after the first commits and
 * cannot issue stock, create another invoice, or duplicate GL postings.
 */
export async function confirmDraftSalesOrderWithin(
  exec: DB,
  scope: Scope,
  input: ConfirmDraftOrderInput,
) {
  const [order] = await exec.select({
    id: salesOrder.id,
    docNo: salesOrder.docNo,
    customerId: salesOrder.customerId,
    salespersonUserId: salesOrder.salespersonUserId,
    status: salesOrder.status,
    version: salesOrder.version,
    orderDate: salesOrder.orderDate,
    currency: salesOrder.currency,
    warehouseId: salesOrder.warehouseId,
    netAmount: salesOrder.netAmount,
    taxAmount: salesOrder.taxAmount,
    totalAmount: salesOrder.totalAmount,
  }).from(salesOrder).where(and(
    eq(salesOrder.masterFn, scope.masterFn),
    eq(salesOrder.companyFn, scope.companyFn),
    eq(salesOrder.id, input.salesOrderId),
  )).for('update');

  if (!order) {
    throw new InvalidSalesOrderStateError(`Sales order ${input.salesOrderId} not found`);
  }
  if (order.status !== 'draft') {
    throw new InvalidSalesOrderStateError(
      `Sales order ${order.docNo} is '${order.status}', not 'draft'`,
    );
  }

  // Approval is a hard posting gate. Existing pre-migration drafts may not
  // have an approval row, but once an order has entered the approval workflow
  // it cannot be confirmed until that exact request is approved. Checking the
  // approval record as well as the order status also fails closed if legacy or
  // imported data contains an inconsistent `draft` + `pending` combination.
  const [approval] = await exec.select({
    status: salesOrderApproval.status,
  }).from(salesOrderApproval).where(and(
    eq(salesOrderApproval.masterFn, scope.masterFn),
    eq(salesOrderApproval.companyFn, scope.companyFn),
    eq(salesOrderApproval.orderId, order.id),
  )).for('update');
  if (approval && approval.status !== 'approved') {
    throw new InvalidSalesOrderStateError(
      `Sales order ${order.docNo} approval is '${approval.status}', not 'approved'`,
    );
  }

  const lines = await exec.select({
    orderLineId: salesOrderLine.id,
    lineNo: salesOrderLine.lineNo,
    lineType: salesOrderLine.lineType,
    productId: salesOrderLine.productId,
    qty: salesOrderLine.qty,
  }).from(salesOrderLine).where(and(
    eq(salesOrderLine.masterFn, scope.masterFn),
    eq(salesOrderLine.companyFn, scope.companyFn),
    eq(salesOrderLine.orderId, order.id),
  )).orderBy(salesOrderLine.lineNo);

  const stockLines = lines.filter((line) => line.lineType === 'stock');
  const warehouseId = stockLines.length || input.warehouseId != null
    ? await resolveWarehouseWithin(exec, scope, input.warehouseId ?? order.warehouseId)
    : null;
  if (stockLines.length && !warehouseId) throw new PostingError('No warehouse is available in this company');

  return postOrderWithin(exec, scope, {
    id: order.id,
    docNo: order.docNo,
    customerId: order.customerId,
    salespersonUserId: order.salespersonUserId,
    orderDate: order.orderDate,
    currency: order.currency,
    net: Number(order.netAmount),
    tax: Number(order.taxAmount),
    total: Number(order.totalAmount),
    version: order.version,
  }, stockLines.map((line) => ({
    orderLineId: line.orderLineId,
    lineNo: line.lineNo,
    productId: Number(line.productId),
    warehouseId: warehouseId!,
    qty: Number(line.qty),
  })), true, lines.length);
}

/**
 * Confirm a sales order — owns its transaction boundary. Wraps
 * {@link confirmSalesOrderWithin}. Throws (and rolls back everything) on any
 * failure — most importantly InsufficientStockError from a line that can't be fulfilled.
 */
export async function confirmSalesOrder(db: DB, scope: Scope, input: ConfirmOrderInput) {
  return db.transaction((tx) => confirmSalesOrderWithin(tx, scope, input));
}

export async function confirmDraftSalesOrder(db: DB, scope: Scope, input: ConfirmDraftOrderInput) {
  return db.transaction((tx) => confirmDraftSalesOrderWithin(tx, scope, input));
}
