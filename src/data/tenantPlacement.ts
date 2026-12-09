import { createHash } from 'node:crypto';

export type TenantPlacementState = 'active' | 'provisioning' | 'suspended';

export interface TenantPlacement {
  companyId: string;
  database: string;
  schema: string;
  connectionUrl?: string;
  host?: string;
  state: TenantPlacementState;
}

export interface TenantPlacementResolver {
  resolveTenantPlacement(companyId: string): Promise<TenantPlacement>;
}

const SAFE_SCHEMA = /^[a-z_][a-z0-9_]{0,62}$/;

export function tenantDatabaseSlug(companyId: string): string {
  const normalized = companyId.trim();
  if (!normalized || normalized.length > 256) throw new Error('Invalid Pomelo company id');
  const readable = normalized.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const digest = createHash('sha256').update(normalized).digest('hex').slice(0, 16);
  const value = `t_${(readable || 'company').slice(0, 44)}_${digest}`;
  if (!/^[a-z0-9_]{1,63}$/.test(value)) throw new Error('Tenant database name is unsafe');
  return value;
}

function templateValue(template: string | undefined, name: string, value: string): string {
  if (!template) throw new Error(`${name} is required for tenant placement`);
  return template.replaceAll('{database}', value).replaceAll('{tenant}', value);
}

export class EnvTenantPlacementResolver implements TenantPlacementResolver {
  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {}

  async resolveTenantPlacement(companyId: string): Promise<TenantPlacement> {
    const database = templateValue(this.env.ERP_TENANT_DB_NAME_TEMPLATE, 'ERP_TENANT_DB_NAME_TEMPLATE', tenantDatabaseSlug(companyId));
    const schema = this.env.ERP_TENANT_SCHEMA?.trim() || 'erp';
    if (!SAFE_SCHEMA.test(schema)) throw new Error('ERP_TENANT_SCHEMA must be a safe PostgreSQL identifier');
    return {
      companyId,
      database,
      schema,
      connectionUrl: this.env.ERP_TENANT_DB_URL_TEMPLATE
        ? templateValue(this.env.ERP_TENANT_DB_URL_TEMPLATE, 'ERP_TENANT_DB_URL_TEMPLATE', database)
        : undefined,
      state: 'active',
    };
  }
}

export interface PomeloPlacementFetcher {
  (url: string, init?: RequestInit): Promise<Response>;
}

export class PomeloTenantPlacementResolver implements TenantPlacementResolver {
  private readonly cache = new Map<string, { expiresAt: number; value: TenantPlacement }>();
  constructor(
    private readonly internalUrl: string,
    private readonly secret: string,
    private readonly fetcher: PomeloPlacementFetcher = fetch,
    private readonly ttlMs = 60_000,
  ) {}

  async resolveTenantPlacement(companyId: string): Promise<TenantPlacement> {
    const cached = this.cache.get(companyId);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    const url = `${this.internalUrl.replace(/\/$/, '')}/internal/placements/${encodeURIComponent(companyId)}?app=erp`;
    const response = await this.fetcher(url, { headers: { authorization: `Bearer ${this.secret}` } });
    if (!response.ok) throw new Error(`Pomelo placement lookup failed (${response.status})`);
    const body = await response.json() as Partial<TenantPlacement>;
    if (body.database == null || body.schema == null || !['active', 'provisioning', 'suspended'].includes(body.state ?? '')) {
      throw new Error('Pomelo placement response is invalid');
    }
    const value: TenantPlacement = {
      companyId, database: body.database, schema: body.schema,
      connectionUrl: body.connectionUrl, host: body.host,
      state: body.state as TenantPlacementState,
    };
    this.cache.set(companyId, { expiresAt: Date.now() + this.ttlMs, value });
    return value;
  }
}

export function createTenantPlacementResolver(env: NodeJS.ProcessEnv = process.env): TenantPlacementResolver {
  if ((env.ERP_TENANT_PLACEMENT ?? 'env') === 'pomelo') {
    if (!env.POMELO_INTERNAL_URL || !env.POMELO_PLACEMENT_SECRET) throw new Error('Pomelo placement requires POMELO_INTERNAL_URL and POMELO_PLACEMENT_SECRET');
    return new PomeloTenantPlacementResolver(env.POMELO_INTERNAL_URL, env.POMELO_PLACEMENT_SECRET);
  }
  return new EnvTenantPlacementResolver(env);
}

