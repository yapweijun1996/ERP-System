import { createHash } from 'node:crypto';
import { Pool, type PoolConfig } from 'pg';
import type { TenantPlacement } from './tenantPlacement';

interface Entry {
  pool: Pool;
  leases: number;
  lastUsed: number;
}

function positiveInteger(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`${name} must be a positive integer`);
  return value;
}

/** A lease includes checkout, queued work and release. Busy pools count toward
 * the limit and cannot be retired. New placements wait when all slots are busy. */
export class TenantPoolManager {
  private readonly entries = new Map<string, Entry>();
  private readonly retiring = new Set<Promise<void>>();
  private readonly waiters = new Set<() => void>();
  private readonly maxTenants: number;
  private readonly poolSize: number;
  private readonly idleMs: number;
  private readonly timer: NodeJS.Timeout;
  private closed = false;

  constructor(
    options: { maxTenants?: number; poolSize?: number; idleMs?: number } = {},
    private readonly makePool: (config: PoolConfig) => Pool = (config) => new Pool(config),
  ) {
    this.maxTenants = positiveInteger(options.maxTenants ?? Number(process.env.ERP_TENANT_POOL_MAX_TENANTS ?? 5), 'ERP_TENANT_POOL_MAX_TENANTS');
    this.poolSize = positiveInteger(options.poolSize ?? Number(process.env.ERP_TENANT_POOL_SIZE ?? 2), 'ERP_TENANT_POOL_SIZE');
    this.idleMs = positiveInteger(options.idleMs ?? 60_000, 'Tenant pool idle time');
    this.timer = setInterval(() => {
      for (const [key, entry] of this.entries) {
        if (entry.leases === 0 && Date.now() - entry.lastUsed >= this.idleMs) this.retire(key, entry);
      }
    }, Math.min(this.idleMs, 15_000)).unref();
  }

  async withPool<T>(placement: TenantPlacement, work: (pool: Pool) => Promise<T>): Promise<T> {
    // The connection target is part of the key so placement changes use fresh
    // connections. Hash it so credentials cannot show up in diagnostic keys.
    const key = createHash('sha256').update(JSON.stringify([placement.companyId, placement.connection])).digest('hex');
    const entry = await this.acquire(key, placement.connection);
    try {
      return await work(entry.pool);
    } finally {
      entry.leases--;
      entry.lastUsed = Date.now();
      this.entries.delete(key);
      this.entries.set(key, entry);
      this.notify();
    }
  }

  async close(): Promise<void> {
    this.closed = true;
    clearInterval(this.timer);
    this.notify();
    while (this.entries.size || this.retiring.size) {
      for (const [key, entry] of this.entries) {
        if (entry.leases === 0) this.retire(key, entry);
      }
      if (this.entries.size || this.retiring.size) await this.waitForChange();
    }
  }

  private async acquire(key: string, connection: PoolConfig): Promise<Entry> {
    for (;;) {
      if (this.closed) throw new Error('Tenant pool manager is closed');
      const existing = this.entries.get(key);
      if (existing) {
        existing.leases++;
        this.entries.delete(key);
        this.entries.set(key, existing);
        return existing;
      }
      if (this.entries.size + this.retiring.size < this.maxTenants) {
        const pool = this.makePool({
          ...connection, max: this.poolSize, idleTimeoutMillis: this.idleMs, connectionTimeoutMillis: 5_000,
        });
        pool.on('error', () => console.error('[erp-system-api] idle tenant database connection failed'));
        const entry = { pool, leases: 1, lastUsed: Date.now() };
        this.entries.set(key, entry);
        return entry;
      }
      if (this.entries.size === this.maxTenants) {
        const oldest = [...this.entries].find(([, entry]) => entry.leases === 0);
        if (oldest) this.retire(...oldest);
      }
      await this.waitForChange();
    }
  }

  private retire(key: string, entry: Entry): void {
    this.entries.delete(key);
    const closing = entry.pool.end()
      .catch(() => console.error('[erp-system-api] tenant pool shutdown failed'))
      .finally(() => {
        this.retiring.delete(closing);
        this.notify();
      });
    this.retiring.add(closing);
  }

  private waitForChange(): Promise<void> {
    return new Promise((resolve) => this.waiters.add(resolve));
  }

  private notify(): void {
    for (const waiter of this.waiters) waiter();
    this.waiters.clear();
  }
}
