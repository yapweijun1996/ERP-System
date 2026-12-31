import { and, eq, gt, lt } from 'drizzle-orm';
import type { DB } from '../data/db';
import { pomeloSession } from '../data/schema';
import {
  DEFAULT_ABSOLUTE_TTL_MS, DEFAULT_IDLE_TTL_MS, hashSecret,
  newSessionCredentials, type SessionData,
} from './session';

export function readPomeloSession(db: DB, sessionId: string | undefined, now = new Date()) {
  if (!sessionId) return Promise.resolve(undefined);
  return db.select().from(pomeloSession).where(and(
    eq(pomeloSession.tokenHash, hashSecret(sessionId)),
    gt(pomeloSession.expiresAt, now),
    gt(pomeloSession.idleExpiresAt, now),
  )).limit(1).then(([record]) => record);
}

export async function createPomeloSession(
  db: DB,
  session: SessionData,
  binding: { tenantKey: string; databaseName: string },
  previousSessionId: string | undefined,
) {
  const now = Date.now();
  const credentials = newSessionCredentials();
  await db.transaction(async (tx) => {
    // The idle expiry index also bounds garbage collection for abandoned sessions.
    await tx.delete(pomeloSession).where(lt(pomeloSession.idleExpiresAt, new Date(now)));
    await destroyPomeloSession(tx, previousSessionId);
    await tx.insert(pomeloSession).values({
      ...binding, userId: session.userId, masterFn: session.masterFn, activeCompanyFn: session.activeCompanyFn,
      tokenHash: hashSecret(credentials.sessionId), csrfHash: hashSecret(credentials.csrfToken),
      expiresAt: new Date(now + DEFAULT_ABSOLUTE_TTL_MS), idleExpiresAt: new Date(now + DEFAULT_IDLE_TTL_MS),
    });
  });
  return credentials;
}

export async function destroyPomeloSession(db: DB, sessionId: string | undefined): Promise<void> {
  if (sessionId) await db.delete(pomeloSession).where(eq(pomeloSession.tokenHash, hashSecret(sessionId)));
}

export async function touchPomeloSession(db: DB, record: typeof pomeloSession.$inferSelect): Promise<void> {
  const now = new Date();
  const next = Math.min(record.expiresAt.getTime(), now.getTime() + DEFAULT_IDLE_TTL_MS);
  if (next - record.idleExpiresAt.getTime() < 60_000) return;
  await db.update(pomeloSession).set({ idleExpiresAt: new Date(next) }).where(and(
    eq(pomeloSession.tokenHash, record.tokenHash),
    gt(pomeloSession.idleExpiresAt, now),
    lt(pomeloSession.idleExpiresAt, new Date(next)),
  ));
}

/** Compare-and-set in the platform transaction. The caller must verify live
 * tenant membership and commit its tenant audit before releasing this lock. */
export async function setPomeloSessionCompanyWithin(
  tx: DB, sessionId: string, current: SessionData, targetCompanyFn: string,
) {
  const now = new Date();
  const [updated] = await tx.update(pomeloSession).set({ activeCompanyFn: targetCompanyFn }).where(and(
    eq(pomeloSession.tokenHash, hashSecret(sessionId)),
    eq(pomeloSession.masterFn, current.masterFn),
    eq(pomeloSession.userId, current.userId),
    eq(pomeloSession.activeCompanyFn, current.activeCompanyFn),
    gt(pomeloSession.expiresAt, now), gt(pomeloSession.idleExpiresAt, now),
  )).returning({ tenantKey: pomeloSession.tenantKey });
  return updated;
}
