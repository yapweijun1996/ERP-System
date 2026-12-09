import { describe, it, expect } from 'vitest';
import { and, eq } from 'drizzle-orm';
import type { DB } from '../../data/db';
import {
  account, company, currency, glEntry, master, product, project, purchaseOrderLine, stockMovement, supplier, supplierInvoice, taxRule, warehouse,
} from '../../data/schema';
import { freshDb, TEST_SCOPE as SCOPE } from '../../test/helpers';
import { markPurchaseOrderApprovedForFixture } from '../../test/purchasing';
import { createPurchaseOrder } from './createPurchaseOrder';
import { receiveGoods } from './receiveGoods';
import { postSupplierInvoice } from './postSupplierInvoice';
import { InvalidPurchaseOrderStateError, PostingError } from './errors';

async function seedPurchasingFixture(db: DB) {
  const [widget] = await db.insert(product).values({
    masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn, sku: 'WIDGET', name: 'Widget', uom: 'unit',
  }).returning({ id: product.id });
  const [wh] = await db.insert(warehouse).values({
    masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn, code: 'WH', name: 'Main Warehouse',
  }).returning({ id: warehouse.id });
  const [sup] = await db.insert(supplier).values({
    masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn, code: 'S1', name: 'Test Supplier',
  }).returning({ id: supplier.id });
  await db.insert(taxRule).values({
    masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn, taxRegime: 'GST', taxCode: 'SR',
    rate: '9.000', taxClassification: 'gst_standard', inputTaxRecoverablePct: '100.0000',
    validFrom: '2024-01-01', validTo: null,
  });
  await db.insert(account).values([
    { masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn, code: '1400', name: 'Inventory', type: 'asset' },
    { masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn, code: '1200', name: 'Input Tax', type: 'asset' },
    { masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn, code: '2100', name: 'Accounts Payable', type: 'liability' },
  ]);
  return { widgetId: widget.id, warehouseId: wh.id, supplierId: sup.id };
}

const exactInvoice = { currency: 'SGD', taxAmount: '10.80', lines: [{ lineNo: 1, qty: '20', netAmount: '120.00' }] };

describe('postSupplierInvoice', () => {
  it('blocks mismatched receipt, line quantities, prices and tax, then posts a one-cent difference to 5800', async () => {
    const db = await freshDb();
    const fx = await seedPurchasingFixture(db);
    const po = await createPurchaseOrder(db, SCOPE, {
      docNo: 'PO-MATCH', supplierId: fx.supplierId, orderDate: '2024-06-01', currency: 'SGD',
      lines: [
        { productId: fx.widgetId, qty: 20, unitCost: 6, taxCode: 'SR' },
        { productId: fx.widgetId, qty: 2, unitCost: 10, taxCode: 'SR' },
      ],
    });
    await markPurchaseOrderApprovedForFixture(db, SCOPE, po.orderId);
    const receipt = await receiveGoods(db, SCOPE, {
      purchaseOrderId: po.orderId, warehouseId: fx.warehouseId, docNo: 'GR-MATCH', receivedDate: '2024-06-05',
    });
    const evidence = { currency: 'SGD', taxAmount: '12.60', lines: [
      { lineNo: 1, qty: '20', netAmount: '120.01' },
      { lineNo: 2, qty: '2', netAmount: '20.00' },
    ] };
    const post = (value: typeof evidence, scope = SCOPE) => postSupplierInvoice(db, scope, {
      purchaseOrderId: po.orderId, docNo: 'SINV-MATCH', invoiceDate: '2024-06-06', evidence: value,
    });
    await expect(post(evidence, { ...SCOPE, companyFn: 'FOREIGN' })).rejects.toThrow('not found');
    await expect(post({ ...evidence, currency: 'MYR' })).rejects.toMatchObject({ code: 'invoice_match_currency' });
    const movement = eq(stockMovement.id, receipt.movementIds[0]);
    await db.update(stockMovement).set({ qty: '19' }).where(movement);
    await expect(post(evidence)).rejects.toMatchObject({ code: 'invoice_match_receipt' });
    await db.update(stockMovement).set({ qty: '20' }).where(movement);
    const [first, second] = evidence.lines;
    await expect(post({ ...evidence, lines: [{ ...first, qty: '19' }, second] }))
      .rejects.toMatchObject({ code: 'invoice_match_quantity' });
    await expect(post({ ...evidence, lines: [{ ...first, netAmount: '120.02' }, second] }))
      .rejects.toMatchObject({ code: 'invoice_match_line_amount' });
    await expect(post({ ...evidence, lines: [first, { ...second, netAmount: '20.01' }] }))
      .rejects.toMatchObject({ code: 'invoice_match_total' });
    await expect(post({ ...evidence, taxAmount: '12.59' })).rejects.toMatchObject({ code: 'invoice_match_tax' });
    expect(await db.select().from(supplierInvoice)).toHaveLength(0);
    expect(await db.select().from(glEntry).where(eq(glEntry.journalRef, 'SINV-MATCH'))).toHaveLength(0);

    const invoice = await post(evidence);
    expect(invoice).toMatchObject({ net: 140.01, tax: 12.6, total: 152.61, threeWayMatch: {
      receiptDocNo: 'GR-MATCH', priceDifference: '0.01', priceTolerance: '0.01',
    } });
    expect(await db.select().from(supplierInvoice)).toMatchObject([{ threeWayMatch: invoice.threeWayMatch }]);
    const journal = await db.select({ code: account.code, debit: glEntry.debit, credit: glEntry.credit })
      .from(glEntry).innerJoin(account, eq(account.id, glEntry.accountId))
      .where(eq(glEntry.journalRef, 'SINV-MATCH')).orderBy(account.code);
    expect(journal).toEqual([
      { code: '1200', debit: '12.60', credit: '0.00' },
      { code: '2100', debit: '0.00', credit: '152.61' },
      { code: '2115', debit: '140.00', credit: '0.00' },
      { code: '5800', debit: '0.01', credit: '0.00' },
    ]);
  });

  it('success: posts a balanced GL (Dr Inventory + Dr Input Tax = Cr Accounts Payable)', async () => {
    const db = await freshDb();
    const fx = await seedPurchasingFixture(db);
    const po = await createPurchaseOrder(db, SCOPE, {
      docNo: 'PO-T1', supplierId: fx.supplierId, orderDate: '2024-06-01', currency: 'SGD',
      lines: [{ productId: fx.widgetId, qty: 20, unitCost: 6, taxCode: 'SR' }],
    });
    await markPurchaseOrderApprovedForFixture(db, SCOPE, po.orderId);
    await receiveGoods(db, SCOPE, { purchaseOrderId: po.orderId, warehouseId: fx.warehouseId, docNo: 'GR-T1', receivedDate: '2024-06-05' });

    const res = await postSupplierInvoice(db, SCOPE, {
      purchaseOrderId: po.orderId, docNo: 'SINV-T1', invoiceDate: '2024-06-06', evidence: exactInvoice,
    });

    expect(res.net).toBe(120);
    expect(res.tax).toBe(10.8);
    expect(res.total).toBe(130.8);

    const legs = await db.select().from(glEntry).where(and(
      eq(glEntry.masterFn, SCOPE.masterFn), eq(glEntry.companyFn, SCOPE.companyFn), eq(glEntry.journalRef, 'SINV-T1'),
    ));
    expect(legs).toHaveLength(3);
    const totalDebit = legs.reduce((sum, l) => sum + Number(l.debit), 0);
    const totalCredit = legs.reduce((sum, l) => sum + Number(l.credit), 0);
    expect(totalDebit).toBeCloseTo(totalCredit, 2);
    expect(totalDebit).toBeCloseTo(130.8, 2);
  });

  it('success: posts Malaysian SST as non-recoverable without a recoverable Input Tax leg', async () => {
    const db = await freshDb();
    const fx = await seedPurchasingFixture(db);
    await db.insert(master).values({ masterFn: SCOPE.masterFn, loginCode: 'TEST-MY', name: 'Test Malaysia Master' });
    await db.insert(currency).values({ code: 'MYR', name: 'Malaysian Ringgit', symbol: 'RM' });
    await db.insert(company).values({
      companyFn: SCOPE.companyFn,
      masterFn: SCOPE.masterFn,
      name: 'Test Malaysia Company',
      country: 'MY',
      currency: 'MYR',
      taxRegime: 'SST',
    });
    await db.insert(taxRule).values({
      masterFn: SCOPE.masterFn,
      companyFn: SCOPE.companyFn,
      taxRegime: 'SST',
      taxCode: 'SV',
      rate: '8.000',
      taxClassification: 'sst_service',
      inputTaxRecoverablePct: '0.0000',
      validFrom: '2025-07-01',
    });

    const po = await createPurchaseOrder(db, SCOPE, {
      docNo: 'PO-MY-SST', supplierId: fx.supplierId, orderDate: '2026-06-01', currency: 'MYR',
      lines: [{ productId: fx.widgetId, qty: 20, unitCost: 6, taxCode: 'SV' }],
    });
    await markPurchaseOrderApprovedForFixture(db, SCOPE, po.orderId);
    await receiveGoods(db, SCOPE, {
      purchaseOrderId: po.orderId, warehouseId: fx.warehouseId, docNo: 'GR-MY-SST', receivedDate: '2026-06-05',
    });
    const res = await postSupplierInvoice(db, SCOPE, {
      purchaseOrderId: po.orderId, docNo: 'SINV-MY-SST', invoiceDate: '2026-06-06',
      evidence: { ...exactInvoice, currency: 'MYR', taxAmount: '9.60' },
    });

    expect(res.tax).toBe(9.6);
    const legs = await db.select().from(glEntry).where(eq(glEntry.journalRef, 'SINV-MY-SST'));
    expect(legs).toHaveLength(2);
    expect(legs.some((leg) => Number(leg.debit) > 0 && leg.accountId !== undefined)).toBe(true);
    expect(legs.reduce((sum, leg) => sum + Number(leg.debit), 0)).toBeCloseTo(129.6, 2);
    expect(legs.reduce((sum, leg) => sum + Number(leg.credit), 0)).toBeCloseTo(129.6, 2);
    expect(legs.find((leg) => Number(leg.credit) > 0)?.memo).toBe('AP');
    expect(legs.some((leg) => leg.memo === 'Recoverable input tax')).toBe(false);
  });

  it('fails closed when a legacy or regime-incompatible line lacks governed tax facts', async () => {
    const db = await freshDb();
    const fx = await seedPurchasingFixture(db);
    await db.insert(master).values({ masterFn: SCOPE.masterFn, loginCode: 'TEST-SG', name: 'Test Singapore Master' });
    await db.insert(currency).values({ code: 'SGD', name: 'Singapore Dollar', symbol: 'S$' });
    await db.insert(company).values({
      companyFn: SCOPE.companyFn,
      masterFn: SCOPE.masterFn,
      name: 'Test Singapore Company',
      country: 'SG',
      currency: 'SGD',
      taxRegime: 'GST',
    });
    const po = await createPurchaseOrder(db, SCOPE, {
      docNo: 'PO-TAX-GUARD', supplierId: fx.supplierId, orderDate: '2024-06-01', currency: 'SGD',
      lines: [{ productId: fx.widgetId, qty: 20, unitCost: 6, taxCode: 'SR' }],
    });
    await markPurchaseOrderApprovedForFixture(db, SCOPE, po.orderId);
    await receiveGoods(db, SCOPE, {
      purchaseOrderId: po.orderId, warehouseId: fx.warehouseId,
      docNo: 'GR-TAX-GUARD', receivedDate: '2024-06-05',
    });

    await db.update(purchaseOrderLine).set({
      taxClassification: 'unclassified', inputTaxRecoverablePct: '0.0000',
    }).where(eq(purchaseOrderLine.orderId, po.orderId));
    await expect(postSupplierInvoice(db, SCOPE, {
      purchaseOrderId: po.orderId, docNo: 'SINV-TAX-UNCLASSIFIED', invoiceDate: '2024-06-06', evidence: exactInvoice,
    })).rejects.toThrow('tax classification is not governed');

    await db.update(purchaseOrderLine).set({
      taxClassification: 'sst_service', inputTaxRecoverablePct: '0.0000',
    }).where(eq(purchaseOrderLine.orderId, po.orderId));
    await expect(postSupplierInvoice(db, SCOPE, {
      purchaseOrderId: po.orderId, docNo: 'SINV-TAX-MISMATCH', invoiceDate: '2024-06-06', evidence: exactInvoice,
    })).rejects.toThrow('tax classification is not governed');
    expect(await db.select().from(supplierInvoice).where(eq(supplierInvoice.orderId, po.orderId)))
      .toHaveLength(0);
  });

  it('rollback: posting an invoice before the goods receipt throws and posts no GL legs', async () => {
    const db = await freshDb();
    const fx = await seedPurchasingFixture(db);
    const po = await createPurchaseOrder(db, SCOPE, {
      docNo: 'PO-T2', supplierId: fx.supplierId, orderDate: '2024-06-01', currency: 'SGD',
      lines: [{ productId: fx.widgetId, qty: 20, unitCost: 6, taxCode: 'SR' }],
    });
    await markPurchaseOrderApprovedForFixture(db, SCOPE, po.orderId);
    // No receiveGoods call — PO is still 'open', not 'received'.

    await expect(postSupplierInvoice(db, SCOPE, {
      purchaseOrderId: po.orderId, docNo: 'SINV-T2', invoiceDate: '2024-06-06', evidence: exactInvoice,
    })).rejects.toThrow(InvalidPurchaseOrderStateError);

    const legs = await db.select().from(glEntry).where(and(
      eq(glEntry.masterFn, SCOPE.masterFn), eq(glEntry.companyFn, SCOPE.companyFn), eq(glEntry.journalRef, 'SINV-T2'),
    ));
    expect(legs).toHaveLength(0);
  });

  it('idempotency guard: the same received PO cannot create a second invoice or GL posting', async () => {
    const db = await freshDb();
    const fx = await seedPurchasingFixture(db);
    const po = await createPurchaseOrder(db, SCOPE, {
      docNo: 'PO-T4', supplierId: fx.supplierId, orderDate: '2024-06-01', currency: 'SGD',
      lines: [{ productId: fx.widgetId, qty: 20, unitCost: 6, taxCode: 'SR' }],
    });
    await markPurchaseOrderApprovedForFixture(db, SCOPE, po.orderId);
    await receiveGoods(db, SCOPE, {
      purchaseOrderId: po.orderId, warehouseId: fx.warehouseId,
      docNo: 'GR-T4', receivedDate: '2024-06-05',
    });
    await postSupplierInvoice(db, SCOPE, {
      purchaseOrderId: po.orderId, docNo: 'SINV-T4', invoiceDate: '2024-06-06', evidence: exactInvoice,
    });

    await expect(postSupplierInvoice(db, SCOPE, {
      purchaseOrderId: po.orderId, docNo: 'SINV-T4-DUP', invoiceDate: '2024-06-06', evidence: exactInvoice,
    })).rejects.toThrow(InvalidPurchaseOrderStateError);

    const invoices = await db.select().from(supplierInvoice).where(eq(supplierInvoice.orderId, po.orderId));
    const duplicateLegs = await db.select().from(glEntry).where(eq(glEntry.journalRef, 'SINV-T4-DUP'));
    expect(invoices).toHaveLength(1);
    expect(duplicateLegs).toHaveLength(0);
  });

  it('throws PostingError when the chart of accounts is missing a required code', async () => {
    const db = await freshDb();
    // Deliberately skip the account fixture this time.
    const [widget] = await db.insert(product).values({
      masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn, sku: 'WIDGET', name: 'Widget', uom: 'unit',
    }).returning({ id: product.id });
    const [wh] = await db.insert(warehouse).values({
      masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn, code: 'WH', name: 'Main Warehouse',
    }).returning({ id: warehouse.id });
    const [sup] = await db.insert(supplier).values({
      masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn, code: 'S1', name: 'Test Supplier',
    }).returning({ id: supplier.id });
    await db.insert(taxRule).values({
      masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn, taxRegime: 'GST', taxCode: 'SR',
      rate: '9.000', taxClassification: 'gst_standard', inputTaxRecoverablePct: '100.0000',
      validFrom: '2024-01-01', validTo: null,
    });
    const po = await createPurchaseOrder(db, SCOPE, {
      docNo: 'PO-T3', supplierId: sup.id, orderDate: '2024-06-01', currency: 'SGD',
      lines: [{ productId: widget.id, qty: 20, unitCost: 6, taxCode: 'SR' }],
    });
    await markPurchaseOrderApprovedForFixture(db, SCOPE, po.orderId);
    await receiveGoods(db, SCOPE, { purchaseOrderId: po.orderId, warehouseId: wh.id, docNo: 'GR-T3', receivedDate: '2024-06-05' });

    await expect(postSupplierInvoice(db, SCOPE, {
      purchaseOrderId: po.orderId, docNo: 'SINV-T3', invoiceDate: '2024-06-06', evidence: exactInvoice,
    })).rejects.toThrow(PostingError);
  });

  it('propagates the originating PO\'s projectId onto the invoice automatically', async () => {
    const db = await freshDb();
    const fx = await seedPurchasingFixture(db);
    const [proj] = await db.insert(project).values({
      masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn, projectNo: 'PRJ-T1',
      name: 'Fictional Project', managerName: 'Demo PM', startDate: '2024-01-01',
    }).returning({ id: project.id });
    const po = await createPurchaseOrder(db, SCOPE, {
      docNo: 'PO-T5', supplierId: fx.supplierId, orderDate: '2024-06-01', currency: 'SGD',
      projectId: proj.id,
      lines: [{ productId: fx.widgetId, qty: 20, unitCost: 6, taxCode: 'SR' }],
    });
    await markPurchaseOrderApprovedForFixture(db, SCOPE, po.orderId);
    await receiveGoods(db, SCOPE, { purchaseOrderId: po.orderId, warehouseId: fx.warehouseId, docNo: 'GR-T5', receivedDate: '2024-06-05' });
    await postSupplierInvoice(db, SCOPE, { purchaseOrderId: po.orderId, docNo: 'SINV-T5', invoiceDate: '2024-06-06', evidence: exactInvoice });

    const [invoice] = await db.select({ projectId: supplierInvoice.projectId })
      .from(supplierInvoice).where(eq(supplierInvoice.docNo, 'SINV-T5'));
    expect(invoice.projectId).toBe(proj.id);
  });

  it('leaves projectId null when the PO was not tagged to a project', async () => {
    const db = await freshDb();
    const fx = await seedPurchasingFixture(db);
    const po = await createPurchaseOrder(db, SCOPE, {
      docNo: 'PO-T6', supplierId: fx.supplierId, orderDate: '2024-06-01', currency: 'SGD',
      lines: [{ productId: fx.widgetId, qty: 20, unitCost: 6, taxCode: 'SR' }],
    });
    await markPurchaseOrderApprovedForFixture(db, SCOPE, po.orderId);
    await receiveGoods(db, SCOPE, { purchaseOrderId: po.orderId, warehouseId: fx.warehouseId, docNo: 'GR-T6', receivedDate: '2024-06-05' });
    await postSupplierInvoice(db, SCOPE, { purchaseOrderId: po.orderId, docNo: 'SINV-T6', invoiceDate: '2024-06-06', evidence: exactInvoice });

    const [invoice] = await db.select({ projectId: supplierInvoice.projectId })
      .from(supplierInvoice).where(eq(supplierInvoice.docNo, 'SINV-T6'));
    expect(invoice.projectId).toBeNull();
  });
});
