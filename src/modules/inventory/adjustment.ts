import { and, asc, eq, gt, sql } from 'drizzle-orm';
import { authorizeWithin } from '../../auth/authorization';
import type { DB } from '../../data/db';
import type { Scope } from '../../data/repo';
import {
  account,
  company,
  glEntry,
  inventoryAdjustment,
  inventoryAdjustmentLine,
  inventoryLot,
  inventorySerial,
  product,
  stockLevel,
  stockLocationBalance,
  warehouse,
  warehouseBin,
} from '../../data/schema';
import {
  fixedString,
  fixedUnits,
  moneyString,
  roundedMoneyUnits,
} from './decimal';
import { lockValuationWithin, previewStockValuesWithin, valuationAccountWithin } from './valuation';
import { ensureDefaultBinWithin } from './tracking';
import { issueStockWithin, receiveStockWithin } from './stock';
import { assertOpenAccountingPeriod } from '../finance/postingPeriod';

export class InventoryAdjustmentValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InventoryAdjustmentValidationError';
  }
}

export class InvalidInventoryAdjustmentStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidInventoryAdjustmentStateError';
  }
}

export class InventorySnapshotConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InventorySnapshotConflictError';
  }
}

export class InventoryCountConflictError extends InventorySnapshotConflictError {
  constructor(readonly code: 'stock_count_stale' | 'stock_count_version' | 'stock_count_cost', message: string) {
    super(message);
    this.name = 'InventoryCountConflictError';
  }
}

export class InventoryCountApprovalError extends Error {
  readonly code = 'stock_count_approval_denied';
}

export interface InventoryAdjustmentLineInput {
  productId: number;
  countedQty: string | number;
}

export interface CreateInventoryAdjustmentInput {
  docNo: string;
  warehouseId: number;
  adjustmentDate: string;
  reason: string;
  reference?: string | null;
  lines: InventoryAdjustmentLineInput[];
}

type CountInput = Omit<CreateInventoryAdjustmentInput, 'lines' | 'reason'> & {
  binId?: number | null;
  productId?: number | null;
  lotId?: number | null;
  serialId?: number | null;
};

function countPolicyFilter(scope: Scope) {
  return and(eq(company.masterFn, scope.masterFn), eq(company.companyFn, scope.companyFn));
}

export async function setStockCountApprovalThresholdWithin(exec: DB, scope: Scope, input: unknown) {
  if (input !== null && (typeof input !== 'string' || !/^\d{1,16}(?:\.\d{1,2})?$/.test(input))) {
    throw new InventoryAdjustmentValidationError('Use a nonnegative company-currency amount with up to two decimals');
  }
  const [policy] = await exec.update(company).set({ stockCountApprovalThreshold: input, updatedAt: sql`now()` })
    .where(countPolicyFilter(scope)).returning({ threshold: company.stockCountApprovalThreshold });
  if (!policy) throw new InventoryAdjustmentValidationError('Company is unavailable');
  return policy;
}

async function countApprovalThreshold(exec: DB, scope: Scope, lock: boolean) {
  const query = exec.select({ threshold: company.stockCountApprovalThreshold })
    .from(company).where(countPolicyFilter(scope));
  const [policy] = await (lock ? query.for('share') : query);
  return policy?.threshold ?? null;
}

const absolute = (value: bigint) => value < 0n ? -value : value;

function countApprovalRequired(lines: { valueImpact: string }[], total: bigint, threshold: string | null) {
  if (threshold == null) return false;
  const limit = fixedUnits(threshold, 2);
  return absolute(total) > limit || lines.some(line => absolute(fixedUnits(line.valueImpact, 2)) > limit);
}

function adjustmentFilter(scope: Scope, id: number) {
  return and(eq(inventoryAdjustment.masterFn, scope.masterFn),
    eq(inventoryAdjustment.companyFn, scope.companyFn), eq(inventoryAdjustment.id, id));
}

function adjustmentLines(exec: DB, scope: Scope, id: number) {
  return exec.select().from(inventoryAdjustmentLine).where(and(
    eq(inventoryAdjustmentLine.masterFn, scope.masterFn),
    eq(inventoryAdjustmentLine.companyFn, scope.companyFn), eq(inventoryAdjustmentLine.adjustmentId, id),
  )).orderBy(asc(inventoryAdjustmentLine.productId), asc(inventoryAdjustmentLine.lineNo));
}

function countOrder<T extends { productId: number; lineNo: number; varianceQty: string }>(lines: T[]): T[] {
  // Issue losses first so gains are added at the current cost after those issues.
  return lines.slice().sort((a, b) => a.productId - b.productId
    || Number(Number(a.varianceQty) >= 0) - Number(Number(b.varianceQty) >= 0)
    || a.lineNo - b.lineNo);
}

function validateHeader(input: Pick<CreateInventoryAdjustmentInput, 'docNo' | 'warehouseId' | 'adjustmentDate'>) {
  if (typeof input.docNo !== 'string' || !input.docNo.trim()) throw new InventoryAdjustmentValidationError('docNo is required');
  if (!Number.isSafeInteger(input.warehouseId) || input.warehouseId <= 0) {
    throw new InventoryAdjustmentValidationError('warehouseId must be a positive integer');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.adjustmentDate)) {
    throw new InventoryAdjustmentValidationError('adjustmentDate must be YYYY-MM-DD');
  }
}

function validateInput(input: CreateInventoryAdjustmentInput) {
  validateHeader(input);
  if (!input.reason?.trim()) throw new InventoryAdjustmentValidationError('reason is required');
  if (!Array.isArray(input.lines) || input.lines.length === 0) {
    throw new InventoryAdjustmentValidationError('At least one adjustment line is required');
  }
  const ids = new Set<number>();
  for (const line of input.lines) {
    if (!Number.isSafeInteger(line.productId) || line.productId <= 0 || ids.has(line.productId)) {
      throw new InventoryAdjustmentValidationError('Line productId values must be unique positive integers');
    }
    ids.add(line.productId);
    if (fixedUnits(line.countedQty) < 0n) {
      throw new InventoryAdjustmentValidationError('countedQty cannot be negative');
    }
  }
}

export async function createInventoryAdjustmentWithin(
  exec: DB,
  scope: Scope,
  input: CreateInventoryAdjustmentInput,
) {
  validateInput(input);
  const [location] = await exec.select({ id: warehouse.id }).from(warehouse).where(and(
    eq(warehouse.masterFn, scope.masterFn),
    eq(warehouse.companyFn, scope.companyFn),
    eq(warehouse.id, input.warehouseId),
  ));
  if (!location) throw new InventoryAdjustmentValidationError('Warehouse does not exist in this company');

  const [header] = await exec.insert(inventoryAdjustment).values({
    masterFn: scope.masterFn,
    companyFn: scope.companyFn,
    docNo: input.docNo.trim(),
    warehouseId: input.warehouseId,
    adjustmentDate: input.adjustmentDate,
    reason: input.reason.trim(),
    reference: input.reference?.trim() || null,
  }).returning({
    id: inventoryAdjustment.id,
    docNo: inventoryAdjustment.docNo,
    status: inventoryAdjustment.status,
    version: inventoryAdjustment.version,
  });

  let lineNo = 0;
  let changedLines = 0;
  for (const line of input.lines) {
    const [item] = await exec.select({
      id: product.id,
      standardCost: product.standardCost,
    }).from(product).where(and(
      eq(product.masterFn, scope.masterFn),
      eq(product.companyFn, scope.companyFn),
      eq(product.id, line.productId),
    ));
    if (!item) {
      throw new InventoryAdjustmentValidationError(`Product ${line.productId} does not exist in this company`);
    }
    const [level] = await exec.select({ qty: stockLevel.qty }).from(stockLevel).where(and(
      eq(stockLevel.masterFn, scope.masterFn),
      eq(stockLevel.companyFn, scope.companyFn),
      eq(stockLevel.productId, line.productId),
      eq(stockLevel.warehouseId, input.warehouseId),
    ));
    const systemUnits = fixedUnits(level?.qty ?? '0');
    const countedUnits = fixedUnits(line.countedQty);
    const varianceUnits = countedUnits - systemUnits;
    if (varianceUnits !== 0n) changedLines += 1;
    const costUnits = fixedUnits(item.standardCost);
    lineNo += 1;
    await exec.insert(inventoryAdjustmentLine).values({
      masterFn: scope.masterFn,
      companyFn: scope.companyFn,
      adjustmentId: header.id,
      lineNo,
      productId: line.productId,
      systemQty: fixedString(systemUnits),
      countedQty: fixedString(countedUnits),
      varianceQty: fixedString(varianceUnits),
      unitCost: fixedString(costUnits),
      valueImpact: moneyString(roundedMoneyUnits(varianceUnits, costUnits)),
    });
  }
  if (changedLines === 0) {
    throw new InventoryAdjustmentValidationError('At least one line must have a variance');
  }
  return { ...header, lines: lineNo };
}

export async function createInventoryCountWithin(exec: DB, scope: Scope, input: CountInput) {
  validateHeader(input);
  const { warehouseId, binId, productId, lotId, serialId } = input;
  if (input.reference != null && (typeof input.reference !== 'string' || input.reference.length > 250)) {
    throw new InventoryAdjustmentValidationError('Reference must be at most 250 characters');
  }
  if ([binId, productId, lotId, serialId].some(id => id != null && (!Number.isSafeInteger(id) || id < 1))) {
    throw new InventoryAdjustmentValidationError('Bin, product, lot and serial must be positive integers');
  }
  if ((lotId != null && serialId != null) || ((lotId != null || serialId != null) && productId == null)) {
    throw new InventoryAdjustmentValidationError('Select a product and one tracking identity');
  }
  const [location] = await exec.select({ id: warehouse.id }).from(warehouse).where(and(
    eq(warehouse.masterFn, scope.masterFn), eq(warehouse.companyFn, scope.companyFn), eq(warehouse.id, warehouseId),
  ));
  if (!location) throw new InventoryAdjustmentValidationError('Warehouse does not exist in this company');
  if (binId != null) {
    const [bin] = await exec.select({ id: warehouseBin.id }).from(warehouseBin).where(and(
      eq(warehouseBin.masterFn, scope.masterFn), eq(warehouseBin.companyFn, scope.companyFn),
      eq(warehouseBin.warehouseId, warehouseId), eq(warehouseBin.id, binId), eq(warehouseBin.isActive, true),
    ));
    if (!bin) throw new InventoryAdjustmentValidationError('Bin is not active in the selected warehouse');
  }
  const defaultBinId = await ensureDefaultBinWithin(exec, scope, warehouseId);
  const trackedId = serialId ?? lotId;
  let selectedTrackingCode: string | null = null;
  if (trackedId != null && productId != null) {
    const table = serialId != null ? inventorySerial : inventoryLot;
    const code = serialId != null ? inventorySerial.serialNo : inventoryLot.lotNo;
    const [tracked] = await exec.select({ code }).from(table).innerJoin(product, and(
      eq(product.masterFn, scope.masterFn), eq(product.companyFn, scope.companyFn), eq(product.id, table.productId),
      eq(product.trackingType, serialId != null ? 'serial' : 'lot'),
    )).where(and(eq(table.masterFn, scope.masterFn), eq(table.companyFn, scope.companyFn),
      eq(table.productId, productId), eq(table.id, trackedId)));
    if (!tracked) throw new InventoryAdjustmentValidationError('Tracking identity is unavailable for this product');
    selectedTrackingCode = tracked.code;
  }
  const positions = await exec.select({
    productId: product.id, warehouseQty: stockLevel.qty, trackingType: product.trackingType,
    binId: stockLocationBalance.binId, binQty: stockLocationBalance.qty,
    lotId: stockLocationBalance.lotId, serialId: stockLocationBalance.serialId,
    lotNo: inventoryLot.lotNo, serialNo: inventorySerial.serialNo,
  }).from(product).leftJoin(stockLevel, and(
    eq(stockLevel.masterFn, scope.masterFn), eq(stockLevel.companyFn, scope.companyFn),
    eq(stockLevel.warehouseId, warehouseId), eq(stockLevel.productId, product.id),
  )).leftJoin(stockLocationBalance, and(
    eq(stockLocationBalance.masterFn, scope.masterFn), eq(stockLocationBalance.companyFn, scope.companyFn),
    eq(stockLocationBalance.warehouseId, warehouseId), eq(stockLocationBalance.productId, product.id),
  )).leftJoin(inventoryLot, and(
    eq(inventoryLot.masterFn, scope.masterFn), eq(inventoryLot.companyFn, scope.companyFn),
    eq(inventoryLot.productId, product.id), eq(inventoryLot.id, stockLocationBalance.lotId),
  )).leftJoin(inventorySerial, and(
    eq(inventorySerial.masterFn, scope.masterFn), eq(inventorySerial.companyFn, scope.companyFn),
    eq(inventorySerial.productId, product.id), eq(inventorySerial.id, stockLocationBalance.serialId),
  )).where(and(
    eq(product.masterFn, scope.masterFn), eq(product.companyFn, scope.companyFn),
    productId != null ? eq(product.id, productId) : gt(stockLevel.qty, '0'),
  )).orderBy(asc(product.id), asc(stockLocationBalance.binId), asc(stockLocationBalance.trackingKey));
  const snapshots = positions.flatMap(row => {
    const snapshotBin = row.binId ?? defaultBinId;
    const qty = row.binQty ?? (row.trackingType === 'none' ? row.warehouseQty : null) ?? '0.0000';
    if (lotId != null && row.lotId !== lotId || serialId != null && row.serialId !== serialId) return [];
    if (binId != null && binId !== snapshotBin || fixedUnits(qty) === 0n) return [];
    return [{ productId: row.productId, binId: snapshotBin, systemQty: qty,
      lotId: row.serialId == null ? row.lotId : null, serialId: row.serialId, trackingCode: row.serialNo ?? row.lotNo }];
  });
  if (productId != null && snapshots.length === 0 && (lotId != null || serialId != null || positions[0]?.trackingType === 'none')) {
    snapshots.push({ productId, binId: binId ?? defaultBinId, systemQty: '0.0000',
      lotId: lotId ?? null, serialId: serialId ?? null, trackingCode: selectedTrackingCode });
  }
  if (!snapshots.length) {
    throw new InventoryAdjustmentValidationError('No stock positions are available for this count');
  }
  const [header] = await exec.insert(inventoryAdjustment).values({
    ...scope, kind: 'count', docNo: input.docNo.trim(), warehouseId, binId,
    adjustmentDate: input.adjustmentDate, reason: 'Cycle count', reference: input.reference?.trim() || null,
  }).returning();
  for (let offset = 0; offset < snapshots.length; offset += 500) {
    await exec.insert(inventoryAdjustmentLine).values(snapshots.slice(offset, offset + 500).map((row, index) => ({
      ...scope, ...row, adjustmentId: header.id, lineNo: offset + index + 1,
      varianceQty: '0', unitCost: '0', valueImpact: '0',
    })));
  }
  return { id: header.id, docNo: header.docNo, status: header.status, version: header.version,
    warehouseId, binId: header.binId, productId: productId ?? null, lines: snapshots.length };
}

type CountLine = typeof inventoryAdjustmentLine.$inferSelect;

async function assertCountPositionWithin(
  exec: DB, scope: Scope, warehouseId: number, line: CountLine,
) {
  const trackingKey = line.serialId != null ? `serial:${line.serialId}` : line.lotId != null ? `lot:${line.lotId}` : 'none';
  const rows = await exec.select({ bin: stockLocationBalance.binId, qty: stockLocationBalance.qty })
    .from(stockLocationBalance).where(and(
      eq(stockLocationBalance.masterFn, scope.masterFn), eq(stockLocationBalance.companyFn, scope.companyFn),
      eq(stockLocationBalance.warehouseId, warehouseId), eq(stockLocationBalance.productId, line.productId),
      eq(stockLocationBalance.trackingKey, trackingKey),
    ));
  let qty = rows.find(row => row.bin === line.binId)?.qty;
  if (trackingKey === 'none' && !rows.length && line.binId === await ensureDefaultBinWithin(exec, scope, warehouseId)) {
    const [level] = await exec.select({ qty: stockLevel.qty }).from(stockLevel).where(and(
      eq(stockLevel.masterFn, scope.masterFn), eq(stockLevel.companyFn, scope.companyFn),
      eq(stockLevel.warehouseId, warehouseId), eq(stockLevel.productId, line.productId),
    ));
    qty = level?.qty;
  }
  if (fixedUnits(qty ?? '0') !== fixedUnits(line.systemQty)) {
    throw new InventoryCountConflictError('stock_count_stale', 'Stock changed after this count started; start a new count');
  }
  if (line.serialId != null && fixedUnits(qty ?? '0') === 0n && fixedUnits(line.varianceQty) > 0n) {
    const [serial] = await exec.select({ status: inventorySerial.status }).from(inventorySerial).where(and(
      eq(inventorySerial.masterFn, scope.masterFn), eq(inventorySerial.companyFn, scope.companyFn),
      eq(inventorySerial.productId, line.productId), eq(inventorySerial.id, line.serialId),
    ));
    if (serial?.status !== 'registered' && serial?.status !== 'issued') {
      throw new InventoryAdjustmentValidationError('The serial is already on hand or unavailable for counting into stock');
    }
  }
}

async function lockAdjustmentWithin(exec: DB, scope: Scope, id: number, status = 'draft') {
  const [header] = await exec.select().from(inventoryAdjustment)
    .where(adjustmentFilter(scope, id)).for('update');
  if (!header) throw new InvalidInventoryAdjustmentStateError('Inventory adjustment is unavailable in this company');
  if (header.status !== status) {
    throw new InvalidInventoryAdjustmentStateError(
      `Adjustment ${header.docNo} is '${header.status}', not '${status}'`,
    );
  }
  return header;
}

function checkCountVersion(version: number, expectedVersion: unknown) {
  if (expectedVersion !== version) {
    throw new InventoryCountConflictError('stock_count_version', 'This count was updated; reopen it to see the latest preview');
  }
}

export async function saveInventoryCountWithin(
  exec: DB, scope: Scope, id: number, input: {
    expectedVersion: number;
    lines: Array<{ id: number; countedQty: string }>;
  },
) {
  const header = await lockAdjustmentWithin(exec, scope, id);
  if (header.kind !== 'count') throw new InvalidInventoryAdjustmentStateError('This adjustment is not a stock count');
  checkCountVersion(header.version, input.expectedVersion);
  const lines = await adjustmentLines(exec, scope, id);
  if (!Array.isArray(input.lines) || input.lines.length !== lines.length) {
    throw new InventoryAdjustmentValidationError('Enter a counted quantity for every line');
  }
  const counts = new Map(input.lines.map(line => [line?.id, line?.countedQty]));
  const prepared = lines.map(line => {
    const raw = counts.get(line.id);
    if (typeof raw !== 'string' || !/^\d{1,14}(?:\.\d{1,4})?$/.test(raw)) {
      throw new InventoryAdjustmentValidationError('Enter a nonnegative quantity with up to four decimal places');
    }
    const count = fixedUnits(raw);
    if (line.serialId != null && count !== 0n && count !== fixedUnits('1')) {
      throw new InventoryAdjustmentValidationError('A serial must be present or missing');
    }
    const variance = count - fixedUnits(line.systemQty);
    if (fixedUnits(Number(fixedString(variance)).toFixed(4)) !== variance) {
      throw new InventoryAdjustmentValidationError('Count difference is too large to post exactly');
    }
    return { ...line, countedQty: fixedString(count), varianceQty: fixedString(variance) };
  });
  const { preview, total } = await previewCountWithin(exec, scope, header.warehouseId, prepared);
  for (const line of preview) {
    await exec.update(inventoryAdjustmentLine).set({
      unitCost: line.unitCost, valueImpact: line.valueImpact,
      countedQty: line.countedQty, varianceQty: line.varianceQty, updatedAt: sql`now()`,
    }).where(and(eq(inventoryAdjustmentLine.masterFn, scope.masterFn),
      eq(inventoryAdjustmentLine.companyFn, scope.companyFn), eq(inventoryAdjustmentLine.id, line.id)));
  }
  const version = header.version + 1;
  await exec.update(inventoryAdjustment).set({ version, updatedAt: sql`now()` })
    .where(adjustmentFilter(scope, header.id));
  const threshold = await countApprovalThreshold(exec, scope, false);
  return { id, docNo: header.docNo, version, valueImpact: moneyString(total),
    approvalRequired: countApprovalRequired(preview, total, threshold), threshold,
    lines: preview.map(({ id, productId, binId, lotId, serialId, trackingCode, systemQty, countedQty, varianceQty, unitCost, valueImpact }) => (
      { id, productId, binId, lotId, serialId, trackingCode, systemQty, countedQty, varianceQty, unitCost, valueImpact }
    )) };
}

async function previewCountWithin(exec: DB, scope: Scope, warehouseId: number, lines: CountLine[]) {
  const groups = new Map<number, CountLine[]>();
  for (const line of countOrder(lines)) {
    const group = groups.get(line.productId) ?? [];
    group.push(line);
    groups.set(line.productId, group);
  }
  let total = 0n;
  const preview: CountLine[] = [];
  for (const [productId, group] of groups) {
    const position = await lockValuationWithin(exec, scope, productId);
    for (const line of group) await assertCountPositionWithin(exec, scope, warehouseId, line);
    const values = await previewStockValuesWithin(exec, scope, productId, position, group.map(line => line.varianceQty));
    for (const [index, line] of group.entries()) {
      const valuation = values[index];
      preview.push({ ...line, ...valuation });
      total += fixedUnits(valuation.valueImpact, 2);
    }
  }
  return { preview, total };
}

export async function postInventoryAdjustmentWithin(
  exec: DB,
  scope: Scope,
  adjustmentId: number,
  expectedVersion?: unknown,
  actorUserId?: number,
) {
  const header = await lockAdjustmentWithin(exec, scope, adjustmentId);
  const lines = await adjustmentLines(exec, scope, adjustmentId);
  if (header.kind === 'count') {
    checkCountVersion(header.version, expectedVersion);
    if (lines.some(line => line.countedQty == null)) {
      throw new InventoryAdjustmentValidationError('Preview the count before posting');
    }
    const threshold = await countApprovalThreshold(exec, scope, true);
    const total = lines.reduce((sum, line) => sum + fixedUnits(line.valueImpact, 2), 0n);
    if (threshold != null && countApprovalRequired(lines, total, threshold)) {
      if (!actorUserId) throw new InventoryCountApprovalError('A company user must request stock count approval');
      const { preview } = await previewCountWithin(exec, scope, header.warehouseId, lines);
      for (const [index, line] of countOrder(lines).entries()) checkCountCost(preview[index].valueImpact, line);
      const version = header.version + 1;
      const status = 'pending_approval';
      await exec.update(inventoryAdjustment).set({
        status, version, approvalThreshold: threshold, approvalRequestedByUserId: actorUserId, updatedAt: sql`now()`,
      }).where(adjustmentFilter(scope, adjustmentId));
      return { adjustmentId, docNo: header.docNo, status, version, threshold, movementIds: [], valueImpact: moneyString(total) };
    }
  }
  return applyInventoryAdjustmentWithin(exec, scope, header, lines);
}

export async function approveInventoryCountWithin(exec: DB, scope: Scope, adjustmentId: number,
  expectedVersion: unknown, actorUserId: number,
) {
  const access = await authorizeWithin(exec, { ...scope, userId: actorUserId }, 'inventory.approve',
    { resourceKey: 'inventory/adjustments', requireScope: true });
  if (!access.allowed) throw new InventoryCountApprovalError('The actor cannot approve stock counts');
  const header = await lockAdjustmentWithin(exec, scope, adjustmentId, 'pending_approval');
  checkCountVersion(header.version, expectedVersion);
  if (header.kind !== 'count' || header.approvalRequestedByUserId == null || header.approvalThreshold == null) {
    throw new InvalidInventoryAdjustmentStateError('There is no pending approval for this stock count');
  }
  if (header.approvalRequestedByUserId === actorUserId) {
    throw new InventoryCountApprovalError('Another authorized user must approve this stock count');
  }
  return applyInventoryAdjustmentWithin(exec, scope, header, await adjustmentLines(exec, scope, adjustmentId));
}

export async function reopenInventoryCountWithin(exec: DB, scope: Scope, adjustmentId: number,
  expectedVersion: unknown, actorUserId: number,
) {
  const header = await lockAdjustmentWithin(exec, scope, adjustmentId, 'pending_approval');
  checkCountVersion(header.version, expectedVersion);
  if (header.kind !== 'count' || header.approvalRequestedByUserId !== actorUserId) {
    throw new InventoryCountApprovalError('Only the requester may withdraw this stock count');
  }
  const status = 'draft';
  const version = header.version + 1;
  await exec.update(inventoryAdjustment).set({
    status, version, approvalThreshold: null, approvalRequestedByUserId: null, updatedAt: sql`now()`,
  }).where(adjustmentFilter(scope, adjustmentId));
  return { adjustmentId, status, version };
}

function checkCountCost(valueImpact: string, line: CountLine) {
  if (fixedUnits(valueImpact, 2) !== fixedUnits(line.valueImpact, 2)) {
    throw new InventoryCountConflictError('stock_count_cost', 'Inventory cost changed; refresh the difference preview before posting');
  }
}

async function applyInventoryAdjustmentWithin(exec: DB, scope: Scope,
  header: typeof inventoryAdjustment.$inferSelect, lines: CountLine[],
) {
  const isCount = header.kind === 'count';
  await assertOpenAccountingPeriod(
    exec,
    scope,
    header.adjustmentDate,
    (message) => new InventoryAdjustmentValidationError(message),
  );

  if (!lines.length) throw new InventoryAdjustmentValidationError('Adjustment has no lines');
  if (isCount && lines.some(line => line.countedQty == null)) {
    throw new InventoryAdjustmentValidationError('Preview the count before posting');
  }

  const movementIds: number[] = [];
  let totalImpactCents = 0n;
  for (const line of isCount ? countOrder(lines) : lines) {
    await lockValuationWithin(exec, scope, line.productId);
    if (isCount) {
      await assertCountPositionWithin(exec, scope, header.warehouseId, line);
    } else {
      const [level] = await exec.select({ qty: stockLevel.qty }).from(stockLevel).where(and(
        eq(stockLevel.masterFn, scope.masterFn), eq(stockLevel.companyFn, scope.companyFn),
        eq(stockLevel.productId, line.productId), eq(stockLevel.warehouseId, header.warehouseId),
      )).for('update');
      if (fixedUnits(level?.qty ?? '0') !== fixedUnits(line.systemQty)) {
        throw new InventorySnapshotConflictError(
          `Stock changed after adjustment ${header.docNo} was counted; recount is required`,
        );
      }
    }
    const variance = fixedUnits(line.varianceQty);
    let valueImpact = '0.00';
    if (variance > 0n) {
      const received = await receiveStockWithin(exec, scope, {
        productId: line.productId,
        warehouseId: header.warehouseId,
        binId: line.binId,
        lotId: line.lotId,
        serialId: line.serialId,
        qty: Number(fixedString(variance)),
        valuation: { journalRef: header.docNo },
        refType: 'inventory_adjustment',
        refId: header.id,
      });
      movementIds.push(received.movementId);
      valueImpact = received.value;
    } else if (variance < 0n) {
      const issued = await issueStockWithin(exec, scope, {
        productId: line.productId,
        warehouseId: header.warehouseId,
        binId: line.binId,
        lotId: line.lotId,
        serialId: line.serialId,
        qty: Number(fixedString(-variance)),
        valuation: { journalRef: header.docNo },
        refType: 'inventory_adjustment',
        refId: header.id,
      });
      movementIds.push(issued.movementId);
      valueImpact = issued.value;
    }
    if (isCount) checkCountCost(valueImpact, line);
    totalImpactCents += fixedUnits(valueImpact, 2);
    await exec.update(inventoryAdjustmentLine).set({ valueImpact }).where(and(
      eq(inventoryAdjustmentLine.masterFn, scope.masterFn), eq(inventoryAdjustmentLine.companyFn, scope.companyFn),
      eq(inventoryAdjustmentLine.id, line.id),
    ));
  }

  if (totalImpactCents !== 0n) {
    if (isCount) {
      await valuationAccountWithin(exec, scope, '1400');
      await valuationAccountWithin(exec, scope, '5800');
    }
    const accounts = await exec.select({ id: account.id, code: account.code }).from(account).where(and(
      eq(account.masterFn, scope.masterFn),
      eq(account.companyFn, scope.companyFn),
    ));
    const inventoryId = accounts.find((row) => row.code === '1400')?.id;
    const varianceId = accounts.find((row) => row.code === '5800')?.id;
    if (!inventoryId || !varianceId) {
      throw new InventoryAdjustmentValidationError('Accounts 1400 and 5800 must be configured');
    }
    const amount = moneyString(totalImpactCents < 0n ? -totalImpactCents : totalImpactCents);
    const journal = { ...scope, journalRef: header.docNo,
      postedAt: isCount ? new Date(header.adjustmentDate + 'T00:00:00Z') : undefined };
    await exec.insert(glEntry).values(totalImpactCents > 0n ? [
      { ...journal, accountId: inventoryId, debit: amount, credit: '0', memo: 'Inventory adjustment' },
      { ...journal, accountId: varianceId, debit: '0', credit: amount, memo: 'Inventory variance' },
    ] : [
      { ...journal, accountId: varianceId, debit: amount, credit: '0', memo: 'Inventory variance' },
      { ...journal, accountId: inventoryId, debit: '0', credit: amount, memo: 'Inventory adjustment' },
    ]);
  }

  await exec.update(inventoryAdjustment).set({
    status: 'posted',
    version: header.version + 1,
    postedAt: sql`now()`,
    updatedAt: sql`now()`,
  }).where(adjustmentFilter(scope, header.id));
  return {
    adjustmentId: header.id,
    docNo: header.docNo,
    status: 'posted',
    version: header.version + 1,
    movementIds,
    valueImpact: moneyString(totalImpactCents),
  };
}

export function createInventoryAdjustment(
  db: DB,
  scope: Scope,
  input: CreateInventoryAdjustmentInput,
) {
  return db.transaction((tx) => createInventoryAdjustmentWithin(tx, scope, input));
}

export function postInventoryAdjustment(db: DB, scope: Scope, adjustmentId: number) {
  return db.transaction((tx) => postInventoryAdjustmentWithin(tx, scope, adjustmentId));
}
