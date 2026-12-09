import { asc, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  account, accountingPeriod, company, currency, glEntry, inventoryAdjustment, inventoryAdjustmentLine, master,
  product, stockMovement, stockValuationConsumption, stockValuationLayer, warehouse,
} from '../../data/schema';
import { freshDb, TEST_SCOPE as scope } from '../../test/helpers';
import { createInventoryCountWithin, postInventoryAdjustmentWithin, saveInventoryCountWithin } from './adjustment';
import { updateProductWithin } from './product';
import { getStockQty, receiveStock } from './stock';
import { createWarehouseBinWithin } from './tracking';
import { listStockValuationSummaryWithin, setInventoryCostingWithin, type CostingMethod } from './valuation';

const other = { ...scope, companyFn: 'OTHER' };

async function fixture(method: CostingMethod, initialCosts: [number, number] = [10, 30]) {
  const db = await freshDb();
  await db.insert(master).values({ masterFn: scope.masterFn, name: 'Test group', loginCode: 'TEST' });
  await db.insert(currency).values({ code: 'SGD', name: 'Singapore Dollar', symbol: 'S$' });
  await db.insert(company).values([scope, other].map(tenant => ({
    ...tenant, name: tenant.companyFn, currency: 'SGD', country: 'SG', taxRegime: 'GST',
  })));
  const [location] = await db.insert(warehouse).values({ ...scope, code: 'MAIN', name: 'Main' }).returning();
  const [item] = await db.insert(product).values({
    ...scope, sku: 'ITEM', name: 'Count item', uom: 'unit', category: 'Components', standardCost: '5',
  }).returning();
  await db.insert(accountingPeriod).values({
    ...scope, fiscalYear: 2026, periodNo: 7, label: 'July 2026',
    startDate: '2026-07-01', endDate: '2026-07-31', status: 'open',
  });
  await db.transaction(tx => setInventoryCostingWithin(tx, scope, method));
  const bin = await db.transaction(tx => createWarehouseBinWithin(tx, scope, {
    warehouseId: location.id, code: 'B1', name: 'Bin 1',
  }));
  const receipt = (qty: number, cost: number, ref: string, binId?: number) => receiveStock(db, scope, {
    productId: item.id, warehouseId: location.id, qty, binId,
    valuation: { acquisitionValue: cost, offset: '2115', journalRef: ref },
  });
  await receipt(2, initialCosts[0], 'GR-1');
  await receipt(3, initialCosts[1], 'GR-2', bin.id);
  const start = (binId?: number) => db.transaction(tx => createInventoryCountWithin(tx, scope, {
    docNo: 'COUNT-1', warehouseId: location.id, productId: item.id, adjustmentDate: '2026-07-18', binId,
  }));
  const lines = (id: number) => db.select().from(inventoryAdjustmentLine)
    .where(eq(inventoryAdjustmentLine.adjustmentId, id)).orderBy(asc(inventoryAdjustmentLine.lineNo));
  const save = async (id: number, counts: string[], expectedVersion = 1) => {
    const entries = await lines(id);
    return db.transaction(tx => saveInventoryCountWithin(tx, scope, id, {
      expectedVersion, lines: entries.map((line, index) => ({ id: line.id, countedQty: counts[index] })),
    }));
  };
  const post = (id: number, version: number) => db.transaction(tx => postInventoryAdjustmentWithin(tx, scope, id, version));
  const assertJournal = async (impact: string) => {
    const legs = await db.select({ code: account.code, debit: glEntry.debit, credit: glEntry.credit })
      .from(glEntry).innerJoin(account, eq(account.id, glEntry.accountId))
      .where(eq(glEntry.journalRef, 'COUNT-1')).orderBy(asc(account.code));
    const absolute = impact.replace('-', '');
    expect(legs).toEqual(impact.startsWith('-') ? [
      { code: '1400', debit: '0.00', credit: absolute },
      { code: '5800', debit: absolute, credit: '0.00' },
    ] : [
      { code: '1400', debit: absolute, credit: '0.00' },
      { code: '5800', debit: '0.00', credit: absolute },
    ]);
    const { data: [summary] } = await listStockValuationSummaryWithin(db, scope, { cursor: 0 });
    expect(summary.difference).toBe('0.00');
  };
  return { db, location, bin, item, receipt, start, lines, save, post, assertJournal };
}

describe('warehouse stock counts', () => {
  it('previews and posts a standard-cost gain in the selected bin', async () => {
    const f = await fixture('standard');
    const count = await f.start(f.bin.id);
    expect(await f.lines(count.id)).toMatchObject([{ systemQty: '3.0000', countedQty: null }]);
    await expect(f.post(count.id, 1)).rejects.toThrow('Preview the count before posting');
    const preview = await f.save(count.id, ['5']);
    expect(preview.valueImpact).toBe('10.00');
    expect(await getStockQty(f.db, scope, f.item.id, f.location.id)).toBe(5);
    const result = await f.post(count.id, preview.version);
    expect(result).toMatchObject({ status: 'posted', valueImpact: '10.00' });
    const [movement] = await f.db.select().from(stockMovement).where(eq(stockMovement.id, result.movementIds[0]));
    expect(movement).toMatchObject({ qty: '2.0000', binId: f.bin.id, direction: 'in', refId: count.id });
    await f.assertJournal('10.00');
    await expect(f.post(count.id, preview.version)).rejects.toThrow('not \'draft\'');
  });

  it('uses the moving average for a loss and rolls back if the valuation changes after preview', async () => {
    const f = await fixture('average');
    const count = await f.start(f.bin.id);
    const preview = await f.save(count.id, ['2']);
    expect(preview.valueImpact).toBe('-8.00');
    await f.receipt(1, 20, 'GR-3');
    await expect(f.post(count.id, preview.version)).rejects.toMatchObject({ code: 'stock_count_cost' });
    expect(await getStockQty(f.db, scope, f.item.id, f.location.id)).toBe(6);
    await expect(f.db.select().from(stockMovement).where(eq(stockMovement.refType, 'inventory_adjustment')))
      .resolves.toEqual([]);
    const refreshed = await f.save(count.id, ['2'], preview.version);
    expect(refreshed.valueImpact).toBe('-10.00');
    expect((await f.post(count.id, refreshed.version)).valueImpact).toBe('-10.00');
    await f.assertJournal('-10.00');
  });

  it('consumes FIFO layers across multiple bins without losing fractional cents', async () => {
    const f = await fixture('fifo', [1, 15]);
    const count = await f.start();
    const positions = await f.lines(count.id);
    const preview = await f.save(count.id, positions.map(line => line.binId === f.bin.id ? '2' : '0'));
    expect(preview.valueImpact).toBe('-6.00');
    expect(await f.db.select().from(stockValuationConsumption)).toHaveLength(0);
    const result = await f.post(count.id, preview.version);
    expect(result.valueImpact).toBe('-6.00');
    expect(result.movementIds).toHaveLength(2);
    const slices = await f.db.select().from(stockValuationConsumption);
    expect(slices.map(slice => [slice.qty, slice.value]).sort()).toEqual([
      ['1.0000', '0.50'], ['1.0000', '0.50'], ['1.0000', '5.00'],
    ]);
    const layers = await f.db.select().from(stockValuationLayer).orderBy(asc(stockValuationLayer.id));
    expect(layers.slice(0, 2).map(layer => [layer.remainingQty, layer.remainingValue])).toEqual([
      ['0.0000', '0.00'], ['2.0000', '10.00'],
    ]);
    await f.assertJournal('-6.00');
  });

  it('rejects foreign IDs and stale counts without any adjustment movements', async () => {
    const f = await fixture('standard');
    const count = await f.start(f.bin.id);
    await expect(f.db.transaction(tx => createInventoryCountWithin(tx, other, {
      docNo: 'FOREIGN', warehouseId: f.location.id, productId: f.item.id, adjustmentDate: '2026-07-18',
    }))).rejects.toThrow('Warehouse does not exist');
    await expect(f.db.transaction(tx => saveInventoryCountWithin(tx, other, count.id, {
      expectedVersion: 1, lines: [],
    }))).rejects.toThrow('unavailable');
    const preview = await f.save(count.id, ['4']);
    await expect(f.db.transaction(tx => postInventoryAdjustmentWithin(tx, other, count.id, preview.version)))
      .rejects.toThrow('unavailable');
    await expect(f.post(count.id, 1)).rejects.toMatchObject({ code: 'stock_count_version' });
    await f.receipt(1, 5, 'GR-3', f.bin.id);
    await expect(f.post(count.id, preview.version)).rejects.toMatchObject({ code: 'stock_count_stale' });
    const [row] = await f.db.select().from(inventoryAdjustment).where(eq(inventoryAdjustment.id, count.id));
    expect(row.status).toBe('draft');
    expect(await f.db.select().from(stockMovement).where(eq(stockMovement.refType, 'inventory_adjustment'))).toEqual([]);
  });

  it('revalues standard-cost changes before applying a saved difference', async () => {
    const f = await fixture('standard');
    const count = await f.start(f.bin.id);
    const preview = await f.save(count.id, ['0']);
    await f.db.transaction(tx => updateProductWithin(tx, scope, f.item.id, {
      name: f.item.name, category: 'Components', uom: 'unit', standardCost: '7', reorderPoint: 0, reorderQty: 0,
    }));
    await expect(f.post(count.id, preview.version)).rejects.toMatchObject({ code: 'stock_count_cost' });
    const recosted = await f.save(count.id, ['0'], preview.version);
    expect(recosted.valueImpact).toBe('-21.00');
    await f.post(count.id, recosted.version);
    await f.assertJournal('-21.00');
  });
});
