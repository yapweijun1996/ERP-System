import { describe, expect, it, vi } from 'vitest';
import { bearerToken, PomeloVerifier, pomeloRoleTemplate } from './pomelo';

const identity = {
  sub: 'Subject-42', company_id: 'company-a', company_name: 'Company A',
  app_id: 'erp', role: 'manager', scopes: ['erp'], name: 'Test User',
};

describe('Pomelo verification', () => {
  it('checks the authoritative endpoint and caches each token for at most one minute', async () => {
    let now = 0;
    const fetcher = vi.fn(async () => Response.json(identity));
    const verifier = new PomeloVerifier('https://issuer.example/', fetcher, () => now);
    expect(await verifier.verify('token-a')).toEqual(expect.objectContaining(identity));
    expect(fetcher).toHaveBeenCalledWith('https://issuer.example/apps/api/v1/me', expect.objectContaining({
      headers: { Authorization: 'Bearer token-a' }, redirect: 'error',
    }));
    now = 59_999;
    await verifier.verify('token-a');
    expect(fetcher).toHaveBeenCalledTimes(1);
    await verifier.verify('token-b');
    expect(fetcher).toHaveBeenCalledTimes(2);
    now = 60_000;
    await verifier.verify('token-a');
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it.each([401, 404, 503])('rejects and does not cache upstream status %s', async (status) => {
    const fetcher = vi.fn(async () => new Response(null, { status }));
    const verifier = new PomeloVerifier('https://issuer.example', fetcher);
    for (let attempt = 0; attempt < 2; attempt++) {
      await expect(verifier.verify('token')).rejects.toMatchObject({ status: 401, code: 'pomelo_auth_invalid' });
    }
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it.each([{ app_id: 'payroll' }, { sub: '' }, { company_id: null }, { scopes: [7] }])(
    'rejects an identity that fails validation (%o)', async (patch) => {
      const verifier = new PomeloVerifier('https://issuer.example', async () => Response.json({ ...identity, ...patch }));
      await expect(verifier.verify('token')).rejects.toMatchObject({ status: 403, code: 'pomelo_identity_invalid' });
    },
  );

  it('extracts a single bearer credential and maps only supported roles', () => {
    expect(bearerToken('bearer token')).toBe('token');
    expect(bearerToken('Bearer a b')).toBeUndefined();
    expect(() => pomeloRoleTemplate('owner')).toThrow(expect.objectContaining({ code: 'pomelo_role_invalid' }));
    expect(pomeloRoleTemplate('superadmin')).toBe('company_owner');
    expect(pomeloRoleTemplate('manager')).toBe('company_owner');
    expect(pomeloRoleTemplate('staff')).toBe('employee');
    expect(() => pomeloRoleTemplate('unknown')).toThrow();
  });
});
