import { and, asc, eq, sql } from 'drizzle-orm';
import type { DB } from '../../data/db';
import type { Scope } from '../../data/repo';
import { companyPolicy, warehouse } from '../../data/schema';
import { ensureDefaultBinWithin, InventoryTrackingError } from './tracking';

export async function resolveWarehouseWithin(exec: DB, scope: Scope, warehouseId?: number | null) {
  if (warehouseId != null && (!Number.isSafeInteger(warehouseId) || warehouseId <= 0)) {
    throw new InventoryTrackingError('Warehouse must be a positive integer');
  }
  const [row] = await exec.select({ id: warehouse.id }).from(warehouse)
    .leftJoin(companyPolicy, and(
      eq(companyPolicy.masterFn, scope.masterFn), eq(companyPolicy.companyFn, scope.companyFn),
    )).where(and(
      eq(warehouse.masterFn, scope.masterFn), eq(warehouse.companyFn, scope.companyFn),
      warehouseId == null ? undefined : eq(warehouse.id, warehouseId),
    )).orderBy(
      sql`case when ${warehouse.code} = ${companyPolicy.defaultWarehouseCode} then 0
        when ${warehouse.code} = 'WH-SALES' then 1 else 2 end`,
      asc(warehouse.id),
    ).limit(1);
  if (warehouseId != null && !row) throw new InventoryTrackingError('Warehouse is unavailable in this company');
  return row?.id ?? null;
}

export async function listDefaultWarehouseWithin(exec: DB, scope: Scope, input: { cursor: number }) {
  const id = input.cursor ? null : await resolveWarehouseWithin(exec, scope);
  return { data: id ? [{ id }] : [], nextCursor: null };
}

export async function createWarehouseWithin(exec: DB, scope: Scope, input: { code?: string; name?: string }) {
  const code = typeof input.code === 'string' ? input.code.trim() : '';
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!code || !name || code.length > 40 || name.length > 120) {
    throw new InventoryTrackingError('A warehouse requires a code and name');
  }
  const [row] = await exec.insert(warehouse).values({ ...scope, code, name }).onConflictDoNothing({
    target: [warehouse.masterFn, warehouse.companyFn, warehouse.code],
  }).returning();
  if (!row) throw new InventoryTrackingError('Warehouse code is already in use');
  await ensureDefaultBinWithin(exec, scope, row.id);
  return row;
}
