import { Router, type Request, type RequestHandler } from 'express';
import { z } from 'zod';
import { hasPermission, PERMISSIONS } from '../auth/permissions';
import { setTenantContext } from '../data/tenantTransaction';
import { dispatchAction, ActionDispatchError } from './actionDispatcher';
import { appendAudit } from './audit';
import { PomeloAuthError, PomeloVerifier, bearerToken } from '../auth/pomelo';
import { createPomeloSession, destroyPomeloSession, readPomeloSession, setPomeloSessionCompanyWithin, touchPomeloSession } from '../auth/pomeloSession';
import {
  CSRF_COOKIE, DEFAULT_ABSOLUTE_TTL_MS, SESSION_COOKIE, parseCookies, secretsMatch,
} from '../auth/session';
import type { DB } from '../data/db';
import { createPlacedDb, createRequestDb } from '../data/placedDb';
import { createTenantMigrator } from '../data/tenantMigration';
import {
  assertTenantAvailable, createTenantPlacementResolver, TenantPlacementError, type TenantPlacement,
  type TenantPlacementResolver,
} from '../data/tenantPlacement';
import { TenantPoolManager } from '../data/tenantPool';
import { provisionDevTenant } from '../data/tenantProvisioning';
import { createPomeloCompanyWithin, getPomeloUser, pomeloGroupAccess, provisionPomeloIdentityWithin } from '../modules/setup/pomeloProvisioning';
import { apiError, context, requireSession } from './http';
import { createAgentFeedbackRouter, createFeedbackRouter } from './routes/feedback';
import { createPomeloTicketClient } from '../modules/product/pomeloTicket';

export interface PomeloSatelliteOptions {
  verifier?: PomeloVerifier;
  resolver?: TenantPlacementResolver;
  pools?: TenantPoolManager;
  country?: 'SG' | 'MY';
  secureCookies?: boolean;
  companyMcpUrl?: string;
  companyMcpCompanyId?: string;
  ticketFetch?: typeof fetch;
}

const SWITCH = '/auth/session/actions/switch-company';
const newCompany = z.strictObject({
  name: z.string().trim().min(1).max(160),
  country: z.enum(['SG', 'MY']),
  language: z.enum(['en', 'ms', 'zh', 'ja', 'vi']).default('en'),
});
const switchTarget = z.strictObject({ companyFn: z.string().trim().min(1).max(160) });
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function sessionCookie(req: Request): string | undefined {
  return parseCookies(req.headers.cookie)[SESSION_COOKIE];
}

export function createPomeloSatellite(platformDb: DB, options: PomeloSatelliteOptions = {}) {
  const verifier = options.verifier ?? new PomeloVerifier();
  const client = createPomeloTicketClient(verifier.issuer, {
    template: options.companyMcpUrl ?? process.env.ERP_POMELO_COMPANY_MCP_URL,
    fixedCompanyId: options.companyMcpCompanyId ?? process.env.ERP_POMELO_COMPANY_MCP_COMPANY_ID,
    fetcher: options.ticketFetch,
  });
  const resolver = options.resolver ?? createTenantPlacementResolver();
  const country = options.country ?? process.env.ERP_POMELO_DEFAULT_COUNTRY ?? 'SG';
  if (country !== 'SG' && country !== 'MY') throw new Error('ERP_POMELO_DEFAULT_COUNTRY must be SG or MY');
  const pools = options.pools ?? new TenantPoolManager();
  const migrate = createTenantMigrator(pools);
  const { db, run } = createRequestDb();
  const cookie = { sameSite: 'strict' as const, secure: options.secureCookies ?? false, path: '/' };
  const router = Router();

  async function resolve(companyId: string): Promise<TenantPlacement> {
    const placement = await resolver.resolveTenantPlacement(companyId);
    if (placement.companyId !== companyId) {
      throw new PomeloAuthError(403, 'workspace_placement_mismatch', 'This workspace placement could not be verified.');
    }
    return placement;
  }

  router.post('/auth/pomelo/session', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = bearerToken(req.get('authorization'));
    if (!token) throw new PomeloAuthError(401, 'pomelo_auth_required', 'A Pomelo access token is required.');
    // A sign-in reconciles group grants even when Pomelo reuses the token.
    const identity = await verifier.verify(token, { fresh: true });
    const placement = await resolve(identity.company_id);
    assertTenantAvailable(placement);
    await provisionDevTenant(placement);
    await migrate(placement);

    const tenantDb = createPlacedDb(pools, placement);
    const session = await tenantDb.transaction((tx) => provisionPomeloIdentityWithin(tx, identity, {
      country, readOnly: placement.state === 'read_only', requestId: context(res).requestId,
    }));
    const credentials = await createPomeloSession(
      platformDb, session, { tenantKey: placement.companyId, databaseName: placement.database }, sessionCookie(req),
    );
    const cookieAge = { ...cookie, maxAge: DEFAULT_ABSOLUTE_TTL_MS };
    res.cookie(SESSION_COOKIE, credentials.sessionId, { ...cookieAge, httpOnly: true });
    res.cookie(CSRF_COOKIE, credentials.csrfToken, cookieAge);
    res.json(session);
  });

  router.post('/auth/logout', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const sessionId = sessionCookie(req);
    const record = await readPomeloSession(platformDb, sessionId);
    if (record && !secretsMatch(record.csrfHash, req.get('x-csrf-token') ?? '')) {
      apiError(res, 403, 'csrf_invalid', 'A valid CSRF token is required.');
      return;
    }
    await destroyPomeloSession(platformDb, sessionId);
    res.clearCookie(SESSION_COOKIE, { ...cookie, httpOnly: true });
    res.clearCookie(CSRF_COOKIE, cookie);
    res.json({ data: { ok: true }, meta: {} });
  });

  router.use('/agent/feedback', createAgentFeedbackRouter({
    verifier, client,
    async resolveDb(identity, scope, write) {
      const placement = await resolve(identity.company_id);
      assertTenantAvailable(placement, write);
      await migrate(placement, true);
      return createPlacedDb(pools, placement, scope);
    },
  }));

  const gate: RequestHandler = async (req, res, next) => {
    const route = req.path.toLowerCase().replace(/\/+$/, '');
    // Legacy Platform/password endpoints and independent machine issuers have
    // their own authentication boundaries. The satellite is a human SSO realm.
    if (/^\/(?:agent|mcp|platform|setup|product-cases)(?:\/|$)/.test(route)
      || (/^\/auth(?:\/|$)/.test(route) && route !== '/auth/session'
        && !(req.method === 'POST' && route === SWITCH))) {
      apiError(res, 404, 'route_not_found', 'API route not found.');
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    const sessionId = sessionCookie(req);
    const record = await readPomeloSession(platformDb, sessionId);
    if (!record) {
      apiError(res, 401, 'not_authenticated', 'Sign in with Pomelo.');
      return;
    }
    const write = !READ_METHODS.has(req.method);
    if (write && !secretsMatch(record.csrfHash, req.get('x-csrf-token') ?? '')) {
      apiError(res, 403, 'csrf_invalid', 'A valid CSRF token is required.');
      return;
    }

    const expected = req.get('x-erp-expected-company');
    if (write && expected && expected !== record.activeCompanyFn) {
      apiError(res, 409, 'session_changed', 'Refresh the active company before making changes.');
      return;
    }
    const placement = await resolve(record.tenantKey);
    if (placement.database !== record.databaseName) {
      apiError(res, 401, 'workspace_placement_changed', 'Workspace placement changed. Sign in with Pomelo again.');
      return;
    }
    assertTenantAvailable(placement, write);
    await migrate(placement, true);
    const scope = { masterFn: record.masterFn, companyFn: record.activeCompanyFn };
    const tenantDb = createPlacedDb(pools, placement, scope);
    const { session, group } = await tenantDb.transaction(async tx => ({
      session: await getPomeloUser(tx, scope, record.userId),
      group: await pomeloGroupAccess(tx, record.tenantKey, scope, record.userId),
    }));
    if (!session || !group) {
      apiError(res, 401, 'not_authenticated', 'Sign in with Pomelo.');
      return;
    }
    await touchPomeloSession(platformDb, record);
    context(res).sessionId = sessionId;
    context(res).session = session;
    context(res).pomeloGroup = group;
    run(tenantDb, next);
  };

  const companies = Router();
  companies.post('/settings/companies', async (req, res) => {
    const session = await requireSession(db, req, res);
    if (!session) return;
    const { pomeloGroup, requestId } = context(res);
    if (!pomeloGroup?.owner) throw new PomeloAuthError(403, 'permission_denied', 'Group owner access is required.');
    const parsed = newCompany.safeParse(req.body);
    if (!parsed.success) throw new PomeloAuthError(400, 'invalid_request', 'Provide a company name and an SG or MY country code.');
    const result = await dispatchAction({
      db, session, resource: 'settings/companies', resourceId: 1, action: 'create', payload: parsed.data,
      idempotencyKey: req.header('idempotency-key'), requestId,
    }, {
      permission: PERMISSIONS.settingsManage, idempotency: 'required', audit: 'none',
      execute: tx => createPomeloCompanyWithin(tx, session, pomeloGroup.main, parsed.data, requestId),
    });
    if (result.replayed) res.setHeader('Idempotency-Replayed', 'true');
    res.status(result.status).json(result.body);
  });

  companies.post(SWITCH, async (req, res) => {
    const session = await requireSession(db, req, res);
    if (!session) return;
    const { pomeloGroup, sessionId, requestId } = context(res);
    const target = switchTarget.safeParse(req.body);
    if (!target.success) throw new PomeloAuthError(400, 'invalid_request', 'Provide only the target companyFn.');
    const { companyFn } = target.data;
    const denied = new PomeloAuthError(403, 'company_access_denied', 'You cannot switch to this company.');
    if (!sessionId || !pomeloGroup?.owner || !pomeloGroup.companyFns.includes(companyFn)) throw denied;
    const changed = await platformDb.transaction(async index => {
      const record = await setPomeloSessionCompanyWithin(index, sessionId, session, companyFn);
      if (!record) throw new PomeloAuthError(409, 'session_changed', 'Refresh the active session before switching.');
      return db.transaction(async tx => {
        if (!await hasPermission(tx, session, PERMISSIONS.companySwitch)) throw denied;
        const targetScope = { masterFn: session.masterFn, companyFn };
        const access = await pomeloGroupAccess(tx, record.tenantKey, targetScope, session.userId);
        if (!access?.owner || !access.companyFns.includes(session.activeCompanyFn)) throw denied;
        await setTenantContext(tx, targetScope);
        const user = await getPomeloUser(tx, targetScope, session.userId);
        if (!user) throw denied;
        await appendAudit(tx, {
          ...targetScope, actorUserId: session.userId, requestId, entity: 'app_session', action: 'switch_company',
          before: { activeCompanyFn: session.activeCompanyFn }, after: { activeCompanyFn: companyFn },
        });
        return user;
      });
    });
    res.json({ data: changed, meta: {} });
  });

  return { db, router, gate, companies, feedback: createFeedbackRouter(db, { verifier, client }), close: () => pools.close() };
}

export function sendPomeloError(res: import('express').Response, error: unknown): boolean {
  if (error instanceof TenantPlacementError || error instanceof PomeloAuthError || error instanceof ActionDispatchError) {
    if (error instanceof TenantPlacementError && error.retryAfter != null) {
      res.setHeader('Retry-After', String(error.retryAfter));
    }
    apiError(res, error.status, error.code, error.message);
    return true;
  }
  const pgError = error as { code?: string; cause?: { code?: string } } | null;
  if (pgError?.code === '25006' || pgError?.cause?.code === '25006') {
    apiError(res, 403, 'workspace_read_only', 'This workspace is read-only. Changes are currently unavailable.');
    return true;
  }
  return false;
}
