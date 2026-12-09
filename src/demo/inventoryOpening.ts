import { and, eq, gte } from 'drizzle-orm';
import Decimal from 'decimal.js';
import type { DB } from '../data/db';
import { account, glEntry, product, stockLevel, warehouse } from '../data/schema';
import { completeStockTransferWithin, createStockTransferWithin } from '../modules/inventory/transfer';
import { listStockValuationSummaryWithin, valuationAccountWithin } from '../modules/inventory/valuation';

// The shipped sample contains pre-existing physical stock and historical GL.
// Establish a matching opening journal once, during a fresh sample bootstrap.
export async function seedShowcaseInventoryOpening(exec: DB) {
  for (const prefix of ['SG', 'MY']) {
    const scope = { masterFn: 'M1', companyFn: `C-${prefix}` };
    await seedShowcaseTransfer(exec, scope, prefix);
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

async function seedShowcaseTransfer(exec: DB, scope: { masterFn: string; companyFn: string }, prefix: string) {
  const [source] = await exec.select({ productId: product.id, warehouseId: warehouse.id }).from(stockLevel)
    .innerJoin(warehouse, and(
      eq(warehouse.id, stockLevel.warehouseId), eq(warehouse.masterFn, scope.masterFn),
      eq(warehouse.companyFn, scope.companyFn), eq(warehouse.code, `DEMO-${prefix}-MAIN`),
    )).innerJoin(product, and(
      eq(product.id, stockLevel.productId), eq(product.masterFn, scope.masterFn),
      eq(product.companyFn, scope.companyFn), eq(product.sku, `DEMO-${prefix}-P001`),
    )).where(and(
      eq(stockLevel.masterFn, scope.masterFn), eq(stockLevel.companyFn, scope.companyFn),
      gte(stockLevel.qty, '5'),
    ));
  const [destination] = await exec.select({ id: warehouse.id }).from(warehouse).where(and(
    eq(warehouse.masterFn, scope.masterFn), eq(warehouse.companyFn, scope.companyFn),
    eq(warehouse.code, `DEMO-${prefix}-RESERVE`),
  ));
  if (!source || !destination) return;
  const draft = await createStockTransferWithin(exec, scope, {
    docNo: `DEMO-TRF-${prefix}-001`, transferDate: '2026-07-27',
    fromWarehouseId: source.warehouseId, toWarehouseId: destination.id,
    lines: [{ productId: source.productId, qty: 5 }],
  });
  await completeStockTransferWithin(exec, scope, draft.id);
}
