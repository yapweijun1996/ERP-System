import { and, eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { accountingPeriod, account, company, customer, customerReceipt, glEntry, invoice,
  receivableSettlement, salesCreditNote, salesOrder, salesOrderLine, stockMovement } from '../../data/schema';
import { buildDashboard } from '../../api/dashboard';
import { seedDemo } from '../../data/seed';
import { freshDb } from '../../test/helpers';
import { listSalesAnalyticsWithin } from '../sales/analytics';
import { confirmSalesOrder } from '../sales/confirmOrder';
import { createCreditProfile } from '../sales/creditControl';
import { createInvoiceCreditWithin } from '../sales/salesCredit';
import { buildArAgingReport, buildCustomerStatement } from './arAging';
import { allocateCustomerReceiptWithin, applySalesCreditWithin, createCustomerReceiptWithin,
  refundSalesCreditWithin, reverseCustomerReceiptWithin } from './receivables';

const scope = { masterFn: 'M1', companyFn: 'C-SG' };
const my = { ...scope, companyFn: 'C-MY' };
const day = '2026-06-25';
const request = { masterFn: scope.masterFn, activeCompanyFn: scope.companyFn, actorUserId: 1 };
const asOf = new Date('2026-06-25T12:00:00Z');

async function fixture() {
  const db = await freshDb();
  await seedDemo(db);
  const [buyer, outsider, myBuyer] = await db.insert(customer).values([
    { ...scope, code: 'AR-1', name: 'Sales customer' },
    { ...scope, code: 'AR-2', name: 'Other sales customer' },
    { ...my, code: 'AR-3', name: 'Other company customer' },
  ]).returning();
  const book = (docNo: string, who = buyer, tenant = scope) => confirmSalesOrder(db, tenant, {
    docNo, customerId: who.id, orderDate: day, currency: tenant.companyFn === 'C-SG' ? 'SGD' : 'MYR',
    lines: [{ lineType: 'non_stock', warehouseId: 0, description: 'Service', qty: 2, unitPrice: 50,
      taxCode: tenant.companyFn === 'C-SG' ? 'SR' : 'SV' }],
  });
  const first = await book('SO-AR-1');
  const second = await book('SO-AR-2');
  const readInvoice = async (id: number) => (await db.select().from(invoice).where(eq(invoice.id, id)))[0];
  const create = (input: { docNo?: string; amount: string; allocations?: { invoiceId: number; amount: string }[] },
    tenant = scope, buyerId = buyer.id) => db.transaction(tx => createCustomerReceiptWithin(tx, tenant, {
    customerId: buyerId, receivedDate: day, method: 'bank', reference: 'Bank reference',
    docNo: 'RC-AR', ...input,
  }));
  const [line] = await db.select().from(salesOrderLine).where(eq(salesOrderLine.orderId, first.orderId));
  const credit = (qty: string, docNo = 'CN-AR') => db.transaction(tx => createInvoiceCreditWithin(tx, scope, {
    docNo, noteDate: day, invoiceId: first.invoiceId, reason: 'Rate correction',
    lines: [{ orderLineId: line.id, qty }],
  }));
  const journal = async (ref: string) => {
    const rows = await db.select({ debit: glEntry.debit, credit: glEntry.credit, code: account.code })
      .from(glEntry).innerJoin(account, eq(account.id, glEntry.accountId)).where(and(
        eq(glEntry.masterFn, scope.masterFn), eq(glEntry.companyFn, scope.companyFn), eq(glEntry.journalRef, ref),
      )).orderBy(account.code);
    expect(rows.reduce((sum, row) => sum + Math.round(Number(row.debit) * 100) - Math.round(Number(row.credit) * 100), 0)).toBe(0);
    return rows;
  };
  return { db, buyer, outsider, myBuyer, first, second, line, book, readInvoice, create, credit, journal };
}

describe('sales receivable settlement', () => {
  it('allocates a receipt across invoices, preserves cents and posts balanced cash and AR', async () => {
    const f = await fixture();
    const receipt = await f.create({ amount: '130.00', allocations: [
      { invoiceId: f.second.invoiceId, amount: '21.00' },
      { invoiceId: f.first.invoiceId, amount: '109.00' },
    ] });
    expect(receipt).toMatchObject({ allocatedAmount: '130.00', unappliedAmount: '0.00' });
    expect(await f.readInvoice(f.first.invoiceId)).toMatchObject({ status: 'paid', appliedAmount: '109.00' });
    expect(await f.readInvoice(f.second.invoiceId)).toMatchObject({ status: 'partially_paid', appliedAmount: '21.00' });
    expect(await f.journal(receipt.journalRef)).toEqual([
      { code: '1000', debit: '130.00', credit: '0.00' },
      { code: '1100', debit: '0.00', credit: '130.00' },
    ]);
    const aging = await buildArAgingReport(f.db, { ...request, customerId: f.buyer.id }, asOf);
    expect(aging.data.totals).toMatchObject({ notDue: '88.00', overdue: '0.00', total: '88.00' });
    const analytics = await listSalesAnalyticsWithin(f.db, scope);
    expect(analytics.data[0]).toMatchObject({ kind: 'summary', unpaidInvoiceCount: 1, openReceivables: '88.00' });
    const dashboard = await buildDashboard(f.db, scope.masterFn, scope.companyFn, {
      finance: true, inventory: false, sales: false,
    }, new Date('2026-08-25T12:00:00Z'));
    expect(dashboard.metrics).toMatchObject({ arOpen: 88, arOverdue: 88, openInvoices: 1 });
  });

  it('leaves overpayment on account, allocates it later, and computes the statement balance', async () => {
    const f = await fixture();
    const receipt = await f.create({ amount: '130.00', allocations: [{ invoiceId: f.first.invoiceId, amount: '109.00' }] });
    const statement = await buildCustomerStatement(f.db, { ...request, customerId: f.buyer.id }, asOf);
    expect(statement.data).toMatchObject({ invoices: '109.00', credits: '21.00', balance: '88.00',
      items: expect.arrayContaining([
        { id: receipt.id, type: 'receipt', number: receipt.docNo, date: day, dueDate: null, original: '130.00', outstanding: '-21.00' },
        { id: f.second.invoiceId, type: 'invoice', number: f.second.invDocNo, date: day, dueDate: '2026-07-25',
          original: '109.00', outstanding: '109.00' },
      ]),
    });
    const updated = await f.db.transaction(tx => allocateCustomerReceiptWithin(tx, scope, receipt.id, {
      version: receipt.version, settlementDate: day, allocations: [{ invoiceId: f.second.invoiceId, amount: '21.00' }],
    }));
    expect(updated).toMatchObject({ allocatedAmount: '130.00', unappliedAmount: '0.00', version: 2 });
    expect(await f.readInvoice(f.second.invoiceId)).toMatchObject({ status: 'partially_paid', appliedAmount: '21.00' });
    expect((await buildCustomerStatement(f.db, { ...request, customerId: f.buyer.id }, asOf)).data.balance).toBe('88.00');
  });

  it('reverses the original cash and AR while restoring invoice balances and retaining allocations', async () => {
    const f = await fixture();
    const first = { invoiceId: f.first.invoiceId };
    const second = { invoiceId: f.second.invoiceId };
    await f.create({ docNo: 'RC-KEEP', amount: '20.00', allocations: [{ ...first, amount: '20.00' }] });
    const receipt = await f.create({ amount: '140.00', allocations: [
      { ...first, amount: '89.00' }, { ...second, amount: '40.00' },
    ] });
    const reverse = () => f.db.transaction(tx => reverseCustomerReceiptWithin(tx, scope, receipt.id, {
      version: receipt.version, reversalDate: day, reason: 'Duplicate deposit',
    }));
    const reversed = await reverse();
    expect(reversed).toMatchObject({ status: 'reversed', reversalReason: 'Duplicate deposit' });
    expect(await f.readInvoice(f.first.invoiceId)).toMatchObject({ status: 'partially_paid', appliedAmount: '20.00' });
    expect(await f.readInvoice(f.second.invoiceId)).toMatchObject({ status: 'unpaid', appliedAmount: '0.00' });
    expect(await f.db.select().from(receivableSettlement)
      .where(eq(receivableSettlement.receiptId, receipt.id))).toHaveLength(2);
    expect(await f.journal(reversed.reversalJournalRef)).toEqual([
      { code: '1000', debit: '0.00', credit: '140.00' }, { code: '1100', debit: '140.00', credit: '0.00' },
    ]);
    await expect(reverse()).rejects.toThrow(/reversed/);
  });

  it('rejects over-allocation, mixed customers, tenants and locked periods without posting', async () => {
    const f = await fixture();
    const other = await f.book('SO-OTHER-AR', f.outsider);
    const [foreignOrder] = await f.db.insert(salesOrder).values({
      ...my, customerId: f.myBuyer.id, docNo: 'SO-MY-AR', orderDate: day, currency: 'MYR',
    }).returning();
    const [foreign] = await f.db.insert(invoice).values({
      ...my, customerId: f.myBuyer.id, orderId: foreignOrder.id, docNo: 'INV-MY-AR', invoiceDate: day,
      currency: 'MYR', netAmount: '10.00', taxAmount: '0.00', totalAmount: '10.00',
    }).returning({ invoiceId: invoice.id });
    await expect(f.create({ amount: '10.00', allocations: [{ invoiceId: f.first.invoiceId, amount: '10.01' }] }))
      .rejects.toThrow(/available credit/);
    await expect(f.create({ amount: '110.00', allocations: [{ invoiceId: f.first.invoiceId, amount: '110.00' }] }))
      .rejects.toThrow(/invoice balance/);
    for (const value of [other, foreign]) {
      await expect(f.create({ amount: '10.00', allocations: [
        { invoiceId: f.first.invoiceId, amount: '2.00' }, { invoiceId: value.invoiceId, amount: '8.00' },
      ] })).rejects.toThrow(/unavailable/);
    }
    await expect(f.create({ amount: '10.00' }, my, f.buyer.id)).rejects.toThrow(/Customer is unavailable/);
    await expect(buildCustomerStatement(f.db, { ...request, customerId: f.myBuyer.id }, asOf))
      .rejects.toMatchObject({ code: 'customer_not_found' });
    await f.db.update(accountingPeriod).set({ status: 'locked' }).where(and(
      eq(accountingPeriod.companyFn, scope.companyFn), eq(accountingPeriod.periodNo, 6),
    ));
    await expect(f.create({ amount: '10.00' })).rejects.toThrow(/locked/);
    expect(await f.db.select().from(customerReceipt)).toHaveLength(0);
    expect(await f.db.select().from(receivableSettlement)).toHaveLength(0);
    expect(await f.readInvoice(f.first.invoiceId)).toMatchObject({ status: 'unpaid', appliedAmount: '0.00' });
  });

  it('rolls back the receipt and allocations when a posting account is missing', async () => {
    const f = await fixture();
    await f.db.update(account).set({ code: '9999' }).where(and(
      eq(account.companyFn, scope.companyFn), eq(account.code, '1000'),
    ));
    await expect(f.create({ amount: '20.00', allocations: [{ invoiceId: f.first.invoiceId, amount: '20.00' }] }))
      .rejects.toThrow(/posting accounts/);
    expect(await f.db.select().from(customerReceipt)).toHaveLength(0);
    expect(await f.db.select().from(receivableSettlement)).toHaveLength(0);
    expect(await f.readInvoice(f.first.invoiceId)).toMatchObject({ status: 'unpaid', appliedAmount: '0.00' });
    expect(await f.db.select().from(glEntry).where(sql`${glEntry.journalRef} like 'AR-RC-%'`)).toHaveLength(0);
  });

  it('issues an invoice-only credit, applies part against AR, and refunds the remainder exactly once', async () => {
    const f = await fixture();
    const moves = await f.db.select().from(stockMovement);
    const note = await f.credit('1');
    expect(note).toMatchObject({ invoiceId: f.first.invoiceId, returnId: null, totalAmount: '54.50' });
    expect(await f.db.select().from(stockMovement)).toEqual(moves);
    expect(await f.journal(note.docNo)).toEqual([
      { code: '1100', debit: '0.00', credit: '54.50' },
      { code: '2200', debit: '4.50', credit: '0.00' },
      { code: '4000', debit: '50.00', credit: '0.00' },
    ]);
    const payload = { version: note.version, settlementDate: day,
      allocations: [{ invoiceId: f.second.invoiceId, amount: '20.00' }] };
    await expect(f.db.transaction(tx => applySalesCreditWithin(tx, my, note.id, payload))).rejects.toThrow(/unavailable/);
    const applied = await f.db.transaction(tx => applySalesCreditWithin(tx, scope, note.id, payload));
    expect(await f.readInvoice(f.second.invoiceId)).toMatchObject({ status: 'partially_paid', appliedAmount: '20.00' });
    const refund = (amount: string, version: number) => f.db.transaction(tx => refundSalesCreditWithin(tx, scope, note.id, {
      version, settlementDate: day, amount, method: 'cash', reference: 'Refund evidence',
    }));
    await expect(refund('34.51', applied.version)).rejects.toThrow(/available credit/);
    const refunded = await refund('34.50', applied.version);
    expect(refunded.settledAmount).toBe('54.50');
    expect(await f.journal(refunded.journalRef)).toEqual([
      { code: '1000', debit: '0.00', credit: '34.50' }, { code: '1100', debit: '34.50', credit: '0.00' },
    ]);
    await expect(refund('0.01', refunded.version)).rejects.toThrow(/available credit/);
    await expect(f.credit('1.0001', 'CN-EXCESS')).rejects.toThrow(/remaining invoice line quantity/);
    expect(await f.db.select().from(salesCreditNote).where(eq(salesCreditNote.invoiceId, f.first.invoiceId))).toHaveLength(1);
  });

  it('uses open balance in the company credit-limit policy and warns or blocks before posting', async () => {
    const f = await fixture();
    await f.create({ amount: '40.00', allocations: [{ invoiceId: f.first.invoiceId, amount: '40.00' }] });
    await createCreditProfile(f.db, scope, { customerId: f.buyer.id, currency: 'SGD', creditLimit: '260.00' });
    await expect(f.book('SO-BLOCKED')).rejects.toThrow('287.00 > 260.00');
    expect(await f.db.select().from(salesOrder).where(eq(salesOrder.docNo, 'SO-BLOCKED'))).toHaveLength(0);
    await f.db.update(company).set({ salesCreditLimitMode: 'warn' }).where(and(
      eq(company.masterFn, scope.masterFn), eq(company.companyFn, scope.companyFn),
    ));
    const booked = await f.book('SO-WARNED');
    expect(booked.creditWarning).toEqual({ currency: 'SGD', exposure: '287.00', limit: '260.00' });
    expect(await f.journal(booked.invDocNo)).toHaveLength(3);
  });
});
