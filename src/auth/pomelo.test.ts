import { describe, expect, it, vi } from 'vitest';
import { PomeloAuthError, PomeloVerifier, pomeloRoleTemplate } from './pomelo';

const identity = { sub: 'u1', company_id: 'co-1', company_name: 'One', role: 'staff', app_id: 'erp', scopes: [] };
function response(body: unknown, ok = true, status = 200): Response { return new Response(JSON.stringify(body), { ok, status, headers: { 'content-type': 'application/json' } }); }

describe('Pomelo verification', () => {
  it('rejects wrong app and caches valid verification by token hash', async () => {
    const fetcher = vi.fn(async () => response({ ...identity, app_id: 'other' }));
    await expect(new PomeloVerifier('https://issuer', fetcher).verify('token')).rejects.toBeInstanceOf(PomeloAuthError);
    fetcher.mockResolvedValue(response(identity));
    const verifier = new PomeloVerifier('https://issuer', fetcher);
    await verifier.verify('token'); await verifier.verify('token');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('rejects issuer failures and maps roles', async () => {
    await expect(new PomeloVerifier('https://issuer', async () => response({}, false, 401)).verify('x')).rejects.toMatchObject({ status: 401 });
    expect(pomeloRoleTemplate('manager')).toBe('admin');
    expect(pomeloRoleTemplate('owner')).toBe('owner');
    expect(pomeloRoleTemplate('staff')).toBe('employee');
  });
});
