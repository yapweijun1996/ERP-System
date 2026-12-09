import { Pool, type PoolConfig } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import type { TenantPlacement } from './tenantPlacement';
import { TenantPoolManager } from './tenantPool';

function placement(companyId: string): TenantPlacement {
  return { companyId, database: `t_${companyId}`, schema: 'erp', state: 'active', connection: { database: `t_${companyId}` } };
}

function trackedPools(options: { maxTenants: number; poolSize: number; idleMs?: number }) {
  const ended: string[] = [];
  const factory = vi.fn((config: PoolConfig) => {
    const pool = new Pool(config);
    vi.spyOn(pool, 'end').mockImplementation(async () => { ended.push(config.database!); });
    return pool;
  });
  return { manager: new TenantPoolManager(options, factory), factory, ended };
}

describe('tenant connection pools', () => {
  it('reuses placements and evicts the least recently used idle pool', async () => {
    const { manager, factory, ended } = trackedPools({ maxTenants: 2, poolSize: 3 });
    try {
      const a = await manager.withPool(placement('a'), async (pool) => pool);
      await manager.withPool(placement('b'), async () => undefined);
      expect(await manager.withPool(placement('a'), async (pool) => pool)).toBe(a);
      await manager.withPool(placement('c'), async () => undefined);
      expect(ended).toEqual(['t_b']);
      expect(factory).toHaveBeenCalledTimes(3);
      expect(factory).toHaveBeenLastCalledWith(expect.objectContaining({ max: 3, database: 't_c' }));
    } finally {
      await manager.close();
    }
    expect(ended.sort()).toEqual(['t_a', 't_b', 't_c']);
  });

  it('keeps a busy pool alive and waits for it to drain before replacing it', async () => {
    const { manager, factory, ended } = trackedPools({ maxTenants: 1, poolSize: 2 });
    let releaseLease!: () => void;
    let startLease!: () => void;
    const lease = new Promise<void>((resolve) => { releaseLease = resolve; });
    const started = new Promise<void>((resolve) => { startLease = resolve; });
    const a = manager.withPool(placement('a'), async () => { startLease(); await lease; });
    await started;
    const b = manager.withPool(placement('b'), async () => ended.slice());
    expect(ended).toEqual([]);
    expect(factory).toHaveBeenCalledTimes(1);
    releaseLease();
    await a;
    expect(await b).toEqual(['t_a']);
    await manager.close();
  });

  it('retires idle pools and uses a fresh pool when the endpoint changes', async () => {
    vi.useFakeTimers();
    const { manager, ended } = trackedPools({ maxTenants: 2, poolSize: 2, idleMs: 100 });
    try {
      const a = await manager.withPool(placement('a'), async (pool) => pool);
      const moved = placement('a');
      moved.connection.host = 'new-host';
      expect(await manager.withPool(moved, async (pool) => pool)).not.toBe(a);
      await vi.advanceTimersByTimeAsync(101);
      expect(ended).toEqual(['t_a', 't_a']);
    } finally {
      await manager.close();
      vi.useRealTimers();
    }
  });
});
