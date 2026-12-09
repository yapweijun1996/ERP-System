import { InventoryTrackingError } from '../inventory/tracking';
import { resolveWarehouseWithin } from '../inventory/warehouse';
// Purchasing — receive goods: the purchasing-side mirror of inventory/stock.ts's
// issueStockWithin, but incrementing instead of decrementing. Receives EVERY line of
// a purchase order in one transaction (mirrors confirmOrder.ts's all-lines-at-once
// shape): stock_level goes up (created if this is the first stock ever for that
// product+warehouse), a stock_movement(direction='in') is appended per line, and the
// PO is marked 'received' so it cannot be received twice. Any failure (most notably
// receiving a PO that isn't 'open') rolls the whole receipt back — no partial stock
// increase. See docs/DATA_MODEL.md §4.
import { and, eq, sql } from 'drizzle-orm';
import Decimal from 'decimal.js';
import type { DB } from '../../data/db';
import type { Scope } from '../../data/repo';
import {
  company,
  goodsReceipt,
  purchaseOrder,
  purchaseOrderLine,
} from '../../data/schema';
import { InvalidPurchaseOrderStateError, PostingError } from './errors';
import { resolveTaxPostingProfile } from '../localization/tax';
import { receiveStockWithin } from '../inventory/stock';

export interface ReceiveGoodsInput {
  purchaseOrderId: number;
  warehouseId?: number;
  docNo: string;
  receivedDate: string; // YYYY-MM-DD
}

export async function receiveGoodsWithin(exec: DB, scope: Scope, input: ReceiveGoodsInput) {
  const [order] = await exec
    .select({ id: purchaseOrder.id, status: purchaseOrder.status, warehouseId: purchaseOrder.warehouseId })
    .from(purchaseOrder)
    .where(and(
      eq(purchaseOrder.masterFn, scope.masterFn),
      eq(purchaseOrder.companyFn, scope.companyFn),
      eq(purchaseOrder.id, input.purchaseOrderId),
    ))
    .for('update'); // row lock: a concurrent receipt attempt waits here until we commit

  if (!order) throw new InvalidPurchaseOrderStateError(`Purchase order ${input.purchaseOrderId} not found`);
  if (order.status !== 'open') {
    throw new InvalidPurchaseOrderStateError(
      `Purchase order ${input.purchaseOrderId} is '${order.status}', not 'open' — cannot receive goods twice`,
    ); // → ROLLBACK
  }
  const warehouseId = await resolveWarehouseWithin(exec, scope, input.warehouseId ?? order.warehouseId).catch(error => {
    if (error instanceof InventoryTrackingError) throw new PostingError(error.message);
    throw error;
  });
  if (!warehouseId) throw new PostingError('No warehouse is available in this company');

  const lines = await exec
    .select({
      id: purchaseOrderLine.id,
      productId: purchaseOrderLine.productId,
      qty: purchaseOrderLine.qty,
      netAmount: purchaseOrderLine.netAmount,
      taxAmount: purchaseOrderLine.taxAmount,
      taxClassification: purchaseOrderLine.taxClassification,
      inputTaxRecoverablePct: purchaseOrderLine.inputTaxRecoverablePct,
    })
    .from(purchaseOrderLine)
    .where(and(
      eq(purchaseOrderLine.masterFn, scope.masterFn),
      eq(purchaseOrderLine.companyFn, scope.companyFn),
      eq(purchaseOrderLine.orderId, order.id),
    )).orderBy(purchaseOrderLine.productId, purchaseOrderLine.lineNo);
  const [companyRow] = await exec.select({ taxRegime: company.taxRegime }).from(company).where(and(
    eq(company.masterFn, scope.masterFn), eq(company.companyFn, scope.companyFn),
  ));
  if (!lines.length) throw new PostingError('Purchase order has no receipt lines');

  const [receipt] = await exec.insert(goodsReceipt).values({
    masterFn: scope.masterFn, companyFn: scope.companyFn,
    docNo: input.docNo, orderId: order.id, warehouseId,
    receivedDate: input.receivedDate,
  }).returning({ id: goodsReceipt.id });

  const movementIds: number[] = [];
  for (const ln of lines) {
    const tax = resolveTaxPostingProfile({
      taxRegime: companyRow?.taxRegime ?? (ln.taxClassification?.startsWith('gst_') ? 'GST' : 'SST'),
      taxClassification: ln.taxClassification,
      inputTaxRecoverablePct: ln.inputTaxRecoverablePct,
    }, ln.taxAmount);
    // Preserve receipt of legacy orders whose invoice still requires a governed tax review.
    const acquisitionValue = new Decimal(ln.netAmount).plus(tax?.nonRecoverableTax ?? 0);
    const received = await receiveStockWithin(exec, scope, {
      productId: ln.productId,
      warehouseId,
      qty: Number(ln.qty),
      valuation: { acquisitionValue, offset: '2115', journalRef: input.docNo, sourceLineId: ln.id },
      refType: 'goods_receipt',
      refId: receipt.id,
      movementGroup: `goods_receipt:${receipt.id}`,
    });
    movementIds.push(received.movementId);
  }

  await exec.update(purchaseOrder).set({ status: 'received', updatedAt: sql`now()` })
    .where(and(
      eq(purchaseOrder.masterFn, scope.masterFn), eq(purchaseOrder.companyFn, scope.companyFn),
      eq(purchaseOrder.id, order.id),
    ));

  return { receiptId: receipt.id, lines: lines.length, movementIds };
}

export async function receiveGoods(db: DB, scope: Scope, input: ReceiveGoodsInput) {
  return db.transaction((tx) => receiveGoodsWithin(tx, scope, input));
}
