import { and, asc, eq, gt, sql } from 'drizzle-orm';
import Decimal from 'decimal.js';
import type { DB } from '../../data/db';
import type { Scope } from '../../data/repo';
import { account, company, glEntry, product, stockLevel, stockValuationLayer, warehouse } from '../../data/schema';

export type CostingMethod = 'standard' | 'average';

export class InventoryValuationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InventoryValuationError';
  }
}

function companyFilter(scope: Scope) {
  return and(eq(company.masterFn, scope.masterFn), eq(company.companyFn, scope.companyFn));
}

function productFilter(scope: Scope, productId: number) {
  return and(eq(product.masterFn, scope.masterFn), eq(product.companyFn, scope.companyFn), eq(product.id, productId));
}

export async function lockValuationWithin(exec: DB, scope: Scope, productId: number) {
  const [policy] = await exec.select({ method: company.inventoryCostingMethod })
    .from(company).where(companyFilter(scope)).for('share');
  const [item] = await exec.select({
    standardCost: product.standardCost, averageCost: product.averageCost, value: product.inventoryValue,
  }).from(product).where(productFilter(scope, productId)).for('update');
  if (!item) throw new InventoryValuationError('Product is unavailable in this company');
  const [position] = await exec.select({ qty: sql<string>`coalesce(sum(${stockLevel.qty}), 0)` })
    .from(stockLevel).where(and(
      eq(stockLevel.masterFn, scope.masterFn), eq(stockLevel.companyFn, scope.companyFn),
      eq(stockLevel.productId, productId),
    ));
  const method: CostingMethod = policy?.method === 'standard' ? 'standard' : 'average';
  const qty = new Decimal(position.qty);
  const standardCost = new Decimal(item.standardCost);
  const previousCost = method === 'standard' ? standardCost : new Decimal(item.averageCost ?? item.standardCost);
  const value = cents(item.value ?? qty.mul(previousCost));
  const unitCost = method === 'standard' || qty.isZero() ? previousCost : value.div(qty);
  return { method, qty, value, unitCost, standardCost, needsOpening: item.value == null };
}

export type ValuationPosition = Awaited<ReturnType<typeof lockValuationWithin>>;

function cents(value: Decimal.Value) {
  return new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function stockValueChange(
  position: Pick<ValuationPosition, 'method' | 'qty' | 'value' | 'unitCost'>,
  quantity: Decimal.Value,
  inboundValue?: Decimal.Value,
) {
  const qty = new Decimal(quantity);
  if (qty.lt(0)) {
    // Consuming the last unit also clears any cent-rounding residue.
    if (qty.neg().eq(position.qty)) return position.value.neg();
    return Decimal.min(position.value, cents(qty.neg().mul(position.unitCost))).neg();
  }
  if (position.method === 'average' && inboundValue != null) return cents(inboundValue);
  return cents(qty.mul(position.unitCost));
}

const valuationAccounts = {
  '1400': { name: 'Inventory', type: 'asset' },
  '2115': { name: 'Goods Received Not Invoiced', type: 'liability' },
  '5000': { name: 'Cost of Goods Sold', type: 'expense' },
  '5800': { name: 'Inventory Variance', type: 'expense' },
} as const;

export async function valuationAccountWithin(exec: DB, scope: Scope, code: keyof typeof valuationAccounts) {
  const filter = and(eq(account.masterFn, scope.masterFn), eq(account.companyFn, scope.companyFn), eq(account.code, code));
  let [row] = await exec.select({ id: account.id }).from(account).where(filter);
  if (!row) {
    // Existing companies may predate automatic inventory accounting.
    await exec.insert(account).values({ ...scope, code, ...valuationAccounts[code] }).onConflictDoNothing();
    [row] = await exec.select({ id: account.id }).from(account).where(filter);
  }
  return row.id;
}

export interface MovementValuation {
  journalRef?: string;
  offset?: '2115' | '5000' | '5800';
  acquisitionValue?: Decimal.Value;
  carriedValue?: Decimal.Value;
}

async function writeInventoryJournal(
  exec: DB, scope: Scope, journalRef: string,
  offset: NonNullable<MovementValuation['offset']>, inventory: Decimal, offsetValue: Decimal,
) {
  const amounts = [
    { code: '1400', amount: inventory },
    { code: offset, amount: offsetValue },
    { code: '5800', amount: inventory.plus(offsetValue).neg() },
  ] as const;
  const legs = [];
  for (const { code, amount } of amounts) {
    if (amount.isZero()) continue;
    const accountId = await valuationAccountWithin(exec, scope, code);
    legs.push({
      ...scope, journalRef, accountId, memo: valuationAccounts[code].name,
      debit: Decimal.max(0, amount).toFixed(2), credit: Decimal.max(0, amount.neg()).toFixed(2),
    });
  }
  if (legs.length) await exec.insert(glEntry).values(legs);
}

export async function recordValuationWithin(exec: DB, scope: Scope, position: ValuationPosition, input: {
  productId: number;
  warehouseId?: number;
  movementId?: number;
  qty: number;
  valuation?: MovementValuation;
}) {
  const { productId, warehouseId, movementId, valuation } = input;
  const qty = new Decimal(input.qty);
  const value = valuation?.carriedValue != null ? cents(valuation.carriedValue)
    : stockValueChange(position, qty, valuation?.acquisitionValue);
  const balance = position.value.plus(value);
  const onHand = position.qty.plus(qty);
  if (position.needsOpening && position.qty.gt(0)) {
    await exec.insert(stockValuationLayer).values({
      ...scope, productId, qty: position.qty.toFixed(4), value: position.value.toFixed(2),
      unitCost: position.unitCost.toFixed(8), costingMethod: position.method,
    });
  }
  await exec.insert(stockValuationLayer).values({
    ...scope, productId, warehouseId, movementId, qty: qty.toFixed(4), value: value.toFixed(2),
    unitCost: (qty.isZero() ? position.unitCost : value.div(qty)).toFixed(8),
    costingMethod: position.method, journalRef: valuation?.journalRef,
  });
  const averageCost = position.method === 'average' && onHand.gt(0) ? balance.div(onHand).toFixed(8) : undefined;
  await exec.update(product).set({ inventoryValue: balance.toFixed(2), averageCost }).where(productFilter(scope, productId));
  if (valuation?.offset && valuation.journalRef) {
    const offsetValue = valuation.acquisitionValue == null ? value : cents(valuation.acquisitionValue);
    await writeInventoryJournal(exec, scope, valuation.journalRef, valuation.offset, value, offsetValue.neg());
  }
  return value.toFixed(2);
}

export async function setInventoryCostingWithin(exec: DB, scope: Scope, method: unknown) {
  if (method !== 'standard' && method !== 'average') throw new InventoryValuationError('Invalid costing method');
  const [current] = await exec.select({ method: company.inventoryCostingMethod })
    .from(company).where(companyFilter(scope)).for('update');
  if (!current) throw new InventoryValuationError('Company is unavailable');
  if (current.method === method) return { method };
  const [position] = await exec.select({ id: stockLevel.id }).from(stockLevel).where(and(
    eq(stockLevel.masterFn, scope.masterFn), eq(stockLevel.companyFn, scope.companyFn), gt(stockLevel.qty, '0'),
  )).limit(1);
  if (position) throw new InventoryValuationError('Costing method can be changed only when on-hand stock is zero');
  await exec.update(company).set({ inventoryCostingMethod: method }).where(companyFilter(scope));
  return { method };
}

function stockValueRows(exec: DB, scope: Scope) {
  // Allocate a company-wide product pool in cumulative cents. The difference
  // between adjacent rounded proportions leaves no rounding gap in the GL.
  return exec.$with('stock_valuation_rows').as(exec.select({
    id: stockLevel.id,
    productId: sql<number>`${product.id}`.as('product_id'),
    sku: product.sku,
    name: product.name,
    category: product.category,
    warehouseId: sql<number>`${warehouse.id}`.as('warehouse_id'),
    warehouseCode: warehouse.code,
    qty: stockLevel.qty,
    totalQty: sql<string>`sum(${stockLevel.qty}) over (partition by ${product.id})`.as('total_qty'),
    runningQty: sql<string>`sum(${stockLevel.qty}) over (partition by ${product.id} order by ${stockLevel.id})`.as('running_qty'),
    poolValue: sql<string>`coalesce(${product.inventoryValue}, round(
      sum(${stockLevel.qty}) over (partition by ${product.id})
      * case when ${company.inventoryCostingMethod} = 'standard' then ${product.standardCost}
        else coalesce(${product.averageCost}, ${product.standardCost}) end, 2))`.as('pool_value'),
  }).from(stockLevel).innerJoin(product, and(
    eq(product.id, stockLevel.productId), eq(product.masterFn, scope.masterFn), eq(product.companyFn, scope.companyFn),
  )).innerJoin(warehouse, and(
    eq(warehouse.id, stockLevel.warehouseId), eq(warehouse.masterFn, scope.masterFn), eq(warehouse.companyFn, scope.companyFn),
  )).innerJoin(company, companyFilter(scope)).where(and(
    eq(stockLevel.masterFn, scope.masterFn), eq(stockLevel.companyFn, scope.companyFn), gt(stockLevel.qty, '0'),
  )));
}

export async function listStockValuationWithin(exec: DB, scope: Scope, input: { cursor: number; limit: number }) {
  const positions = stockValueRows(exec, scope);
  const rows = await exec.with(positions).select({
    id: positions.id, sku: positions.sku, name: positions.name, category: positions.category,
    warehouseId: positions.warehouseId, warehouseCode: positions.warehouseCode, qty: positions.qty,
    unitCost: sql<string>`round(${positions.poolValue} / ${positions.totalQty}, 8)`,
    value: sql<string>`round(${positions.poolValue} * ${positions.runningQty} / ${positions.totalQty}, 2)
      - round(${positions.poolValue} * (${positions.runningQty} - ${positions.qty}) / ${positions.totalQty}, 2)`,
  }).from(positions).where(gt(positions.id, input.cursor)).orderBy(asc(positions.id)).limit(input.limit + 1);
  const data = rows.slice(0, input.limit);
  return { data, nextCursor: rows.length > data.length ? data.at(-1)!.id : null };
}

export async function listStockValuationSummaryWithin(exec: DB, scope: Scope, input: { cursor: number }) {
  if (input.cursor > 0) return { data: [], nextCursor: null };
  const positions = stockValueRows(exec, scope);
  const pools = exec.$with('stock_valuation_pools').as(exec.selectDistinct({
    productId: positions.productId, value: positions.poolValue,
  }).from(positions));
  const [row] = await exec.with(positions, pools).select({
    method: company.inventoryCostingMethod,
    inventoryValue: sql<string>`(select coalesce(sum(${pools.value}), 0) from ${pools})`,
    glValue: sql<string>`(select coalesce(sum(ledger.debit - ledger.credit), 0)
      from ${glEntry} as ledger inner join ${account} as inventory on inventory.id = ledger.account_id
      where ledger.master_fn = ${scope.masterFn} and ledger.company_fn = ${scope.companyFn}
      and inventory.master_fn = ${scope.masterFn} and inventory.company_fn = ${scope.companyFn}
      and inventory.code = '1400')`,
  }).from(company).where(companyFilter(scope));
  return { data: row ? [{ ...row, difference: cents(row.inventoryValue).minus(row.glValue).toFixed(2) }] : [], nextCursor: null };
}

