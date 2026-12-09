import { and, eq } from 'drizzle-orm';
import Decimal from 'decimal.js';
import type { DB } from '../data/db';
import { account, glEntry } from '../data/schema';
import { listStockValuationSummaryWithin, valuationAccountWithin } from '../modules/inventory/valuation';

// The shipped sample contains pre-existing physical stock and historical GL.
// Establish a matching opening journal once, during a fresh sample bootstrap.
export async function seedShowcaseInventoryOpening(exec: DB) {
  for (const companyFn of ['C-SG', 'C-MY']) {
    const scope = { masterFn: 'M1', companyFn };
    const { data: [summary] } = await listStockValuationSummaryWithin(exec, scope, { cursor: 0 });
    if (!summary) continue;
    const difference = new Decimal(summary.difference);
    if (difference.isZero()) continue;
    const [opening] = await exec.select({ id: account.id }).from(account).where(and(
      eq(account.masterFn, scope.masterFn), eq(account.companyFn, scope.companyFn), eq(account.code, '9900'),
    ));
    if (!opening) continue;
    const inventory = await valuationAccountWithin(exec, scope, '1400');
    const debit = Decimal.max(0, difference).toFixed(2);
    const credit = Decimal.max(0, difference.neg()).toFixed(2);
    const journal = { ...scope, journalRef: 'DEMO-INVENTORY-OPENING', memo: 'Demo inventory opening balance' };
    await exec.insert(glEntry).values([
      { ...journal, accountId: inventory, debit, credit },
      { ...journal, accountId: opening.id, debit: credit, credit: debit },
    ]);
  }
}
