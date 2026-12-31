import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  assertTenantAvailable, createTenantPlacementResolver, EnvTenantPlacementResolver, PomeloTenantPlacementResolver,
  tenantDatabaseSlug, tenantTls, type TenantPlacementState,
} from './tenantPlacement';
import { validateTenantProvisioning } from './tenantProvisioning';

const companyId = '01234567-89ab-cdef-0123-456789abcdef';
const key = '0123456789abcdef'.repeat(2);
const responseBody = {
  companyId, database: 't_' + key, host: 'db.example', port: 6432,
  schema: 'erp', role: 'erp_app_' + key, state: 'active',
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
      NODE_ENV: 'production', POMELO_PLACEMENT_SECRET: 'test',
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
    const resolver = new PomeloTenantPlacementResolver('https://control.example', 'test', undefined, fetcher);
    for (let attempt = 0; attempt < 2; attempt++) {
      await expect(resolver.resolveTenantPlacement(companyId)).rejects.toMatchObject({ status, code });
    }
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('sends the exact contract, coalesces concurrent lookups and expires cached placements', async () => {
    let now = 0;
    const fetcher = vi.fn(async () => Response.json(responseBody));
    const resolver = new PomeloTenantPlacementResolver('https://control.example/', 'sérvice', undefined, fetcher, () => now);
    const [placement] = await Promise.all([
      resolver.resolveTenantPlacement(companyId), resolver.resolveTenantPlacement(companyId),
    ]);
    expect(placement.connection).toEqual({
      database: 't_' + key, host: 'db.example', port: 6432, user: responseBody.role, password: expect.any(Function),
    });
    const derive = placement.connection.password;
    if (typeof derive !== 'function') throw new Error('Expected a password callback');
    // Pin the digest of a synthetic UTF-8 test vector without printing login material on failure.
    expect(createHash('sha256').update(await derive()).digest('hex'))
      .toBe('6798cf5a734ca04b1907b40e10c01ae2da13ae84f29110de745546c7017476aa');
    expect(fetcher).toHaveBeenCalledWith(`https://control.example/internal/placements/${companyId}?app=erp`,
      expect.objectContaining({ method: 'GET', headers: { Authorization: 'Bearer sérvice', 'X-Pomelo-App': 'erp' }, redirect: 'error' }));
    now = 59_999;
    await resolver.resolveTenantPlacement(companyId);
    expect(fetcher).toHaveBeenCalledTimes(1);
    now = 60_000;
    await resolver.resolveTenantPlacement(companyId);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('rejects a matching database and role for a different company without caching it', async () => {
    const other = 'f'.repeat(32);
    const fetcher = vi.fn(async () => Response.json(responseBody)).mockResolvedValueOnce(
      Response.json({ ...responseBody, database: 't_' + other, role: 'erp_app_' + other }),
    );
    const resolver = new PomeloTenantPlacementResolver('https://control.example', 'test', undefined, fetcher);
    await expect(resolver.resolveTenantPlacement(companyId)).rejects.toMatchObject({ code: 'placement_unavailable' });
    await expect(resolver.resolveTenantPlacement(companyId)).resolves.toMatchObject({ database: responseBody.database });
  });

  it('rejects a malformed UUID even if stripping hyphens would produce the expected key', async () => {
    const malformed = key + '-';
    const resolver = new PomeloTenantPlacementResolver('https://control.example', 'test', undefined,
      async () => Response.json({ ...responseBody, companyId: malformed }));
    await expect(resolver.resolveTenantPlacement(malformed)).rejects.toMatchObject({ code: 'placement_unavailable' });
  });

  it('uses verified tenant TLS and rejects incompatible settings', () => {
    expect(tenantTls({ ERP_TENANT_DB_SSLMODE: 'verify-full' })).toMatchObject({ rejectUnauthorized: true });
    expect(tenantTls({ ERP_TENANT_DB_SSLMODE: 'disable' })).toBe(false);
    expect(() => tenantTls({ ERP_TENANT_DB_SSLMODE: 'no-verify' })).toThrow();
    expect(() => tenantTls({ ERP_TENANT_DB_SSLMODE: 'disable', ERP_TENANT_DB_SSLROOTCERT: 'unused' })).toThrow();
  });

  it.each([
    { companyId: 'different' }, { schema: 'public' }, { database: 'postgres' }, { port: '5432' },
    { role: 'postgres' }, { role: 'erp_app' }, { role: 'erp_app_' + 'f'.repeat(32) }, { password: 'unexpected' },
    ...['a', key.slice(1), key + '0', key.toUpperCase(), 'g'.repeat(32)].map(invalid => ({
      database: 't_' + invalid, role: 'erp_app_' + invalid,
    })),
  ])(
    'rejects invalid placement fields (%o)', async (patch) => {
      const resolver = new PomeloTenantPlacementResolver('https://control.example', 'test', undefined,
        async () => Response.json({ ...responseBody, ...patch }));
      await expect(resolver.resolveTenantPlacement(companyId)).rejects.toMatchObject({ status: 503, code: 'placement_unavailable' });
    },
  );

  it.each<TenantPlacementState>(['active', 'read_only', 'migrating', 'maintenance', 'disabled'])(
    'applies %s placement restrictions', async (state) => {
      const resolver = new PomeloTenantPlacementResolver('https://control.example', 'test', undefined,
        async () => Response.json({ ...responseBody, state }));
      const placement = await resolver.resolveTenantPlacement(companyId);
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
