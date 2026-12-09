import { and, desc, eq, isNotNull, lt } from 'drizzle-orm';
import type { DB } from '../../data/db';
import type { Scope } from '../../data/repo';
import { feedbackReference } from '../../data/schema/productFeedback';
import { withTenantTransaction } from '../../data/tenantTransaction';
import { FeedbackError, pomeloTicketUrl, type TicketReceipt, type TicketReport } from './pomeloTicket';

export interface FeedbackSubmitter {
  source: 'human' | 'agent';
  submitter: string;
}

type ReferenceRow = typeof feedbackReference.$inferSelect;

export async function feedbackDigest(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function projection(row: ReferenceRow, issuer: string) {
  return {
    id: row.id, kind: row.kind, subject: row.subject, source: row.source,
    ticketId: row.ticketId!, ticketNumber: row.ticketNumber!, status: row.status!,
    ticketUrl: pomeloTicketUrl(issuer, row.ticketId!), createdAt: row.createdAt,
  };
}

export async function submitFeedback(
  db: DB, scope: Scope, actor: FeedbackSubmitter, report: TicketReport, key: unknown,
  issuer: string, send: (report: TicketReport, key: string) => Promise<TicketReceipt>,
) {
  if (typeof key !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{15,127}$/.test(key)) {
    throw new FeedbackError(400, 'feedback_idempotency_key_invalid', 'A valid Idempotency-Key is required.');
  }
  const [idempotencyHash, payloadDigest] = await Promise.all([
    feedbackDigest(JSON.stringify(['erp-feedback-v1', scope.masterFn, scope.companyFn, actor.source, actor.submitter, key])),
    feedbackDigest(JSON.stringify(report)),
  ]);
  const table = feedbackReference;
  const sameSubmission = and(
    eq(table.masterFn, scope.masterFn), eq(table.companyFn, scope.companyFn),
    eq(table.source, actor.source), eq(table.submitter, actor.submitter), eq(table.idempotencyHash, idempotencyHash),
  );

  // Persist correlation first so a crash after the upstream call can reconcile with the same key.
  await withTenantTransaction(db, scope, async (tx) => {
    await tx.insert(table).values({
      ...scope, ...actor, kind: report.kind, subject: report.subject, idempotencyHash, payloadDigest,
      evidenceSummary: `page_context=${Boolean(report.pageUrl)}; screenshots=${report.screenshots?.length ?? 0}`,
    }).onConflictDoNothing({
      target: [table.masterFn, table.companyFn, table.source, table.submitter, table.idempotencyHash],
    });
  });
  return withTenantTransaction(db, scope, async (tx) => {
    // The bounded remote call holds this reference lock to serialize concurrent replay across replicas.
    const [row] = await tx.select().from(table).where(sameSubmission).for('update');
    if (row.payloadDigest !== payloadDigest) {
      throw new FeedbackError(409, 'feedback_idempotency_conflict', 'This key was used for a different feedback report.');
    }
    if (row.ticketId) return { data: projection(row, issuer), replayed: true };
    const receipt = await send(report, idempotencyHash);
    const [saved] = await tx.update(table).set(receipt).where(sameSubmission).returning();
    return { data: projection(saved, issuer), replayed: false };
  });
}

export async function listFeedback(
  db: DB, scope: Scope, issuer: string, actor?: FeedbackSubmitter, before?: number,
) {
  const table = feedbackReference;
  const rows = await withTenantTransaction(db, scope, (tx) => tx.select().from(table).where(and(
    eq(table.masterFn, scope.masterFn), eq(table.companyFn, scope.companyFn), isNotNull(table.ticketId),
    actor ? eq(table.source, actor.source) : undefined,
    actor ? eq(table.submitter, actor.submitter) : undefined,
    before === undefined ? undefined : lt(table.id, before),
  )).orderBy(desc(table.id)).limit(51));
  const data = rows.slice(0, 50).map((row) => projection(row, issuer));
  return { data, meta: { nextBefore: rows.length > 50 ? data.at(-1)!.id : null } };
}
