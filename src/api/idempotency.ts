import { and, eq, isNull, lt } from 'drizzle-orm';
import type { DB } from '../data/db';
import { apiIdempotency } from '../data/schema';

export interface IdempotencyScope {
  masterFn: string;
  companyFn: string;
  actorUserId: number;
}

export type IdempotencyBeginResult =
  | { kind: 'started'; recordId: number }
  | { kind: 'replay'; status: number; body: unknown }
  | { kind: 'conflict'; reason: 'different_request' | 'in_progress' };

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, child]) => [key, canonicalize(child)]));
  }
  return value;
}

export async function requestHash(operation: string, payload: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(`${operation}\0${JSON.stringify(canonicalize(payload))}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function beginIdempotentRequest(
  db: DB,
  scope: IdempotencyScope,
  key: string,
  operation: string,
  payload: unknown,
  ttlMs = 24 * 60 * 60 * 1000,
): Promise<IdempotencyBeginResult> {
  const hash = await requestHash(operation, payload);
  const [created] = await db.insert(apiIdempotency).values({
    ...scope,
    idempotencyKey: key,
    operation,
    requestHash: hash,
    expiresAt: new Date(Date.now() + ttlMs),
  }).onConflictDoNothing({
    target: [
      apiIdempotency.masterFn,
      apiIdempotency.companyFn,
      apiIdempotency.actorUserId,
      apiIdempotency.idempotencyKey,
    ],
  }).returning({ id: apiIdempotency.id });
  if (created) {
    return { kind: 'started', recordId: created.id };
  }

  const [existing] = await db.select({
    id: apiIdempotency.id,
    requestHash: apiIdempotency.requestHash,
    responseStatus: apiIdempotency.responseStatus,
    responseBody: apiIdempotency.responseBody,
    completedAt: apiIdempotency.completedAt,
    expiresAt: apiIdempotency.expiresAt,
  }).from(apiIdempotency).where(and(
    eq(apiIdempotency.masterFn, scope.masterFn),
    eq(apiIdempotency.companyFn, scope.companyFn),
    eq(apiIdempotency.actorUserId, scope.actorUserId),
    eq(apiIdempotency.idempotencyKey, key),
  )).limit(1).for('update');
  if (!existing) throw new Error('Idempotency claim disappeared after unique conflict');
  if (existing.expiresAt <= new Date()) {
    await db.delete(apiIdempotency).where(eq(apiIdempotency.id, existing.id));
    const [renewed] = await db.insert(apiIdempotency).values({
      ...scope,
      idempotencyKey: key,
      operation,
      requestHash: hash,
      expiresAt: new Date(Date.now() + ttlMs),
    }).returning({ id: apiIdempotency.id });
    return { kind: 'started', recordId: renewed.id };
  }
  if (existing.requestHash !== hash) {
    return { kind: 'conflict', reason: 'different_request' };
  }
  if (existing.completedAt && existing.responseStatus != null) {
    return { kind: 'replay', status: existing.responseStatus, body: existing.responseBody };
  }
  return { kind: 'conflict', reason: 'in_progress' };
}

export async function completeIdempotentRequest(
  db: DB,
  recordId: number,
  status: number,
  body: unknown,
): Promise<void> {
  await db.update(apiIdempotency).set({
    responseStatus: status,
    responseBody: body,
    completedAt: new Date(),
    updatedAt: new Date(),
  }).where(eq(apiIdempotency.id, recordId));
}

/** A transaction failed before producing a response; release the claim so the same
 * request key remains retryable instead of being stranded as permanently in-progress. */
export async function abandonIdempotentRequest(db: DB, recordId: number): Promise<void> {
  await db.delete(apiIdempotency).where(and(
    eq(apiIdempotency.id, recordId),
    isNull(apiIdempotency.completedAt),
  ));
}

export async function cleanupExpiredIdempotency(db: DB, now = new Date()): Promise<number> {
  const rows = await db.delete(apiIdempotency)
    .where(lt(apiIdempotency.expiresAt, now))
    .returning({ id: apiIdempotency.id });
  return rows.length;
}
