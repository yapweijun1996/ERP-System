import { describe, expect, it, vi } from 'vitest';
import { EnvTenantPlacementResolver, PomeloTenantPlacementResolver, tenantDatabaseSlug } from './tenantPlacement';

describe('tenant placement', () => {
  it('uses a bounded safe database slug', () => {
    const value = tenantDatabaseSlug('Company/SG 01');
    expect(value).toMatch(/^[a-z0-9_]{1,63}$/);
    expect(tenantDatabaseSlug('Company/SG 01')).toBe(value);
  });
  it('resolves env templates and caches Pomelo responses', async () => {
    const env = new EnvTenantPlacementResolver({ ERP_TENANT_DB_NAME_TEMPLATE: 't_{tenant}', ERP_TENANT_DB_URL_TEMPLATE: 'postgres://db/{database}' });
    const placement = await env.resolveTenantPlacement('acme');
    expect(placement.connectionUrl).toContain(placement.database);
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ database: 't_acme', schema: 'erp', state: 'provisioning' }), { status: 200 }));
    const resolver = new PomeloTenantPlacementResolver('https://internal', 'secret', fetcher);
    expect((await resolver.resolveTenantPlacement('acme')).state).toBe('provisioning');
    await resolver.resolveTenantPlacement('acme');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
