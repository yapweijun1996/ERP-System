import { asc, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { account, company, currency, glEntry, master, product, stockValuationLayer, warehouse } from '../../data/schema';
import { freshDb, TEST_SCOPE as scope } from '../../test/helpers';
import { updateProductWithin } from './product';
import { issueStock, receiveStock } from './stock';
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
