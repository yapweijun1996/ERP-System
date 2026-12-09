import { and, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import type { DB } from '../../data/db';
import {
  account,
  company,
  currency,
  glEntry,
  master,
  product,
  purchaseOrderLine,
  purchaseReturn,
  purchaseReturnLine,
  stockMovement,
  supplier,
  supplierCreditNote,
  supplierCreditNoteLine,
  supplierInvoice,
  taxRule,
  warehouse,
} from '../../data/schema';
import { freshDb, TEST_SCOPE as SCOPE } from '../../test/helpers';
import { markPurchaseOrderApprovedForFixture } from '../../test/purchasing';
import { getStockQty, issueStock, receiveStock } from '../inventory/stock';
import { listStockValuationSummaryWithin, setInventoryCostingWithin } from '../inventory/valuation';
import { createPurchaseOrder } from './createPurchaseOrder';
import { postSupplierInvoice } from './postSupplierInvoice';
import {
  createPurchaseReturn,
  PurchaseReturnError,
  rejectPurchaseReturnWithin,
  shipAndCreditPurchaseReturn,
} from './purchaseReturn';
import { receiveGoods } from './receiveGoods';

async function fixture(db: DB, suffix = '1', fifo = false, invoicedNet = '122.50') {
  const [item] = await db.insert(product).values({
    masterFn: SCOPE.masterFn,
    companyFn: SCOPE.companyFn,
    sku: `PUR-RETURN-${suffix}`,
    name: `Purchase return item ${suffix}`,
  }).returning({ id: product.id });
  const [location] = await db.insert(warehouse).values({
    masterFn: SCOPE.masterFn,
    companyFn: SCOPE.companyFn,
    code: `PUR-WH-${suffix}`,
    name: `Purchase return warehouse ${suffix}`,
  }).returning({ id: warehouse.id });
  const [vendor] = await db.insert(supplier).values({
    masterFn: SCOPE.masterFn,
    companyFn: SCOPE.companyFn,
    code: `PUR-SUP-${suffix}`,
    name: `Fictional Supplier ${suffix}`,
  }).returning({ id: supplier.id });
  const [existingTaxRule] = await db.select({ id: taxRule.id }).from(taxRule).where(and(
    eq(taxRule.masterFn, SCOPE.masterFn),
    eq(taxRule.companyFn, SCOPE.companyFn),
    eq(taxRule.taxRegime, 'GST'),
    eq(taxRule.taxCode, 'SR'),
    eq(taxRule.validFrom, '2024-01-01'),
  )).limit(1);
  if (!existingTaxRule) {
    await db.insert(taxRule).values({
      masterFn: SCOPE.masterFn,
      companyFn: SCOPE.companyFn,
      taxRegime: 'GST',
      taxCode: 'SR',
      rate: '9.000',
      taxClassification: 'gst_standard',
      inputTaxRecoverablePct: '100.0000',
      validFrom: '2024-01-01',
    });
  }
  await db.insert(account).values([
    { masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn, code: '1400', name: 'Inventory', type: 'asset' },
    { masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn, code: '1200', name: 'Input Tax', type: 'asset' },
    { masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn, code: '2100', name: 'Accounts Payable', type: 'liability' },
  ]).onConflictDoNothing();
  if (fifo) {
    await db.insert(master).values({ masterFn: SCOPE.masterFn, name: 'Purchase Group', loginCode: 'PURCHASE' });
    await db.insert(currency).values({ code: 'SGD', name: 'Singapore Dollar', symbol: 'S$' });
    await db.insert(company).values({ ...SCOPE, name: 'Purchase company', currency: 'SGD', country: 'SG', taxRegime: 'GST' });
    await db.transaction(tx => setInventoryCostingWithin(tx, SCOPE, 'fifo'));
    await receiveStock(db, SCOPE, {
      productId: item.id, warehouseId: location.id, qty: 20,
      valuation: { acquisitionValue: '40.00', offset: '2115', journalRef: 'GR-OLDER-RECEIPT' },
    });
  }
  const order = await createPurchaseOrder(db, SCOPE, {
    docNo: `PO-RETURN-${suffix}`,
    supplierId: vendor.id,
    orderDate: '2024-06-01',
    currency: 'SGD',
    lines: [{ productId: item.id, qty: 20, unitCost: '6.125', taxCode: 'SR' }],
  });
  await markPurchaseOrderApprovedForFixture(db, SCOPE, order.orderId);
  const receipt = await receiveGoods(db, SCOPE, {
    purchaseOrderId: order.orderId,
    warehouseId: location.id,
    docNo: `GR-RETURN-${suffix}`,
    receivedDate: '2024-06-03',
  });
  const posted = await postSupplierInvoice(db, SCOPE, {
    purchaseOrderId: order.orderId,
    docNo: `SI-RETURN-${suffix}`,
    invoiceDate: '2024-06-04',
    evidence: { currency: 'SGD', taxAmount: '11.03', lines: [{ lineNo: 1, qty: '20', netAmount: invoicedNet }] },
  });
  const [line] = await db.select({ id: purchaseOrderLine.id }).from(purchaseOrderLine)
    .where(eq(purchaseOrderLine.orderId, order.orderId));
  return {
    itemId: item.id,
    warehouseId: location.id,
    orderId: order.orderId,
    orderLineId: line.id,
    receiptId: receipt.receiptId,
    invoiceId: posted.invoiceId,
  };
}

describe('purchase return and supplier credit note', () => {
  it('credits the remaining payable when a matched invoice included an accepted cent discount', async () => {
    const db = await freshDb();
    const fx = await fixture(db, 'MATCHED', false, '122.49');
    const first = await createPurchaseReturn(db, SCOPE, {
      docNo: 'PRET-MATCHED-FIRST', goodsReceiptId: fx.receiptId, supplierInvoiceId: fx.invoiceId,
      returnDate: '2024-06-05', reason: 'First return',
      lines: [{ purchaseOrderLineId: fx.orderLineId, qty: '4' }],
    });
    const rest = await createPurchaseReturn(db, SCOPE, {
      docNo: 'PRET-MATCHED-REST', goodsReceiptId: fx.receiptId, supplierInvoiceId: fx.invoiceId,
      returnDate: '2024-06-05', reason: 'Return remaining quantity',
      lines: [{ purchaseOrderLineId: fx.orderLineId, qty: '16' }],
    });
    const [initialCredit, finalCredit] = [
      await shipAndCreditPurchaseReturn(db, SCOPE, first.id, { creditDocNo: 'SCN-MATCHED-FIRST', noteDate: '2024-06-06' }),
      await shipAndCreditPurchaseReturn(db, SCOPE, rest.id, { creditDocNo: 'SCN-MATCHED-REST', noteDate: '2024-06-06' }),
    ];
    expect(initialCredit.totalAmount).toBe('26.71');
    expect(finalCredit.totalAmount).toBe('106.81');
    expect(await getStockQty(db, SCOPE, fx.itemId, fx.warehouseId)).toBe(0);
  });

  it('creates a request with immutable Decimal cost and tax snapshots', async () => {
    const db = await freshDb();
    const fx = await fixture(db);
    const created = await createPurchaseReturn(db, SCOPE, {
      docNo: 'PRET-1',
      goodsReceiptId: fx.receiptId,
      supplierInvoiceId: fx.invoiceId,
      returnDate: '2024-06-05',
      reason: 'Fictional packaging defect',
      lines: [{ purchaseOrderLineId: fx.orderLineId, qty: '2.5' }],
    });
    expect(created).toMatchObject({
      status: 'requested',
      netAmount: '15.31',
      taxAmount: '1.38',
      totalAmount: '16.69',
    });
    const [line] = await db.select().from(purchaseReturnLine)
      .where(eq(purchaseReturnLine.returnId, created.id));
    expect(line).toMatchObject({
      qty: '2.5000',
      unitCost: '6.1250',
      netAmount: '15.31',
      taxRate: '9.000',
      taxAmount: '1.38',
    });
  });

  it('ships stock and posts a balanced AP credit atomically', async () => {
    const db = await freshDb();
    const fx = await fixture(db);
    const created = await createPurchaseReturn(db, SCOPE, {
      docNo: 'PRET-2', goodsReceiptId: fx.receiptId, supplierInvoiceId: fx.invoiceId,
      returnDate: '2024-06-05', reason: 'Fictional quality return',
      lines: [{ purchaseOrderLineId: fx.orderLineId, qty: '4' }],
    });
    expect(await getStockQty(db, SCOPE, fx.itemId, fx.warehouseId)).toBe(20);

    const credited = await shipAndCreditPurchaseReturn(db, SCOPE, created.id, {
      creditDocNo: 'SCN-2',
      noteDate: '2024-06-06',
    });
    expect(credited).toMatchObject({ status: 'credited', totalAmount: '26.71' });
    expect(await getStockQty(db, SCOPE, fx.itemId, fx.warehouseId)).toBe(16);
    expect(await db.select().from(stockMovement).where(and(
      eq(stockMovement.refType, 'purchase_return'),
      eq(stockMovement.refId, created.id),
    ))).toHaveLength(1);
    expect(await db.select().from(supplierCreditNote)
      .where(eq(supplierCreditNote.returnId, created.id)))
      .toMatchObject([{ status: 'posted', totalAmount: '26.71' }]);
    expect(await db.select().from(supplierCreditNoteLine)
      .where(eq(supplierCreditNoteLine.creditNoteId, credited.creditNoteId)))
      .toHaveLength(1);
    const legs = await db.select().from(glEntry).where(eq(glEntry.journalRef, 'SCN-2'));
    expect(legs).toHaveLength(3);
    expect(legs.reduce((sum, row) => sum + Number(row.debit), 0)).toBe(26.71);
    expect(legs.reduce((sum, row) => sum + Number(row.credit), 0)).toBe(26.71);
    const [sourceInvoice] = await db.select({ status: supplierInvoice.status })
      .from(supplierInvoice).where(eq(supplierInvoice.id, fx.invoiceId));
    expect(sourceInvoice.status).toBe('unpaid');
  });

  it('credits the selected FIFO receipt instead of the older stock on hand', async () => {
    const db = await freshDb();
    const fx = await fixture(db, 'FIFO', true);
    const request = await createPurchaseReturn(db, SCOPE, {
      docNo: 'PRET-FIFO', goodsReceiptId: fx.receiptId, supplierInvoiceId: fx.invoiceId,
      returnDate: '2024-06-06', reason: 'Return selected receipt',
      lines: [{ purchaseOrderLineId: fx.orderLineId, qty: 2 }],
    });
    await shipAndCreditPurchaseReturn(db, SCOPE, request.id, {
      creditDocNo: 'SCN-FIFO', noteDate: '2024-06-06',
    });
    const inventory = await db.select({ credit: glEntry.credit }).from(glEntry)
      .innerJoin(account, eq(glEntry.accountId, account.id))
      .where(and(eq(account.code, '1400'), eq(glEntry.journalRef, 'SCN-FIFO')));
    expect(inventory).toEqual([{ credit: '12.25' }]);
    const { data: [summary] } = await listStockValuationSummaryWithin(db, SCOPE, { cursor: 0 });
    expect(summary).toMatchObject({ inventoryValue: '150.25', glValue: '150.25', difference: '0.00' });
  });

  it('prevents cumulative over-return and rejects duplicate source lines', async () => {
    const db = await freshDb();
    const fx = await fixture(db);
    await createPurchaseReturn(db, SCOPE, {
      docNo: 'PRET-LIMIT-1', goodsReceiptId: fx.receiptId, supplierInvoiceId: fx.invoiceId,
      returnDate: '2024-06-05', reason: 'First request',
      lines: [{ purchaseOrderLineId: fx.orderLineId, qty: '18' }],
    });
    await expect(createPurchaseReturn(db, SCOPE, {
      docNo: 'PRET-LIMIT-2', goodsReceiptId: fx.receiptId, supplierInvoiceId: fx.invoiceId,
      returnDate: '2024-06-06', reason: 'Over limit',
      lines: [{ purchaseOrderLineId: fx.orderLineId, qty: '3' }],
    })).rejects.toThrow('exceeds the received quantity');
    await expect(createPurchaseReturn(db, SCOPE, {
      docNo: 'PRET-DUP', goodsReceiptId: fx.receiptId, supplierInvoiceId: fx.invoiceId,
      returnDate: '2024-06-06', reason: 'Duplicate line',
      lines: [
        { purchaseOrderLineId: fx.orderLineId, qty: '1' },
        { purchaseOrderLineId: fx.orderLineId, qty: '1' },
      ],
    })).rejects.toThrow('appear only once');
    expect(await db.select().from(purchaseReturn)).toHaveLength(1);
  });

  it('rejects a receipt and invoice from different purchase orders', async () => {
    const db = await freshDb();
    const first = await fixture(db, 'A');
    const second = await fixture(db, 'B');
    await expect(createPurchaseReturn(db, SCOPE, {
      docNo: 'PRET-MISMATCH',
      goodsReceiptId: first.receiptId,
      supplierInvoiceId: second.invoiceId,
      returnDate: '2024-06-05',
      reason: 'Mismatched source',
      lines: [{ purchaseOrderLineId: first.orderLineId, qty: '1' }],
    })).rejects.toThrow(PurchaseReturnError);
    expect(await db.select().from(purchaseReturn)).toHaveLength(0);
  });

  it('rolls back credit, GL and movement when stock is no longer available', async () => {
    const db = await freshDb();
    const fx = await fixture(db);
    const created = await createPurchaseReturn(db, SCOPE, {
      docNo: 'PRET-ROLLBACK', goodsReceiptId: fx.receiptId, supplierInvoiceId: fx.invoiceId,
      returnDate: '2024-06-05', reason: 'Stock rollback proof',
      lines: [{ purchaseOrderLineId: fx.orderLineId, qty: '5' }],
    });
    await issueStock(db, SCOPE, {
      productId: fx.itemId, warehouseId: fx.warehouseId, qty: 19,
      refType: 'fixture_issue', refId: 1,
    });
    await expect(shipAndCreditPurchaseReturn(db, SCOPE, created.id, {
      creditDocNo: 'SCN-ROLLBACK', noteDate: '2024-06-06',
    })).rejects.toThrow('Insufficient stock');
    expect(await getStockQty(db, SCOPE, fx.itemId, fx.warehouseId)).toBe(1);
    expect(await db.select().from(supplierCreditNote)).toHaveLength(0);
    expect(await db.select().from(glEntry).where(eq(glEntry.journalRef, 'SCN-ROLLBACK')))
      .toHaveLength(0);
    const [returned] = await db.select({ status: purchaseReturn.status })
      .from(purchaseReturn).where(eq(purchaseReturn.id, created.id));
    expect(returned.status).toBe('requested');
  });

  it('rejects a requested return without inventory or accounting side effects', async () => {
    const db = await freshDb();
    const fx = await fixture(db);
    const created = await createPurchaseReturn(db, SCOPE, {
      docNo: 'PRET-REJECT', goodsReceiptId: fx.receiptId, supplierInvoiceId: fx.invoiceId,
      returnDate: '2024-06-05', reason: 'Supplier review',
      lines: [{ purchaseOrderLineId: fx.orderLineId, qty: '2' }],
    });
    await db.transaction((tx) => rejectPurchaseReturnWithin(tx, SCOPE, created.id));
    await expect(db.transaction((tx) => rejectPurchaseReturnWithin(tx, SCOPE, created.id)))
      .rejects.toThrow('Only a requested');
    expect(await getStockQty(db, SCOPE, fx.itemId, fx.warehouseId)).toBe(20);
    expect(await db.select().from(supplierCreditNote)).toHaveLength(0);
  });
});
