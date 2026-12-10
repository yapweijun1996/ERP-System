// Tenancy & access: master → company → user, with M:N user↔company.
// See docs/MULTI_TENANCY.md. RLS is NOT defined here — it is a production-only migration.
import {
  pgTable, text, bigint, boolean, date, timestamp, index, uniqueIndex, primaryKey, foreignKey, check, numeric,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { timestamps } from './_shared';
import { currency } from './localization';

/** Top tenant: a group / holding / franchise master. */
export const master = pgTable('master', {
  masterFn: text('master_fn').primaryKey(),
  loginCode: text('login_code').notNull(),
  name: text('name').notNull(),
  ...timestamps,
}, (t) => [
  uniqueIndex('uq_master_login_code').on(t.loginCode),
]);

/** A company = ONE legal entity in ONE country. Holds country/currency/tax (L10n). */
export const company = pgTable('company', {
  companyFn: text('company_fn').primaryKey(),
  masterFn: text('master_fn').notNull().references(() => master.masterFn),
  name: text('name').notNull(),
  country: text('country').notNull(),          // 'SG' | 'MY' | …
  currency: text('currency').notNull().references(() => currency.code),
  taxRegime: text('tax_regime').notNull(),     // 'GST' | 'SST' | …
  locale: text('locale').notNull().default('en'),
  /** IANA timezone used for Company-calendar date presets and local-day rules. */
  timeZone: text('time_zone').notNull().default('UTC'),
  fiscalYearStart: date('fiscal_year_start'),
  inventoryCostingMethod: text('inventory_costing_method').notNull().default('average'),
  salesCreditLimitMode: text('sales_credit_limit_mode').notNull().default('block'),
  stockCountApprovalThreshold: numeric('stock_count_approval_threshold', { precision: 18, scale: 2 }),
  /** Monotonic tenant authorization state version. Any role, scope, module or
   * policy mutation advances this value so capability/session consumers can
   * detect stale derived state without making the version the authority itself. */
  authorizationVersion: bigint('authorization_version', { mode: 'number' }).notNull().default(1),
  ...timestamps,
}, (t) => [
  index('idx_company_master').on(t.masterFn),
  uniqueIndex('uq_company_master_company').on(t.masterFn, t.companyFn),
  check('ck_company_inventory_costing', sql`${t.inventoryCostingMethod} in ('standard', 'average', 'fifo')`),
  check('ck_company_sales_credit_limit_mode', sql`${t.salesCreditLimitMode} in ('warn', 'block')`),
  check('ck_company_stock_count_threshold', sql`${t.stockCountApprovalThreshold} >= 0`),
  check('ck_company_time_zone',
    sql`char_length(${t.timeZone}) between 1 and 80 and ${t.timeZone} !~ '[[:space:]]'`),
]);

/** A tenant identity belonging to exactly one Master. Human rows may log in;
 * hidden platform_actor, agent and service_automation rows are non-login
 * FK/audit bridges only. `language` = UI i18n preference.
 *  `password_hash` format: "pbkdf2$<iterations>$<saltHex>$<hashHex>" — see src/auth/password.ts
 *  (TASK-024). Never store or compare plaintext passwords. */
export const appUser = pgTable('app_user', {
  userId: bigint('user_id', { mode: 'number' }).generatedAlwaysAsIdentity().primaryKey(),
  masterFn: text('master_fn').notNull().references(() => master.masterFn),
  username: text('username').notNull(),
  email: text('email'),
  fullName: text('full_name'),
  passwordHash: text('password_hash').notNull(),
  /** Human identities can authenticate in the tenant realm. Platform actors
   * exist only as hidden FK bridges for audited Platform Admin tenant access. */
  identityKind: text('identity_kind').notNull().default('human'),
  loginEnabled: boolean('login_enabled').notNull().default(true),
  language: text('language').notNull().default('en'),   // en | ms | zh | ja | vi
  isActive: boolean('is_active').notNull().default(true),
  accountState: text('account_state').notNull().default('active'),
  passwordChangeRequired: boolean('password_change_required').notNull().default(false),
  initialPasswordExpiresAt: timestamp('initial_password_expires_at', { withTimezone: true }),
  activatedAt: timestamp('activated_at', { withTimezone: true }),
  offboardedAt: timestamp('offboarded_at', { withTimezone: true }),
  ...timestamps,
}, (t) => [
  uniqueIndex('uq_user_master_username').on(t.masterFn, t.username),
  check(
    'ck_app_user_account_state',
    sql`${t.accountState} in ('preactivated', 'active', 'offboarded')`,
  ),
  check(
    'ck_app_user_identity_kind',
    sql`${t.identityKind} in ('human', 'platform_actor', 'agent', 'service_automation')`,
  ),
  check(
    'ck_app_user_non_human_login',
    sql`${t.identityKind} = 'human' or ${t.loginEnabled} = false`,
  ),
]);

/** A Company-owned role within a Master. `is_superadmin` is retained only as inert
 * legacy metadata; current authorization grants no bypass from it. */
export const role = pgTable('role', {
  roleId: bigint('role_id', { mode: 'number' }).generatedAlwaysAsIdentity().primaryKey(),
  masterFn: text('master_fn').notNull().references(() => master.masterFn),
  /** Assignable roles are company-owned. Null is retained only for expand/backfill
   * compatibility while persistent Demo databases migrate from the legacy model. */
  companyFn: text('company_fn').references(() => company.companyFn),
  name: text('name').notNull(),
  isSuperadmin: boolean('is_superadmin').notNull().default(false),
  sourceTemplateKey: text('source_template_key'),
  ...timestamps,
}, (t) => [
  uniqueIndex('uq_role_company_name').on(t.masterFn, t.companyFn, t.name),
  index('idx_role_company').on(t.masterFn, t.companyFn, t.roleId),
]);

/**
 * M:N membership — a user can access MANY companies under their master.
 * `role_id` remains as the compatibility/default role for existing integrations.
 * Authorization reads `user_company_role`, whose migration is backfilled from it.
 */
export const userCompany = pgTable('user_company', {
  userId: bigint('user_id', { mode: 'number' }).notNull().references(() => appUser.userId),
  companyFn: text('company_fn').notNull().references(() => company.companyFn),
  roleId: bigint('role_id', { mode: 'number' }).notNull().references(() => role.roleId),
  ...timestamps,
}, (t) => [
  primaryKey({ columns: [t.userId, t.companyFn] }),
  index('idx_user_company_company').on(t.companyFn),
]);

/** Multiple roles may be active for one user/company membership; permissions union. */
export const ROLE_ASSIGNMENT_SOURCES = [
  'manual',
  'system',
  'invitation',
  'onboarding',
  'legacy_backfill',
] as const;

/**
 * A reusable role assignment is the stable authorization grant identity.
 * Assignment identity is the primary key. Scope targets live in
 * user_company_role_scope, so the same reusable role can have multiple
 * independently valid target grants for one principal without role copies.
 */
export const userCompanyRole = pgTable('user_company_role', {
  assignmentId: bigint('assignment_id', { mode: 'number' }).generatedAlwaysAsIdentity(),
  userId: bigint('user_id', { mode: 'number' }).notNull().references(() => appUser.userId),
  companyFn: text('company_fn').notNull().references(() => company.companyFn),
  roleId: bigint('role_id', { mode: 'number' }).notNull().references(() => role.roleId),
  managedBySystem: boolean('managed_by_system').notNull().default(false),
  validFrom: timestamp('valid_from', { withTimezone: true }).notNull().defaultNow(),
  validUntil: timestamp('valid_until', { withTimezone: true }),
  assignedByUserId: bigint('assigned_by_user_id', { mode: 'number' })
    .references(() => appUser.userId),
  assignmentSource: text('assignment_source').notNull().default('legacy_backfill'),
  assignmentReason: text('assignment_reason'),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  revokedByUserId: bigint('revoked_by_user_id', { mode: 'number' })
    .references(() => appUser.userId),
  revocationReason: text('revocation_reason'),
  /** Null means the dual-read fallback must still consult role_resource_scope. */
  scopeBackfilledAt: timestamp('scope_backfilled_at', { withTimezone: true }),
  ...timestamps,
}, (t) => [
  primaryKey({ columns: [t.assignmentId] }),
  foreignKey({
    columns: [t.userId, t.companyFn],
    foreignColumns: [userCompany.userId, userCompany.companyFn],
    name: 'fk_user_company_role_membership',
  }),
  uniqueIndex('uq_user_company_role_assignment_id').on(t.assignmentId),
  index('idx_user_company_role_company').on(t.companyFn, t.userId),
  index('idx_user_company_role_role').on(t.roleId),
  index('idx_user_company_role_active').on(
    t.companyFn, t.userId, t.validFrom, t.validUntil, t.revokedAt,
  ),
  check(
    'ck_user_company_role_valid_window',
    sql`${t.validUntil} is null or ${t.validUntil} > ${t.validFrom}`,
  ),
  check(
    'ck_user_company_role_assignment_source',
    sql`${t.assignmentSource} in ('manual', 'system', 'invitation', 'onboarding', 'legacy_backfill')`,
  ),
]);
