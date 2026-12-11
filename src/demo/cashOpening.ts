import { and, asc, eq, exists, inArray } from 'drizzle-orm';
import Decimal from 'decimal.js';
import type { DB } from '../data/db';
import { account, payrollRun } from '../data/schema';
import { hasDemoOpeningBalanceWithin, postDemoOpeningBalanceWithin } from './openingBalance';

export const DEMO_PAYROLL_JOURNAL = 'PAY-2026-0001';
const DEMO_COMPANIES = ['C-SG', 'C-MY'];
const OPENING_JOURNAL = 'DEMO-CASH-OPENING';
const OPENING_CAPITAL = new Decimal('50000.00');
const OPENING_DATE = new Date('2026-01-01T00:00:00Z');

/** Fund the sample payroll companies on initial seed and retained Demo startup. */
export async function seedDemoCashOpeningWithin(exec: DB) {
  // The seeded scopes and posted fixture identify the original sample
  // companies before sign-in, even if a user adds another Demo company.
  const samplePayroll = exec.select({ id: payrollRun.id }).from(payrollRun).where(and(
    eq(payrollRun.masterFn, account.masterFn), eq(payrollRun.companyFn, account.companyFn),
    eq(payrollRun.docNo, DEMO_PAYROLL_JOURNAL), eq(payrollRun.status, 'posted'),
    eq(payrollRun.periodStart, '2026-06-01'), eq(payrollRun.periodEnd, '2026-06-30'),
  ));
  const cashAccounts = await exec.select({
    masterFn: account.masterFn, companyFn: account.companyFn, id: account.id,
  }).from(account).where(and(
    eq(account.masterFn, 'M1'), inArray(account.companyFn, DEMO_COMPANIES),
    eq(account.code, '1000'), eq(account.type, 'asset'), exists(samplePayroll),
  )).orderBy(asc(account.companyFn)).for('update');

  for (const { masterFn, companyFn, id } of cashAccounts) {
    const scope = { masterFn, companyFn };
    // The immutable opening journal is the completion marker. The account lock
    // serializes the check and append during the retained bootstrap transaction.
    if (await hasDemoOpeningBalanceWithin(exec, scope, OPENING_JOURNAL)) continue;
    await postDemoOpeningBalanceWithin(exec, scope, id, OPENING_CAPITAL, {
      journalRef: OPENING_JOURNAL, postedAt: OPENING_DATE, memo: 'Demo cash and bank opening balance',
    });
  }
}
