import { and, asc, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import type { DB } from '../../data/db';
import {
  account,
  accountingPeriod,
  company,
  currency,
  customer,
  glEntry,
  master,
  product,
  salesCreditNote,
  salesDeliveryLine,
  salesReturn,
  salesReturnLine,
  stockLevel,
  stockMovement,
  stockValuationLayer,
  taxRule,
  warehouse,
} from '../../data/schema';
import { freshDb, TEST_SCOPE as SCOPE } from '../../test/helpers';
import { getStockQty, receiveStock, setStockQtyForFixture } from '../inventory/stock';
import { listStockValuationSummaryWithin, setInventoryCostingWithin } from '../inventory/valuation';
import { confirmSalesOrder } from './confirmOrder';
import {
  createSalesReturn,
  receiveAndCreditSalesReturn,
  SalesReturnError,
} from './return';

async function fixture(db: DB, fifo = false) {
  const [item] = await db.insert(product).values({
    masterFn: SCOPE.masterFn,
    companyFn: SCOPE.companyFn,
    sku: 'RETURN-ITEM',
    name: 'Return item',
  }).returning({ id: product.id });
  const [location] = await db.insert(warehouse).values({
    masterFn: SCOPE.masterFn,
    companyFn: SCOPE.companyFn,
    code: 'RETURN-WH',
    name: 'Return warehouse',
  }).returning({ id: warehouse.id });
  await db.insert(stockLevel).values({
    masterFn: SCOPE.masterFn,
    companyFn: SCOPE.companyFn,
    productId: item.id,
    warehouseId: location.id,
    qty: '0',
  });
  await db.insert(master).values({ masterFn: SCOPE.masterFn, name: 'Sales Group', loginCode: 'SALES' });
  await db.insert(currency).values({ code: 'SGD', name: 'Singapore Dollar', symbol: 'S$' });
  await db.insert(company).values({ ...SCOPE, name: 'Sales company', currency: 'SGD', country: 'SG', taxRegime: 'GST' });
  await db.insert(accountingPeriod).values({ ...SCOPE, fiscalYear: 2024, periodNo: 6,
    label: 'June 2024', startDate: '2024-06-01', endDate: '2024-06-30' });
  if (fifo) {
    await db.transaction(tx => setInventoryCostingWithin(tx, SCOPE, 'fifo'));
    await receiveStock(db, SCOPE, {
      productId: item.id, warehouseId: location.id, qty: 2,
      valuation: { acquisitionValue: '0.01', offset: '2115', journalRef: 'RETURN-RECEIPT-1' },
    });
    await receiveStock(db, SCOPE, {
      productId: item.id, warehouseId: location.id, qty: 8,
      valuation: { acquisitionValue: '80.00', offset: '2115', journalRef: 'RETURN-RECEIPT-2' },
    });
  } else {
    await setStockQtyForFixture(db, SCOPE, item.id, location.id, 10);
  }
  const [buyer] = await db.insert(customer).values({
    masterFn: SCOPE.masterFn,
    companyFn: SCOPE.companyFn,
    code: 'RETURN-CUSTOMER',
    name: 'Fictional Return Customer',
  }).returning({ id: customer.id });
  await db.insert(account).values([
    { masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn, code: '1100', name: 'AR', type: 'asset' },
    { masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn, code: '4000', name: 'Revenue', type: 'income' },
    { masterFn: SCOPE.masterFn, companyFn: SCOPE.companyFn, code: '2200', name: 'Output tax', type: 'liability' },
  ]);
  await db.insert(taxRule).values({
    masterFn: SCOPE.masterFn,
    companyFn: SCOPE.companyFn,
    taxRegime: 'GST',
    taxCode: 'SR',
    rate: '9.000',
    validFrom: '2024-01-01',
  });
  const posted = await confirmSalesOrder(db, SCOPE, {
    docNo: 'SO-RETURN-1',
    customerId: buyer.id,
    orderDate: '2024-06-01',
    currency: 'SGD',
    lines: [{
      productId: item.id,
      warehouseId: location.id,
      qty: 5,
      unitPrice: 10,
      taxCode: 'SR',
    }],
  });
  const [deliveryLine] = await db.select({ id: salesDeliveryLine.id })
    .from(salesDeliveryLine)
    .where(eq(salesDeliveryLine.deliveryId, posted.deliveryId!));
  return { item, location, posted, deliveryLine };
}

describe('sales return and credit note', () => {
  it('receives returned stock and posts a balanced AR credit in one transaction', async () => {
    const db = await freshDb();
    const fx = await fixture(db);
    const created = await createSalesReturn(db, SCOPE, {
      docNo: 'RMA-1',
      deliveryId: fx.posted.deliveryId!,
      invoiceId: fx.posted.invoiceId,
      warehouseId: fx.location.id,
      returnDate: '2024-06-02',
      reason: 'Fictional transit damage',
      lines: [{ deliveryLineId: fx.deliveryLine.id, qty: '2' }],
    });
    expect(created).toMatchObject({
      status: 'requested',
      netAmount: '20.00',
      taxAmount: '1.80',
      totalAmount: '21.80',
    });
    expect(await getStockQty(db, SCOPE, fx.item.id, fx.location.id)).toBe(5);

    const credited = await receiveAndCreditSalesReturn(db, SCOPE, created.id, {
      creditDocNo: 'CN-RMA-1',
      noteDate: '2024-06-02',
    });
    expect(credited).toMatchObject({ status: 'credited', totalAmount: '21.80' });
    expect(await getStockQty(db, SCOPE, fx.item.id, fx.location.id)).toBe(7);
    expect(await db.select().from(stockMovement).where(and(
      eq(stockMovement.refType, 'sales_return'),
      eq(stockMovement.refId, created.id),
    ))).toHaveLength(1);
    expect(await db.select().from(salesCreditNote)
      .where(eq(salesCreditNote.returnId, created.id)))
      .toMatchObject([{ status: 'posted', totalAmount: '21.80' }]);
    const legs = await db.select().from(glEntry).where(eq(glEntry.journalRef, 'CN-RMA-1'));
    expect(legs.reduce((sum, row) => sum + Number(row.debit), 0)).toBe(21.8);
    expect(legs.reduce((sum, row) => sum + Number(row.credit), 0)).toBe(21.8);
  });

  it('restores the original FIFO slices over multiple credits at the exact issued cost', async () => {
    const db = await freshDb();
    const fx = await fixture(db, true);
    for (const [index, quantity] of [1, 3, 1].entries()) {
      const created = await createSalesReturn(db, SCOPE, {
        docNo: `RMA-FIFO-${index}`, deliveryId: fx.posted.deliveryId!, invoiceId: fx.posted.invoiceId,
        warehouseId: fx.location.id, returnDate: '2024-06-02', reason: 'Returned for restock',
        lines: [{ deliveryLineId: fx.deliveryLine.id, qty: quantity }],
      });
      await receiveAndCreditSalesReturn(db, SCOPE, created.id, {
        creditDocNo: `CN-FIFO-${index}`, noteDate: '2024-06-02',
      });
    }
    const layers = await db.select().from(stockValuationLayer).orderBy(asc(stockValuationLayer.id));
    expect(layers.map(row => [row.value, row.remainingQty, row.remainingValue])).toEqual([
      ['0.01', '2.0000', '0.01'], ['80.00', '8.0000', '80.00'], ['-30.01', null, null],
      ['0.01', null, null], ['20.00', null, null], ['10.00', null, null],
    ]);
    const { data: [summary] } = await listStockValuationSummaryWithin(db, SCOPE, { cursor: 0 });
    expect(summary).toMatchObject({ inventoryValue: '80.01', glValue: '80.01', difference: '0.00' });
  });

  it('prevents cumulative over-return and rolls the second request back', async () => {
    const db = await freshDb();
    const fx = await fixture(db);
    await createSalesReturn(db, SCOPE, {
      docNo: 'RMA-LIMIT-1',
        deliveryId: fx.posted.deliveryId!,
      invoiceId: fx.posted.invoiceId,
      warehouseId: fx.location.id,
      returnDate: '2024-06-02',
      reason: 'First return',
      lines: [{ deliveryLineId: fx.deliveryLine.id, qty: '4' }],
    });
    await expect(createSalesReturn(db, SCOPE, {
      docNo: 'RMA-LIMIT-2',
        deliveryId: fx.posted.deliveryId!,
      invoiceId: fx.posted.invoiceId,
      warehouseId: fx.location.id,
      returnDate: '2024-06-03',
      reason: 'Exceeds delivered quantity',
      lines: [{ deliveryLineId: fx.deliveryLine.id, qty: '2' }],
    })).rejects.toThrow(SalesReturnError);
    expect(await db.select().from(salesReturn)).toHaveLength(1);
    expect(await db.select().from(salesReturnLine)).toHaveLength(1);
  });

  it('rejects a zero return quantity', async () => {
    const db = await freshDb();
    const fx = await fixture(db);
    await expect(createSalesReturn(db, SCOPE, {
      docNo: 'RMA-ZERO',
        deliveryId: fx.posted.deliveryId!,
      invoiceId: fx.posted.invoiceId,
      warehouseId: fx.location.id,
      returnDate: '2024-06-02',
      reason: 'Zero quantity',
      lines: [{ deliveryLineId: fx.deliveryLine.id, qty: '0' }],
    })).rejects.toThrow('must be greater than zero');
  });
});
