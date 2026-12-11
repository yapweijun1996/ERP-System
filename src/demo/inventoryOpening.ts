import { and, eq, exists, gt, gte, isNull, notExists, or } from 'drizzle-orm';
import Decimal from 'decimal.js';
import type { DB } from '../data/db';
import {
  company, product, stockLevel, stockMovement, stockValuationLayer, systemState, warehouse,
} from '../data/schema';
import type { Scope } from '../data/repo';
import { completeStockTransferWithin, createStockTransferWithin } from '../modules/inventory/transfer';
import { listStockValuationSummaryWithin, valuationAccountWithin } from '../modules/inventory/valuation';
import { hasDemoOpeningBalanceWithin, postDemoOpeningBalanceWithin } from './openingBalance';

const OPENING_JOURNAL = 'DEMO-INVENTORY-OPENING';
const OPENING_STATE_KEY = 'demo_inventory_opening_valuation_v1';

export async function seedShowcaseTransfersWithin(exec: DB) {
  for (const prefix of ['SG', 'MY']) {
    await seedShowcaseTransfer(exec, { masterFn: 'M1', companyFn: `C-${prefix}` }, prefix);
  }
}

/** Called during local Demo bootstrap, after the retained schema and all sample data are ready. */
export async function reconcileDemoInventoryOpeningWithin(exec: DB) {
  // Claim and journals commit together. Even a zero opening is settled once.
  const claimed = await exec.insert(systemState).values({ key: OPENING_STATE_KEY, value: true })
    .onConflictDoNothing().returning({ key: systemState.key });
  if (!claimed.length) return;

  // Bootstrap predates sign-in. Derive each affected company from the local
  // database, and pass those scopes to the shared valuation read and all writes.
  const unvaluedOnHand = exec.select({ id: stockLevel.id }).from(stockLevel).innerJoin(product, and(
    eq(product.id, stockLevel.productId),
    eq(product.masterFn, stockLevel.masterFn), eq(product.companyFn, stockLevel.companyFn),
  )).where(and(
    eq(stockLevel.masterFn, company.masterFn), eq(stockLevel.companyFn, company.companyFn),
    gt(stockLevel.qty, '0'), isNull(product.inventoryValue),
  ));
  const unvaluedMovements = exec.select({ id: stockMovement.id }).from(stockMovement).where(and(
    eq(stockMovement.masterFn, company.masterFn), eq(stockMovement.companyFn, company.companyFn),
    notExists(exec.select({ id: stockValuationLayer.id }).from(stockValuationLayer).where(and(
      eq(stockValuationLayer.masterFn, stockMovement.masterFn), eq(stockValuationLayer.companyFn, stockMovement.companyFn),
      eq(stockValuationLayer.movementId, stockMovement.id),
    ))),
  ));
  const legacyOpeningLayer = exec.select({ id: stockValuationLayer.id }).from(stockValuationLayer).where(and(
    eq(stockValuationLayer.masterFn, company.masterFn), eq(stockValuationLayer.companyFn, company.companyFn),
    isNull(stockValuationLayer.movementId), gt(stockValuationLayer.qty, '0'),
  ));
  const companies = await exec.select({ masterFn: company.masterFn, companyFn: company.companyFn })
    .from(company).where(or(exists(unvaluedOnHand), exists(unvaluedMovements), exists(legacyOpeningLayer)));
  for (const scope of companies) await postDemoInventoryOpeningWithin(exec, scope);
}

async function postDemoInventoryOpeningWithin(exec: DB, scope: Scope) {
  if (await hasDemoOpeningBalanceWithin(exec, scope, OPENING_JOURNAL)) return;

  const { data: [summary] } = await listStockValuationSummaryWithin(exec, scope, { cursor: 0 });
  if (!summary) return;
  const difference = new Decimal(summary.difference);
  if (difference.isZero()) return;

  const inventory = await valuationAccountWithin(exec, scope, '1400');
  await postDemoOpeningBalanceWithin(exec, scope, inventory, difference, {
    journalRef: OPENING_JOURNAL, memo: 'Demo inventory opening balance',
  });
}

async function seedShowcaseTransfer(exec: DB, scope: Scope, prefix: string) {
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
