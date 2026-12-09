import { sql } from 'drizzle-orm';
import type { PgTransactionConfig } from 'drizzle-orm/pg-core';
import type { DB } from './db';
import type { Scope } from './repo';
import type { TenantPlacement } from './tenantPlacement';

export const MAX_LOCAL_STATEMENT_TIMEOUT_MS = 120_000;

/**
 * Apply a transaction-local PostgreSQL statement timeout. The value is supplied
 * as a parameter rather than interpolated SQL so only the caller's bounded
 * numeric configuration can reach the session setting.
 */
export async function setLocalStatementTimeout(
  exec: DB,
  timeoutMs: number | undefined,
): Promise<void> {
  if (timeoutMs == null || !Number.isFinite(timeoutMs) || timeoutMs <= 0) return;
  const boundedTimeoutMs = Math.min(Math.floor(timeoutMs), MAX_LOCAL_STATEMENT_TIMEOUT_MS);
  if (boundedTimeoutMs < 1) return;
  await exec.execute(sql`select set_config('statement_timeout', ${`${boundedTimeoutMs}ms`}, true)`);
}

/**
 * Establish the transaction-local tenant context used by PostgreSQL FORCE RLS.
 * Callers that generate a tenant key inside an existing transaction (for
 * example Platform Company provisioning) must invoke this before their first
 * write to a tenant-protected table.
 */
export async function setTenantContext(exec: DB, scope: Scope): Promise<void> {
  await exec.execute(sql`select set_config('app.master_fn', ${scope.masterFn}, true)`);
  await exec.execute(sql`select set_config('app.company_fn', ${scope.companyFn}, true)`);
}

export async function setTenantSearchPath(exec: DB, schema: string): Promise<void> {
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(schema)) throw new Error('Unsafe tenant schema');
  await exec.execute(sql.raw(`set local search_path to "${schema}", pg_catalog`));
}

/**
 * Every production business query runs inside a transaction with tenant
 * settings. PostgreSQL RLS policies read these transaction-local values;
 * PGlite accepts the same settings so both adapters exercise one call shape.
 */
export function withTenantTransaction<T>(
  db: DB,
  scope: Scope,
  command: (tx: DB) => Promise<T>,
  config?: PgTransactionConfig,
  placement?: TenantPlacement,
): Promise<T> {
  return db.transaction(async (tx) => {
    if (placement) await setTenantSearchPath(tx, placement.schema);
    await setTenantContext(tx, scope);
    return command(tx);
  }, config);
}

/**
 * Reporting workers need to claim jobs before a tenant is known. Production
 * RLS grants this transaction-local flag only to the report queue/artifact
 * policies; business tables still require the tenant context above.
 */
export function withReportingWorkerTransaction<T>(
  db: DB,
  command: (tx: DB) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.reporting_worker', 'on', true)`);
    return command(tx);
  });
}

/** Document workers may claim only scan/extraction queues before tenant discovery. */
export function withDocumentWorkerTransaction<T>(
  db: DB,
  command: (tx: DB) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.document_worker', 'on', true)`);
    return command(tx);
  });
}

/** Calendar workers claim cross-tenant appointment/leave projections before a
 * tenant is known. The production RLS policy grants this flag only to the
 * calendar queue/source tables listed in deploy/sql/production-rls.sql. */
export function withCalendarWorkerTransaction<T>(
  db: DB,
  command: (tx: DB) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.calendar_worker', 'on', true)`);
    return command(tx);
  });
}

/** Agent workers claim only the durable workflow/outbox tables listed in the
 * production RLS policy. The flag never grants a tenant scope to API callers. */
export function withAgentWorkerTransaction<T>(
  db: DB,
  command: (tx: DB) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.agent_worker', 'on', true)`);
    return command(tx);
  });
}

/** Tenant-scoped Agent worker work after a cross-tenant run claim. */
export function withAgentWorkerTenantTransaction<T>(
  db: DB,
  scope: Scope,
  command: (tx: DB) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.agent_worker', 'on', true)`);
    await setTenantContext(tx, scope);
    return command(tx);
  });
}
