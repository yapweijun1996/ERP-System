import { asc, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { company, currency, glEntry, master, product, purchaseOrder, purchaseOrderApproval,
  purchaseOrderLine, stockMovement, supplier, taxRule, warehouse } from '../../data/schema';
import { freshDb, TEST_SCOPE as scope } from '../../test/helpers';
import { createPurchaseOrder } from '../purchasing/createPurchaseOrder';
import { submitDraftPurchaseOrderWithin } from '../purchasing/purchaseOrderApproval';
import { createReplenishmentOrdersWithin, listReplenishmentWithin, saveReorderRuleWithin, suggestedReorderQty } from './replenishment';

describe('reorder suggestions', () => {
  it('rounds up from the target to an order multiple and counts existing supply', () => {
    expect(suggestedReorderQty(3, 0, 5, 17, 5)).toBe('15.0000');
    expect(suggestedReorderQty(3, 2, 5, 17, 5)).toBe('0.0000');
    expect(suggestedReorderQty('0.2500', 0, '0.5000', '1.1000', '0.2500')).toBe('1.0000');
  });

  it('groups by supplier and destination and suppresses duplicated drafts', async () => {
    const db = await freshDb();
    await db.insert(master).values({ masterFn: scope.masterFn, name: 'Test', loginCode: 'TEST' });
    await db.insert(currency).values({ code: 'SGD', name: 'Singapore Dollar', symbol: 'S$' });
    await db.insert(company).values({ ...scope, name: 'Test', currency: 'SGD', country: 'SG', taxRegime: 'GST' });
    await db.insert(taxRule).values({
      ...scope, taxCode: 'SR', taxRegime: 'GST', validFrom: '2026-01-01', rate: '9',
      taxClassification: 'gst_standard', inputTaxRecoverablePct: '100',
    });
    const [main, reserve] = await db.insert(warehouse).values([
      { ...scope, code: 'MAIN', name: 'Main' }, { ...scope, code: 'RESERVE', name: 'Reserve' },
    ]).returning();
    const [vendor] = await db.insert(supplier).values({ ...scope, code: 'VENDOR', name: 'Vendor' }).returning();
    const [first, second] = await db.insert(product).values([
      { ...scope, sku: 'SCREW', name: 'Screw' }, { ...scope, sku: 'BOLT', name: 'Bolt' },
    ]).returning();
    const rules = await db.transaction(async tx => {
      const settings = { supplierId: vendor.id, minQty: 5, maxQty: 17, multipleQty: 5, unitCost: 2 };
      return [
        await saveReorderRuleWithin(tx, scope, { ...settings, warehouseId: main.id, productId: first.id }),
        await saveReorderRuleWithin(tx, scope, { ...settings, warehouseId: main.id, productId: second.id }),
        await saveReorderRuleWithin(tx, scope, { ...settings, warehouseId: reserve.id, productId: first.id }),
      ];
    });
    const before = await listReplenishmentWithin(db, scope, { cursor: 0, limit: 10 });
    expect(before.data.map(row => row.suggestedQty)).toEqual(['20.0000', '20.0000', '20.0000']);
    const input = { ruleIds: rules.map(row => row.id), orderDate: '2026-07-27' };
    const result = await db.transaction(tx => createReplenishmentOrdersWithin(tx, scope, input));
    expect(result.orders.map(row => [row.status, row.warehouseId, row.lines])).toEqual([
      ['draft', main.id, 2], ['draft', reserve.id, 1],
    ]);
    expect((await db.select().from(purchaseOrderLine).orderBy(asc(purchaseOrderLine.id))).map(row => row.qty))
      .toEqual(['20.0000', '20.0000', '20.0000']);
    expect((await db.transaction(tx => createReplenishmentOrdersWithin(tx, scope, input))).orders).toEqual([]);
    expect(await db.select().from(glEntry)).toHaveLength(0);
    expect(await db.select().from(stockMovement)).toHaveLength(0);
    expect(await db.select().from(purchaseOrderApproval)).toHaveLength(0);
    const orderId = result.orders[0].id;
    await db.transaction(tx => submitDraftPurchaseOrderWithin(tx, scope, orderId));
    expect(await db.select({ status: purchaseOrder.status }).from(purchaseOrder).where(eq(purchaseOrder.id, orderId)))
      .toEqual([{ status: 'pending_approval' }]);
    expect(await db.select().from(purchaseOrderApproval)).toHaveLength(1);

    // Orders created before warehouse selection was introduced receive at the company default.
    await db.update(purchaseOrder).set({ warehouseId: null }).where(eq(purchaseOrder.id, orderId));
    await createPurchaseOrder(db, scope, {
      docNo: 'PO-EXPLICIT-MAIN', orderDate: input.orderDate, currency: 'SGD', supplierId: vendor.id, warehouseId: main.id,
      lines: [{ productId: first.id, qty: 2, unitCost: 2, taxCode: 'SR' }],
    });
    const after = await listReplenishmentWithin(db, scope, { cursor: 0, limit: 10 });
    expect(after.data.map(row => [row.incoming, row.suggestedQty])).toEqual([
      ['22.0000', '0.0000'], ['20.0000', '0.0000'], ['20.0000', '0.0000'],
    ]);
    expect((await db.transaction(tx => createReplenishmentOrdersWithin(tx, scope, input))).orders).toEqual([]);
  });
});
