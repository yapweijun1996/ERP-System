import { and, asc, eq, gt, inArray, sql } from 'drizzle-orm';
import type { DB } from '../../data/db';
import type { Scope } from '../../data/repo';
import { company, inventoryReorderRule, product, purchaseOrder, purchaseOrderLine, stockLevel, supplier, warehouse } from '../../data/schema';
import { createDraftPurchaseOrderWithin, getPurchaseOrderTax, type PurchaseOrderLineInput } from '../purchasing/createPurchaseOrder';
import { fixedString, fixedUnits } from './decimal';
import { resolveWarehouseWithin } from './warehouse';

export class ReplenishmentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReplenishmentError';
  }
}

export function suggestedReorderQty(
  onHand: string | number, incoming: string | number,
  min: string | number, max: string | number, multiple: string | number,
) {
  const available = fixedUnits(onHand) + fixedUnits(incoming);
  const pack = fixedUnits(multiple);
  if (available >= fixedUnits(min)) return '0.0000';
  const shortage = fixedUnits(max) - available;
  return fixedString(((shortage + pack - 1n) / pack) * pack);
}

interface RuleInput {
  productId: number;
  warehouseId: number;
  supplierId: number;
  minQty: string | number;
  maxQty: string | number;
  multipleQty: string | number;
  unitCost: string | number;
}

async function lockReplenishmentCompany(exec: DB, scope: Scope) {
  const [row] = await exec.select({ currency: company.currency }).from(company).where(and(
    eq(company.masterFn, scope.masterFn), eq(company.companyFn, scope.companyFn),
  )).for('update');
  if (!row) throw new ReplenishmentError('Company is unavailable');
  return row;
}

export async function saveReorderRuleWithin(exec: DB, scope: Scope, input: RuleInput) {
  const min = fixedUnits(input.minQty);
  const max = fixedUnits(input.maxQty);
  const multiple = fixedUnits(input.multipleQty);
  const cost = fixedUnits(input.unitCost);
  if (min < 0 || max < min || multiple <= 0 || cost < 0
    || [max, multiple, cost].some(value => value >= 10n ** 18n)) {
    throw new ReplenishmentError('Use non-negative costs and quantities, max at least min, and a positive multiple');
  }
  if (![input.productId, input.warehouseId, input.supplierId].every(id => Number.isSafeInteger(id) && id > 0)) {
    throw new ReplenishmentError('Product, warehouse and preferred supplier are required');
  }
  await lockReplenishmentCompany(exec, scope);
  await resolveWarehouseWithin(exec, scope, input.warehouseId);
  const [item] = await exec.select({ id: product.id }).from(product).where(and(
    eq(product.masterFn, scope.masterFn), eq(product.companyFn, scope.companyFn), eq(product.id, input.productId),
  ));
  const [vendor] = await exec.select({ id: supplier.id }).from(supplier).where(and(
    eq(supplier.masterFn, scope.masterFn), eq(supplier.companyFn, scope.companyFn), eq(supplier.id, input.supplierId),
  ));
  if (!item || !vendor) throw new ReplenishmentError('Product and preferred supplier must belong to this company');

  const fields = {
    supplierId: vendor.id, minQty: fixedString(min), maxQty: fixedString(max),
    multipleQty: fixedString(multiple), unitCost: fixedString(cost),
  };
  const [rule] = await exec.insert(inventoryReorderRule).values({
    ...scope, productId: item.id, warehouseId: input.warehouseId, ...fields,
  }).onConflictDoUpdate({
    target: [inventoryReorderRule.masterFn, inventoryReorderRule.companyFn, inventoryReorderRule.productId, inventoryReorderRule.warehouseId],
    set: { ...fields, updatedAt: sql`now()` },
  }).returning();
  return rule;
}

async function rulePositions(exec: DB, scope: Scope, input: {
  cursor: number; limit: number; ruleIds?: number[]; suggestionsOnly?: boolean;
}) {
  const defaultWarehouseId = await resolveWarehouseWithin(exec, scope);
  const destination = sql<number | null>`coalesce(${purchaseOrder.warehouseId}, ${defaultWarehouseId})`;
  const inbound = exec.$with('replenishment_inbound').as(exec.select({
    warehouseId: destination.as('replenishment_warehouse_id'),
    productId: purchaseOrderLine.productId,
    qty: sql<string>`sum(${purchaseOrderLine.qty})`.as('incoming_qty'),
  }).from(purchaseOrderLine).innerJoin(purchaseOrder, and(
    eq(purchaseOrder.id, purchaseOrderLine.orderId),
    eq(purchaseOrder.masterFn, scope.masterFn), eq(purchaseOrder.companyFn, scope.companyFn),
  )).where(and(
    eq(purchaseOrderLine.masterFn, scope.masterFn), eq(purchaseOrderLine.companyFn, scope.companyFn),
    inArray(purchaseOrder.status, ['draft', 'pending_approval', 'open']),
  )).groupBy(({ warehouseId }) => [warehouseId, purchaseOrderLine.productId]));
  return exec.with(inbound).select({
    id: inventoryReorderRule.id,
    productId: product.id,
    sku: product.sku,
    productName: product.name,
    warehouseId: warehouse.id,
    warehouseCode: warehouse.code,
    supplierId: supplier.id,
    supplierName: supplier.name,
    ...(input.suggestionsOnly ? { suggestionCount: sql<number>`count(*) over ()::int` } : {}),
    minQty: inventoryReorderRule.minQty,
    maxQty: inventoryReorderRule.maxQty,
    multipleQty: inventoryReorderRule.multipleQty,
    unitCost: inventoryReorderRule.unitCost,
    onHand: sql<string>`coalesce(${stockLevel.qty}, 0)`,
    incoming: sql<string>`coalesce(${inbound.qty}, 0)`,
  }).from(inventoryReorderRule).innerJoin(product, and(
    eq(product.id, inventoryReorderRule.productId),
    eq(product.masterFn, scope.masterFn), eq(product.companyFn, scope.companyFn),
  )).innerJoin(warehouse, and(
    eq(warehouse.id, inventoryReorderRule.warehouseId),
    eq(warehouse.masterFn, scope.masterFn), eq(warehouse.companyFn, scope.companyFn),
  )).innerJoin(supplier, and(
    eq(supplier.id, inventoryReorderRule.supplierId),
    eq(supplier.masterFn, scope.masterFn), eq(supplier.companyFn, scope.companyFn),
  )).leftJoin(stockLevel, and(
    eq(stockLevel.productId, product.id), eq(stockLevel.warehouseId, warehouse.id),
    eq(stockLevel.masterFn, scope.masterFn), eq(stockLevel.companyFn, scope.companyFn),
  )).leftJoin(inbound, and(eq(inbound.productId, product.id), eq(inbound.warehouseId, warehouse.id)))
    .where(and(
      eq(inventoryReorderRule.masterFn, scope.masterFn), eq(inventoryReorderRule.companyFn, scope.companyFn),
      gt(inventoryReorderRule.id, input.cursor),
      input.suggestionsOnly ? sql`coalesce(${stockLevel.qty}, 0) + coalesce(${inbound.qty}, 0) < ${inventoryReorderRule.minQty}` : undefined,
      input.ruleIds ? inArray(inventoryReorderRule.id, input.ruleIds) : undefined,
    )).orderBy(asc(inventoryReorderRule.id)).limit(input.limit);
}

export async function listReplenishmentWithin(exec: DB, scope: Scope, input: { cursor: number; limit: number }) {
  const rows = await rulePositions(exec, scope, { ...input, limit: input.limit + 1 });
  const data = rows.slice(0, input.limit).map(row => ({
    ...row, suggestedQty: suggestedReorderQty(row.onHand, row.incoming, row.minQty, row.maxQty, row.multipleQty),
  }));
  return { data, nextCursor: rows.length > data.length ? data.at(-1)!.id : null };
}

export async function readReplenishmentSuggestionsWithin(exec: DB, scope: Scope, limit: number) {
  const rows = await rulePositions(exec, scope, { cursor: 0, limit, suggestionsOnly: true });
  return {
    count: rows[0]?.suggestionCount ?? 0,
    rows: rows.map(row => ({
      id: row.id, name: row.productName, code: row.warehouseCode,
      quantity: suggestedReorderQty(row.onHand, row.incoming, row.minQty, row.maxQty, row.multipleQty),
    })),
  };
}

export async function createReplenishmentOrdersWithin(exec: DB, scope: Scope, input: {
  ruleIds: number[]; orderDate: string;
}) {
  const { ruleIds, orderDate } = input;
  if (!Array.isArray(ruleIds) || !ruleIds.length || ruleIds.length > 100
    || !ruleIds.every(id => Number.isSafeInteger(id) && id > 0)
    || typeof orderDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(orderDate)) {
    throw new ReplenishmentError('Select up to 100 reorder rules and a valid order date');
  }
  // Serializes batches for this company and waits for any stock movement
  // already holding the Company policy lock in shared mode.
  const { currency } = await lockReplenishmentCompany(exec, scope);
  const rows = await rulePositions(exec, scope, { cursor: 0, limit: ruleIds.length, ruleIds });
  if (rows.length !== new Set(ruleIds).size) throw new ReplenishmentError('A reorder rule is unavailable in this company');
  const tax = await getPurchaseOrderTax(exec, scope, orderDate);
  if (!tax) throw new ReplenishmentError('No purchasing tax rule covers the order date');
  const groups = new Map<string, { supplierId: number; warehouseId: number; lines: PurchaseOrderLineInput[] }>();
  for (const row of rows) {
    const qty = suggestedReorderQty(row.onHand, row.incoming, row.minQty, row.maxQty, row.multipleQty);
    if (qty === '0.0000') continue;
    const key = `${row.supplierId}:${row.warehouseId}`;
    const group = groups.get(key) ?? { supplierId: row.supplierId, warehouseId: row.warehouseId, lines: [] };
    group.lines.push({ productId: row.productId, qty, unitCost: row.unitCost, taxCode: tax.code });
    groups.set(key, group);
  }
  const orders = [];
  for (const group of groups.values()) {
    const docNo = `PO-REPL-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
    const order = await createDraftPurchaseOrderWithin(exec, scope, { ...group, docNo, currency, orderDate });
    orders.push({ ...order, docNo, supplierId: group.supplierId, warehouseId: group.warehouseId });
  }
  return { orders };
}
