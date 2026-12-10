import { and, eq, sql } from 'drizzle-orm';
import Decimal from 'decimal.js';
import { z } from 'zod';
import type { DB } from '../../data/db';
import type { Scope } from '../../data/repo';
import { invoice, salesCreditNote, salesCreditNoteLine, salesDeliveryLine,
  salesOrderLine, salesReturnLine } from '../../data/schema';
import { assertReceivableDateWithin, parseReceivableInput, postReceivableJournalWithin,
  ReceivableError, receivableTenant } from '../finance/receivables';

const positiveId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const inputSchema = z.object({
  docNo: z.string().trim().min(1).max(200),
  reason: z.string().trim().min(1).max(200),
  invoiceId: positiveId,
  noteDate: z.iso.date(),
  lines: z.array(z.object({
    orderLineId: positiveId,
    qty: z.union([z.number().finite(), z.string().regex(/^\d{1,14}(\.\d{1,4})?$/)])
      .transform(value => new Decimal(value))
      .refine(value => value.gt(0) && value.decimalPlaces() <= 4),
  })).min(1).max(100)
    .refine(lines => new Set(lines.map(line => line.orderLineId)).size === lines.length),
});

type Invoice = typeof invoice.$inferSelect;
type OrderLine = typeof salesOrderLine.$inferSelect;

export async function lockInvoiceForCreditWithin(exec: DB, scope: Scope, id: number, noteDate: string) {
  const { currency } = await assertReceivableDateWithin(exec, scope, noteDate);
  const [original] = await exec.select().from(invoice).where(and(
    receivableTenant(invoice, scope), eq(invoice.id, id),
  )).for('update');
  if (!original || original.status === 'cancelled' || original.currency !== currency || original.invoiceDate > noteDate) {
    throw new ReceivableError('Original invoice is unavailable in this company, date or currency.');
  }
  return original;
}

export async function priceCreditLineWithin(
  exec: DB, scope: Scope, invoiceId: number, line: OrderLine, qty: Decimal,
) {
  const [prior] = await exec.select({
    qty: sql<string>`coalesce(sum(${salesCreditNoteLine.qty}), 0)`,
    net: sql<string>`coalesce(sum(${salesCreditNoteLine.netAmount}), 0)`,
    tax: sql<string>`coalesce(sum(${salesCreditNoteLine.taxAmount}), 0)`,
  }).from(salesCreditNoteLine).innerJoin(salesCreditNote, and(
    receivableTenant(salesCreditNote, scope), eq(salesCreditNote.id, salesCreditNoteLine.creditNoteId),
  )).leftJoin(salesReturnLine, and(
    receivableTenant(salesReturnLine, scope), eq(salesReturnLine.id, salesCreditNoteLine.returnLineId),
  )).leftJoin(salesDeliveryLine, and(
    receivableTenant(salesDeliveryLine, scope), eq(salesDeliveryLine.id, salesReturnLine.deliveryLineId),
  )).where(and(
    receivableTenant(salesCreditNoteLine, scope), eq(salesCreditNote.invoiceId, invoiceId),
    eq(salesCreditNote.status, 'posted'),
    sql`coalesce(${salesCreditNoteLine.orderLineId}, ${salesDeliveryLine.orderLineId}) = ${line.id}`,
  ));
  const cumulative = qty.plus(prior.qty);
  if (cumulative.gt(line.qty)) throw new ReceivableError('Credit quantity exceeds the remaining invoice line quantity.');
  const proportion = cumulative.div(line.qty);
  // Round the cumulative value, then deduct the already posted cents.
  const net = Decimal.max(0, new Decimal(line.netAmount).mul(proportion).toDecimalPlaces(2).minus(prior.net));
  const tax = Decimal.max(0, new Decimal(line.taxAmount).mul(proportion).toDecimalPlaces(2).minus(prior.tax));
  return { netAmount: net.toFixed(2), taxAmount: tax.toFixed(2) };
}

export async function postSalesCreditWithin(exec: DB, scope: Scope, original: Invoice,
  input: { docNo: string; noteDate: string; reason?: string; returnId?: number },
  lines: Omit<typeof salesCreditNoteLine.$inferInsert, 'masterFn' | 'companyFn' | 'creditNoteId' | 'lineNo'>[],
) {
  const net = lines.reduce((sum, line) => sum.plus(line.netAmount), new Decimal(0));
  const tax = lines.reduce((sum, line) => sum.plus(line.taxAmount), new Decimal(0));
  const total = net.plus(tax);
  const [prior] = await exec.select({
    net: sql<string>`coalesce(sum(${salesCreditNote.netAmount}), 0)`,
    tax: sql<string>`coalesce(sum(${salesCreditNote.taxAmount}), 0)`,
  }).from(salesCreditNote).where(and(
    receivableTenant(salesCreditNote, scope), eq(salesCreditNote.invoiceId, original.id),
    eq(salesCreditNote.status, 'posted'),
  ));
  if (net.plus(prior.net).gt(original.netAmount) || tax.plus(prior.tax).gt(original.taxAmount)) {
    throw new ReceivableError('Credit exceeds the original invoice amount.');
  }
  const [note] = await exec.insert(salesCreditNote).values({
    ...scope, ...input, invoiceId: original.id, currency: original.currency,
    netAmount: net.toFixed(2), taxAmount: tax.toFixed(2), totalAmount: total.toFixed(2),
  }).returning();
  await exec.insert(salesCreditNoteLine).values(lines.map((line, index) => ({
    ...scope, ...line, lineNo: index + 1, creditNoteId: note.id,
  })));
  await postReceivableJournalWithin(exec, scope, note.docNo, note.noteDate, [
    { code: '4000', debit: net, memo: 'Sales credit' },
    { code: '2200', debit: tax, memo: 'Output tax reversal' },
    { code: '1100', credit: total, memo: 'AR credit' },
  ]);
  return note;
}

export async function createInvoiceCreditWithin(exec: DB, scope: Scope, payload: unknown) {
  const input = parseReceivableInput(inputSchema, payload, 'Enter a reason, date and one or more valid invoice line quantities.');
  const source = await lockInvoiceForCreditWithin(exec, scope, input.invoiceId, input.noteDate);
  const lines = await exec.select().from(salesOrderLine).where(and(
    receivableTenant(salesOrderLine, scope), eq(salesOrderLine.orderId, source.orderId),
  )).orderBy(salesOrderLine.lineNo);
  const lineById = new Map(lines.map(line => [line.id, line]));
  const creditLines = [];
  for (const requested of input.lines) {
    const line = lineById.get(requested.orderLineId);
    if (!line) throw new ReceivableError('Credit line does not belong to the original invoice.');
    creditLines.push({
      orderLineId: line.id, productId: line.productId, description: line.description, qty: requested.qty.toFixed(4),
      ...await priceCreditLineWithin(exec, scope, source.id, line, requested.qty),
    });
  }
  return postSalesCreditWithin(exec, scope, source, {
    docNo: input.docNo, reason: input.reason, noteDate: input.noteDate,
  }, creditLines);
}
