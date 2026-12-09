import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { freshDb } from '../../test/helpers';
import {
  account,
  appUser,
  auditLog,
  company,
  companyModule,
  companyOnboarding,
  master,
  masterModule,
  role,
  rolePermission,
  systemState,
  taxRule,
  userCompany,
  userCompanyRole,
} from '../../data/schema';
import { completeProductionSetup } from './completeSetup';

describe('production setup command', () => {
  it('creates a complete tenant foundation in one transaction', async () => {
    const db = await freshDb();
    const result = await completeProductionSetup(db, {
      organizationName: 'Example Manufacturing Group',
      organizationCode: 'EXAMPLE',
      companyName: 'Example Manufacturing Singapore',
      country: 'SG',
      adminName: 'System Administrator',
      adminUsername: 'admin',
      adminEmail: 'admin@example.test',
      adminPassword: 'secure-password',
      language: 'ja',
      moduleKeys: ['hr', 'expenses_tax'],
    }, 'setup-test');
    expect(await db.select().from(master)).toHaveLength(1);
    expect(await db.select().from(company)).toHaveLength(1);
    expect(await db.select().from(appUser)).toHaveLength(1);
    expect(await db.select().from(userCompany)).toHaveLength(1);
    expect(await db.select().from(userCompanyRole)).toHaveLength(1);
    expect((await db.select().from(master))[0]).toMatchObject({
      loginCode: 'EXAMPLE',
    });
    expect((await db.select().from(appUser))[0]).toMatchObject({
      username: 'admin',
      email: 'admin@example.test',
    });
    const accounts = await db.select().from(account);
    expect(accounts).toHaveLength(12);
    expect(accounts).toContainEqual(expect.objectContaining({ code: '2115', type: 'liability' }));
    expect(await db.select().from(taxRule)).toHaveLength(1);
    expect((await db.select().from(role))[0]).toMatchObject({
      name: 'Company Owner',
      isSuperadmin: false,
      sourceTemplateKey: 'company_owner',
    });
    const masterModules = await db.select().from(masterModule);
    const companyModules = await db.select().from(companyModule);
    expect(masterModules).toHaveLength(17);
    expect(companyModules).toHaveLength(17);
    expect(masterModules.find((row) => row.moduleKey === 'sales')).toMatchObject({
      enabled: true,
      defaultCompanyAllocated: false,
    });
    expect(companyModules.find((row) => row.moduleKey === 'sales')).toMatchObject({
      enabled: false,
    });
    expect(companyModules.find((row) => row.moduleKey === 'expenses_tax')).toMatchObject({
      enabled: true,
    });
    expect((await db.select({ permissionKey: rolePermission.permissionKey }).from(rolePermission))
      .some((row) => row.permissionKey === 'admin.modules.manage')).toBe(false);
    expect((await db.select().from(auditLog))[0]).toMatchObject({
      action: 'production_setup',
      actorUserId: result.userId,
    });
    expect((await db.select().from(systemState)
      .where(eq(systemState.key, 'production_setup')))[0].value)
      .toMatchObject({ status: 'bootstrap_completed' });
    expect((await db.select().from(companyOnboarding))[0]).toMatchObject({
      status: 'setup', currentStage: 'fiscal', completedSteps: ['company'],
    });

    await expect(completeProductionSetup(db, {
      organizationName: 'Second',
      organizationCode: 'SECOND',
      companyName: 'Second',
      country: 'MY',
      adminName: 'Second Admin',
      adminUsername: 'second.admin',
      adminEmail: 'second@example.test',
      adminPassword: 'secure-password',
    }, 'setup-replay')).rejects.toMatchObject({ code: 'already_initialized' });
  });

  it('rolls back all setup state when validation fails', async () => {
    const db = await freshDb();
    await expect(completeProductionSetup(db, {
      organizationName: 'Example',
      organizationCode: 'EXAMPLE',
      companyName: 'Example',
      country: 'US',
      adminName: 'Admin',
      adminUsername: 'admin',
      adminEmail: 'admin@example.test',
      adminPassword: 'secure-password',
    }, 'setup-invalid')).rejects.toMatchObject({ code: 'unsupported_country' });
    expect(await db.select().from(master)).toHaveLength(0);
    expect(await db.select().from(systemState)).toHaveLength(0);
  });
});
