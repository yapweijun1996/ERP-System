import Decimal from 'decimal.js';
import { and, asc, desc, eq, gt, notExists, sql } from 'drizzle-orm';
import type { DB } from '../../data/db';
import type { Scope } from '../../data/repo';
import { withTenantTransaction } from '../../data/tenantTransaction';
import { appendAudit } from '../../api/audit';
import { auditLog, goodsReceipt, purchaseOrder, purchaseOrderLine, stockMovement, stockValuationLayer, supplierInvoice } from '../../data/schema';
import { SupplierInvoiceMatchError } from './errors';

export interface SupplierInvoiceEvidence {
  currency: string;
  taxAmount: string;
  lines: Array<{ lineNo: number; qty: string; netAmount: string }>;
}

interface OrderLine {
  id: number;
  lineNo: number;
  productId: number;
  qty: string;
  netAmount: string;
}

const priceTolerance = '0.01';
const quantity = /^\d{1,14}(?:\.\d{1,4})?$/;
const money = /^\d{1,16}(?:\.\d{1,2})?$/;

function invalidEvidence() {
  return new SupplierInvoiceMatchError('invoice_match_fields', 'Enter the currency, tax and quantity and net amount for every invoice line.');
}

export async function matchSupplierInvoiceWithin(
  exec: DB, scope: Scope,
  order: { id: number; currency: string; netAmount: string; taxAmount: string },
  lines: OrderLine[], evidence: SupplierInvoiceEvidence,
) {
  if (!evidence || !Array.isArray(evidence.lines) || evidence.lines.length !== lines.length
    || typeof evidence.taxAmount !== 'string' || !money.test(evidence.taxAmount)) throw invalidEvidence();
  if (evidence.currency !== order.currency) {
    throw new SupplierInvoiceMatchError('invoice_match_currency', `Invoice currency must be ${order.currency}.`, { currency: order.currency });
  }

  const { receipt, valuedReceipt } = await matchSupplierReceiptWithin(exec, scope, order.id, lines);

  const invoiced = new Map(evidence.lines.map(line => [line?.lineNo, line]));
  let net = new Decimal(0);
  const matchedLines = lines.map(line => {
    const actual = invoiced.get(line.lineNo);
    if (typeof actual?.qty !== 'string' || !quantity.test(actual.qty)
      || typeof actual.netAmount !== 'string' || !money.test(actual.netAmount)) throw invalidEvidence();
    if (!new Decimal(actual.qty).eq(line.qty)) {
      throw new SupplierInvoiceMatchError('invoice_match_quantity', `Invoice line ${line.lineNo}: expected quantity ${line.qty}, received ${actual.qty} on the invoice.`,
        { line: line.lineNo, expected: new Decimal(line.qty).toFixed(), actual: actual.qty });
    }
    const amount = new Decimal(actual.netAmount);
    if (amount.minus(line.netAmount).abs().gt(priceTolerance)) {
      throw new SupplierInvoiceMatchError('invoice_match_line_amount', `Invoice line ${line.lineNo}: net amount differs from ${line.netAmount} by more than ${priceTolerance} ${order.currency}.`,
        { line: line.lineNo, expected: line.netAmount, actual: amount.toFixed(2), currency: order.currency });
    }
    net = net.plus(amount);
    return { lineNo: line.lineNo, qty: new Decimal(actual.qty).toFixed(4), netAmount: amount.toFixed(2) };
  });
  const priceDifference = net.minus(order.netAmount);
  if (priceDifference.abs().gt(priceTolerance)) {
    throw new SupplierInvoiceMatchError('invoice_match_total', `Invoice net total differs from ${order.netAmount} by more than ${priceTolerance} ${order.currency}.`,
      { expected: order.netAmount, actual: net.toFixed(2), currency: order.currency });
  }
  if (!new Decimal(evidence.taxAmount).eq(order.taxAmount)) {
    throw new SupplierInvoiceMatchError('invoice_match_tax', `Invoice tax must match the approved tax of ${order.taxAmount} ${order.currency}.`,
      { expected: order.taxAmount, actual: new Decimal(evidence.taxAmount).toFixed(2), currency: order.currency });
  }
  return { net, priceDifference, valuedReceipt,
    evidence: { receiptId: receipt.id, receiptDocNo: receipt.docNo, currency: order.currency,
      taxAmount: order.taxAmount, priceTolerance, priceDifference: priceDifference.toFixed(2), lines: matchedLines } };
}

async function matchSupplierReceiptWithin(exec: DB, scope: Scope, orderId: number, lines: OrderLine[]) {
  const receipts = await exec.select({ id: goodsReceipt.id, docNo: goodsReceipt.docNo, warehouseId: goodsReceipt.warehouseId })
    .from(goodsReceipt).where(and(
      eq(goodsReceipt.masterFn, scope.masterFn), eq(goodsReceipt.companyFn, scope.companyFn), eq(goodsReceipt.orderId, orderId),
    )).limit(2);
  if (receipts.length !== 1) {
    throw new SupplierInvoiceMatchError('invoice_match_receipt', 'Exactly one posted goods receipt with matching quantities is required.');
  }
  const receipt = receipts[0];
  const movements = await exec.select({ productId: stockMovement.productId, qty: stockMovement.qty,
    layerId: stockValuationLayer.id, sourceLineId: stockValuationLayer.sourceLineId,
  }).from(stockMovement).leftJoin(stockValuationLayer, and(
    eq(stockValuationLayer.masterFn, scope.masterFn), eq(stockValuationLayer.companyFn, scope.companyFn),
    eq(stockValuationLayer.movementId, stockMovement.id),
  )).where(and(
    eq(stockMovement.masterFn, scope.masterFn), eq(stockMovement.companyFn, scope.companyFn),
    eq(stockMovement.refType, 'goods_receipt'), eq(stockMovement.refId, receipt.id),
    eq(stockMovement.direction, 'in'), eq(stockMovement.warehouseId, receipt.warehouseId),
  ));

  // Older receipts only identify the product. Recent receipts identify the PO line.
  const byLine = movements.some(movement => movement.sourceLineId != null);
  const orderProducts = new Map(lines.map(line => [line.id, line.productId]));
  const received = new Map<number, Decimal>();
  for (const movement of movements) {
    const key = byLine ? movement.sourceLineId : movement.productId;
    if (key == null || (byLine && orderProducts.get(key) !== movement.productId)) {
      throw new SupplierInvoiceMatchError('invoice_match_receipt', 'Receipt has inconsistent purchase order line references.');
    }
    received.set(key, (received.get(key) ?? new Decimal(0)).plus(movement.qty));
  }
  const ordered = new Map<number, Decimal>();
  for (const line of lines) {
    const key = byLine ? line.id : line.productId;
    ordered.set(key, (ordered.get(key) ?? new Decimal(0)).plus(line.qty));
  }
  if (ordered.size !== received.size || [...ordered].some(([key, qty]) => !qty.eq(received.get(key) ?? 0))) {
    throw new SupplierInvoiceMatchError('invoice_match_receipt', `Received quantities on ${receipt.docNo} differ from the purchase order.`);
  }

  return { receipt, valuedReceipt: movements.some(movement => movement.layerId != null) };
}

const matchAction = 'invoice-match-blocked';
const orderEntity = 'purchasing/purchase-orders';

/** Called after the posting transaction has rolled back. Keep only the invoice
 * reference and reason code. Amounts and unsaved invoice lines stay out of the log. */
export function recordSupplierInvoiceMatchFailure(
  db: DB, scope: Scope, actorUserId: number, orderId: number,
  invoiceNumber: unknown, requestId: string, error: SupplierInvoiceMatchError,
) {
  const reference = typeof invoiceNumber === 'string' ? invoiceNumber.trim().slice(0, 100) : '';
  return withTenantTransaction(db, scope, tx => appendAudit(tx, {
    ...scope, actorUserId, requestId, entity: orderEntity, entityId: orderId, action: matchAction,
    after: { invoiceNumber: reference || null, reasonCode: error.code },
  }));
}

/** Received POs for which persisted receipt evidence prevents invoice posting. */
export async function listSupplierInvoiceMatchBlockersWithin(exec: DB, scope: Scope, limit: number) {
  const rows: Array<{ id: number; number: string; invoiceNumber?: string }> = [];
  let cursor = 0;
  while (rows.length < limit) {
    const failure = exec.select({ invoiceNumber: sql<string>`${auditLog.after}->>'invoiceNumber'` })
      .from(auditLog).where(and(
        eq(auditLog.masterFn, scope.masterFn), eq(auditLog.companyFn, scope.companyFn),
        eq(auditLog.entity, orderEntity), eq(auditLog.entityId, sql`${purchaseOrder.id}::text`),
        eq(auditLog.action, matchAction),
      )).orderBy(desc(auditLog.id)).limit(1);
    const candidates = await exec.select({
      id: purchaseOrder.id, number: purchaseOrder.docNo, invoiceNumber: sql<string | null>`(${failure})`,
    })
      .from(purchaseOrder).where(and(
        eq(purchaseOrder.masterFn, scope.masterFn), eq(purchaseOrder.companyFn, scope.companyFn),
        eq(purchaseOrder.status, 'received'), gt(purchaseOrder.id, cursor),
        notExists(exec.select({ id: supplierInvoice.id }).from(supplierInvoice).where(and(
          eq(supplierInvoice.masterFn, scope.masterFn), eq(supplierInvoice.companyFn, scope.companyFn),
          eq(supplierInvoice.orderId, purchaseOrder.id),
        ))),
      )).orderBy(asc(purchaseOrder.id)).limit(50);
    for (const { invoiceNumber, ...order } of candidates) {
      if (invoiceNumber) {
        rows.push({ ...order, invoiceNumber });
        if (rows.length === limit) return rows;
        continue;
      }
      const lines = await exec.select({
        id: purchaseOrderLine.id, productId: purchaseOrderLine.productId,
        lineNo: purchaseOrderLine.lineNo, qty: purchaseOrderLine.qty, netAmount: purchaseOrderLine.netAmount,
      }).from(purchaseOrderLine).where(and(
        eq(purchaseOrderLine.masterFn, scope.masterFn), eq(purchaseOrderLine.companyFn, scope.companyFn),
        eq(purchaseOrderLine.orderId, order.id),
      ));
      try {
        await matchSupplierReceiptWithin(exec, scope, order.id, lines);
      } catch (error) {
        if (!(error instanceof SupplierInvoiceMatchError)) throw error;
        rows.push(order);
        if (rows.length === limit) return rows;
      }
    }
    if (candidates.length < 50) break;
    cursor = candidates.at(-1)!.id;
  }
  return rows;
}
