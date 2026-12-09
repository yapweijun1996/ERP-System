import { and, eq, sql } from 'drizzle-orm';
import type { DB } from '../../data/db';
import type { Scope } from '../../data/repo';
import { setTenantContext } from '../../data/tenantTransaction';
import { appUser, company, master, role, systemState, userCompany, userCompanyRole } from '../../data/schema';
import { workspaceUpdating } from '../../data/tenantPlacement';
import { appendAudit } from '../../api/audit';
import { roleTemplate } from '../../auth/accessCatalog';
import { bumpAuthorizationVersionWithin } from '../../auth/authorizationVersion';
import { PomeloAuthError, pomeloRoleTemplate, type PomeloIdentity } from '../../auth/pomelo';
import { activeRoleAssignmentCondition } from '../../auth/roleAssignmentState';
import { hashSecret, type SessionData } from '../../auth/session';
import { ensureEmployeeRoleWithin } from '../hr/employeeAccount';
import { initializeCompanyOperationsWithin, insertCompanyWithin, insertMasterWithin, insertProvisionedCompanyRole } from './platformProvisioning';

const WORKSPACE_KEY = 'pomelo_company';
const SUBJECT_PREFIX = 'pomelo_subject:';
const ASSIGNMENT_REASON = 'Pomelo SSO';

export async function getPomeloUser(db: DB, scope: Scope, userId: number): Promise<SessionData | null> {
  const [user] = await db.select({
    userId: appUser.userId,
    masterFn: appUser.masterFn,
    activeCompanyFn: company.companyFn,
    username: appUser.username,
    email: appUser.email,
    fullName: appUser.fullName,
    authorizationVersion: company.authorizationVersion,
  }).from(appUser)
    .innerJoin(userCompany, eq(userCompany.userId, appUser.userId))
    .innerJoin(company, eq(company.companyFn, userCompany.companyFn))
    .where(and(
      eq(appUser.userId, userId), eq(appUser.masterFn, scope.masterFn),
      eq(company.masterFn, scope.masterFn), eq(company.companyFn, scope.companyFn),
      eq(appUser.identityKind, 'human'), eq(appUser.isActive, true), eq(appUser.accountState, 'active'),
    )).limit(1);
  return user ? { ...user, accountState: 'active', passwordChangeRequired: false } : null;
}

export function pomeloCompanyScope(companyId: string): Scope {
  const companyDigest = hashSecret(companyId).slice(0, 26).toUpperCase();
  return { masterFn: `M-P${companyDigest}`, companyFn: `C-P${companyDigest}` };
}

function pomeloSubjectKey(subject: string): string {
  return `${SUBJECT_PREFIX}${hashSecret(subject)}`;
}

export async function hasBoundPomeloSubject(db: DB, scope: Scope, userId: number): Promise<boolean> {
  const [binding] = await db.select({ value: systemState.value }).from(systemState)
    .where(eq(systemState.key, WORKSPACE_KEY)).limit(1);
  if (typeof binding?.value !== 'string') return false;
  const boundScope = pomeloCompanyScope(binding.value);
  if (boundScope.masterFn !== scope.masterFn || boundScope.companyFn !== scope.companyFn) return false;
  const [subject] = await db.select({ key: systemState.key }).from(systemState).where(and(
    sql`starts_with(${systemState.key}, ${SUBJECT_PREFIX})`,
    sql`${systemState.value} = ${JSON.stringify(userId)}::jsonb`,
  )).limit(1);
  return Boolean(subject);
}

export async function getBoundPomeloUser(db: DB, scope: Scope, identity: PomeloIdentity) {
  const [binding] = await db.select({ value: systemState.value }).from(systemState)
    .where(eq(systemState.key, WORKSPACE_KEY)).limit(1);
  if (binding?.value !== identity.company_id) return null;
  const [subject] = await db.select({ value: systemState.value }).from(systemState)
    .where(eq(systemState.key, pomeloSubjectKey(identity.sub))).limit(1);
  return typeof subject?.value === 'number' ? getPomeloUser(db, scope, subject.value) : null;
}

export async function provisionPomeloIdentityWithin(
  tx: DB,
  identity: PomeloIdentity,
  options: { country: 'SG' | 'MY'; readOnly: boolean; requestId: string },
): Promise<SessionData> {
  const { country, readOnly, requestId } = options;
  const templateKey = pomeloRoleTemplate(identity.role);
  const scope = pomeloCompanyScope(identity.company_id);
  const subjectDigest = hashSecret(identity.sub);
  const identityKey = pomeloSubjectKey(identity.sub);
  if (!readOnly) await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('erp:pomelo-provisioning', 0))`);
  await setTenantContext(tx, scope);

  const [binding] = await tx.select({ value: systemState.value }).from(systemState)
    .where(eq(systemState.key, WORKSPACE_KEY)).limit(1);
  if (binding && binding.value !== identity.company_id) {
    throw new PomeloAuthError(403, 'workspace_placement_mismatch', 'This workspace placement could not be verified.');
  }
  if (!binding) {
    if (readOnly) throw workspaceUpdating();
    const [existing] = await tx.select({ masterFn: master.masterFn }).from(master).limit(1);
    if (existing) throw new PomeloAuthError(403, 'workspace_placement_mismatch', 'This workspace placement could not be verified.');
    await insertMasterWithin(tx, { masterFn: scope.masterFn, name: identity.company_name, loginCode: `PM${scope.masterFn.slice(3)}` });
    await insertCompanyWithin(tx, { ...scope, name: identity.company_name, country, language: 'en' });
    await tx.insert(systemState).values({ key: WORKSPACE_KEY, value: identity.company_id });
  }

  const [link] = await tx.select({ value: systemState.value }).from(systemState)
    .where(eq(systemState.key, identityKey)).limit(1);
  if (!link && readOnly) throw workspaceUpdating();

  let userId: number;
  if (link) {
    if (typeof link.value !== 'number') throw new Error('Invalid Pomelo subject binding');
    userId = link.value;
    if (!await getPomeloUser(tx, scope, userId)) {
      throw new PomeloAuthError(403, 'pomelo_account_inactive', 'This ERP account is inactive.');
    }
  } else {
    const [user] = await tx.insert(appUser).values({
      masterFn: scope.masterFn, username: `pomelo_${subjectDigest.slice(0, 48)}`,
      fullName: identity.name ?? null, passwordHash: 'sso-only', loginEnabled: false,
    }).returning({ userId: appUser.userId });
    userId = user.userId;
    await tx.insert(systemState).values({ key: identityKey, value: userId });
  }

  const assignments = await tx.select({
    id: userCompanyRole.assignmentId, template: role.sourceTemplateKey,
  }).from(userCompanyRole).innerJoin(role, eq(role.roleId, userCompanyRole.roleId))
    .where(and(
      eq(userCompanyRole.userId, userId), eq(userCompanyRole.companyFn, scope.companyFn),
      eq(role.masterFn, scope.masterFn), eq(role.companyFn, scope.companyFn),
      eq(userCompanyRole.managedBySystem, true), eq(userCompanyRole.assignmentSource, 'system'),
      eq(userCompanyRole.assignmentReason, ASSIGNMENT_REASON), activeRoleAssignmentCondition(),
    ));
  if (assignments.length !== 1 || assignments[0].template !== templateKey) {
    if (readOnly) throw workspaceUpdating();
    const roleId = await resolveRole(tx, scope, userId, templateKey);
    await tx.insert(userCompany).values({ userId, companyFn: scope.companyFn, roleId }).onConflictDoUpdate({
      target: [userCompany.userId, userCompany.companyFn], set: { roleId, updatedAt: new Date() },
    });
    for (const assignment of assignments) {
      await tx.update(userCompanyRole).set({
        revokedAt: new Date(), updatedAt: new Date(), revocationReason: 'Pomelo role changed',
      }).where(eq(userCompanyRole.assignmentId, assignment.id));
    }
    await tx.insert(userCompanyRole).values({
      userId, companyFn: scope.companyFn, roleId,
      managedBySystem: true, assignmentSource: 'system', assignmentReason: ASSIGNMENT_REASON,
    });
    await bumpAuthorizationVersionWithin(tx, scope);
    await appendAudit(tx, {
      ...scope, actorUserId: userId, requestId, entity: 'app_user', entityId: userId,
      action: link ? 'pomelo_role_changed' : 'pomelo_user_provisioned',
      after: { role: templateKey },
    });
  }
  if (!binding) {
    await initializeCompanyOperationsWithin(tx, { ...scope, country }, templateKey === 'company_owner' ? userId : null);
    await appendAudit(tx, {
      ...scope, actorUserId: userId, requestId, entity: 'company', entityId: scope.companyFn,
      action: 'pomelo_company_provisioned',
    });
  }
  const user = await getPomeloUser(tx, scope, userId);
  if (!user) throw new Error('Provisioned Pomelo user is unavailable');
  return user;
}

async function resolveRole(tx: DB, scope: Scope, actorId: number, key: ReturnType<typeof pomeloRoleTemplate>) {
  if (key === 'employee') return (await ensureEmployeeRoleWithin(tx, scope, actorId)).roleId;
  const template = roleTemplate(key)!;
  const [existing] = await tx.select({ roleId: role.roleId }).from(role).where(and(
    eq(role.masterFn, scope.masterFn), eq(role.companyFn, scope.companyFn), eq(role.sourceTemplateKey, key),
  )).limit(1);
  return existing?.roleId ?? insertProvisionedCompanyRole(
    tx, scope.masterFn, scope.companyFn, template.name, key, template.permissions, Object.keys(template.scopes),
  );
}
