import { Router, type Request, type Response } from 'express';
import { AuthLifecycleError } from '../../auth/authErrors';
import { bearerAgentToken, createDatabaseAgentCredentialAuthenticator } from '../../auth/agentAuthentication';
import { PomeloAuthError, type PomeloIdentity, type PomeloVerifier } from '../../auth/pomelo';
import { hasPermission, PERMISSIONS } from '../../auth/permissions';
import type { DB } from '../../data/db';
import type { Scope } from '../../data/repo';
import { withTenantTransaction } from '../../data/tenantTransaction';
import { resolveAgentGrantWithin } from '../../modules/agent/agentIdentity';
import { listFeedback, submitFeedback } from '../../modules/product/feedback';
import { FeedbackError, parseTicketReport, type createPomeloTicketClient } from '../../modules/product/pomeloTicket';
import { getBoundPomeloUser, pomeloCompanyScope } from '../../modules/setup/pomeloProvisioning';
import { apiError, context, requireSession } from '../http';

interface FeedbackRouterOptions {
  verifier: PomeloVerifier;
  client: ReturnType<typeof createPomeloTicketClient>;
}

function handleFeedbackError(res: Response, error: unknown): void {
  if (error instanceof FeedbackError || error instanceof AuthLifecycleError || error instanceof PomeloAuthError) {
    apiError(res, error.status, error.code, error.message);
    return;
  }
  throw error;
}

function mismatch(): never {
  throw new FeedbackError(403, 'pomelo_feedback_identity_mismatch', 'The Pomelo token does not match the authorized account and company.');
}

function listCursor(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1) {
    throw new FeedbackError(400, 'feedback_invalid', 'The feedback page cursor is invalid.');
  }
  return Number(value);
}

function sendSubmission(res: Response, result: Awaited<ReturnType<typeof submitFeedback>>) {
  res.status(result.replayed ? 200 : 201).json(result);
}

export function createFeedbackRouter(db: DB, { verifier, client }: FeedbackRouterOptions) {
  const router = Router();
  router.get('/', async (req, res) => {
    const session = await requireSession(db, req, res);
    if (!session) return;
    const scope = { masterFn: session.masterFn, companyFn: session.activeCompanyFn };
    try {
      if (req.query.scope !== undefined && req.query.scope !== 'own' && req.query.scope !== 'company') {
        throw new FeedbackError(400, 'feedback_invalid', 'The feedback list scope is invalid.');
      }
      const company = req.query.scope === 'company';
      if (company && !await withTenantTransaction(db, scope, (tx) => hasPermission(tx, session, PERMISSIONS.productCasesRead))) {
        throw new FeedbackError(403, 'permission_denied', 'Company feedback permission is required.');
      }
      const actor = company ? undefined : { source: 'human' as const, submitter: String(session.userId) };
      res.json(await listFeedback(db, scope, verifier.issuer, actor, listCursor(req.query.before)));
    } catch (error) {
      handleFeedbackError(res, error);
    }
  });

  router.post('/', async (req, res) => {
    const session = await requireSession(db, req, res);
    if (!session) return;
    const scope = { masterFn: session.masterFn, companyFn: session.activeCompanyFn };
    try {
      const token = req.get('X-Pomelo-Token') ?? '';
      const identity = await verifier.verify(token);
      if (pomeloCompanyScope(identity.company_id).companyFn !== scope.companyFn
        || (await getBoundPomeloUser(db, scope, identity))?.userId !== session.userId) mismatch();
      const report = parseTicketReport(req.body, token);
      sendSubmission(res, await submitFeedback(db, scope, { source: 'human', submitter: String(session.userId) },
        report, req.get('Idempotency-Key'), verifier.issuer, client.reporter(identity, token)));
    } catch (error) {
      handleFeedbackError(res, error);
    }
  });
  return router;
}

export function createAgentFeedbackRouter({
  verifier, client, resolveDb,
}: FeedbackRouterOptions & { resolveDb: (identity: PomeloIdentity, scope: Scope, write: boolean) => Promise<DB> }) {
  const router = Router();

  async function authorize(req: Request, res: Response, write: boolean) {
    const credential = bearerAgentToken(req);
    if (!credential) throw new FeedbackError(401, 'agent_not_authenticated', 'A valid Agent credential is required.');
    const token = req.get('X-Pomelo-Token') ?? '';
    const identity = await verifier.verify(token);
    const scope = pomeloCompanyScope(identity.company_id);
    const db = await resolveDb(identity, scope, write);
    const owner = await getBoundPomeloUser(db, scope, identity);
    if (!owner) mismatch();
    const agent = await createDatabaseAgentCredentialAuthenticator(db, { trackUsage: write }).authenticate({
      bearerToken: credential, requestId: context(res).requestId, method: req.method, path: req.path,
    });
    if (!agent || agent.masterFn !== scope.masterFn || agent.companyFn !== scope.companyFn) {
      throw new FeedbackError(401, 'agent_not_authenticated', 'A valid Agent credential is required.');
    }
    const grant = await withTenantTransaction(db, scope, (tx) => resolveAgentGrantWithin(tx, scope, {
      agentPrincipalId: agent.agentPrincipalId,
      actionName: write ? 'product_case.submit' : 'product_case.read_own',
      permissionKey: write ? PERMISSIONS.productCasesSubmit : PERMISSIONS.productCasesReadOwn,
      requestedScope: write ? { scope: 'company', targetType: 'none' } : undefined,
    }));
    if (grant.ownerUserId !== owner.userId) mismatch();
    return { token, identity, db, scope, grant, actor: { source: 'agent' as const, submitter: String(agent.agentPrincipalId) } };
  }

  router.post('/', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const { token, identity, db, scope, grant, actor } = await authorize(req, res, true);
      const report = parseTicketReport(req.body, token);
      if (Object.keys(report).some((field) => field !== 'priority' && !grant.fields.includes(field))
        || (req.body.priority !== undefined && !grant.fields.includes('priority'))) {
        throw new FeedbackError(403, 'agent_field_denied', 'The report includes a field outside the Agent grant.');
      }
      const result = await submitFeedback(db, scope, actor, report,
        req.get('Idempotency-Key'), verifier.issuer, client.reporter(identity, token));
      // Submission returns the correlation receipt for the ticket just reported.
      sendSubmission(res, result);
    } catch (error) {
      handleFeedbackError(res, error);
    }
  });

  router.get('/', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (req.query.scope !== undefined && req.query.scope !== 'own') {
        throw new FeedbackError(400, 'feedback_invalid', 'Agents can list their own feedback only.');
      }
      const { scope, db, actor, grant } = await authorize(req, res, false);
      const { data, meta } = await listFeedback(db, scope, verifier.issuer, actor, listCursor(req.query.before));
      const allowed = new Set(grant.fields);
      res.json({ data: data.map((row) => Object.fromEntries(Object.entries(row).filter(([field]) => allowed.has(field)))), meta });
    } catch (error) {
      handleFeedbackError(res, error);
    }
  });
  return router;
}
