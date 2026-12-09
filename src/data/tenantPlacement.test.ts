import { describe, expect, it, vi } from 'vitest';
import {
  assertTenantAvailable, createTenantPlacementResolver, EnvTenantPlacementResolver, PomeloTenantPlacementResolver,
  tenantDatabaseSlug, type TenantPlacementState,
} from './tenantPlacement';
import { validateTenantProvisioning } from './tenantProvisioning';

const responseBody = {
  companyId: 'company/1', database: 't_a', host: 'db.example', port: 6432,
  schema: 'erp', role: 'erp_app', state: 'active',
};

describe('tenant placement', () => {
  it.each(['', ' a', 'ABC', 'a-b', 'a/b', 'a.b', 'a\n', 'x'.repeat(64)])('rejects unsafe slug %j', (slug) => {
    expect(() => tenantDatabaseSlug(slug)).toThrow('Invalid tenant database slug');
  });

  it('resolves the local database template and validates the rendered name', async () => {
    expect(tenantDatabaseSlug('a'.repeat(63))).toHaveLength(63);
    const resolver = new EnvTenantPlacementResolver({
      ERP_TENANT_DB_URL_TEMPLATE: 'postgresql://erp_app@localhost/{database}',
    });
    await expect(resolver.resolveTenantPlacement('acme_41')).resolves.toEqual({
      companyId: 'acme_41', database: 't_acme_41', schema: 'erp', state: 'active',
      connection: { connectionString: 'postgresql://erp_app@localhost/t_acme_41' },
    });
    await expect(resolver.resolveTenantPlacement('a'.repeat(62))).rejects.toThrow('Invalid tenant database slug');
    await expect(new EnvTenantPlacementResolver({
      ERP_TENANT_DB_NAME_TEMPLATE: 'other_{tenant}',
      ERP_TENANT_DB_URL_TEMPLATE: 'postgresql://erp_app@localhost/wrong?db={database}',
    }).resolveTenantPlacement('acme')).rejects.toThrow('must select');
  });

  it('defaults to Pomelo only in production and forbids local admin there', () => {
    expect(createTenantPlacementResolver({ NODE_ENV: 'development' })).toBeInstanceOf(EnvTenantPlacementResolver);
    expect(createTenantPlacementResolver({
      NODE_ENV: 'production', ERP_DB_PASSWORD: 'test', POMELO_PLACEMENT_SECRET: 'test',
      POMELO_INTERNAL_URL: 'https://control.example',
    })).toBeInstanceOf(PomeloTenantPlacementResolver);
    expect(() => createTenantPlacementResolver({ NODE_ENV: 'production', ERP_TENANT_PLACEMENT: 'env' })).toThrow();
    expect(() => validateTenantProvisioning({ NODE_ENV: 'production', ERP_TENANT_PROVISIONING: 'admin' })).toThrow();
  });

  it.each([
    [401, 503, 'placement_unauthorized'],
    [404, 403, 'placement_not_found'],
    [500, 503, 'placement_unavailable'],
  ])('maps upstream %s to HTTP %s without caching the error', async (upstream, status, code) => {
    const fetcher = vi.fn(async () => new Response(null, { status: upstream }));
    const resolver = new PomeloTenantPlacementResolver('https://control.example', 'test', 'test', undefined, fetcher);
    for (let attempt = 0; attempt < 2; attempt++) {
      await expect(resolver.resolveTenantPlacement('company/1')).rejects.toMatchObject({ status, code });
    }
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('sends the exact contract, coalesces concurrent lookups and expires cached placements', async () => {
    let now = 0;
    const fetcher = vi.fn(async () => Response.json({ ...responseBody, password: 'ignored' }));
    const resolver = new PomeloTenantPlacementResolver('https://control.example/', 'service', 'local', 'X-Pomelo-Key', fetcher, () => now);
    const [placement] = await Promise.all([
      resolver.resolveTenantPlacement('company/1'), resolver.resolveTenantPlacement('company/1'),
    ]);
    expect(placement.connection).toEqual({
      database: 't_a', host: 'db.example', port: 6432, user: 'erp_app', password: 'local',
    });
    expect(fetcher).toHaveBeenCalledWith('https://control.example/internal/placements/company%2F1?app=erp',
      expect.objectContaining({ method: 'GET', headers: { 'X-Pomelo-Key': 'Bearer service' }, redirect: 'error' }));
    now = 59_999;
    await resolver.resolveTenantPlacement('company/1');
    expect(fetcher).toHaveBeenCalledTimes(1);
    now = 60_000;
    await resolver.resolveTenantPlacement('company/1');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it.each([{ companyId: 'different' }, { schema: 'public' }, { database: 'postgres' }, { port: '5432' }, { role: 'postgres' }])(
    'rejects invalid placement fields (%o)', async (patch) => {
      const resolver = new PomeloTenantPlacementResolver('https://control.example', 'test', 'test', undefined,
        async () => Response.json({ ...responseBody, ...patch }));
      await expect(resolver.resolveTenantPlacement('company/1')).rejects.toMatchObject({ status: 503, code: 'placement_unavailable' });
    },
  );

  it.each<TenantPlacementState>(['active', 'read_only', 'migrating', 'maintenance', 'disabled'])(
    'applies %s placement restrictions', async (state) => {
      const resolver = new PomeloTenantPlacementResolver('https://control.example', 'test', 'test', undefined,
        async () => Response.json({ ...responseBody, state }));
      const placement = await resolver.resolveTenantPlacement('company/1');
      expect(placement.state).toBe(state);
      if (state === 'active' || state === 'read_only') {
        expect(() => assertTenantAvailable(placement)).not.toThrow();
        if (state === 'active') expect(() => assertTenantAvailable(placement, true)).not.toThrow();
        else expect(() => assertTenantAvailable(placement, true)).toThrow(expect.objectContaining({ code: 'workspace_read_only' }));
      } else {
        const expected = state === 'disabled' ? { status: 403 } : { status: 503, retryAfter: 60 };
        expect(() => assertTenantAvailable(placement)).toThrow(expect.objectContaining(expected));
      }
    },
  );
});
