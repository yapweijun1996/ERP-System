import { and, eq, isNull, sql } from 'drizzle-orm';
import type { DB } from '../../data/db';
import {
  account,
  appUser,
  company,
  companyOnboarding,
  currency,
  master,
  role,
  rolePermission,
  roleResourceScope,
  systemState,
  taxRule,
  userCompany,
  userCompanyRole,
} from '../../data/schema';
import { COMPANY_OWNER_PERMISSION_KEYS, COMPANY_OWNER_ROLE_TEMPLATE_KEY } from '../../auth/accessCatalog';
import { createDefaultControlPlane } from './defaultControlPlane';
import {
  isValidOrganizationCode,
  isValidUsername,
  normalizeOrganizationCode,
  normalizeUsername,
} from '../../auth/identifiers';
import { applyMasterCompanyAllocationDefaultsWithin } from '../../auth/moduleProvisioning';

const SUPPORTED_LANGUAGES = new Set(['en', 'ms', 'zh', 'ja', 'vi']);

const COUNTRY_DEFAULTS = {
  SG: {
    currency: 'SGD',
    currencyName: 'Singapore Dollar',
    currencySymbol: 'S$',
    taxRegime: 'GST',
    taxCode: 'SR',
    taxRate: '9.000',
    taxClassification: 'gst_standard',
    inputTaxRecoverablePct: '100.0000',
    taxValidFrom: '2024-01-01',
    taxSourceUrl: 'https://www.iras.gov.sg/taxes/goods-services-tax-%28gst%29/basics-of-gst/current-gst-rates',
    taxSourceEffectiveDate: '2024-01-01',
  },
  MY: {
    currency: 'MYR',
    currencyName: 'Malaysian Ringgit',
    currencySymbol: 'RM',
    taxRegime: 'SST',
    taxCode: 'SV',
    taxRate: '8.000',
    taxClassification: 'sst_service',
    inputTaxRecoverablePct: '0.0000',
    taxValidFrom: '2025-07-01',
    taxSourceUrl: 'https://mysst.customs.gov.my/sst-orders/',
    taxSourceEffectiveDate: '2025-07-01',
  },
} as const;

export interface CompleteDemoSetupInput {
  masterFn: string;
  masterName?: string;
  organizationCode: string;
  pomeloCompanyId?: string;
  companyFn: string;
  companyName: string;
  country: 'SG' | 'MY';
  adminName: string;
  adminUsername: string;
  adminEmail: string;
  adminPasswordHash: string;
  language?: string;
  moduleKeys?: string[];
}

export class DemoSetupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DemoSetupError';
  }
}

function required(value: string | undefined, label: string): string {
  const normalized = value?.trim();
  if (!normalized) throw new DemoSetupError(`${label} is required.`);
  return normalized;
}

function pomeloCompanyKey(masterFn: string): string {
  return `demo_pomelo_company:${masterFn}`;
}

export async function getDemoPomeloCompanyIdWithin(exec: DB, masterFn: string) {
  const [binding] = await exec.select({ value: systemState.value }).from(systemState)
    .where(eq(systemState.key, pomeloCompanyKey(masterFn)));
  return typeof binding?.value === 'string' ? binding.value : null;
}

export async function completeDemoSetupWithin(
  exec: DB,
  input: CompleteDemoSetupInput,
) {
  const masterFn = required(input.masterFn, 'Master');
  const organizationCode = normalizeOrganizationCode(required(
    input.organizationCode,
    'Organization code',
  ));
  if (!isValidOrganizationCode(organizationCode)) {
    throw new DemoSetupError('Use a 3–32 character organization code.');
  }
  const companyFn = required(input.companyFn, 'Company identifier');
  const companyName = required(input.companyName, 'Company name');
  const adminName = required(input.adminName, 'Admin user name');
  const adminUsername = normalizeUsername(required(input.adminUsername, 'Admin username'));
  if (!isValidUsername(adminUsername)) {
    throw new DemoSetupError('Use a valid 3–64 character admin username.');
  }
  const adminEmail = required(input.adminEmail, 'Admin email').toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
    throw new DemoSetupError('Enter a valid admin email.');
  }
  if (
    typeof input.adminPasswordHash !== 'string'
    || !input.adminPasswordHash.startsWith('pbkdf2$')
  ) {
    throw new DemoSetupError('A PBKDF2 admin password hash is required.');
  }
  const defaults = COUNTRY_DEFAULTS[input.country];
  if (!defaults) throw new DemoSetupError('Demo setup currently supports SG and MY.');
  const language = SUPPORTED_LANGUAGES.has(input.language ?? '') ? input.language! : 'en';

  const [existingMaster] = await exec.select({ masterFn: master.masterFn })
    .from(master)
    .where(eq(master.masterFn, masterFn))
    .for('update');
  if (!existingMaster) throw new DemoSetupError(`Master ${masterFn} not found.`);
  if (await getDemoPomeloCompanyIdWithin(exec, masterFn)) {
    throw new DemoSetupError('This organization is already linked to a Pomelo company.');
  }
  const pomeloCompanyId = input.pomeloCompanyId === undefined
    ? undefined
    : required(input.pomeloCompanyId, 'Pomelo company ID');

  const [existingUsername] = await exec.select({
    userId: appUser.userId,
    email: appUser.email,
  }).from(appUser).where(and(
    eq(appUser.masterFn, masterFn),
    eq(appUser.username, adminUsername),
  )).limit(1);
  if (existingUsername && (pomeloCompanyId || existingUsername.email !== adminEmail)) {
    throw new DemoSetupError(
      `Username ${adminUsername} already belongs to another demo account.`,
    );
  }
  const [existingEmail] = await exec.select({
    userId: appUser.userId,
    username: appUser.username,
  }).from(appUser).where(and(
    eq(appUser.masterFn, masterFn),
    eq(appUser.email, adminEmail),
  )).limit(1);
  if (existingEmail && existingEmail.username !== adminUsername) {
    throw new DemoSetupError(
      `Email ${adminEmail} already belongs to another demo username.`,
    );
  }

  const masterName = input.masterName?.trim();
  await exec.update(master).set({
    ...(masterName ? { name: masterName } : {}),
    loginCode: organizationCode,
    updatedAt: sql`now()`,
  }).where(eq(master.masterFn, masterFn));
  if (pomeloCompanyId) {
    await exec.insert(systemState).values({ key: pomeloCompanyKey(masterFn), value: pomeloCompanyId });
  }
  await exec.insert(currency).values({
    code: defaults.currency,
    name: defaults.currencyName,
    symbol: defaults.currencySymbol,
  }).onConflictDoNothing();
  await exec.insert(company).values({
    companyFn,
    masterFn,
    name: companyName,
    country: input.country,
    currency: defaults.currency,
    taxRegime: defaults.taxRegime,
    locale: language,
    timeZone: input.country === 'MY' ? 'Asia/Kuala_Lumpur' : 'Asia/Singapore',
  });
  await createDefaultControlPlane(exec, { masterFn, companyFn }, input.country);
  await exec.insert(account).values([
    { masterFn, companyFn, code: '1100', name: 'Accounts Receivable', type: 'asset' },
    { masterFn, companyFn, code: '1200', name: 'Input Tax', type: 'asset' },
    { masterFn, companyFn, code: '1400', name: 'Inventory', type: 'asset' },
    { masterFn, companyFn, code: '1450', name: 'Work in Progress', type: 'asset' },
    { masterFn, companyFn, code: '2100', name: 'Accounts Payable', type: 'liability' },
    { masterFn, companyFn, code: '2115', name: 'Goods Received Not Invoiced', type: 'liability' },
    { masterFn, companyFn, code: '2200', name: 'Output Tax', type: 'liability' },
    { masterFn, companyFn, code: '2300', name: 'Landed Cost Accrual', type: 'liability' },
    { masterFn, companyFn, code: '3000', name: 'Owner Equity', type: 'equity' },
    { masterFn, companyFn, code: '4000', name: 'Revenue', type: 'income' },
    { masterFn, companyFn, code: '5000', name: 'Cost of Goods Sold', type: 'expense' },
    { masterFn, companyFn, code: '5800', name: 'Inventory Variance', type: 'expense' },
  ]);

  let [adminRole] = await exec.select({ roleId: role.roleId })
    .from(role)
    .where(and(
      eq(role.masterFn, masterFn),
      eq(role.companyFn, companyFn),
      eq(role.sourceTemplateKey, COMPANY_OWNER_ROLE_TEMPLATE_KEY),
    ));
  if (!adminRole) {
    [adminRole] = await exec.insert(role).values({
      masterFn,
      companyFn,
      name: 'Company Owner',
      isSuperadmin: false,
      sourceTemplateKey: COMPANY_OWNER_ROLE_TEMPLATE_KEY,
    }).returning({ roleId: role.roleId });
  }
  await exec.insert(rolePermission).values(
    COMPANY_OWNER_PERMISSION_KEYS.map((permissionKey) => ({
      masterFn,
      roleId: adminRole.roleId,
      permissionKey,
    })),
  ).onConflictDoNothing();
  await exec.insert(roleResourceScope).values({
    masterFn,
    companyFn,
    roleId: adminRole.roleId,
    resourceKey: '*',
    scope: 'company',
  }).onConflictDoNothing();

  let admin = existingUsername && existingEmail
    && existingUsername.userId === existingEmail.userId
    ? { userId: existingUsername.userId }
    : undefined;
  if (!admin) {
    [admin] = await exec.insert(appUser).values({
      masterFn,
      username: adminUsername,
      email: adminEmail,
      fullName: adminName,
      passwordHash: input.adminPasswordHash,
      language,
    }).returning({ userId: appUser.userId });
  } else {
    // The deterministic Demo pack already contains the canonical `admin`
    // identity. When first-run setup supplies that exact username/email pair,
    // honour the administrator details and password the user just entered
    // instead of silently retaining the seeded credentials.
    await exec.update(appUser).set({
      fullName: adminName,
      passwordHash: input.adminPasswordHash,
      language,
      isActive: true,
      accountState: 'active',
      passwordChangeRequired: false,
      initialPasswordExpiresAt: null,
      offboardedAt: null,
      updatedAt: sql`now()`,
    }).where(and(
      eq(appUser.masterFn, masterFn),
      eq(appUser.userId, admin.userId),
    ));
  }
  await exec.insert(taxRule).values({
    masterFn,
    companyFn,
    taxRegime: defaults.taxRegime,
    taxCode: defaults.taxCode,
    rate: defaults.taxRate,
    taxClassification: defaults.taxClassification,
    inputTaxRecoverablePct: defaults.inputTaxRecoverablePct,
    validFrom: defaults.taxValidFrom,
    sourceUrl: defaults.taxSourceUrl,
    sourceEffectiveDate: defaults.taxSourceEffectiveDate,
    approvedByUserId: admin.userId,
    reviewedAt: new Date(),
  });
  await exec.insert(userCompany).values({
    userId: admin.userId,
    companyFn,
    roleId: adminRole.roleId,
  }).onConflictDoNothing();
  const [existingAssignment] = await exec.select({ assignmentId: userCompanyRole.assignmentId })
    .from(userCompanyRole).where(and(
      eq(userCompanyRole.userId, admin.userId),
      eq(userCompanyRole.companyFn, companyFn),
      eq(userCompanyRole.roleId, adminRole.roleId),
      isNull(userCompanyRole.revokedAt),
    )).limit(1);
  if (!existingAssignment) {
    await exec.insert(userCompanyRole).values({
      userId: admin.userId,
      companyFn,
      roleId: adminRole.roleId,
      assignedByUserId: admin.userId,
      assignmentSource: 'onboarding',
    });
  }
  await applyMasterCompanyAllocationDefaultsWithin(exec, masterFn, companyFn, input.moduleKeys);
  await exec.insert(companyOnboarding).values({
    masterFn, companyFn, status: 'live', currentStage: 'live',
    completedSteps: ['company', 'fiscal', 'warehouse', 'roles', 'staff', 'import', 'opening_balance', 'uat'],
    goLiveAt: new Date(), goLiveByUserId: admin.userId,
  }).onConflictDoNothing();

  return {
    masterFn,
    companyFn,
    userId: admin.userId,
    organizationCode,
    username: adminUsername,
    email: adminEmail,
  };
}

export async function completeDemoSetup(db: DB, input: CompleteDemoSetupInput) {
  return db.transaction((tx) => completeDemoSetupWithin(tx, input));
}
