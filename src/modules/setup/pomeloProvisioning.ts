import { and, eq, ne, sql } from 'drizzle-orm';
import type { DB } from '../../data/db';
import type { Scope } from '../../data/repo';
import { setTenantContext } from '../../data/tenantTransaction';
import { appUser, company, master, role, systemState, userCompany, userCompanyRole } from '../../data/schema';
import { workspaceUpdating } from '../../data/tenantPlacement';
import { appendAudit } from '../../api/audit';
import { roleTemplate } from '../../auth/accessCatalog';
import { bumpAuthorizationVersionWithin } from '../../auth/authorizationVersion';
import { PomeloAuthError, pomeloRoleTemplate, type PomeloIdentity } from '../../auth/pomelo';
import { hasPermission, PERMISSIONS } from '../../auth/permissions';
import { activeRoleAssignmentCondition } from '../../auth/roleAssignmentState';
import { hashSecret, type SessionData } from '../../auth/session';
import { ensureEmployeeRoleWithin } from '../hr/employeeAccount';
import { initializeCompanyOperationsWithin, insertCompanyWithin, insertOwnedCompanyWithin, insertMasterWithin, insertProvisionedCompanyRole } from './platformProvisioning';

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
  if (boundScope.masterFn !== scope.masterFn) return false;
  if (scope.companyFn !== boundScope.companyFn) {
    const access = await pomeloGroupAccess(db, binding.value, scope, userId);
    if (!access) return false;
  }
  const [subject] = await db.select({ key: systemState.key }).from(systemState).where(and(
    sql`starts_with(${systemState.key}, ${SUBJECT_PREFIX})`,
    sql`${systemState.value} = ${JSON.stringify(userId)}::jsonb`,
  )).limit(1);
  return Boolean(subject);
}

export async function getBoundPomeloUser(db: DB, scope: Scope, identity: PomeloIdentity) {
  const [binding] = await db.select({ value: systemState.value }).from(systemState)
    .where(eq(systemState.key, WORKSPACE_KEY)).limit(1);
  if (binding?.value !== identity.company_id || pomeloCompanyScope(identity.company_id).masterFn !== scope.masterFn) return null;
  const [subject] = await db.select({ value: systemState.value }).from(systemState)
    .where(eq(systemState.key, pomeloSubjectKey(identity.sub))).limit(1);
  return typeof subject?.value === 'number' ? getPomeloUser(db, scope, subject.value) : null;
}

function managedRole(masterFn: string) {
  return and(
    eq(role.masterFn, masterFn), eq(role.companyFn, userCompanyRole.companyFn),
    eq(userCompanyRole.managedBySystem, true), eq(userCompanyRole.assignmentSource, 'system'),
    eq(userCompanyRole.assignmentReason, ASSIGNMENT_REASON), activeRoleAssignmentCondition(),
  );
}

// The SSO grant in the main company is the group authority. A local admin,
// another company's Owner role or a leftover membership is insufficient.
export async function pomeloGroupAccess(db: DB, tenantKey: string, scope: Scope, userId: number) {
  const main = pomeloCompanyScope(tenantKey);
  if (scope.masterFn !== main.masterFn) return null;
  const grants = await db.select({
    companyFn: company.companyFn, template: role.sourceTemplateKey,
  }).from(userCompanyRole)
    .innerJoin(role, eq(role.roleId, userCompanyRole.roleId))
    .innerJoin(company, eq(company.companyFn, userCompanyRole.companyFn))
    .innerJoin(systemState, eq(systemState.key, WORKSPACE_KEY))
    .where(and(
      eq(company.masterFn, main.masterFn), eq(userCompanyRole.userId, userId),
      sql`${systemState.value} = ${JSON.stringify(tenantKey)}::jsonb`, managedRole(main.masterFn),
    ));
  const primary = grants.find(row => row.companyFn === main.companyFn);
  if (!primary) return null;
  const owner = primary.template === 'company_owner';
  const companyFns = owner
    ? grants.filter(row => row.template === 'company_owner').map(row => row.companyFn)
    : [main.companyFn];
  return companyFns.includes(scope.companyFn) ? { owner, companyFns, main } : null;
}

async function assignPomeloRole(tx: DB, companyFn: string, userId: number, roleId: number) {
  await tx.insert(userCompany).values({ userId, companyFn, roleId }).onConflictDoUpdate({
    target: [userCompany.userId, userCompany.companyFn], set: { roleId, updatedAt: new Date() },
  });
  await tx.insert(userCompanyRole).values({
    userId, companyFn, roleId, managedBySystem: true, assignmentSource: 'system', assignmentReason: ASSIGNMENT_REASON,
  });
}

async function lockProvisioning(tx: DB) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('erp:pomelo-provisioning', 0))`);
}

export async function createPomeloCompanyWithin(
  tx: DB, session: SessionData, main: Scope,
  input: { name: string; country: 'SG' | 'MY'; language: string }, requestId: string,
) {
  await lockProvisioning(tx);
  const { masterFn, userId } = session;
  const active = { masterFn, companyFn: session.activeCompanyFn };
  const owners = await tx.selectDistinct({ userId: userCompanyRole.userId }).from(userCompanyRole)
    .innerJoin(role, eq(role.roleId, userCompanyRole.roleId))
    .innerJoin(appUser, eq(appUser.userId, userCompanyRole.userId))
    .where(and(
      eq(appUser.masterFn, masterFn), managedRole(masterFn),
      eq(userCompanyRole.companyFn, main.companyFn), eq(role.sourceTemplateKey, 'company_owner'),
    ));
  if (main.masterFn !== masterFn || !owners.some(owner => owner.userId === userId)
    || !await hasPermission(tx, session, PERMISSIONS.settingsManage)
    || !await hasPermission(tx, session, PERMISSIONS.companySwitch)) {
    throw new PomeloAuthError(403, 'permission_denied', 'Group owner access is required.');
  }
  const { companyFn, ownerRoleId } = await insertOwnedCompanyWithin(tx, {
    masterFn, name: input.name, country: input.country, language: input.language,
  });
  for (const owner of owners) await assignPomeloRole(tx, companyFn, owner.userId, ownerRoleId);
  await initializeCompanyOperationsWithin(tx, { masterFn, companyFn, country: input.country }, userId);
  const result = { companyFn, name: input.name, country: input.country };
  await appendAudit(tx, {
    masterFn, companyFn, actorUserId: userId, requestId, entity: 'company', entityId: companyFn,
    action: 'pomelo_company_provisioned', after: { ...result, ownerUserIds: owners.map(owner => owner.userId) },
  });
  // The caller completes the idempotency claim under the originating company.
  await setTenantContext(tx, active);
  return result;
}

// Only run on an SSO role transition. Preserve membership and assignment
// history, but retire all inherited owner grants when the main grant changes.
async function syncGroupOwnership(tx: DB, main: Scope, userId: number, owner: boolean, requestId: string) {
  const children = await tx.select({ companyFn: company.companyFn }).from(company)
    .where(and(eq(company.masterFn, main.masterFn), ne(company.companyFn, main.companyFn)));
  for (const { companyFn } of children) {
    const scope = { masterFn: main.masterFn, companyFn };
    await setTenantContext(tx, scope);
    const current = await tx.select({ id: userCompanyRole.assignmentId }).from(userCompanyRole)
      .innerJoin(role, eq(role.roleId, userCompanyRole.roleId))
      .where(and(managedRole(main.masterFn), eq(userCompanyRole.userId, userId),
        eq(userCompanyRole.companyFn, companyFn), eq(role.sourceTemplateKey, 'company_owner')));
    if (owner === Boolean(current.length)) continue;
    if (owner) {
      await assignPomeloRole(tx, companyFn, userId, await resolveRole(tx, scope, userId, 'company_owner'));
    } else {
      for (const { id } of current) await revokePomeloRole(tx, id);
    }
    await bumpAuthorizationVersionWithin(tx, scope);
    await appendAudit(tx, {
      ...scope, actorUserId: userId, requestId, entity: 'app_user', entityId: userId,
      action: owner ? 'pomelo_owner_granted' : 'pomelo_owner_revoked',
    });
  }
  await setTenantContext(tx, main);
}

async function revokePomeloRole(tx: DB, assignmentId: number) {
  await tx.update(userCompanyRole).set({
    revokedAt: new Date(), updatedAt: new Date(), revocationReason: 'Pomelo role changed',
  }).where(eq(userCompanyRole.assignmentId, assignmentId));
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
  if (!readOnly) await lockProvisioning(tx);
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
      managedRole(scope.masterFn),
    ));
  if (assignments.length !== 1 || assignments[0].template !== templateKey) {
    if (readOnly) throw workspaceUpdating();
    const roleId = await resolveRole(tx, scope, userId, templateKey);
    for (const assignment of assignments) await revokePomeloRole(tx, assignment.id);
    await assignPomeloRole(tx, scope.companyFn, userId, roleId);
    if (templateKey === 'company_owner' || assignments.some(row => row.template === 'company_owner')) {
      await syncGroupOwnership(tx, scope, userId, templateKey === 'company_owner', requestId);
    }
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
