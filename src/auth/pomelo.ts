import { createHash } from 'node:crypto';

export interface PomeloIdentity {
  sub: string;
  company_id: string;
  company_name: string;
  role: string;
  app_id: string;
  scopes: string[];
  name?: string;
  credit?: number;
}

export class PomeloAuthError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export class PomeloVerifier {
  private readonly cache = new Map<string, { expiresAt: number; identity: PomeloIdentity }>();
  constructor(
    private readonly issuer = process.env.POMELO_ISSUER ?? 'https://app.pomelostem.com',
    private readonly fetcher: typeof fetch = fetch,
    private readonly ttlMs = 60_000,
  ) {}

  async verify(token: string): Promise<PomeloIdentity> {
    if (!token.trim()) throw new PomeloAuthError(401, 'Pomelo access token is required');
    const key = createHash('sha256').update(token).digest('hex');
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.identity;
    const response = await this.fetcher(`${this.issuer.replace(/\/$/, '')}/apps/api/v1/me`, {
      headers: { authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new PomeloAuthError(401, 'Pomelo access token was rejected');
    const body = await response.json() as Partial<PomeloIdentity>;
    if (body.app_id !== 'erp' || typeof body.sub !== 'string' || typeof body.company_id !== 'string'
      || typeof body.company_name !== 'string' || typeof body.role !== 'string'
      || !Array.isArray(body.scopes)) throw new PomeloAuthError(403, 'Pomelo token is not valid for the ERP app');
    const identity: PomeloIdentity = { ...body, scopes: body.scopes.filter((scope): scope is string => typeof scope === 'string') } as PomeloIdentity;
    this.cache.set(key, { expiresAt: Date.now() + this.ttlMs, identity });
    return identity;
  }
}

export function pomeloRoleTemplate(role: string): 'owner' | 'admin' | 'employee' {
  const normalized = role.trim().toLowerCase();
  if (normalized === 'manager' || normalized === 'owner' || normalized === 'superadmin') return normalized === 'owner' ? 'owner' : 'admin';
  return 'employee';
}

export function bearerToken(authorization: string | undefined): string | undefined {
  if (!authorization?.startsWith('Bearer ')) return undefined;
  const token = authorization.slice(7).trim();
  return token || undefined;
}

