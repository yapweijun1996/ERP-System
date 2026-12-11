import { and, asc, desc, eq, gt, sql } from 'drizzle-orm';
import Decimal from 'decimal.js';
import type { DB } from '../../data/db';
import type { Scope } from '../../data/repo';
import {
  account, company, glEntry, product, stockLevel, stockMovement, stockValuationConsumption, stockValuationLayer, warehouse,
} from '../../data/schema';

export type CostingMethod = 'standard' | 'average' | 'fifo';

const ValuationDecimal = Decimal.clone({ precision: 50 });

function isCostingMethod(method: unknown): method is CostingMethod {
  return method === 'standard' || method === 'average' || method === 'fifo';
}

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
  const method = isCostingMethod(policy?.method) ? policy.method : 'average';
  const qty = new ValuationDecimal(position.qty);
  const standardCost = new ValuationDecimal(item.standardCost);
  const previousCost = method === 'average' ? new ValuationDecimal(item.averageCost ?? item.standardCost) : standardCost;
  const value = cents(item.value ?? qty.mul(previousCost));
  const unitCost = method === 'standard' || qty.isZero() ? previousCost : value.div(qty);
  return { method, qty, value, unitCost, standardCost, needsOpening: item.value == null };
}

export type ValuationPosition = Awaited<ReturnType<typeof lockValuationWithin>>;

function cents(value: Decimal.Value) {
  return new ValuationDecimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function stockValueChange(
  position: Pick<ValuationPosition, 'method' | 'qty' | 'value' | 'unitCost'>,
  quantity: Decimal.Value,
  inboundValue?: Decimal.Value,
) {
  const qty = new ValuationDecimal(quantity);
  if (qty.lt(0)) {
    // Consuming the last unit also clears any cent-rounding residue.
    if (qty.neg().eq(position.qty)) return position.value.neg();
    return Decimal.min(position.value, cents(qty.neg().mul(position.unitCost))).neg();
  }
  if (position.method !== 'standard' && inboundValue != null) return cents(inboundValue);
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
  preserveFifoLayers?: boolean;
  sourceLineId?: number;
  purchaseReceipt?: { id: number; lineId: number };
  salesDelivery?: { id: number; lineId: number };
}

function layerScope(scope: Scope) {
  return and(eq(stockValuationLayer.masterFn, scope.masterFn), eq(stockValuationLayer.companyFn, scope.companyFn));
}

type ValuationSource = { id: number; lineId: number };

// The caller holds the product lock while looking up or changing FIFO layers.
async function findFifoSourceWithin(
  exec: DB, scope: Scope, productId: number, type: 'goods_receipt' | 'sales_delivery', source: ValuationSource,
) {
  const [layer] = await exec.select({
    id: stockValuationLayer.id, qty: stockValuationLayer.qty, remainingQty: stockValuationLayer.remainingQty,
  }).from(stockValuationLayer).innerJoin(stockMovement, and(
    eq(stockMovement.masterFn, scope.masterFn), eq(stockMovement.companyFn, scope.companyFn),
    eq(stockMovement.id, stockValuationLayer.movementId),
    eq(stockMovement.refType, type), eq(stockMovement.refId, source.id),
  )).where(and(
    layerScope(scope), eq(stockValuationLayer.productId, productId),
    eq(stockValuationLayer.sourceLineId, source.lineId), eq(stockValuationLayer.costingMethod, 'fifo'),
  )).limit(1);
  return layer;
}

type FifoBalances = Map<number, { qty: Decimal; value: Decimal }>;

async function consumeFifoWithin(
  exec: DB, scope: Scope, productId: number, quantity: Decimal, valuation?: MovementValuation,
  previewBalances?: FifoBalances,
) {
  const source = valuation?.purchaseReceipt
    ? await findFifoSourceWithin(exec, scope, productId, 'goods_receipt', valuation.purchaseReceipt)
    : undefined;
  let remaining = quantity;
  let value = new ValuationDecimal(0);
  let cursor = 0;
  const slices = [];
  while (remaining.gt(0)) {
    const layers = await exec.select({
      id: stockValuationLayer.id, qty: stockValuationLayer.remainingQty, value: stockValuationLayer.remainingValue,
    }).from(stockValuationLayer).where(and(
      layerScope(scope), eq(stockValuationLayer.productId, productId), gt(stockValuationLayer.id, cursor),
      sql`${stockValuationLayer.remainingQty} > 0`,
      source ? eq(stockValuationLayer.id, source.id) : undefined,
    )).orderBy(asc(stockValuationLayer.id)).limit(100);
    if (!layers.length) {
      throw new InventoryValuationError(source
        ? 'The original FIFO receipt has insufficient remaining stock'
        : 'FIFO valuation layers do not cover the stock issue');
    }
    for (const layer of layers) {
      cursor = layer.id;
      const preview = previewBalances?.get(layer.id);
      const available = preview?.qty ?? new ValuationDecimal(layer.qty!);
      if (available.isZero()) continue;
      const balance = preview?.value ?? new ValuationDecimal(layer.value!);
      const used = ValuationDecimal.min(remaining, available);
      const cost = cents(balance.mul(used).div(available));
      remaining = remaining.minus(used);
      value = value.plus(cost);
      const remainder = { qty: available.minus(used), value: balance.minus(cost) };
      if (previewBalances) {
        previewBalances.set(layer.id, remainder);
      } else if (!valuation?.preserveFifoLayers) {
        await exec.update(stockValuationLayer).set({
          remainingQty: remainder.qty.toFixed(4), remainingValue: remainder.value.toFixed(2),
        }).where(and(layerScope(scope), eq(stockValuationLayer.id, layer.id)));
        slices.push({ sourceLayerId: layer.id, qty: used.toFixed(4), value: cost.toFixed(2) });
      }
      if (remaining.isZero()) break;
    }
  }
  return { value: value.neg(), slices };
}

// The caller holds the product lock. Apply the same movement order as posting.
export async function previewStockValuesWithin(
  exec: DB, scope: Scope, productId: number, initial: ValuationPosition, changes: string[],
) {
  const fifo = initial.method === 'fifo';
  const balances: FifoBalances = new Map();
  const values: Array<{ valueImpact: string; unitCost: string }> = [];
  let position = initial;
  let pendingQty = fifo && initial.needsOpening ? initial.qty : new ValuationDecimal(0);
  let pendingValue = pendingQty.isZero() ? new ValuationDecimal(0) : initial.value;
  for (const change of changes) {
    const qty = new ValuationDecimal(change);
    let value = stockValueChange(position, qty);
    if (fifo && qty.lt(0)) {
      const fromStored = ValuationDecimal.min(position.qty.minus(pendingQty), qty.neg());
      value = fromStored.gt(0)
        ? (await consumeFifoWithin(exec, scope, productId, fromStored, undefined, balances)).value
        : new ValuationDecimal(0);
      const fromPending = qty.neg().minus(fromStored);
      if (fromPending.gt(0)) {
        if (fromPending.gt(pendingQty)) throw new InventoryValuationError('FIFO valuation layers do not cover the stock issue');
        const cost = cents(pendingValue.mul(fromPending).div(pendingQty));
        pendingQty = pendingQty.minus(fromPending);
        pendingValue = pendingValue.minus(cost);
        value = value.minus(cost);
      }
    }
    values.push({
      valueImpact: value.toFixed(2),
      unitCost: (qty.isZero() ? position.unitCost : value.div(qty)).toFixed(4),
    });
    const onHand = position.qty.plus(qty);
    const balance = position.value.plus(value);
    position = {
      ...position, qty: onHand, value: balance,
      unitCost: position.method === 'standard' ? position.standardCost
        : onHand.gt(0) ? balance.div(onHand)
        : position.method === 'average' ? position.unitCost.toDecimalPlaces(8) : position.standardCost,
    };
  }
  return values;
}

async function returnFifoWithin(
  exec: DB, scope: Scope, productId: number, method: CostingMethod, quantity: Decimal, delivery: ValuationSource,
) {
  const source = await findFifoSourceWithin(exec, scope, productId, 'sales_delivery', delivery);
  if (!source) return undefined;
  const issue = and(
    eq(stockValuationConsumption.masterFn, scope.masterFn), eq(stockValuationConsumption.companyFn, scope.companyFn),
    eq(stockValuationConsumption.issueLayerId, source.id),
  );
  const slices = await exec.select().from(stockValuationConsumption).where(and(
    issue, sql`${stockValuationConsumption.returnedQty} < ${stockValuationConsumption.qty}`,
  )).orderBy(asc(stockValuationConsumption.sourceLayerId));
  let remaining = quantity;
  let value = new ValuationDecimal(0);
  for (const slice of slices) {
    const returned = new ValuationDecimal(slice.returnedQty);
    const restored = ValuationDecimal.min(remaining, returned.neg().plus(slice.qty));
    const totalReturned = returned.plus(restored);
    const cost = new ValuationDecimal(slice.value);
    const restoredValue = cents(cost.mul(totalReturned).div(slice.qty))
      .minus(cents(cost.mul(returned).div(slice.qty)));
    await exec.update(stockValuationConsumption).set({ returnedQty: totalReturned.toFixed(4) })
      .where(and(issue, eq(stockValuationConsumption.sourceLayerId, slice.sourceLayerId)));
    if (method === 'fifo') {
      await addFifoLayerBalance(exec, scope, slice.sourceLayerId, restored, restoredValue);
    }
    remaining = remaining.minus(restored);
    value = value.plus(restoredValue);
    if (remaining.isZero()) break;
  }
  if (remaining.gt(0)) throw new InventoryValuationError('FIFO delivery costs do not cover the stock return');
  return method === 'fifo' ? value : undefined;
}

async function addFifoLayerBalance(exec: DB, scope: Scope, layerId: number, qty: Decimal, value: Decimal) {
  await exec.update(stockValuationLayer).set({
    remainingQty: sql`${stockValuationLayer.remainingQty} + ${qty.toFixed(4)}`,
    remainingValue: sql`${stockValuationLayer.remainingValue} + ${value.toFixed(2)}`,
  }).where(and(layerScope(scope), eq(stockValuationLayer.id, layerId)));
}

export async function capitalizeFifoLandedCostWithin(
  exec: DB, scope: Scope, productId: number, receipt: ValuationSource, allocated: Decimal,
) {
  const layer = await findFifoSourceWithin(exec, scope, productId, 'goods_receipt', receipt);
  if (!layer?.remainingQty || new ValuationDecimal(layer.remainingQty).isZero()) {
    return new ValuationDecimal(0);
  }
  const capitalized = cents(new ValuationDecimal(allocated).mul(layer.remainingQty).div(layer.qty));
  if (!capitalized.isZero()) {
    await addFifoLayerBalance(exec, scope, layer.id, new ValuationDecimal(0), capitalized);
  }
  return capitalized;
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
  qty: Decimal.Value;
  valuation?: MovementValuation;
}) {
  const { productId, warehouseId, movementId, valuation } = input;
  const qty = new ValuationDecimal(input.qty);
  const fifo = position.method === 'fifo';
  if (position.needsOpening && position.qty.gt(0)) {
    await exec.insert(stockValuationLayer).values({
      ...scope, productId, qty: position.qty.toFixed(4), value: position.value.toFixed(2),
      unitCost: position.unitCost.toFixed(8), costingMethod: position.method,
      remainingQty: fifo ? position.qty.toFixed(4) : undefined,
      remainingValue: fifo ? position.value.toFixed(2) : undefined,
    });
  }
  const consumed = fifo && qty.lt(0) ? await consumeFifoWithin(exec, scope, productId, qty.neg(), valuation) : undefined;
  const restored = valuation?.salesDelivery
    ? await returnFifoWithin(exec, scope, productId, position.method, qty, valuation.salesDelivery)
    : undefined;
  const value = consumed?.value ?? restored ?? (valuation?.carriedValue != null ? cents(valuation.carriedValue)
    : stockValueChange(position, qty, valuation?.acquisitionValue));
  const balance = position.value.plus(value);
  const onHand = position.qty.plus(qty);
  const opensFifoLayer = fifo && qty.gt(0) && restored == null && !valuation?.preserveFifoLayers;
  const [layer] = await exec.insert(stockValuationLayer).values({
    ...scope, productId, warehouseId, movementId, qty: qty.toFixed(4), value: value.toFixed(2),
    unitCost: (qty.isZero() ? position.unitCost : value.div(qty)).toFixed(8),
    costingMethod: position.method, journalRef: valuation?.journalRef, sourceLineId: valuation?.sourceLineId,
    remainingQty: opensFifoLayer ? qty.toFixed(4) : undefined,
    remainingValue: opensFifoLayer ? value.toFixed(2) : undefined,
  }).returning({ id: stockValuationLayer.id });
  if (consumed?.slices.length) {
    await exec.insert(stockValuationConsumption).values(consumed.slices.map(slice => ({
      ...scope, issueLayerId: layer.id, ...slice,
    })));
  }
  const averageCost = position.method === 'average' && onHand.gt(0) ? balance.div(onHand).toFixed(8) : undefined;
  await exec.update(product).set({ inventoryValue: balance.toFixed(2), averageCost }).where(productFilter(scope, productId));
  if (valuation?.offset && valuation.journalRef) {
    const offsetValue = valuation.acquisitionValue == null ? value : cents(valuation.acquisitionValue);
    await writeInventoryJournal(exec, scope, valuation.journalRef, valuation.offset, value, offsetValue.neg());
  }
  return value.toFixed(2);
}

export async function setInventoryCostingWithin(exec: DB, scope: Scope, method: unknown) {
  if (!isCostingMethod(method)) throw new InventoryValuationError('Invalid costing method');
  const [current] = await exec.select({ method: company.inventoryCostingMethod })
    .from(company).where(companyFilter(scope)).for('update');
  if (!current) throw new InventoryValuationError('Company is unavailable');
  if (current.method === method) return { method };
  const [position] = await exec.select({ id: stockLevel.id }).from(stockLevel).where(and(
    eq(stockLevel.masterFn, scope.masterFn), eq(stockLevel.companyFn, scope.companyFn), sql`${stockLevel.qty} <> 0`,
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

function positionValue(positions: ReturnType<typeof stockValueRows>) {
  return sql<string>`round(${positions.poolValue} * ${positions.runningQty} / ${positions.totalQty}, 2)
    - round(${positions.poolValue} * (${positions.runningQty} - ${positions.qty}) / ${positions.totalQty}, 2)`;
}

export async function readStockValuationByWarehouseWithin(exec: DB, scope: Scope, limit: number) {
  const positions = stockValueRows(exec, scope);
  const value = sql<string>`sum(${positionValue(positions)})`;
  return exec.with(positions).select({
    id: positions.warehouseId, name: positions.warehouseCode, value,
  }).from(positions).groupBy(positions.warehouseId, positions.warehouseCode)
    .orderBy(desc(value), asc(positions.warehouseId)).limit(limit);
}

export async function listStockValuationWithin(exec: DB, scope: Scope, input: { cursor: number; limit: number }) {
  const positions = stockValueRows(exec, scope);
  const rows = await exec.with(positions).select({
    id: positions.id, sku: positions.sku, name: positions.name, category: positions.category,
    warehouseId: positions.warehouseId, warehouseCode: positions.warehouseCode, qty: positions.qty,
    unitCost: sql<string>`round(${positions.poolValue} / ${positions.totalQty}, 8)`,
    value: positionValue(positions),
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
    stockCountApprovalThreshold: company.stockCountApprovalThreshold,
    inventoryValue: sql<string>`(select coalesce(sum(${pools.value}), 0) from ${pools})`,
    glValue: sql<string>`(select coalesce(sum(ledger.debit - ledger.credit), 0)
      from ${glEntry} as ledger inner join ${account} as inventory on inventory.id = ledger.account_id
      where ledger.master_fn = ${scope.masterFn} and ledger.company_fn = ${scope.companyFn}
      and inventory.master_fn = ${scope.masterFn} and inventory.company_fn = ${scope.companyFn}
      and inventory.code = '1400')`,
  }).from(company).where(companyFilter(scope));
  return { data: row ? [{ ...row, difference: cents(row.inventoryValue).minus(row.glValue).toFixed(2) }] : [], nextCursor: null };
}
