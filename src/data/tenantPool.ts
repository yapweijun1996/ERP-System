import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { DB } from './db';
import * as schema from './schema';

interface Entry { pool: Pool; db: DB; lastUsed: number; }

export class TenantPoolManager {
  private readonly entries = new Map<string, Entry>();
  private readonly maxTenants: number;
  private readonly poolSize: number;
  constructor(options: { maxTenants?: number; poolSize?: number; idleMs?: number } = {}) {
    this.maxTenants = options.maxTenants ?? Number(process.env.ERP_TENANT_POOL_MAX_TENANTS ?? 5);
    this.poolSize = Math.min(options.poolSize ?? Number(process.env.ERP_TENANT_POOL_SIZE ?? 2), 2);
    const idleMs = options.idleMs ?? 60_000;
    setInterval(() => this.evictIdle(idleMs), Math.max(idleMs, 1_000)).unref();
  }
  async get(database: string, connectionUrl: string): Promise<DB> {
    const existing = this.entries.get(database);
    if (existing) { existing.lastUsed = Date.now(); this.entries.delete(database); this.entries.set(database, existing); return existing.db; }
    while (this.entries.size >= this.maxTenants) await this.evictOne();
    const pool = new Pool({ connectionString: connectionUrl, max: this.poolSize, idleTimeoutMillis: 60_000 });
    const db = drizzle(pool, { schema }) as DB;
    this.entries.set(database, { pool, db, lastUsed: Date.now() });
    return db;
  }
  async close(): Promise<void> { for (const entry of this.entries.values()) await entry.pool.end(); this.entries.clear(); }
  size(): number { return this.entries.size; }
  private async evictOne(): Promise<void> { const first = this.entries.entries().next().value as [string, Entry] | undefined; if (!first) return; await first[1].pool.end(); this.entries.delete(first[0]); }
  private async evictIdle(idleMs: number): Promise<void> { const cutoff = Date.now() - idleMs; for (const [key, entry] of this.entries) if (entry.lastUsed < cutoff) { await entry.pool.end(); this.entries.delete(key); } }
}

