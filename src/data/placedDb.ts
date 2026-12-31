import { AsyncLocalStorage } from 'node:async_hooks';
import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { PgTransactionConfig } from 'drizzle-orm/pg-core';
import type { Pool, PoolClient } from 'pg';
import { schema, type DB } from './db';
import type { Scope } from './repo';
import { tenantIdentifier, type TenantPlacement } from './tenantPlacement';
import { setTenantContext } from './tenantTransaction';
import type { TenantPoolManager } from './tenantPool';

type PlacedTransaction = Parameters<Parameters<NodePgDatabase<typeof schema>['transaction']>[0]>[0];

/**
 * Adapt the normal Drizzle entry points to a placement. Standalone statements
 * get one transaction each. Explicit transaction callbacks keep their original
 * boundary and receive Drizzle's real transaction (including savepoints).
 */
export function createPlacedDb(pools: TenantPoolManager, placement: TenantPlacement, scope?: Scope) {
  async function inTransaction<T>(
    command: (tx: PlacedTransaction, client: PoolClient) => Promise<T>,
    config?: PgTransactionConfig,
  ): Promise<T> {
    return pools.withPool(placement, async (pool) => {
      const client = await pool.connect();
      // Destroy a connection if its transaction framing fails or its state is
      // unknown. A normal SQL error followed by rollback can reuse the client.
      let begun = false;
      let reusable = false;
      try {
        const db = drizzle(client, { schema });
        const result = await db.transaction(async (tx) => {
          begun = true;
          await tx.execute(sql.raw(`set local search_path to ${tenantIdentifier(placement.schema)}`));
          if (scope) await setTenantContext(tx, scope);
          return command(tx, client);
        }, placement.state === 'read_only' ? { ...config, accessMode: 'read only' } : config);
        reusable = true;
        return result;
      } catch (error) {
        // A failed callback was rolled back by Drizzle. Verify the driver
        // observed ReadyForQuery in idle state before returning the client.
        const status = (client as typeof client & { getTransactionStatus?: () => string }).getTransactionStatus?.();
        reusable = begun && status === 'I';
        throw error;
      } finally {
        client.release(!reusable);
      }
    });
  }

  const query = ((...args: Parameters<PoolClient['query']>) => inTransaction(
    async (_tx, client) => Reflect.apply(client.query, client, args),
  )) as Pool['query'];
  // Drizzle's implicit query builders use only the promise-based query method.
  // Explicit transactions are supplied above, so this adapter never checks out
  // a client or opens a transaction without applying the placement context.
  const db = drizzle({ query } as Pool, { schema });
  db.transaction = (command, config) => inTransaction(command, config);
  return db;
}

export function createRequestDb() {
  const storage = new AsyncLocalStorage<DB>();
  const db = new Proxy({} as DB, {
    get(_target, key) {
      const current = storage.getStore();
      if (!current) throw new Error('Tenant request has no database context');
      const value = Reflect.get(current, key);
      return typeof value === 'function' ? value.bind(current) : value;
    },
  });
  return { db, run: <T>(current: DB, work: () => T) => storage.run(current, work) };
}
