import { and, eq } from 'drizzle-orm';
import Decimal from 'decimal.js';
import type { DB } from '../data/db';
import type { Scope } from '../data/repo';
import { account, glEntry } from '../data/schema';

export async function hasDemoOpeningBalanceWithin(exec: DB, scope: Scope, journalRef: string) {
  const [existing] = await exec.select({ id: glEntry.id }).from(glEntry).where(and(
    eq(glEntry.masterFn, scope.masterFn), eq(glEntry.companyFn, scope.companyFn),
    eq(glEntry.journalRef, journalRef),
  )).limit(1);
  return Boolean(existing);
}

/** Post a signed opening asset balance against the Demo opening equity account. */
export async function postDemoOpeningBalanceWithin(
  exec: DB, scope: Scope, assetId: number, amount: Decimal,
  journal: Pick<typeof glEntry.$inferInsert, 'journalRef' | 'memo' | 'postedAt'>,
) {
  const tenant = and(eq(account.masterFn, scope.masterFn), eq(account.companyFn, scope.companyFn));
  const [clearing] = await exec.select({ type: account.type }).from(account).where(and(tenant, eq(account.code, '9900')));
  const code = clearing && clearing.type !== 'equity' ? 'DEMO-OPENING-EQUITY' : '9900';
  await exec.insert(account).values({ ...scope, code, name: 'Demo opening clearing', type: 'equity' })
    .onConflictDoNothing();
  const [equity] = await exec.select({ id: account.id }).from(account)
    .where(and(tenant, eq(account.code, code), eq(account.type, 'equity')));
  if (!equity) throw new Error('An equity account is required for Demo opening balances');
  const debit = Decimal.max(0, amount).toFixed(2);
  const credit = Decimal.max(0, amount.neg()).toFixed(2);
  await exec.insert(glEntry).values([
    { ...scope, ...journal, accountId: assetId, debit, credit },
    { ...scope, ...journal, accountId: equity.id, debit: credit, credit: debit },
  ]);
}
