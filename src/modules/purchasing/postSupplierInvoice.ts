import { valuationAccountWithin } from '../inventory/valuation';
// Purchasing — post a supplier invoice: debit GRNI for valued receipts or Inventory
// for legacy receipts, debit recoverable Input Tax, and credit Accounts Payable.
// Requires the PO to already be 'received' — posting AP for
// goods that were never received would be a real accounting error, not just a
// demo shortcut — so this doubles as this module's second rollback-guard scenario
// alongside receiveGoods.ts's double-receipt guard. See docs/DATA_MODEL.md §4.
import { and, eq } from 'drizzle-orm';
import Decimal from 'decimal.js';
import type { DB } from '../../data/db';
import type { Scope } from '../../data/repo';
import {
  account, company, glEntry, purchaseOrder, purchaseOrderLine, supplierInvoice,
} from '../../data/schema';
import { InvalidPurchaseOrderStateError, PostingError } from './errors';
import { resolveTaxPostingProfile } from '../localization/tax';
import { matchSupplierInvoiceWithin, type SupplierInvoiceEvidence } from './supplierInvoiceMatch';

export interface PostSupplierInvoiceInput {
  purchaseOrderId: number;
  docNo: string;
  invoiceDate: string; // YYYY-MM-DD
  evidence: SupplierInvoiceEvidence;
}

async function accountIdByCode(exec: DB, scope: Scope, code: string): Promise<number> {
  const [a] = await exec
    .select({ id: account.id })
    .from(account)
    .where(and(eq(account.masterFn, scope.masterFn), eq(account.companyFn, scope.companyFn), eq(account.code, code)));
  if (!a) throw new PostingError(`Account ${code} not configured`);
  return a.id;
}

export async function postSupplierInvoiceWithin(exec: DB, scope: Scope, input: PostSupplierInvoiceInput) {
  const [order] = await exec
    .select({
      id: purchaseOrder.id, status: purchaseOrder.status, supplierId: purchaseOrder.supplierId,
      currency: purchaseOrder.currency, projectId: purchaseOrder.projectId,
      netAmount: purchaseOrder.netAmount, taxAmount: purchaseOrder.taxAmount, totalAmount: purchaseOrder.totalAmount,
    })
    .from(purchaseOrder)
    .where(and(
      eq(purchaseOrder.masterFn, scope.masterFn),
      eq(purchaseOrder.companyFn, scope.companyFn),
      eq(purchaseOrder.id, input.purchaseOrderId),
    ))
    .for('update');

  if (!order) throw new InvalidPurchaseOrderStateError(`Purchase order ${input.purchaseOrderId} not found`);
  if (order.status !== 'received') {
    throw new InvalidPurchaseOrderStateError(
      `Purchase order ${input.purchaseOrderId} is '${order.status}', not 'received' — cannot post an invoice before goods receipt`,
    ); // → ROLLBACK
  }
  const [existingInvoice] = await exec
    .select({ id: supplierInvoice.id })
    .from(supplierInvoice)
    .where(and(
      eq(supplierInvoice.masterFn, scope.masterFn),
      eq(supplierInvoice.companyFn, scope.companyFn),
      eq(supplierInvoice.orderId, order.id),
    ));
  if (existingInvoice) {
    throw new InvalidPurchaseOrderStateError(
      `Purchase order ${input.purchaseOrderId} already has a supplier invoice`,
    );
  }

  const [companyRow] = await exec.select({ taxRegime: company.taxRegime }).from(company).where(and(
    eq(company.masterFn, scope.masterFn),
    eq(company.companyFn, scope.companyFn),
  )).limit(1);
  const lines = await exec.select({
    id: purchaseOrderLine.id,
    lineNo: purchaseOrderLine.lineNo,
    productId: purchaseOrderLine.productId,
    qty: purchaseOrderLine.qty,
    netAmount: purchaseOrderLine.netAmount,
    taxAmount: purchaseOrderLine.taxAmount,
    taxClassification: purchaseOrderLine.taxClassification,
    inputTaxRecoverablePct: purchaseOrderLine.inputTaxRecoverablePct,
  }).from(purchaseOrderLine).where(and(
    eq(purchaseOrderLine.masterFn, scope.masterFn),
    eq(purchaseOrderLine.companyFn, scope.companyFn),
    eq(purchaseOrderLine.orderId, order.id),
  )).orderBy(purchaseOrderLine.lineNo);
  if (!lines.length) throw new PostingError('Purchase order has no tax-snapshot lines');
  let recoverableTax = new Decimal(0);
  let nonRecoverableTax = new Decimal(0);
  for (const line of lines) {
    const profile = resolveTaxPostingProfile({
      taxRegime: companyRow?.taxRegime ?? (line.taxClassification?.startsWith('gst_') ? 'GST' : 'SST'),
      taxClassification: line.taxClassification,
      inputTaxRecoverablePct: line.inputTaxRecoverablePct,
    }, line.taxAmount);
    if (!profile || (companyRow && profile.taxRegime !== companyRow.taxRegime)) {
      throw new PostingError('Purchase order tax classification is not governed for this Company');
    }
    recoverableTax = recoverableTax.plus(profile.recoverableInputTax);
    nonRecoverableTax = nonRecoverableTax.plus(profile.nonRecoverableTax);
  }

  const orderedNet = new Decimal(order.netAmount);
  const taxDecimal = new Decimal(order.taxAmount);
  if (!orderedNet.plus(taxDecimal).eq(order.totalAmount)
    || !lines.reduce((sum, line) => sum.plus(line.netAmount), new Decimal(0)).eq(orderedNet)
    || !recoverableTax.plus(nonRecoverableTax).eq(taxDecimal)) {
    throw new PostingError('Purchase order line and tax snapshots do not reconcile with the header totals');
  }
  const matched = await matchSupplierInvoiceWithin(exec, scope, order, lines, input.evidence);
  const { net, priceDifference, valuedReceipt } = matched;
  const total = net.plus(taxDecimal);

  const [inv] = await exec.insert(supplierInvoice).values({
    masterFn: scope.masterFn, companyFn: scope.companyFn,
    docNo: input.docNo, orderId: order.id, supplierId: order.supplierId, projectId: order.projectId,
    status: 'unpaid', invoiceDate: input.invoiceDate, currency: order.currency,
    netAmount: net.toFixed(2), taxAmount: taxDecimal.toFixed(2), totalAmount: total.toFixed(2),
    threeWayMatch: matched.evidence,
  }).returning({ id: supplierInvoice.id });

  // GST recoverable tax is separated; non-recoverable SST (and any governed
  // non-recoverable GST portion) is capitalized into inventory instead of
  // being misclassified as recoverable Input Tax.
  const invId = valuedReceipt ? await valuationAccountWithin(exec, scope, '2115')
    : await accountIdByCode(exec, scope, '1400');
  const apId = await accountIdByCode(exec, scope, '2100');    // Accounts Payable
  const legs = [
    {
      masterFn: scope.masterFn, companyFn: scope.companyFn, journalRef: input.docNo,
      accountId: invId, debit: orderedNet.plus(nonRecoverableTax).toFixed(2), credit: '0',
      memo: valuedReceipt ? 'Clear goods received not invoiced' : 'Legacy inventory receipt',
    },
  ];
  if (recoverableTax.gt(0)) {
    const inputTaxId = await accountIdByCode(exec, scope, '1200');
    legs.push({
      masterFn: scope.masterFn, companyFn: scope.companyFn, journalRef: input.docNo,
      accountId: inputTaxId, debit: recoverableTax.toFixed(2), credit: '0', memo: 'Recoverable input tax',
    });
  }
  if (!priceDifference.isZero()) {
    legs.push({
      ...scope, journalRef: input.docNo, accountId: await valuationAccountWithin(exec, scope, '5800'),
      debit: Decimal.max(priceDifference, 0).toFixed(2), credit: Decimal.max(priceDifference.neg(), 0).toFixed(2),
      memo: 'Supplier invoice price difference',
    });
  }
  legs.push({
    masterFn: scope.masterFn, companyFn: scope.companyFn, journalRef: input.docNo,
    accountId: apId, debit: '0', credit: total.toFixed(2), memo: 'AP',
  });
  await exec.insert(glEntry).values(legs);

  return { invoiceId: inv.id, invDocNo: input.docNo, net: net.toNumber(), tax: taxDecimal.toNumber(),
    total: total.toNumber(), threeWayMatch: matched.evidence };
}

export async function postSupplierInvoice(db: DB, scope: Scope, input: PostSupplierInvoiceInput) {
  return db.transaction((tx) => postSupplierInvoiceWithin(tx, scope, input));
}
