import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { PoolConfig } from 'pg';

export type TenantPlacementState = 'active' | 'migrating' | 'read_only' | 'maintenance' | 'disabled';

export interface TenantPlacement {
  companyId: string;
  database: string;
  schema: string;
  state: TenantPlacementState;
  connection: PoolConfig;
}

export interface TenantPlacementResolver {
  resolveTenantPlacement(companyId: string): Promise<TenantPlacement>;
}

export class TenantPlacementError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

export function tenantDatabaseSlug(value: string): string {
  if (!/^[a-z0-9_]{1,63}$/.test(value)) throw new Error('Invalid tenant database slug');
  return value;
}

export function tenantIdentifier(value: string): string {
  return `"${tenantDatabaseSlug(value)}"`;
}

export function assertTenantAvailable(placement: TenantPlacement, write = false): void {
  switch (placement.state) {
    case 'disabled':
      throw new TenantPlacementError(403, 'workspace_disabled', 'This workspace is disabled.');
    case 'migrating':
    case 'maintenance':
      throw workspaceUpdating();
    case 'read_only':
      if (write) throw new TenantPlacementError(403, 'workspace_read_only', 'This workspace is read-only. Changes are currently unavailable.');
  }
}

export function workspaceUpdating(): TenantPlacementError {
  return new TenantPlacementError(503, 'workspace_updating', 'This workspace is being updated, retry shortly.', 60);
}

export class EnvTenantPlacementResolver implements TenantPlacementResolver {
  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {}

  async resolveTenantPlacement(companyId: string): Promise<TenantPlacement> {
    const template = this.env.ERP_TENANT_DB_URL_TEMPLATE;
    if (!template?.includes('{database}')) {
      throw new Error('ERP_TENANT_DB_URL_TEMPLATE must contain {database}');
    }
    const nameTemplate = this.env.ERP_TENANT_DB_NAME_TEMPLATE ?? 't_{tenant}';
    if (!nameTemplate.includes('{tenant}')) throw new Error('ERP_TENANT_DB_NAME_TEMPLATE must contain {tenant}');
    const database = tenantDatabaseSlug(nameTemplate.replaceAll('{tenant}', tenantDatabaseSlug(companyId)));
    const connectionString = template.replaceAll('{database}', database);
    const url = new URL(connectionString);
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.pathname !== `/${database}`
      || url.searchParams.has('database') || url.searchParams.has('dbname')) {
      throw new Error('ERP_TENANT_DB_URL_TEMPLATE must select the resolved PostgreSQL database');
    }
    return { companyId, database, schema: 'erp', connection: { connectionString }, state: 'active' };
  }
}

const STATES: ReadonlySet<unknown> = new Set(['active', 'migrating', 'read_only', 'maintenance', 'disabled']);
const CACHE_TTL_MS = 60_000;

export function tenantTls(env: NodeJS.ProcessEnv): PoolConfig['ssl'] {
  const ca = env.ERP_TENANT_DB_SSLROOTCERT;
  const mode = env.ERP_TENANT_DB_SSLMODE ?? (ca ? 'verify-full' : undefined);
  if (mode === undefined) return undefined;
  if (mode === 'disable' && !ca) return false;
  if (mode !== 'verify-full') throw new Error('Use ERP_TENANT_DB_SSLMODE=verify-full with a CA, or disable without a CA');
  return { rejectUnauthorized: true, ca: ca ? readFileSync(ca, 'utf8') : undefined };
}

export class PomeloTenantPlacementResolver implements TenantPlacementResolver {
  private readonly cache = new Map<string, { expiresAt: number; value: TenantPlacement }>();
  private readonly pending = new Map<string, Promise<TenantPlacement>>();

  constructor(
    private readonly internalUrl: string,
    private readonly secret: string,
    private readonly ssl?: PoolConfig['ssl'],
    private readonly fetcher: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {
    // Validate configuration before serving a request.
    if (!secret || secret.trim() !== secret || /[\r\n]/.test(secret)) {
      throw new Error('Invalid POMELO_PLACEMENT_SECRET');
    }
    const url = new URL(internalUrl);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
      throw new Error('POMELO_INTERNAL_URL must be an HTTP(S) base URL');
    }
  }

  async resolveTenantPlacement(companyId: string): Promise<TenantPlacement> {
    const cached = this.cache.get(companyId);
    if (cached && cached.expiresAt > this.now()) return cached.value;
    const pending = this.pending.get(companyId);
    if (pending) return pending;
    const lookup = this.lookup(companyId);
    this.pending.set(companyId, lookup);
    try {
      const value = await lookup;
      this.cache.delete(companyId);
      if (this.cache.size >= 2048) this.cache.delete(this.cache.keys().next().value!);
      this.cache.set(companyId, { expiresAt: this.now() + CACHE_TTL_MS, value });
      return value;
    } finally {
      this.pending.delete(companyId);
    }
  }

  private async lookup(companyId: string): Promise<TenantPlacement> {
    const unavailable = () => new TenantPlacementError(503, 'placement_unavailable', 'Workspace placement is temporarily unavailable.', 60);
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(companyId)) throw unavailable();
    const key = companyId.replaceAll('-', '').toLowerCase();
    const database = `t_${key}`;
    const role = `erp_app_${key}`;
    const url = `${this.internalUrl.replace(/\/+$/, '')}/internal/placements/${encodeURIComponent(companyId)}?app=erp`;
    let response: Response;
    try {
      response = await this.fetcher(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${this.secret}`, 'X-Pomelo-App': 'erp' },
        redirect: 'error',
        signal: AbortSignal.timeout(5_000),
      });
    } catch {
      throw unavailable();
    }
    if (response.status === 404) {
      throw new TenantPlacementError(403, 'placement_not_found', 'ERP is unavailable for this workspace.');
    }
    // A 401 rejects the ERP service credential. The user's token was verified separately.
    if (response.status === 401) {
      throw new TenantPlacementError(503, 'placement_unauthorized', 'Workspace placement authentication is unavailable.', 60);
    }
    if (!response.ok) throw unavailable();
    const body = await response.json().catch(() => null) as Record<string, unknown> | null;
    if (body?.companyId !== companyId || body.database !== database || body.role !== role
      || body.schema !== 'erp' || 'password' in body
      || typeof body.host !== 'string' || !/^[a-zA-Z0-9.:_-]{1,253}$/.test(body.host)
      || typeof body.port !== 'number' || !Number.isInteger(body.port) || body.port < 1 || body.port > 65535
      || !STATES.has(body.state)) {
      throw unavailable();
    }
    return {
      companyId,
      database,
      schema: body.schema,
      state: body.state as TenantPlacementState,
      connection: {
        database, host: body.host, port: body.port,
        user: role,
        // Derive only at authentication time, keeping the password out of cached placements.
        password: () => createHmac('sha256', this.secret).update(`pomelo-db-role-v1:${role}`).digest('base64url'),
        ssl: typeof this.ssl === 'object' ? { ...this.ssl, host: body.host } : this.ssl,
      },
    };
  }
}

export function createTenantPlacementResolver(env: NodeJS.ProcessEnv = process.env): TenantPlacementResolver {
  const mode = env.ERP_TENANT_PLACEMENT ?? (env.NODE_ENV === 'production' ? 'pomelo' : 'env');
  if (mode === 'pomelo') {
    const { POMELO_INTERNAL_URL, POMELO_PLACEMENT_SECRET } = env;
    if (!POMELO_INTERNAL_URL || !POMELO_PLACEMENT_SECRET) {
      throw new Error('Pomelo placement requires POMELO_INTERNAL_URL and POMELO_PLACEMENT_SECRET');
    }
    return new PomeloTenantPlacementResolver(POMELO_INTERNAL_URL, POMELO_PLACEMENT_SECRET, tenantTls(env));
  }
  if (mode === 'env' && env.NODE_ENV !== 'production') return new EnvTenantPlacementResolver(env);
  throw new Error('ERP_TENANT_PLACEMENT must be pomelo in production or pomelo/env in development');
}
