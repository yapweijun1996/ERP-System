import express, { type Express } from 'express';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { sql } from 'drizzle-orm';
import type { DB } from '../data/db';
import { listCompanies } from '../data/repo';
import { withTenantTransaction } from '../data/tenantTransaction';
import {
  SESSION_COOKIE,
  parseCookies,
  verifyCsrfToken,
} from '../auth/session';
import {
  PLATFORM_SESSION_COOKIE,
  verifyPlatformCsrfToken,
} from '../auth/platformSupport';
import { getPlatformSimulation } from '../auth/platformSimulation';
import {
  getPlatformTenantAccess,
  isSensitivePlatformMutation,
} from '../auth/platformTenantAccess';
import { PERMISSIONS, hasPermission } from '../auth/permissions';
import { isModuleEnabled } from '../auth/moduleAccess';
import { buildDashboard } from './dashboard';
import { readHomeWidgetForSession, listHomeWidgetAccess, HomeWidgetError } from '../auth/homeDashboard';
import { apiError, context, requireSession } from './http';
import { createAdminRouter } from './routes/admin';
import { createAdminAgentsRouter } from './routes/adminAgents';
import { createAuthRouter } from './routes/auth';
import { createResourceRouter } from './routes/resources';
import { parseTokenEncryptionKey } from '../auth/tokenCrypto';
import { createSetupRouter } from './routes/setup';
import { getProductionSetupStatus } from '../modules/setup/setupState';
import { createAccountRouter } from './routes/account';
import { createIntegrationRouter } from './routes/integration';
import { createSettingsRouter } from './routes/settings';
import { createFinanceReportsRouter } from './routes/financeReports';
import { createReportingRouter } from './routes/reporting';
import { createHrRouter } from './routes/hr';
import { createMyRouter } from './routes/my';
import { createDocumentsRouter } from './routes/documents';
import { createExpensePoliciesRouter } from './routes/expensePolicies';
import { createExpenseApprovalsRouter } from './routes/expenseApprovals';
import { createCorporateCardsRouter } from './routes/corporateCards';
import { createAllowancesAdvancesRouter } from './routes/allowancesAdvances';
import { createPayoutProfilesRouter } from './routes/payoutProfiles';
import { createReimbursementBatchesRouter } from './routes/reimbursementBatches';
import { createReimbursementPaymentsRouter } from './routes/reimbursementPayments';
import { createTaxEvidenceRouter } from './routes/taxEvidence';
import { createOnboardingRouter } from './routes/onboarding';
import { createPlatformRouter } from './routes/platform';
import { createCompanyReceiptsRouter } from './routes/companyReceipts';
import { createAgentRouter } from './routes/agent';
import { createProductCasesRouter } from './routes/productCases';
import type { VerifiedProductRelease } from '../modules/product/productCase';
import { createAssistantRouter, type ReceiptAssistantRouterOptions } from './routes/assistant';
import { createKnowledgeRouter } from './routes/knowledge';
import type { AgentCredentialAuthenticator } from '../auth/agentAuthentication';
import { createMcpRouter } from './routes/mcp';
import type { McpAuthorizationAdapter } from './mcpAuthorization';
import type { McpRateLimitPolicy } from './mcpRateLimit';
import { createTenantModuleEntitlementGate } from './moduleEntitlement';
import { createPomeloSatellite, sendPomeloError } from './pomeloSatellite';
import { createWebRouter } from './webStatic';
import {
  configureAuditAttributionStorage,
  runWithAuditAttribution,
  type AuditAttribution,
} from './auditContext';

let auditAttributionStorageConfigured = false;

function ensureAuditAttributionStorage(): void {
  if (auditAttributionStorageConfigured) return;
  configureAuditAttributionStorage(new AsyncLocalStorage<AuditAttribution>());
  auditAttributionStorageConfigured = true;
}

export interface AppOptions {
  secureCookies?: boolean;
  trustProxy?: boolean;
  tokenEncryptionKey?: string;
  publicUrl?: string;
  revision?: string;
  /** Independent Agent issuer adapter; never falls back to the human session. */
  agentAuthenticator?: AgentCredentialAuthenticator;
  /** Independent MCP OAuth/OIDC resource-server adapter; never falls back to a browser session. */
  mcpAuthorization?: McpAuthorizationAdapter;
  /** Issuer advertised by the MCP Protected Resource Metadata document. */
  mcpIssuer?: string;
  /** Exact MCP resource audience. Defaults to publicUrl + /api/mcp/v1. */
  mcpResourceUri?: string;
  /** Process-local development guard; production should enforce the same policy at a shared gateway/store. */
  mcpRateLimit?: McpRateLimitPolicy;
  /** Bounded pilot intake; process-local limits require a single API instance. */
  productCaseRateLimit?: {
    perAgent?: McpRateLimitPolicy;
    perCompany?: McpRateLimitPolicy;
  };
  /** Test-only release verifier; production uses the public release manifest and asset verifier. */
  productCaseReleaseVerifier?: (revision: string) => Promise<VerifiedProductRelease>;
  /** Exact server-approved egress hosts for OpenAI-compatible Agent providers. */
  agentAllowedEgressHosts?: readonly string[];
  /** Server-owned Receipt assistant adapter; absent means the assistant is unavailable. */
  receiptAssistant?: ReceiptAssistantRouterOptions;
  pomelo?: ReturnType<typeof createPomeloSatellite>;
  webDist?: string;
}

const CSRF_EXEMPT_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/invitations/actions/accept',
  '/api/auth/password-reset/actions/request',
  '/api/auth/password-reset/actions/confirm',
  '/api/setup/actions/complete',
  '/api/setup/platform-superadmin/actions/complete',
  // Agent calls use their own bearer issuer and never use browser CSRF state.
  '/api/agent/actions',
  '/api/agent/cases',
  // MCP calls use their own bearer issuer and never use browser CSRF state.
  '/api/mcp/v1',
]);

function platformSessionToken(req: express.Request): string | undefined {
  const authorization = req.header('authorization');
  if (authorization?.startsWith('Bearer ')) {
    const bearer = authorization.slice('Bearer '.length).trim();
    if (bearer) return bearer;
  }
  return parseCookies(req.headers.cookie)[PLATFORM_SESSION_COOKIE];
}

export function createApp(platformDb: DB, options: AppOptions = {}): Express {
  ensureAuditAttributionStorage();
  const app = express();
  const db = options.pomelo?.db ?? platformDb;
  const webDist = options.webDist ?? (process.env.ERP_SERVE_WEB === '1'
    ? fileURLToPath(new URL('../../web/dist/', import.meta.url))
    : undefined);
  const releaseRevision = options.revision?.trim() || 'unknown';
  if (options.trustProxy) app.set('trust proxy', 1);
  app.use((req, res, next) => {
    const incoming = req.header('x-request-id');
    const requestId = incoming && incoming.length <= 128 ? incoming : randomUUID();
    res.locals.erpContext = { requestId };
    res.setHeader('x-request-id', requestId);
    if (webDist) res.setHeader('Content-Security-Policy', "frame-ancestors 'self' https://os.pomelostem.com");
    next();
  });
  if (options.pomelo) {
    app.use(['/api/feedback', '/api/agent/feedback'], express.json({ limit: '2200kb' }));
  }
  app.use('/api/agent/cases', express.json({ limit: '8kb' }));
  app.use(express.json({ limit: '1mb' }));

  if (options.pomelo) {
    app.get('/api/setup/status', (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ authMode: 'pomelo', sessionCookiePresent: Boolean(parseCookies(req.headers.cookie)[SESSION_COOKIE]) });
    });
    app.use('/api', options.pomelo.router, options.pomelo.gate, options.pomelo.companies);
    app.use('/api/feedback', options.pomelo.feedback);
  }


  // A valid platform session gains tenant access only through one explicit,
  // active exact-user simulation or elevated tenant-access window. In both
  // cases target SessionData replaces rather than augments tenant identity,
  // while AsyncLocalStorage preserves the real Platform principal for every
  // existing appendAudit call reached by the request.
  app.use(async (req, res, next) => {
    if (options.pomelo || !req.path.startsWith('/api/') || req.path === '/api/platform' || req.path.startsWith('/api/platform/')) {
      next();
      return;
    }
    try {
      const token = platformSessionToken(req);
      const simulation = await getPlatformSimulation(db, token, { touch: false });
      if (simulation) {
        context(res).platformSimulation = simulation;
        runWithAuditAttribution({ platformPrincipalId: simulation.platformPrincipalId }, () => next());
        return;
      }
      const tenantAccess = await getPlatformTenantAccess(db, token, { touch: false });
      if (!tenantAccess) { next(); return; }
      context(res).platformTenantAccess = tenantAccess;
      runWithAuditAttribution({ platformPrincipalId: tenantAccess.platformPrincipalId }, () => next());
    } catch (error) {
      next(error);
    }
  });

  app.use(async (req, res, next) => {
    // Platform routes authenticate with their separate bearer session and run
    // their own platform-CSRF check; a tenant erp_session must never be used
    // as a platform credential or become their CSRF authority.
    if (options.pomelo || req.path === '/api/platform' || req.path.startsWith('/api/platform/')) {
      next();
      return;
    }
    if (
      ['GET', 'HEAD', 'OPTIONS'].includes(req.method)
      || !req.path.startsWith('/api/')
      || CSRF_EXEMPT_PATHS.has(req.path)
      || /^\/api\/agent\/cases\/\d+\/evidence$/.test(req.path)
    ) {
      next();
      return;
    }
    const simulation = context(res).platformSimulation;
    const tenantAccess = context(res).platformTenantAccess;
    const cookies = parseCookies(req.headers.cookie);
    const valid = simulation || tenantAccess
      ? await verifyPlatformCsrfToken(
        db,
        platformSessionToken(req),
        req.header('x-platform-csrf-token'),
      )
      : await verifyCsrfToken(
        db,
        cookies[SESSION_COOKIE],
        req.header('x-csrf-token'),
      );
    if (!valid) {
      apiError(res, 403, 'csrf_invalid', 'A valid CSRF token is required.');
      return;
    }
    next();
  });

  // Elevated Platform Admin uses ordinary tenant authorization for every
  // command. This extra gate protects only the centrally classified sensitive
  // mutation surface; it never replaces downstream workflow/business checks.
  app.use((req, res, next) => {
    const access = context(res).platformTenantAccess;
    if (!access || !isSensitivePlatformMutation(req.method, req.path)) {
      next();
      return;
    }
    if (!access.breakGlass) {
      apiError(
        res,
        403,
        'platform_break_glass_required',
        'Unlock sensitive Platform Admin mutations for this Company before continuing.',
      );
      return;
    }
    next();
  });

  app.get('/health', async (_req, res) => {
    try {
      await platformDb.execute(options.pomelo ? sql`select 1 from pomelo_session limit 0` : sql`select 1`);
      res.json({
        status: 'ok',
        service: 'erp-system-api',
        revision: releaseRevision,
        time: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({
        status: 'unavailable',
        service: 'erp-system-api',
        revision: releaseRevision,
      });
    }
  });

  app.get('/api/setup/status', async (_req, res) => {
    res.json(await getProductionSetupStatus(db));
  });
  app.use('/api/setup', createSetupRouter(db, {
    secureCookies: options.secureCookies ?? false,
  }));

  const lifecycle = options.tokenEncryptionKey ? {
    tokenEncryptionKey: parseTokenEncryptionKey(options.tokenEncryptionKey),
    publicUrl: options.publicUrl ?? 'http://127.0.0.1:4173',
  } : undefined;

  app.use('/api/auth', createAuthRouter(db, {
    secureCookies: options.secureCookies ?? false,
    lifecycle,
    pomeloMode: Boolean(options.pomelo),
  }));

  app.use('/api/platform', createPlatformRouter(db, {
    secureCookies: options.secureCookies ?? false,
  }));
  // This route must run before the human-session module gate. The Agent
  // dispatcher derives its tenant from the independently authenticated issuer
  // and checks the module entitlement inside the same tenant transaction.
  app.use('/api/agent', createAgentRouter(db, {
    authenticator: options.agentAuthenticator,
    caseRateLimit: options.productCaseRateLimit,
  }));
  app.use('/api/knowledge', createKnowledgeRouter(db));
  // MCP follows the same independent bearer boundary as Agent. The route
  // remains before the human-session module gate; its dispatcher performs the
  // tenant/module/grant checks inside the authenticated tenant transaction.
  app.use(createMcpRouter(db, {
    authorization: options.mcpAuthorization,
    issuer: options.mcpIssuer,
    resourceUri: options.mcpResourceUri,
    publicUrl: options.publicUrl,
    rateLimit: options.mcpRateLimit,
  }));
  app.use(createTenantModuleEntitlementGate(db));
  app.use('/api/assistant', createAssistantRouter(db, options.receiptAssistant));
  app.use('/api/admin', createAdminAgentsRouter(db));
  app.use('/api/product-cases', createProductCasesRouter(db, {
    releaseRevision,
    publicUrl: options.publicUrl,
    releaseVerifier: options.productCaseReleaseVerifier,
  }));
  app.use('/api/admin', createAdminRouter(db, { lifecycle }));
  app.use('/api/account', createAccountRouter(db));
  app.use('/api/integration', createIntegrationRouter(db, lifecycle?.tokenEncryptionKey, {
    agentAllowedEgressHosts: options.agentAllowedEgressHosts,
  }));
  app.use('/api/settings', createSettingsRouter(db));
  app.use('/api/hr', createHrRouter(db, {
    tokenEncryptionKey: lifecycle?.tokenEncryptionKey,
  }));
  app.use('/api/my', createMyRouter(db, {
    payoutEncryptionKey: lifecycle?.tokenEncryptionKey,
  }));
  app.use('/api/documents', createDocumentsRouter(db));
  app.use('/api/expense-policies', createExpensePoliciesRouter(db));
  app.use('/api/expense-approvals', createExpenseApprovalsRouter(db));
  app.use('/api/corporate-cards', createCorporateCardsRouter(db));
  app.use('/api/expense-settlements', createAllowancesAdvancesRouter(db));
  app.use('/api/payout-profiles', createPayoutProfilesRouter(db, {
    payoutEncryptionKey: lifecycle?.tokenEncryptionKey,
  }));
  app.use('/api/reimbursement-batches', createReimbursementBatchesRouter(db));
  app.use('/api/reimbursement-payments', createReimbursementPaymentsRouter(db, {
    encryptionKey: lifecycle?.tokenEncryptionKey,
  }));
  app.use('/api/tax-evidence', createTaxEvidenceRouter(db));
  app.use('/api/company-receipts', createCompanyReceiptsRouter(db));
  app.use('/api/finance', createFinanceReportsRouter(db));
  app.use('/api/reporting', createReportingRouter(db));
  app.use('/api/onboarding', createOnboardingRouter(db));

  app.get('/api/dashboard', async (req, res) => {
    const session = await requireSession(db, req, res);
    if (!session) return;
    if (!await hasPermission(db, session, PERMISSIONS.dashboardRead)) {
      apiError(res, 403, 'permission_denied', 'You cannot read this dashboard.');
      return;
    }
    const scope = {
      masterFn: session.masterFn,
      companyFn: session.activeCompanyFn,
    };
    const allowed = context(res).pomeloGroup?.companyFns;
    if (req.query.view === 'shell') {
      const companies = await withTenantTransaction(db, scope, tx => listCompanies(tx, scope.masterFn, allowed));
      const homeWidgets = await listHomeWidgetAccess(db, session);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ scope, companies, homeWidgets });
      return;
    }
    const salesRead = await hasPermission(db, session, PERMISSIONS.salesRead);
    const financeRead = await hasPermission(db, session, PERMISSIONS.financeRead);
    const inventoryRead = await hasPermission(db, session, PERMISSIONS.inventoryRead);
    res.json(await withTenantTransaction(db, scope, async (tx) => {
      const access = {
        sales: salesRead && await isModuleEnabled(tx, scope.masterFn, scope.companyFn, 'sales'),
        finance: financeRead && await isModuleEnabled(tx, scope.masterFn, scope.companyFn, 'finance'),
        inventory: inventoryRead && await isModuleEnabled(tx, scope.masterFn, scope.companyFn, 'inventory'),
      };
      return buildDashboard(tx, scope.masterFn, scope.companyFn, access, new Date(), allowed);
    }));
  });

  app.get('/api/dashboard/widgets/:widget', async (req, res) => {
    const session = await requireSession(db, req, res);
    if (!session) return;
    try {
      res.setHeader('Cache-Control', 'no-store');
      res.json(await readHomeWidgetForSession(db, session, req.params.widget, req.query.month, req.query.months));
    } catch (error) {
      if (error instanceof HomeWidgetError) {
        apiError(res, error.status, error.code, error.message);
        return;
      }
      throw error;
    }
  });

  app.use('/api', createResourceRouter(db));

  if (webDist) app.use(createWebRouter(webDist));

  app.use((_req, res) => {
    apiError(res, 404, 'route_not_found', 'API route not found.');
  });

  app.use((
    error: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    if (!res.headersSent) {
      if (options.pomelo && sendPomeloError(res, error)) return;
      const httpError = error as { status?: number; type?: string };
      if (httpError.status === 400 && httpError.type === 'entity.parse.failed') {
        apiError(res, 400, 'invalid_json', 'Request body is not valid JSON.');
        return;
      }
      if (httpError.status === 413 && httpError.type === 'entity.too.large') {
        apiError(res, 413, 'request_too_large', 'Request body exceeds the allowed size.');
        return;
      }
    }
    console.error(`[erp-system-api] request ${context(res).requestId} failed`,
      options.pomelo && error instanceof Error ? error.name : error);
    if (!res.headersSent) {
      apiError(res, 500, 'internal_error', 'The request could not be completed.');
    }
  });

  return app;
}
