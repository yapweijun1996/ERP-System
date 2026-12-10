import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import Decimal from 'decimal.js';
import { z } from 'zod';
import type { DB } from '../../data/db';
import type { Scope } from '../../data/repo';
import { account, company, customer, customerReceipt, glEntry, invoice,
  receivableSettlement, salesCreditNote } from '../../data/schema';
import { assertOpenAccountingPeriod } from './postingPeriod';

export class ReceivableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReceivableError';
  }
}

const positiveId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const text = z.string().trim().min(1).max(200);
const date = z.iso.date();
const money = z.union([z.string().regex(/^\d{1,16}(\.\d{1,2})?$/), z.number().finite()])
  .transform(value => new Decimal(value))
  .refine(value => value.gt(0) && value.lt('10000000000000000') && value.decimalPlaces() <= 2);
const method = z.enum(['bank', 'cash']);
const allocations = z.array(z.object({ invoiceId: positiveId, amount: money })).max(100)
  .refine(rows => new Set(rows.map(row => row.invoiceId)).size === rows.length);
const receiptInput = z.object({
  customerId: positiveId, docNo: text, receivedDate: date, method, reference: text,
  amount: money, allocations: allocations.default([]),
});
const allocationInput = z.object({
  version: positiveId, settlementDate: date, allocations: allocations.refine(rows => rows.length > 0),
});
const reversalInput = z.object({ version: positiveId, reversalDate: date, reason: text });
const refundInput = z.object({ version: positiveId, settlementDate: date, amount: money, method, reference: text });

export function parseReceivableInput<T>(schema: z.ZodType<T>, input: unknown, message: string): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new ReceivableError(message);
  return result.data;
}

export function receivableTenant(table: { masterFn: AnyPgColumn; companyFn: AnyPgColumn }, scope: Scope) {
  return and(eq(table.masterFn, scope.masterFn), eq(table.companyFn, scope.companyFn));
}

export const outstandingInvoiceAmount = sql<string>`${invoice.totalAmount} - ${invoice.appliedAmount}`;
export const openInvoiceBalance = and(
  inArray(invoice.status, ['unpaid', 'partially_paid']), sql`${outstandingInvoiceAmount} > 0`,
);

export async function receivableCompanyWithin(exec: DB, scope: Scope) {
  const [record] = await exec.select({ currency: company.currency, timeZone: company.timeZone }).from(company).where(and(
    eq(company.masterFn, scope.masterFn), eq(company.companyFn, scope.companyFn),
  ));
  if (!record) throw new ReceivableError('Active company is unavailable.');
  return record;
}

export async function assertReceivableDateWithin(exec: DB, scope: Scope, day: string) {
  const config = await receivableCompanyWithin(exec, scope);
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: config.timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  if (day > today) throw new ReceivableError('Posting date cannot be in the future.');
  await assertOpenAccountingPeriod(exec, scope, day, message => new ReceivableError(message));
  return config;
}

type JournalLeg = { code: string; debit?: Decimal; credit?: Decimal; memo: string };
export async function postReceivableJournalWithin(
  exec: DB, scope: Scope, journalRef: string, postedDate: string, legs: JournalLeg[],
) {
  const balance = legs.reduce((total, leg) => total.plus(leg.debit ?? 0).minus(leg.credit ?? 0), new Decimal(0));
  if (!balance.isZero()) throw new ReceivableError('Receivable journal must balance.');
  const codes = [...new Set(legs.map(leg => leg.code))];
  const accounts = await exec.select({ id: account.id, code: account.code }).from(account).where(and(
    receivableTenant(account, scope), inArray(account.code, codes),
  ));
  if (accounts.length !== codes.length) {
    throw new ReceivableError('Required receivable posting accounts are unavailable.');
  }
  const byCode = new Map(accounts.map(row => [row.code, row.id]));
  await exec.insert(glEntry).values(legs.map(leg => ({
    ...scope,
    journalRef,
    postedAt: new Date(`${postedDate}T00:00:00Z`),
    accountId: byCode.get(leg.code)!,
    debit: leg.debit?.toFixed(2) ?? '0.00',
    credit: leg.credit?.toFixed(2) ?? '0.00',
    memo: leg.memo,
  })));
}

function postCashWithin(exec: DB, scope: Scope, ref: string, day: string, amount: Decimal, incoming: boolean, memo: string) {
  return postReceivableJournalWithin(exec, scope, ref, day, [
    { code: '1000', [incoming ? 'debit' : 'credit']: amount, memo },
    { code: '1100', [incoming ? 'credit' : 'debit']: amount, memo },
  ]);
}

type ReceivableSource = { receiptId: number; creditNoteId?: never } | { creditNoteId: number; receiptId?: never };
type Application = z.output<typeof allocations>[number];
type Invoice = typeof invoice.$inferSelect;

async function updateInvoiceBalance(exec: DB, scope: Scope, row: Invoice, applied: Decimal) {
  const total = new Decimal(row.totalAmount);
  if (applied.lt(0) || applied.gt(total)) throw new ReceivableError('Invoice balance has changed.');
  await exec.update(invoice).set({
    appliedAmount: applied.toFixed(2),
    status: applied.eq(total) ? 'paid' : applied.gt(0) ? 'partially_paid' : 'unpaid',
    version: row.version + 1, updatedAt: sql`now()`,
  }).where(and(receivableTenant(invoice, scope), eq(invoice.id, row.id)));
}

async function applyWithin(exec: DB, scope: Scope, input: {
  source: ReceivableSource;
  customerId: number;
  currency: string;
  settlementDate: string;
  available: Decimal;
  rows: Application[];
}) {
  const total = input.rows.reduce((sum, row) => sum.plus(row.amount), new Decimal(0));
  if (total.gt(input.available)) throw new ReceivableError('Allocations exceed the available credit.');
  if (input.rows.length === 0) return total;

  const byId = new Map(input.rows.map(row => [row.invoiceId, row.amount]));
  const invoices = await exec.select().from(invoice).where(and(
    receivableTenant(invoice, scope), eq(invoice.customerId, input.customerId),
    eq(invoice.currency, input.currency), inArray(invoice.id, [...byId.keys()]),
  )).orderBy(asc(invoice.id)).for('update');
  if (invoices.length !== byId.size) throw new ReceivableError('An invoice is unavailable for this customer and currency.');
  for (const row of invoices) {
    const applied = byId.get(row.id)!;
    if (row.status !== 'unpaid' && row.status !== 'partially_paid') {
      throw new ReceivableError('Only open invoices can receive an allocation.');
    }
    if (row.invoiceDate > input.settlementDate) throw new ReceivableError('Allocation date precedes the invoice.');
    const updated = new Decimal(row.appliedAmount).plus(applied);
    if (updated.gt(row.totalAmount)) throw new ReceivableError('Allocation exceeds the invoice balance.');
    await updateInvoiceBalance(exec, scope, row, updated);
  }
  await exec.insert(receivableSettlement).values(input.rows.map(row => ({
    ...scope, ...input.source, invoiceId: row.invoiceId,
    settlementDate: input.settlementDate, amount: row.amount.toFixed(2),
  })));
  return total;
}

export async function createCustomerReceiptWithin(exec: DB, scope: Scope, payload: unknown) {
  const input = parseReceivableInput(receiptInput, payload, 'Enter a customer, date, reference and positive amount with up to two decimal places.');
  const { currency } = await assertReceivableDateWithin(exec, scope, input.receivedDate);
  const [buyer] = await exec.select({ id: customer.id }).from(customer).where(and(
    receivableTenant(customer, scope), eq(customer.id, input.customerId),
  ));
  if (!buyer) throw new ReceivableError('Customer is unavailable in this company.');
  const [receipt] = await exec.insert(customerReceipt).values({
    ...scope, customerId: buyer.id, docNo: input.docNo, receivedDate: input.receivedDate,
    currency, method: input.method, reference: input.reference, amount: input.amount.toFixed(2),
  }).returning();

  const allocated = await applyWithin(exec, scope, {
    source: { receiptId: receipt.id }, customerId: buyer.id, currency,
    settlementDate: receipt.receivedDate, available: input.amount, rows: input.allocations,
  });
  if (!allocated.isZero()) await exec.update(customerReceipt).set({
    allocatedAmount: allocated.toFixed(2),
  }).where(and(receivableTenant(customerReceipt, scope), eq(customerReceipt.id, receipt.id)));
  const journalRef = `AR-RC-${receipt.id}`;
  await postCashWithin(exec, scope, journalRef, receipt.receivedDate, input.amount, true, receipt.docNo);
  return { ...receipt, journalRef, allocatedAmount: allocated.toFixed(2), unappliedAmount: input.amount.minus(allocated).toFixed(2) };
}

async function lockReceipt(exec: DB, scope: Scope, receiptId: number, version: number) {
  const [receipt] = await exec.select().from(customerReceipt).where(and(
    receivableTenant(customerReceipt, scope), eq(customerReceipt.id, receiptId),
  )).for('update');
  if (!receipt || receipt.status !== 'posted' || receipt.version !== version) {
    throw new ReceivableError('Receipt is unavailable, reversed, or has changed.');
  }
  return receipt;
}

export async function allocateCustomerReceiptWithin(exec: DB, scope: Scope, id: number, payload: unknown) {
  const input = parseReceivableInput(allocationInput, payload, 'Enter a date and allocation amounts for open invoices.');
  await assertReceivableDateWithin(exec, scope, input.settlementDate);
  const receipt = await lockReceipt(exec, scope, id, input.version);
  if (input.settlementDate < receipt.receivedDate) throw new ReceivableError('Allocation date precedes the receipt.');
  const previous = new Decimal(receipt.allocatedAmount);
  const available = new Decimal(receipt.amount).minus(previous);
  const applied = await applyWithin(exec, scope, {
    source: { receiptId: id }, customerId: receipt.customerId, currency: receipt.currency,
    settlementDate: input.settlementDate, available, rows: input.allocations,
  });
  const [updated] = await exec.update(customerReceipt).set({
    allocatedAmount: previous.plus(applied).toFixed(2), version: receipt.version + 1, updatedAt: sql`now()`,
  }).where(and(receivableTenant(customerReceipt, scope), eq(customerReceipt.id, id))).returning();
  return { ...updated, unappliedAmount: available.minus(applied).toFixed(2) };
}

export async function reverseCustomerReceiptWithin(exec: DB, scope: Scope, id: number, payload: unknown) {
  const input = parseReceivableInput(reversalInput, payload, 'Enter a reversal date and reason.');
  await assertReceivableDateWithin(exec, scope, input.reversalDate);
  const receipt = await lockReceipt(exec, scope, id, input.version);
  if (input.reversalDate < receipt.receivedDate) throw new ReceivableError('Reversal date precedes the receipt.');
  const rows = await exec.select().from(receivableSettlement).where(and(
    receivableTenant(receivableSettlement, scope), eq(receivableSettlement.receiptId, id),
  ));
  const amounts = new Map<number, Decimal>();
  for (const row of rows) {
    if (!row.invoiceId || row.settlementDate > input.reversalDate) {
      throw new ReceivableError('Reversal date precedes an allocation.');
    }
    amounts.set(row.invoiceId, (amounts.get(row.invoiceId) ?? new Decimal(0)).plus(row.amount));
  }
  if (amounts.size > 0) {
    const invoices = await exec.select().from(invoice).where(and(
      receivableTenant(invoice, scope), eq(invoice.customerId, receipt.customerId),
      eq(invoice.currency, receipt.currency), inArray(invoice.id, [...amounts.keys()]),
    )).orderBy(asc(invoice.id)).for('update');
    if (invoices.length !== amounts.size || invoices.some(row => row.status === 'cancelled')) {
      throw new ReceivableError('An allocated invoice is unavailable.');
    }
    for (const row of invoices) {
      await updateInvoiceBalance(exec, scope, row, new Decimal(row.appliedAmount).minus(amounts.get(row.id)!));
    }
  }
  const reversalJournalRef = `AR-RV-${receipt.id}`;
  await postCashWithin(exec, scope, reversalJournalRef, input.reversalDate, new Decimal(receipt.amount), false, input.reason);
  const [updated] = await exec.update(customerReceipt).set({
    status: 'reversed', reversedDate: input.reversalDate, reversalReason: input.reason,
    version: receipt.version + 1, updatedAt: sql`now()`,
  }).where(and(receivableTenant(customerReceipt, scope), eq(customerReceipt.id, receipt.id))).returning();
  return { ...updated, reversalJournalRef };
}

async function lockCredit(exec: DB, scope: Scope, id: number, version: number, day: string) {
  const { currency } = await assertReceivableDateWithin(exec, scope, day);
  const [note] = await exec.select().from(salesCreditNote).where(and(
    receivableTenant(salesCreditNote, scope), eq(salesCreditNote.id, id),
  )).for('update');
  if (!note || note.status !== 'posted' || note.version !== version || note.noteDate > day || note.currency !== currency) {
    throw new ReceivableError('Credit note is unavailable in this company, date or currency, or has changed.');
  }
  const [source] = await exec.select({ customerId: invoice.customerId }).from(invoice).where(and(
    receivableTenant(invoice, scope), eq(invoice.id, note.invoiceId),
  ));
  if (!source) throw new ReceivableError('Original invoice is unavailable.');
  return {
    note, customerId: source.customerId, available: new Decimal(note.totalAmount).minus(note.settledAmount),
  };
}

async function settleCredit(exec: DB, scope: Scope, note: typeof salesCreditNote.$inferSelect, amount: Decimal) {
  const [updated] = await exec.update(salesCreditNote).set({
    settledAmount: new Decimal(note.settledAmount).plus(amount).toFixed(2),
    version: note.version + 1, updatedAt: sql`now()`,
  }).where(and(receivableTenant(salesCreditNote, scope), eq(salesCreditNote.id, note.id))).returning();
  return updated;
}

export async function applySalesCreditWithin(exec: DB, scope: Scope, id: number, payload: unknown) {
  const input = parseReceivableInput(allocationInput, payload, 'Enter a date and allocation amounts for open invoices.');
  const { note, customerId, available } = await lockCredit(exec, scope, id, input.version, input.settlementDate);
  const applied = await applyWithin(exec, scope, {
    source: { creditNoteId: id }, customerId, currency: note.currency,
    settlementDate: input.settlementDate, available, rows: input.allocations,
  });
  return settleCredit(exec, scope, note, applied);
}

export async function refundSalesCreditWithin(exec: DB, scope: Scope, id: number, payload: unknown) {
  const input = parseReceivableInput(refundInput, payload, 'Enter a refund method, date, reference and positive amount.');
  const { note, available } = await lockCredit(exec, scope, id, input.version, input.settlementDate);
  if (input.amount.gt(available)) throw new ReceivableError('Refund exceeds the available credit.');
  const [refund] = await exec.insert(receivableSettlement).values({
    ...scope, creditNoteId: id, amount: input.amount.toFixed(2), settlementDate: input.settlementDate,
    refundMethod: input.method, refundReference: input.reference,
  }).returning({ id: receivableSettlement.id });
  const journalRef = `AR-RF-${refund.id}`;
  await postCashWithin(exec, scope, journalRef, input.settlementDate, input.amount, false, input.reference);
  return { ...await settleCredit(exec, scope, note, input.amount), journalRef };
}
