// Durable database-backed sessions. Only hashes of the bearer session and CSRF
// tokens are stored, so a database read does not reveal reusable credentials.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { and, eq, gt, isNull, lt, or } from 'drizzle-orm';
import type { DB } from '../data/db';
import { appSession, appUser, company, userCompany } from '../data/schema';

export const SESSION_COOKIE = 'erp_session';
export const CSRF_COOKIE = 'erp_csrf';
export const DEFAULT_ABSOLUTE_TTL_MS = 8 * 60 * 60 * 1000;
export const DEFAULT_IDLE_TTL_MS = 30 * 60 * 1000;
/** Opt-in trusted-device session: the browser still holds only an HttpOnly
 * session cookie; the password and bearer token never enter browser storage. */
export const REMEMBERED_ABSOLUTE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const REMEMBERED_IDLE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const NORMAL_SESSION_PREFIX = 's_';
const REMEMBERED_SESSION_PREFIX = 'r_';

export interface SessionData {
  userId: number;
  masterFn: string;
  activeCompanyFn: string;
  tenantKey?: string;
  username: string;
  email: string | null;
  fullName: string | null;
  /** Current company authorization freshness marker. It is informational and
   * never replaces backend permission evaluation. */
  authorizationVersion?: number;
  /** Always populated by getSession; optional keeps domain/test synthetic
   * sessions source-compatible while they migrate to the richer identity. */
  accountState?: 'preactivated' | 'active' | 'offboarded';
  passwordChangeRequired?: boolean;
  /** Set only while a Superadmin session is viewing a linked employee account. */
  impersonatorUserId?: number;
  impersonatedAt?: Date;
}

export interface NewSessionData extends SessionData {
  userAgent?: string;
  absoluteTtlMs?: number;
  idleTtlMs?: number;
  rememberedDevice?: boolean;
}

export interface CreatedSession {
  sessionId: string;
  csrfToken: string;
  expiresAt: Date;
}

function newToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function hashSecret(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function secretsMatch(expectedHash: string, rawValue: string): boolean {
  const actual = Buffer.from(hashSecret(rawValue), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function newSessionCredentials(rememberedDevice = false) {
  return {
    sessionId: `${rememberedDevice ? REMEMBERED_SESSION_PREFIX : NORMAL_SESSION_PREFIX}${newToken()}`,
    csrfToken: newToken(),
  };
}

export async function createSession(db: DB, data: NewSessionData): Promise<CreatedSession> {
  const now = new Date();
  const absoluteTtlMs = data.absoluteTtlMs ?? DEFAULT_ABSOLUTE_TTL_MS;
  const idleTtlMs = Math.min(data.idleTtlMs ?? DEFAULT_IDLE_TTL_MS, absoluteTtlMs);
  const expiresAt = new Date(now.getTime() + absoluteTtlMs);
  /* Keep the remembered-device discriminator in the opaque bearer token
   * rather than adding a database column. The prefix is not a credential and
   * changing it invalidates the hash, so the client cannot upgrade a normal
   * session; existing rows still use the expiry heuristic below during the
   * rolling upgrade. */
  const { sessionId, csrfToken } = newSessionCredentials(data.rememberedDevice);

  const [assignment] = await db.select({ companyFn: userCompany.companyFn })
    .from(userCompany)
    .innerJoin(appUser, eq(appUser.userId, userCompany.userId))
    .innerJoin(company, eq(company.companyFn, userCompany.companyFn))
    .where(and(
      eq(userCompany.userId, data.userId),
      eq(userCompany.companyFn, data.activeCompanyFn),
      eq(appUser.masterFn, data.masterFn),
      eq(appUser.identityKind, 'human'),
      eq(appUser.loginEnabled, true),
      eq(company.masterFn, data.masterFn),
    ))
    .limit(1);
  if (!assignment) {
    throw new Error('Cannot create a session outside the user company assignment');
  }

  await db.insert(appSession).values({
    tokenHash: hashSecret(sessionId),
    csrfHash: hashSecret(csrfToken),
    userId: data.userId,
    masterFn: data.masterFn,
    activeCompanyFn: data.activeCompanyFn,
    expiresAt,
    idleExpiresAt: new Date(now.getTime() + idleTtlMs),
    lastSeenAt: now,
    userAgentHash: data.userAgent ? hashSecret(data.userAgent) : null,
  });

  return { sessionId, csrfToken, expiresAt };
}

export async function getSession(
  db: DB,
  sessionId: string | undefined,
  options: { touch?: boolean; idleTtlMs?: number; now?: Date } = {},
): Promise<SessionData | null> {
  if (!sessionId) return null;
  const now = options.now ?? new Date();
  const tokenHash = hashSecret(sessionId);
  const [row] = await db
    .select({
      userId: appSession.userId,
      impersonatorUserId: appSession.impersonatorUserId,
      impersonatedAt: appSession.impersonatedAt,
      masterFn: appSession.masterFn,
      activeCompanyFn: appSession.activeCompanyFn,
      username: appUser.username,
      email: appUser.email,
      fullName: appUser.fullName,
      authorizationVersion: company.authorizationVersion,
      accountState: appUser.accountState,
      passwordChangeRequired: appUser.passwordChangeRequired,
      expiresAt: appSession.expiresAt,
    })
    .from(appSession)
    .innerJoin(appUser, eq(appUser.userId, appSession.userId))
    .innerJoin(company, eq(company.companyFn, appSession.activeCompanyFn))
    .where(and(
      eq(appSession.tokenHash, tokenHash),
      isNull(appSession.revokedAt),
      eq(appUser.isActive, true),
      eq(appUser.identityKind, 'human'),
      eq(appUser.loginEnabled, true),
      eq(appUser.masterFn, appSession.masterFn),
      eq(company.masterFn, appSession.masterFn),
      gt(appSession.expiresAt, now),
      gt(appSession.idleExpiresAt, now),
    ))
    .limit(1);
  if (!row) return null;

  if (options.touch !== false) {
    const remembered = sessionId.startsWith(REMEMBERED_SESSION_PREFIX)
      || row.expiresAt.getTime() - now.getTime() > DEFAULT_ABSOLUTE_TTL_MS;
    const idleTtlMs = options.idleTtlMs
      ?? (remembered ? REMEMBERED_IDLE_TTL_MS : DEFAULT_IDLE_TTL_MS);
    const idleExpiresAt = new Date(Math.min(
      row.expiresAt.getTime(),
      now.getTime() + idleTtlMs,
    ));
    await db.update(appSession).set({
      lastSeenAt: now,
      idleExpiresAt,
      updatedAt: now,
    }).where(eq(appSession.tokenHash, tokenHash));
  }

  const identity: SessionData = {
    userId: row.userId,
    masterFn: row.masterFn,
    activeCompanyFn: row.activeCompanyFn,
    username: row.username,
    email: row.email,
    fullName: row.fullName,
    authorizationVersion: row.authorizationVersion,
    accountState: row.accountState as SessionData['accountState'],
    passwordChangeRequired: row.passwordChangeRequired,
  };
  if (row.impersonatorUserId != null) {
    identity.impersonatorUserId = row.impersonatorUserId;
    if (row.impersonatedAt) identity.impersonatedAt = row.impersonatedAt;
  }
  return identity;
}

/**
 * Change the effective user for one existing session while retaining the
 * original administrator. Route-level authorization must validate the target
 * before calling this function; the conditional update prevents nested or
 * concurrent impersonation from silently replacing the original actor.
 */
export async function impersonateSession(
  db: DB,
  sessionId: string,
  targetUserId: number,
  now = new Date(),
): Promise<SessionData | null> {
  const current = await getSession(db, sessionId, { touch: false });
  if (!current || current.impersonatorUserId != null || current.userId === targetUserId) return null;
  const updated = await db.update(appSession).set({
    userId: targetUserId,
    impersonatorUserId: current.userId,
    impersonatedAt: now,
    updatedAt: now,
  }).where(and(
    eq(appSession.tokenHash, hashSecret(sessionId)),
    eq(appSession.userId, current.userId),
    isNull(appSession.impersonatorUserId),
    isNull(appSession.revokedAt),
  )).returning({ tokenHash: appSession.tokenHash });
  if (!updated.length) return null;
  return getSession(db, sessionId, { touch: false });
}

/** Restore the original Superadmin user for an impersonating session. */
export async function returnFromImpersonation(
  db: DB,
  sessionId: string,
  now = new Date(),
): Promise<SessionData | null> {
  const current = await getSession(db, sessionId, { touch: false });
  if (!current?.impersonatorUserId) return null;
  const updated = await db.update(appSession).set({
    userId: current.impersonatorUserId,
    impersonatorUserId: null,
    impersonatedAt: null,
    updatedAt: now,
  }).where(and(
    eq(appSession.tokenHash, hashSecret(sessionId)),
    eq(appSession.userId, current.userId),
    eq(appSession.impersonatorUserId, current.impersonatorUserId),
    isNull(appSession.revokedAt),
  )).returning({ tokenHash: appSession.tokenHash });
  if (!updated.length) return null;
  return getSession(db, sessionId, { touch: false });
}

export async function verifyCsrfToken(
  db: DB,
  sessionId: string | undefined,
  csrfToken: string | undefined,
  now = new Date(),
): Promise<boolean> {
  if (!sessionId || !csrfToken) return false;
  const [row] = await db.select({
    csrfHash: appSession.csrfHash,
  }).from(appSession).where(and(
    eq(appSession.tokenHash, hashSecret(sessionId)),
    isNull(appSession.revokedAt),
    gt(appSession.expiresAt, now),
    gt(appSession.idleExpiresAt, now),
  )).limit(1);
  return Boolean(row && secretsMatch(row.csrfHash, csrfToken));
}

export async function destroySession(db: DB, sessionId: string | undefined): Promise<void> {
  if (!sessionId) return;
  const now = new Date();
  await db.update(appSession).set({ revokedAt: now, updatedAt: now })
    .where(and(eq(appSession.tokenHash, hashSecret(sessionId)), isNull(appSession.revokedAt)));
}

export async function switchSessionCompany(
  db: DB,
  sessionId: string,
  companyFn: string,
): Promise<SessionData | null> {
  const session = await getSession(db, sessionId, { touch: false });
  if (!session) return null;
  if (session.impersonatorUserId != null) return null;
  const [assignment] = await db.select({ companyFn: userCompany.companyFn })
    .from(userCompany)
    .innerJoin(company, eq(company.companyFn, userCompany.companyFn))
    .where(and(
      eq(userCompany.userId, session.userId),
      eq(userCompany.companyFn, companyFn),
      eq(company.masterFn, session.masterFn),
    ))
    .limit(1);
  if (!assignment) return null;
  await db.update(appSession).set({
    activeCompanyFn: companyFn,
    updatedAt: new Date(),
  }).where(eq(appSession.tokenHash, hashSecret(sessionId)));
  return { ...session, activeCompanyFn: companyFn };
}

export async function cleanupExpiredSessions(db: DB, now = new Date()): Promise<number> {
  const removed = await db.delete(appSession).where(or(
    lt(appSession.expiresAt, now),
    lt(appSession.idleExpiresAt, now),
  )).returning({ tokenHash: appSession.tokenHash });
  return removed.length;
}

/** Parse a raw `Cookie` request header without the cookie-parser dependency. */
export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  }
  return out;
}
