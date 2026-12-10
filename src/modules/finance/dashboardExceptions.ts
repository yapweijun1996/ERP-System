import { and, eq, sql } from 'drizzle-orm';
import type { DB } from '../../data/db';
import type { Scope } from '../../data/repo';
import { glEntry, invoice } from '../../data/schema';
import { openInvoiceBalance, outstandingInvoiceAmount } from './receivables';

export async function readDashboardFinanceExceptions(
  db: DB,
  scope: Scope,
  asOf: Date,
  timeZone: string,
) {
  const [first] = await db.select({
    journalRef: glEntry.journalRef,
    count: sql<number>`(count(*) over ())::int`,
  }).from(glEntry).where(and(
    eq(glEntry.masterFn, scope.masterFn),
    eq(glEntry.companyFn, scope.companyFn),
  )).groupBy(glEntry.journalRef)
    .having(sql`sum(${glEntry.debit}) <> sum(${glEntry.credit})`)
    .orderBy(glEntry.journalRef)
    .limit(1);
  // Sales invoices use a 30-day due date in the receivables register.
  const [receivables] = await db.select({
    amount: sql<number>`coalesce(sum(${outstandingInvoiceAmount}), 0)::float`,
  }).from(invoice).where(and(
    eq(invoice.masterFn, scope.masterFn),
    eq(invoice.companyFn, scope.companyFn),
    openInvoiceBalance,
    sql`${invoice.invoiceDate} + 30 < (${asOf.toISOString()}::timestamptz at time zone ${timeZone})::date`,
  ));
  return {
    glIssues: first?.count ?? 0,
    firstGlIssue: first?.journalRef ?? null,
    arOverdue: receivables?.amount ?? 0,
  };
}
