import { asc, eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { account, company, currency, glEntry, master, product, stockValuationConsumption, stockValuationLayer, warehouse } from '../../data/schema';
import { freshDb, TEST_SCOPE as scope } from '../../test/helpers';
import { updateProductWithin } from './product';
import { issueStock, receiveStock } from './stock';
import { completeStockTransfer, createStockTransfer } from './transfer';
import { listStockValuationSummaryWithin, listStockValuationWithin, setInventoryCostingWithin } from './valuation';

async function fixture() {
  const db = await freshDb();
  await db.insert(master).values({ masterFn: scope.masterFn, name: 'Test group', loginCode: 'TEST' });
  await db.insert(currency).values({ code: 'SGD', name: 'Singapore Dollar', symbol: 'S$' });
  await db.insert(company).values({ ...scope, name: 'Test company', currency: 'SGD', country: 'SG', taxRegime: 'GST' });
  const [item] = await db.insert(product).values({ ...scope, sku: 'BOX', name: 'Box', standardCost: '10' }).returning();
  const [main, reserve] = await db.insert(warehouse).values([
    { ...scope, code: 'MAIN', name: 'Main' }, { ...scope, code: 'RESERVE', name: 'Reserve' },
  ]).returning();
  return { db, item, main, reserve };
}

describe('inventory valuation', () => {
  it('weights receipts across warehouses, costs delivery at the pooled average, and reconciles each cent', async () => {
    const { db, item, main, reserve } = await fixture();
    await receiveStock(db, scope, {
      productId: item.id, warehouseId: main.id, qty: 8,
      valuation: { acquisitionValue: 80, offset: '2115', journalRef: 'GR-1' },
    });
    await receiveStock(db, scope, {
      productId: item.id, warehouseId: reserve.id, qty: 4,
      valuation: { acquisitionValue: 64, offset: '2115', journalRef: 'GR-2' },
    });
    await issueStock(db, scope, {
      productId: item.id, warehouseId: main.id, qty: 3,
      valuation: { offset: '5000', journalRef: 'DO-1' },
    });
    const [cost] = await db.select().from(product).where(eq(product.id, item.id));
    expect(cost.averageCost).toBe('12.00000000');
    const layers = await db.select().from(stockValuationLayer).orderBy(asc(stockValuationLayer.id));
    expect(layers.map(({ qty, value }) => [qty, value])).toEqual([
      ['8.0000', '80.00'], ['4.0000', '64.00'], ['-3.0000', '-36.00'],
    ]);
    const { data } = await listStockValuationWithin(db, scope, { cursor: 0, limit: 10 });
    expect(data.map(({ warehouseCode, qty, value }) => [warehouseCode, qty, value])).toEqual([
      ['MAIN', '5.0000', '60.00'], ['RESERVE', '4.0000', '48.00'],
    ]);
    const { data: summary } = await listStockValuationSummaryWithin(db, scope, { cursor: 0 });
    expect(summary[0]).toMatchObject({ inventoryValue: '108.00', glValue: '108.00', difference: '0.00' });
    const journals = await db.select().from(glEntry);
    for (const ref of ['GR-1', 'GR-2', 'DO-1']) {
      const legs = journals.filter(leg => leg.journalRef === ref);
      expect(legs).toHaveLength(2);
      expect(legs.reduce((sum, leg) => sum + Number(leg.debit) - Number(leg.credit), 0)).toBe(0);
    }
  });

  it('values standard receipts at standard cost and accrues the invoice cost with a balanced variance', async () => {
    const { db, item, main } = await fixture();
    await db.transaction(tx => setInventoryCostingWithin(tx, scope, 'standard'));
    await receiveStock(db, scope, {
      productId: item.id, warehouseId: main.id, qty: 2,
      valuation: { acquisitionValue: 22, offset: '2115', journalRef: 'GR-STANDARD' },
    });
    const legs = await db.select({ code: account.code, debit: glEntry.debit, credit: glEntry.credit })
      .from(glEntry).innerJoin(account, eq(account.id, glEntry.accountId)).orderBy(asc(account.code));
    expect(legs).toEqual([
      { code: '1400', debit: '20.00', credit: '0.00' },
      { code: '2115', debit: '0.00', credit: '22.00' },
      { code: '5800', debit: '2.00', credit: '0.00' },
    ]);
    await expect(db.transaction(tx => setInventoryCostingWithin(tx, scope, 'average')))
      .rejects.toThrow('on-hand stock is zero');
  });

  it('consumes the oldest company layers across warehouses and leaves the unissued part', async () => {
    const { db, item, main, reserve } = await fixture();
    await db.transaction(tx => setInventoryCostingWithin(tx, scope, 'fifo'));
    for (const [warehouseId, qty, cost] of [[reserve.id, 2, 10], [main.id, 3, 21], [main.id, 5, 45]]) {
      await receiveStock(db, scope, {
        productId: item.id, warehouseId, qty,
        valuation: { acquisitionValue: cost, offset: '2115', journalRef: `GR-FIFO-${cost}` },
      });
    }
    await expect(db.transaction(tx => setInventoryCostingWithin(tx, scope, 'average')))
      .rejects.toThrow('on-hand stock is zero');
    const issue = await issueStock(db, scope, {
      productId: item.id, warehouseId: main.id, qty: 6, valuation: { offset: '5000', journalRef: 'DO-FIFO' },
    });
    expect(issue.value).toBe('-40.00');
    const layers = await db.select().from(stockValuationLayer).orderBy(asc(stockValuationLayer.id));
    expect(layers.map(({ remainingQty, remainingValue }) => [remainingQty, remainingValue])).toEqual([
      ['0.0000', '0.00'], ['0.0000', '0.00'], ['4.0000', '36.00'], [null, null],
    ]);
    const slices = await db.select().from(stockValuationConsumption).orderBy(asc(stockValuationConsumption.sourceLayerId));
    expect(slices.map(({ qty, value }) => [qty, value])).toEqual([
      ['2.0000', '10.00'], ['3.0000', '21.00'], ['1.0000', '9.00'],
    ]);
    const { data: [summary] } = await listStockValuationSummaryWithin(db, scope, { cursor: 0 });
    expect(summary).toMatchObject({ method: 'fifo', inventoryValue: '36.00', glValue: '36.00', difference: '0.00' });
  });

  it('keeps the FIFO queue and the cost of a transfer while physical stock moves', async () => {
    const { db, item, main, reserve } = await fixture();
    await db.transaction(tx => setInventoryCostingWithin(tx, scope, 'fifo'));
    for (const [qty, cost] of [[2, 10], [3, 24]]) {
      await receiveStock(db, scope, {
        productId: item.id, warehouseId: main.id, qty,
        valuation: { acquisitionValue: cost, offset: '2115', journalRef: `GR-TRANSFER-${cost}` },
      });
    }
    const transfer = await createStockTransfer(db, scope, {
      docNo: 'FIFO-TRANSFER', transferDate: '2026-07-27', fromWarehouseId: main.id, toWarehouseId: reserve.id,
      lines: [{ productId: item.id, qty: 3 }],
    });
    await completeStockTransfer(db, scope, transfer.id);
    const layers = await db.select().from(stockValuationLayer).orderBy(asc(stockValuationLayer.id));
    expect(layers.map(({ value, remainingQty }) => [value, remainingQty])).toEqual([
      ['10.00', '2.0000'], ['24.00', '3.0000'], ['-18.00', null], ['18.00', null],
    ]);
    const issued = await issueStock(db, scope, {
      productId: item.id, warehouseId: reserve.id, qty: 1,
      valuation: { journalRef: 'DO-AFTER-TRANSFER', offset: '5000' },
    });
    expect(issued.value).toBe('-5.00');
    const { data: [summary] } = await listStockValuationSummaryWithin(db, scope, { cursor: 0 });
    expect(summary).toMatchObject({ inventoryValue: '29.00', difference: '0.00' });
  });

  it('conserves every cent during fractional and concurrent FIFO issues and can switch when empty', async () => {
    const { db, item, main } = await fixture();
    await db.transaction(tx => setInventoryCostingWithin(tx, scope, 'fifo'));
    await receiveStock(db, scope, {
      productId: item.id, warehouseId: main.id, qty: 1.5,
      valuation: { acquisitionValue: '1.00', offset: '2115', journalRef: 'GR-FRACTIONAL' },
    });
    const settled = await Promise.allSettled(Array.from({ length: 4 }, (_, index) => issueStock(db, scope, {
      productId: item.id, warehouseId: main.id, qty: 0.5,
      valuation: { offset: '5000', journalRef: `DO-FRACTIONAL-${index}` },
    })));
    expect(settled.filter(result => result.status === 'rejected')).toHaveLength(1);
    expect(settled.flatMap(result => result.status === 'fulfilled' ? [result.value.value] : []).sort())
      .toEqual(['-0.33', '-0.33', '-0.34']);
    const { data: [summary] } = await listStockValuationSummaryWithin(db, scope, { cursor: 0 });
    expect(Number(summary.inventoryValue)).toBe(0);
    expect(summary).toMatchObject({ glValue: '0.00', difference: '0.00' });
    const unbalanced = await db.select({ ref: glEntry.journalRef }).from(glEntry)
      .groupBy(glEntry.journalRef).having(sql`sum(${glEntry.debit} - ${glEntry.credit}) <> 0`);
    expect(unbalanced).toEqual([]);
    await expect(db.transaction(tx => setInventoryCostingWithin(tx, scope, 'average')))
      .resolves.toEqual({ method: 'average' });
  });

  it('rounds the new standard-cost balance before posting a revaluation', async () => {
    const { db, item, main } = await fixture();
    await db.transaction(tx => setInventoryCostingWithin(tx, scope, 'standard'));
    const updateCost = (standardCost: string) => db.transaction(tx => updateProductWithin(tx, scope, item.id, {
      name: item.name, category: 'Components', uom: 'unit', standardCost, reorderPoint: 0, reorderQty: 0,
    }));
    await updateCost('0.0100');
    await receiveStock(db, scope, {
      productId: item.id, warehouseId: main.id, qty: 1,
      valuation: { acquisitionValue: '0.01', offset: '2115', journalRef: 'GR-ROUNDING' },
    });
    await updateCost('0.0050');
    const { data: [summary] } = await listStockValuationSummaryWithin(db, scope, { cursor: 0 });
    expect(summary).toMatchObject({ inventoryValue: '0.01', glValue: '0.01', difference: '0.00' });
    expect(await db.select().from(glEntry)).toHaveLength(2);
  });
});
