import { createHash } from 'node:crypto';
import type { Scope } from '../data/repo';

/** Stable placement identity shared by SSO bootstrap and the offline export checks. */
export function pomeloCompanyScope(companyId: string): Scope {
  const companyDigest = createHash('sha256').update(companyId).digest('hex').slice(0, 26).toUpperCase();
  return { masterFn: `M-P${companyDigest}`, companyFn: `C-P${companyDigest}` };
}

export interface PomeloIdentity {
  sub: string;
  company_id: string;
  company_slug?: string;
  company_name: string;
  role: string;
  app_id: 'erp';
  scopes: string[];
  name?: string;
  credit?: number;
}

export class PomeloAuthError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

function isNonEmptyString(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length <= max && value.trim() === value && value.length > 0;
}

export class PomeloVerifier {
  private readonly cache = new Map<string, { expiresAt: number; identity: PomeloIdentity }>();

  constructor(
    readonly issuer = process.env.POMELO_ISSUER ?? 'https://app.pomelostem.com',
    private readonly fetcher: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {
    const url = new URL(issuer);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
      throw new Error('POMELO_ISSUER must be an HTTP(S) base URL');
    }
  }

  async verify(token: string): Promise<PomeloIdentity> {
    if (!token || token.length > 8192 || /\s/.test(token)) {
      throw new PomeloAuthError(401, 'pomelo_auth_required', 'A Pomelo access token is required.');
    }
    const key = createHash('sha256').update(token).digest('hex');
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > this.now()) return cached.identity;
    let response: Response;
    try {
      response = await this.fetcher(`${this.issuer.replace(/\/+$/, '')}/apps/api/v1/me`, {
        headers: { Authorization: `Bearer ${token}` },
        redirect: 'error',
        signal: AbortSignal.timeout(5_000),
      });
    } catch {
      throw new PomeloAuthError(503, 'pomelo_auth_unavailable', 'Pomelo sign-in is temporarily unavailable.');
    }
    if (!response.ok) {
      throw new PomeloAuthError(401, 'pomelo_auth_invalid', 'Pomelo access token was rejected.');
    }
    const body = await response.json().catch(() => null) as Record<string, unknown> | null;
    if (body?.app_id !== 'erp' || !isNonEmptyString(body.sub, 256)
      || !isNonEmptyString(body.company_id, 256) || !isNonEmptyString(body.company_name, 160)
      || !isNonEmptyString(body.role, 64) || !Array.isArray(body.scopes)
      || !body.scopes.every((scope) => typeof scope === 'string')) {
      throw new PomeloAuthError(403, 'pomelo_identity_invalid', 'Pomelo identity is not valid for the ERP app.');
    }
    const identity: PomeloIdentity = {
      app_id: body.app_id, sub: body.sub, company_id: body.company_id,
      company_slug: typeof body.company_slug === 'string' ? body.company_slug : undefined,
      company_name: body.company_name, role: body.role, scopes: body.scopes,
      name: typeof body.name === 'string' ? body.name.trim().slice(0, 160) || undefined : undefined,
      credit: typeof body.credit === 'number' ? body.credit : undefined,
    };
    pomeloRoleTemplate(identity.role);
    this.cache.delete(key);
    if (this.cache.size >= 2048) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(key, { expiresAt: this.now() + 60_000, identity });
    return identity;
  }
}

export function pomeloRoleTemplate(role: string): 'company_owner' | 'company_admin' | 'employee' {
  switch (role.toLowerCase()) {
    case 'owner':
    case 'superadmin':
      return 'company_owner';
    case 'manager':
      return 'company_admin';
    case 'staff':
      return 'employee';
    default:
      throw new PomeloAuthError(403, 'pomelo_role_invalid', 'This Pomelo role is unavailable for ERP.');
  }
}

export function bearerToken(authorization: string | undefined): string | undefined {
  return authorization?.match(/^Bearer ([^\s]+)$/i)?.[1];
}
