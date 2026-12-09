import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import * as schema from '../data/schema';
import type { DB } from '../data/db';
import {
  withReportingWorkerTransaction,
  withTenantTransaction,
} from '../data/tenantTransaction';
import { completeProductionSetup } from '../modules/setup/completeSetup';
import { COMPANY_OWNER_ROLE_TEMPLATE_KEY, roleTemplate } from '../auth/accessCatalog';
import { PERMISSIONS } from '../auth/permissionKeys';
import { createInvitation, acceptInvitation, requestPasswordReset, confirmPasswordReset } from '../auth/lifecycle';
import { decryptToken, encryptToken, type EncryptedToken } from '../auth/tokenCrypto';
import { processOutboxBatch } from '../worker/outbox';
import {
  createInventoryLotWithin,
  createWarehouseBinWithin,
} from '../modules/inventory/tracking';
import {
  getStockLocationQty,
  getStockQty,
  issueStockWithin,
  receiveStockWithin,
} from '../modules/inventory/stock';
import {
  appendManagedDocumentVersion,
  createDocumentStorageRegistry,
  createManagedDocument,
  readManagedDocument,
} from '../modules/documents/storage';
import {
  enqueueDocumentProcessing,
  processDocumentJobBatch,
} from '../modules/documents/processing';
import { accessManagedDocument } from '../modules/documents/access';
import {
  configureExpensePolicyVersion,
  snapshotSubmittedExpenseLine,
} from '../modules/expenses/policy';
import {
  createExpenseClaimDraft,
  replaceExpenseClaimDraftLines,
  submitExpenseClaimByEmployee,
} from '../modules/expenses/claims';
import {
  configureExpenseControlPolicyVersion,
  decideExpenseLineWithin,
} from '../modules/expenses/controls';
import { importCorporateCardStatement } from '../modules/expenses/corporateCards';
import {
  approveAllowanceCalculationWithin,
  calculateAllowance,
  closeCashAdvance,
  configureAllowancePolicyVersion,
  issueCashAdvance,
} from '../modules/expenses/allowancesAdvances';
import {
  readVerifiedPayoutProfileWithin,
  upsertOwnPayoutProfileWithin,
  verifyPayoutProfileWithin,
} from '../modules/expenses/payoutProfiles';
import {
  createReimbursementBatchWithin,
  releaseReimbursementBatchWithin,
} from '../modules/expenses/reimbursementBatches';
import {
  accessReimbursementBankExportWithin,
  configureReimbursementBankTemplateWithin,
  generateReimbursementBankExportWithin,
  importReimbursementBankResultsWithin,
} from '../modules/expenses/reimbursementPayments';
import {
  accessTaxEvidenceArtifactWithin,
  createTaxEvidenceReportJobWithin,
  createTaxEvidenceSnapshotWithin,
  processTaxEvidenceJobBatch,
  readTaxEvidenceJobWithin,
} from '../modules/expenses/taxEvidence';
import {
  assessTaxEvidencePackPurgeWithin,
  configureTaxEvidenceRetentionPolicyWithin,
  recordTaxEvidencePackLegalHoldWithin,
  sealTaxEvidencePackWithin,
} from '../modules/expenses/taxEvidenceGovernance';
import { createCompanyReceiptWithin } from '../modules/expenses/companyReceipt';
import {
  createCompanyReceiptPackWithin,
  readCompanyReceiptPackWithin,
  renderCompanyReceiptPackWithin,
} from '../modules/expenses/companyReceiptPack';
import { dispatchAction } from './actionDispatcher';
import { actionDefinitionFor } from './actions';

const postgresUrl = process.env.POSTGRES_URL;
const suite = postgresUrl ? describe : describe.skip;

suite('PostgreSQL 16 security lifecycle proof', () => {
  const suffix = `${process.pid}_${randomBytes(4).toString('hex')}`;
  const databaseName = `erp_security_${suffix}`;
  const roleName = `erp_api_${suffix}`;
  const rolePassword = randomBytes(18).toString('base64url');
  let clusterPool: Pool;
  let ownerPool: Pool;
  let apiPool: Pool;
  let db: DB;

  beforeAll(async () => {
    const base = new URL(postgresUrl!);
    const clusterUrl = new URL(base);
    clusterUrl.pathname = '/postgres';
    clusterPool = new Pool({ connectionString: clusterUrl.toString() });
    await clusterPool.query(`create database "${databaseName}"`);

    const ownerUrl = new URL(base);
    ownerUrl.pathname = `/${databaseName}`;
    ownerPool = new Pool({ connectionString: ownerUrl.toString() });
    const ownerDb = drizzle(ownerPool, { schema });
    await migrate(ownerDb, { migrationsFolder: 'drizzle' });
    await ownerPool.query(
      `create role "${roleName}" login password '${rolePassword}' nosuperuser nobypassrls`,
    );
    await ownerPool.query(`grant connect on database "${databaseName}" to "${roleName}"`);
    await ownerPool.query(`grant usage on schema public to "${roleName}"`);
    await ownerPool.query(
      `grant select, insert, update, delete on all tables in schema public to "${roleName}"`,
    );
    await ownerPool.query(
      `grant usage, select on all sequences in schema public to "${roleName}"`,
    );
    await ownerPool.query(await readFile('deploy/sql/production-rls.sql', 'utf8'));

    const apiUrl = new URL(base);
    apiUrl.pathname = `/${databaseName}`;
    apiUrl.username = roleName;
    apiUrl.password = rolePassword;
    apiPool = new Pool({ connectionString: apiUrl.toString() });
    db = drizzle(apiPool, { schema }) as DB;
  }, 60_000);

  afterAll(async () => {
    await apiPool?.end();
    await ownerPool?.end();
    if (clusterPool) {
      await clusterPool.query(
        `select pg_terminate_backend(pid) from pg_stat_activity
         where datname = '${databaseName}' and pid <> pg_backend_pid()`,
      );
      await clusterPool.query(`drop database if exists "${databaseName}"`);
      await clusterPool.query(`drop role if exists "${roleName}"`);
      await clusterPool.end();
    }
  }, 30_000);

  it('runs setup, RLS, invitations, outbox and password reset as a non-superuser', async () => {
    const setup = await completeProductionSetup(db, {
      organizationName: 'PostgreSQL Security Proof',
      organizationCode: 'PG-SECURITY',
      companyName: 'Security Proof Singapore',
      country: 'SG',
      adminName: 'System Administrator',
      adminUsername: 'security.admin',
      adminEmail: 'admin@security-proof.example',
      adminPassword: 'initial-password',
      language: 'en',
    }, 'pg-setup-proof');

    expect(await db.select().from(schema.account)).toHaveLength(0);
    const visibleAccounts = await withTenantTransaction(db, {
      masterFn: setup.masterFn,
      companyFn: setup.companyFn,
    }, (tx) => tx.select().from(schema.account));
    // completeProductionSetup provisions the 10 core posting accounts plus
    // 2300 Landed Cost Accrual (added with the canonical landed-cost flow).
    expect(visibleAccounts).toHaveLength(11);

    const [admin] = await db.select().from(schema.appUser)
      .where(eq(schema.appUser.userId, setup.userId));
    const [ownerRole] = await db.select().from(schema.role).where(and(
      eq(schema.role.masterFn, setup.masterFn),
      eq(schema.role.companyFn, setup.companyFn),
      eq(schema.role.sourceTemplateKey, COMPANY_OWNER_ROLE_TEMPLATE_KEY),
    ));
    // Company Owner is intentionally not an approval/payment/payroll bypass.
    // Give this security proof an explicit, auditable test role for the sensitive
    // expense lifecycle it exercises instead of relying on the retired flag.
    const explicitSecurityPermissions = [...new Set([
      ...(roleTemplate('manager')?.permissions ?? []),
      ...(roleTemplate('finance_checker')?.permissions ?? []),
      'employee.payout.manage',
      'expenses.payout.verify',
      'expenses.payout.reveal',
      'expenses.tax_evidence.governance',
    ])];
    const [securityRole] = await db.insert(schema.role).values({
      masterFn: setup.masterFn,
      companyFn: setup.companyFn,
      name: 'PostgreSQL Security Approver',
      sourceTemplateKey: 'custom',
    }).returning();
    await db.insert(schema.rolePermission).values(explicitSecurityPermissions.map((permissionKey) => ({
      masterFn: setup.masterFn,
      roleId: securityRole.roleId,
      permissionKey,
    })));
    await withTenantTransaction(db, {
      masterFn: setup.masterFn,
      companyFn: setup.companyFn,
    }, async (tx) => {
      await tx.insert(schema.roleResourceScope).values({
        masterFn: setup.masterFn,
        companyFn: setup.companyFn,
        roleId: securityRole.roleId,
        resourceKey: '*',
        scope: 'company',
      });
      await tx.insert(schema.userCompanyRole).values({
        userId: admin.userId,
        companyFn: setup.companyFn,
        roleId: securityRole.roleId,
        assignedByUserId: admin.userId,
        assignmentSource: 'system',
        assignmentReason: 'PostgreSQL security proof explicit approval fixture',
      });
    });
    const [queuedReport] = await withTenantTransaction(db, {
      masterFn: setup.masterFn,
      companyFn: setup.companyFn,
    }, (tx) => tx.insert(schema.reportJob).values({
      masterFn: setup.masterFn,
      companyFn: setup.companyFn,
      actorUserId: admin.userId,
      reportKey: 'profit_loss',
      format: 'xlsx',
      locale: 'en',
      presentationCurrency: 'SGD',
      filters: {
        companyFns: [setup.companyFn],
        presentationCurrency: 'SGD',
        comparison: 'budget',
      },
      expiresAt: new Date(Date.now() + 60_000),
    }).returning());
    expect(await db.select().from(schema.reportJob)).toHaveLength(0);
    expect(await withReportingWorkerTransaction(
      db,
      (tx) => tx.select().from(schema.reportJob)
        .where(eq(schema.reportJob.id, queuedReport.id)),
    )).toHaveLength(1);
    const key = Buffer.alloc(32, 11);
    const lifecycle = {
      tokenEncryptionKey: key,
      publicUrl: 'https://erp.example.test',
    };
    const inviter = {
      userId: admin.userId,
      masterFn: setup.masterFn,
      activeCompanyFn: setup.companyFn,
      username: admin.username,
      email: admin.email,
      fullName: admin.fullName,
    };
    await expect(createInvitation(db, inviter, {
      email: 'owner-invite@security-proof.example',
      roleId: ownerRole.roleId,
    }, 'pg-invite-owner-denied', lifecycle)).rejects.toMatchObject({
      status: 403,
      code: 'protected_role_assignment',
    });

    const [inviteeRole] = await db.insert(schema.role).values({
      masterFn: setup.masterFn,
      companyFn: setup.companyFn,
      name: 'PostgreSQL Security Expense Submitter',
      sourceTemplateKey: 'custom',
    }).returning({ roleId: schema.role.roleId });
    await db.insert(schema.rolePermission).values([
      PERMISSIONS.employeeReceiptsWrite,
      PERMISSIONS.employeeClaimsWrite,
      PERMISSIONS.expensesCompanyReceiptsCreate,
      PERMISSIONS.expensesCompanyReceiptsReadCompany,
    ].map((permissionKey) => ({
      masterFn: setup.masterFn,
      roleId: inviteeRole.roleId,
      permissionKey,
    })));
    await withTenantTransaction(db, {
      masterFn: setup.masterFn,
      companyFn: setup.companyFn,
    }, (tx) => tx.insert(schema.roleResourceScope).values({
      masterFn: setup.masterFn,
      companyFn: setup.companyFn,
      roleId: inviteeRole.roleId,
      resourceKey: 'expenses/*',
      scope: 'company',
    }));
    const invitation = await createInvitation(db, inviter, {
      email: 'invitee@security-proof.example',
      roleId: inviteeRole.roleId,
    }, 'pg-invite-proof', lifecycle);
    const [inviteEvent] = await db.select().from(schema.outboxEvent)
      .where(eq(schema.outboxEvent.aggregateId, String(invitation.id)));
    const inviteToken = decryptToken(
      (inviteEvent.payload as { token: EncryptedToken }).token,
      key,
    );
    const delivered = await processOutboxBatch(db, {
      async send(message) {
        expect(message.to).toBe('invitee@security-proof.example');
        expect(message.text).toContain('token=');
      },
    }, { tokenEncryptionKey: key, workerId: 'pg-ci-worker' });
    expect(delivered).toEqual({ claimed: 1, deadLettered: 0, delivered: 1, failed: 0 });
    const accepted = await acceptInvitation(db, {
      token: inviteToken,
      fullName: 'Invited User',
      password: 'invited-password',
      language: 'vi',
    }, 'pg-accept-proof');
    expect(await withTenantTransaction(db, {
      masterFn: setup.masterFn,
      companyFn: setup.companyFn,
    }, (tx) => tx.select().from(schema.userCompanyRole)
      .where(eq(schema.userCompanyRole.userId, accepted.userId)))).toEqual([
      expect.objectContaining({
        companyFn: setup.companyFn,
        roleId: inviteeRole.roleId,
        assignedByUserId: admin.userId,
        assignmentSource: 'invitation',
      }),
    ]);
    await expect(acceptInvitation(db, {
      token: inviteToken,
      fullName: 'Replay',
      password: 'invited-password',
    }, 'pg-accept-replay')).rejects.toMatchObject({ code: 'invitation_invalid' });

    const expenseAccount = visibleAccounts.find((row) => row.code === '5800')!;
    const employeePayable = visibleAccounts.find((row) => row.code === '2100')!;
    const companyClearing = visibleAccounts.find((row) => row.code === '1100')!;
    const expenseScope = { masterFn: setup.masterFn, companyFn: setup.companyFn };
    const [openPeriod] = await withTenantTransaction(db, expenseScope, (tx) =>
      tx.select({
        startDate: schema.accountingPeriod.startDate,
        endDate: schema.accountingPeriod.endDate,
      })
        .from(schema.accountingPeriod)
        .where(eq(schema.accountingPeriod.status, 'open'))
        .limit(1));
    expect(openPeriod).toBeTruthy();
    const proofPaymentDate = String(openPeriod.startDate);
    await withTenantTransaction(db, expenseScope, async (tx) => {
      await tx.insert(schema.employee).values({
        ...expenseScope,
        employeeNo: 'PG-INVITED-001',
        fullName: 'Invited User',
        email: accepted.email,
        department: 'Security',
        jobTitle: 'Security Analyst',
        employmentType: 'Full-time',
        userId: accepted.userId,
        startDate: '2026-01-01',
        baseSalary: '100.00',
      });
      const [policy] = await tx.insert(schema.approvalPolicy).values({
        ...expenseScope,
        code: 'PG-EXPENSE-DEFAULT',
        name: 'PostgreSQL expense line approval',
        domain: 'expense',
      }).returning();
      const [version] = await tx.insert(schema.approvalPolicyVersion).values({
        ...expenseScope,
        policyId: policy.id,
        versionNo: 1,
        effectiveFrom: '2026-01-01',
        status: 'confirmed',
        priority: 0,
        confirmedByUserId: admin.userId,
        confirmedAt: new Date('2026-01-01T00:00:00.000Z'),
      }).returning();
      await tx.insert(schema.approvalPolicyStep).values([
        {
          ...expenseScope,
          policyVersionId: version.id,
          stepNo: 1,
          label: 'Direct manager approval',
          authorityType: 'direct_manager',
          managerLevel: 1,
          fallbackPermissionKey: 'expenses.approve.manager',
        },
        {
          ...expenseScope,
          policyVersionId: version.id,
          stepNo: 2,
          label: 'Finance approval',
          authorityType: 'permission',
          authorityPermissionKey: 'expenses.approve.finance',
        },
      ]);
    });
    await configureExpenseControlPolicyVersion(
      db,
      expenseScope,
      admin.userId,
      {
        policyKey: 'pg-expense-controls',
        versionNo: 1,
        validFrom: '2026-01-01',
        duplicateHighRiskScore: 70,
        budgetAction: 'warn',
      },
    );
    const configuredExpensePolicy = await configureExpensePolicyVersion(
      db,
      expenseScope,
      admin.userId,
      {
        categoryCode: 'LOCAL',
        categoryName: 'Local business expense',
        policyKey: 'pg-local-expense',
        policyName: 'PostgreSQL local expense policy',
        versionNo: 1,
        validFrom: '2026-01-01',
        evidenceRequired: false,
        taxTreatment: 'exempt',
        employeePaidAllowed: true,
        companyPaidAllowed: false,
        expenseAccountId: expenseAccount.id,
        employeePayableAccountId: employeePayable.id,
        companyPaidClearingAccountId: companyClearing.id,
        fxMethod: 'table_rate',
      },
    );
    const submittedExpense = await snapshotSubmittedExpenseLine(
      db,
      expenseScope,
      accepted.userId,
      {
        lineKey: 'pg-expense-policy-line-0001',
        categoryCode: 'LOCAL',
        transactionDate: '2026-07-26',
        paymentSource: 'employee_paid',
        originalCurrency: 'SGD',
        originalNet: '100.00',
        originalTax: '0',
        originalGross: '100.00',
      },
    );
    expect(submittedExpense.snapshot).toMatchObject({
      policyVersionId: configuredExpensePolicy.version.id,
      ownerUserId: accepted.userId,
      originalCurrency: 'SGD',
      functionalCurrency: 'SGD',
      policyFxRate: '1.00000000',
      baseGross: '100.0000',
    });
    expect(await db.select().from(schema.expenseLinePolicySnapshot)).toHaveLength(0);
    expect(await withTenantTransaction(
      db,
      expenseScope,
      (tx) => tx.select().from(schema.expenseLinePolicySnapshot),
    )).toHaveLength(1);

    const expenseClaim = await createExpenseClaimDraft(
      db,
      expenseScope,
      accepted.userId,
      {
        claimKey: 'pg-expense-claim-0001',
        claimNo: 'PG-EC-0001',
        title: 'PostgreSQL RLS expense claim',
      },
    );
    const expenseClaimLines = await replaceExpenseClaimDraftLines(
      db,
      expenseScope,
      accepted.userId,
      expenseClaim.claim.id,
      expenseClaim.claim.version,
      [{
        merchant: 'PostgreSQL Taxi',
        transactionDate: '2026-07-26',
        purpose: 'RLS proof customer transport',
        categoryCode: 'LOCAL',
        paymentSource: 'employee_paid',
        originalCurrency: 'SGD',
        originalNet: '50.00',
        originalTax: '0',
        originalGross: '50.00',
        allocationMode: 'percentage',
        allocations: [{
          dimensionType: 'department',
          dimensionKey: 'SECURITY',
          percentage: '100',
        }],
      }],
    );
    const submittedClaim = await submitExpenseClaimByEmployee(
      db,
      expenseScope,
      accepted.userId,
      expenseClaim.claim.id,
      expenseClaimLines.claim.version,
    );
    expect(submittedClaim.claim).toMatchObject({
      status: 'pending_approval',
      ownerUserId: accepted.userId,
      submissionKind: 'employee',
    });
    expect(await db.select().from(schema.expenseClaim)).toHaveLength(0);
    expect(await withTenantTransaction(
      db,
      expenseScope,
      (tx) => tx.select().from(schema.expenseClaim),
    )).toHaveLength(1);
    const pgLineApprovalId = submittedClaim.controls![0].lineApproval.id;
    await withTenantTransaction(db, expenseScope, (tx) =>
      decideExpenseLineWithin(tx, expenseScope, {
        lineApprovalId: pgLineApprovalId,
        actorUserId: admin.userId,
        decision: 'approved',
      }));
    const pgPostedExpense = await withTenantTransaction(db, expenseScope, (tx) =>
      decideExpenseLineWithin(tx, expenseScope, {
        lineApprovalId: pgLineApprovalId,
        actorUserId: admin.userId,
        decision: 'approved',
      }));
    expect(pgPostedExpense.posting?.posting).toMatchObject({
      paymentSource: 'employee_paid',
      baseGross: '50.00',
      creditAccountId: employeePayable.id,
    });
    expect(await db.select().from(schema.expensePosting)).toHaveLength(0);
    expect(await withTenantTransaction(
      db,
      expenseScope,
      (tx) => tx.select().from(schema.expensePostingLeg),
    )).toHaveLength(2);

    const cardImport = await importCorporateCardStatement(
      db,
      expenseScope,
      admin.userId,
      {
        importKey: 'pg-card-import-0001',
        issuer: 'PostgreSQL Proof Bank',
        statementRef: 'PG-JUL-2026',
        fileName: 'pg-card.csv',
        fileFormat: 'csv',
        content: new TextEncoder().encode([
          'external_transaction_id,holder_employee_no,card_last4,transaction_date,posted_date,merchant,currency,amount',
          'PG-CARD-0001,PG-INVITED-001,4242,2026-07-26,2026-07-26,PostgreSQL Hotel,SGD,75.00',
        ].join('\n')),
      },
    );
    expect(cardImport).toMatchObject({
      replayed: false,
      transactions: [{
        holderEmployeeId: expect.any(Number),
        status: 'missing_receipt',
      }],
      matching: { suggestions: 0, followUps: 1 },
    });
    expect(await db.select().from(schema.corporateCardTransaction)).toHaveLength(0);
    expect(await withTenantTransaction(
      db,
      expenseScope,
      (tx) => tx.select().from(schema.corporateCardFollowUp),
    )).toHaveLength(1);

    await configureAllowancePolicyVersion(db, expenseScope, admin.userId, {
      policyKey: 'pg-mileage',
      versionNo: 1,
      allowanceType: 'mileage',
      unit: 'km',
      rate: '1',
      currency: 'SGD',
      effectiveFrom: '2026-01-01',
    });
    const mileage = await calculateAllowance(db, expenseScope, accepted.userId, {
      calculationKey: 'pg-mileage-calc-0001',
      allowanceType: 'mileage',
      serviceDate: '2026-07-26',
      units: '30',
    });
    await withTenantTransaction(db, expenseScope, (tx) =>
      approveAllowanceCalculationWithin(
        tx,
        expenseScope,
        admin.userId,
        mileage.calculation.id,
      ));
    const [advanceEmployee] = await withTenantTransaction(
      db,
      expenseScope,
      (tx) => tx.select().from(schema.employee)
        .where(eq(schema.employee.userId, accepted.userId)),
    );
    const unverifiedPayout = await withTenantTransaction(db, expenseScope, (tx) =>
      upsertOwnPayoutProfileWithin(
        tx,
        expenseScope,
        accepted.userId,
        null,
        {
          bankCountry: 'SG',
          currency: 'SGD',
          bankCode: 'DBSSG',
          bankName: 'DBS Bank',
          accountHolderName: 'Invited User',
          accountNumber: '123456789012',
          swiftBic: 'DBSSSGSG',
        },
        (plaintext) => encryptToken(plaintext, key),
      ));
    expect(unverifiedPayout).toMatchObject({
      employeeId: advanceEmployee.id,
      verificationStatus: 'unverified',
      accountNumberMasked: '••••••••9012',
    });
    await expect(withTenantTransaction(db, expenseScope, (tx) =>
      readVerifiedPayoutProfileWithin(tx, expenseScope, advanceEmployee.id)))
      .rejects.toMatchObject({ code: 'payout_profile_unverified' });
    const verifiedPayout = await withTenantTransaction(db, expenseScope, (tx) =>
      verifyPayoutProfileWithin(
        tx,
        expenseScope,
        admin.userId,
        advanceEmployee.id,
        unverifiedPayout.version,
        'Matched employee bank evidence in PostgreSQL security proof.',
      ));
    expect(await withTenantTransaction(db, expenseScope, (tx) =>
      readVerifiedPayoutProfileWithin(tx, expenseScope, advanceEmployee.id)))
      .toMatchObject({
        id: verifiedPayout.profile.id,
        verificationStatus: 'verified',
        accountNumberMasked: '••••••••9012',
      });
    expect(await db.select().from(schema.employeePayoutProfile)).toHaveLength(0);
    expect(await db.select().from(schema.employeePayoutProfileEvent)).toHaveLength(0);
    expect(await withTenantTransaction(
      db,
      expenseScope,
      (tx) => tx.select().from(schema.employeePayoutProfileEvent),
    )).toHaveLength(2);
    const [paymentChecker] = await db.insert(schema.appUser).values({
      masterFn: setup.masterFn,
      username: 'pg.payment.checker',
      email: 'pg.payment.checker@security-proof.example',
      fullName: 'PostgreSQL Payment Checker',
      passwordHash: admin.passwordHash,
      language: 'en',
    }).returning();
    const preparedPayment = await withTenantTransaction(db, expenseScope, (tx) =>
      createReimbursementBatchWithin(tx, expenseScope, admin.userId, {
        batchKey: 'pg-reimbursement-batch-0001',
        batchNo: 'PG-RB-0001',
        currency: 'SGD',
        sourceBankAccountId: companyClearing.id,
        postingIds: [pgPostedExpense.posting!.posting.id],
      }));
    const releasedPayment = await withTenantTransaction(db, expenseScope, (tx) =>
      releaseReimbursementBatchWithin(
        tx,
        expenseScope,
        paymentChecker.userId,
        preparedPayment.batch.id,
        preparedPayment.batch.version,
        'Independent PostgreSQL Finance checker release.',
        (value) => createHash('sha256')
          .update(JSON.stringify(value))
          .digest('hex'),
      ));
    expect(releasedPayment.batch).toMatchObject({
      status: 'released',
      itemCount: 1,
      totalAmount: '50.00',
      releasedByUserId: paymentChecker.userId,
    });
    expect(await db.select().from(schema.reimbursementPaymentBatch)).toHaveLength(0);
    expect(await db.select().from(schema.reimbursementPaymentBatchLine)).toHaveLength(0);
    expect(await withTenantTransaction(
      db,
      expenseScope,
      (tx) => tx.select().from(schema.reimbursementPaymentBatchEvent),
    )).toHaveLength(2);
    const paymentCrypto = {
      encrypt: (plaintext: string) => encryptToken(plaintext, key),
      decrypt: (value: Parameters<typeof decryptToken>[0]) => decryptToken(value, key),
      hash: (value: string) => createHash('sha256').update(value).digest('hex'),
    };
    await withTenantTransaction(db, expenseScope, (tx) =>
      configureReimbursementBankTemplateWithin(
        tx,
        expenseScope,
        admin.userId,
        {
          templateKey: 'pg.generic',
          versionNo: 1,
          validFrom: '2026-01-01',
          name: 'PostgreSQL bank CSV',
          bankCode: 'GENERIC',
          fieldOrder: [
            'claim_no',
            'account_holder_name',
            'account_number',
            'currency',
            'amount',
          ],
        },
      ));
    const pgBankExport = await withTenantTransaction(db, expenseScope, (tx) =>
      generateReimbursementBankExportWithin(
        tx,
        expenseScope,
        admin.userId,
        {
          exportKey: 'pg-bank-export-0001',
          batchId: releasedPayment.batch.id,
          templateKey: 'pg.generic',
          exportDate: proofPaymentDate,
        },
        paymentCrypto,
      ));
    const pgBankFile = await withTenantTransaction(db, expenseScope, (tx) =>
      accessReimbursementBankExportWithin(
        tx,
        expenseScope,
        admin.userId,
        pgBankExport.export.id,
        'pg-bank-download-0001',
        'Submit PostgreSQL proof file to bank.',
        paymentCrypto,
      ));
    expect(pgBankFile.content).toContain('123456789012');
    const pgBankResult = await withTenantTransaction(db, expenseScope, (tx) =>
      importReimbursementBankResultsWithin(
        tx,
        expenseScope,
        paymentChecker.userId,
        {
          importKey: 'pg-bank-result-0001',
          exportId: pgBankExport.export.id,
          bankReference: 'PG-BANK-REF-0001',
          paymentDate: proofPaymentDate,
          results: [{
            exportLineNo: 1,
            outcome: 'success',
            bankLineReference: 'PG-BANK-LINE-0001',
          }],
        },
        paymentCrypto.hash,
      ));
    expect(pgBankResult.settlements).toHaveLength(1);
    expect(await db.select().from(schema.reimbursementBankExport)).toHaveLength(0);
    expect(await db.select().from(schema.reimbursementBankExportAccessEvent)).toHaveLength(0);
    expect(await db.select().from(schema.reimbursementSettlement)).toHaveLength(0);
    expect(await withTenantTransaction(
      db,
      expenseScope,
      (tx) => tx.select().from(schema.reimbursementBankExportAccessEvent),
    )).toHaveLength(2);
    expect(await withTenantTransaction(
      db,
      expenseScope,
      (tx) => tx.select().from(schema.reimbursementSettlement),
    )).toHaveLength(1);
    const pgTaxSnapshot = await withTenantTransaction(db, expenseScope, (tx) =>
      createTaxEvidenceSnapshotWithin(
        tx,
        expenseScope,
        admin.userId,
        'pg-tax-snapshot-0001',
        {
          startDate: String(openPeriod.startDate),
          endDate: String(openPeriod.endDate),
          completeness: ['missing_receipt'],
        },
      ));
    const pgTaxJob = await withTenantTransaction(db, expenseScope, (tx) =>
      createTaxEvidenceReportJobWithin(tx, expenseScope, admin.userId, {
        jobKey: 'pg-tax-report-0001',
        snapshotId: pgTaxSnapshot.snapshot.id,
        locale: 'en',
      }));
    expect(await processTaxEvidenceJobBatch(db, {
      workerId: 'pg-tax-worker',
    })).toEqual({ claimed: 1, succeeded: 1, failed: 0 });
    const pgTaxEvidence = await withTenantTransaction(db, expenseScope, (tx) =>
      readTaxEvidenceJobWithin(
        tx,
        expenseScope,
        admin.userId,
        pgTaxJob.job.id,
      ));
    expect(pgTaxEvidence.artifacts).toHaveLength(6);
    const pgTaxManifest = pgTaxEvidence.artifacts.find(
      (artifact) => artifact.artifactType === 'manifest_json',
    )!;
    const pgTaxDownload = await withTenantTransaction(db, expenseScope, (tx) =>
      accessTaxEvidenceArtifactWithin(
        tx,
        expenseScope,
        admin.userId,
        pgTaxManifest.id,
        {
          accessKey: 'pg-tax-download-0001',
          action: 'download',
          purpose: 'PostgreSQL tax evidence RLS proof.',
        },
      ));
    expect(pgTaxDownload.artifact.sha256).toBe(pgTaxManifest.sha256);
    const pgTaxRetention = await withTenantTransaction(db, expenseScope, (tx) =>
      configureTaxEvidenceRetentionPolicyWithin(
        tx,
        expenseScope,
        admin.userId,
        {
          policyKey: 'pg-tax-retention-0001',
          effectiveFrom: '2026-01-01',
          companyRetentionYears: 8,
        },
      ));
    expect(pgTaxRetention.policy).toMatchObject({
      countryCode: 'SG',
      statutoryMinimumYears: 5,
      companyRetentionYears: 8,
    });
    const pgTaxPack = await withTenantTransaction(db, expenseScope, (tx) =>
      sealTaxEvidencePackWithin(
        tx,
        expenseScope,
        admin.userId,
        {
          packKey: 'pg-tax-pack-july-2026',
          reportJobId: pgTaxJob.job.id,
        },
      ));
    await withTenantTransaction(db, expenseScope, (tx) =>
      recordTaxEvidencePackLegalHoldWithin(
        tx,
        expenseScope,
        admin.userId,
        pgTaxPack.pack.id,
        {
          eventKey: 'pg-tax-pack-hold-0001',
          action: 'placed',
          reason: 'PostgreSQL chain-scoped legal hold proof.',
        },
      ));
    const pgTaxPurge = await withTenantTransaction(db, expenseScope, (tx) =>
      assessTaxEvidencePackPurgeWithin(
        tx,
        expenseScope,
        pgTaxPack.pack.id,
        new Date('2040-01-01T00:00:00.000Z'),
      ));
    expect(pgTaxPurge).toMatchObject({
      eligible: false,
      legalHoldActive: true,
    });
    expect(await db.select().from(schema.taxEvidenceSnapshot)).toHaveLength(0);
    expect(await db.select().from(schema.taxEvidenceArtifact)).toHaveLength(0);
    expect(await db.select().from(schema.taxEvidenceAccessEvent)).toHaveLength(0);
    expect(await db.select().from(schema.taxEvidencePack)).toHaveLength(0);
    expect(await db.select().from(schema.taxEvidencePackLegalHoldEvent)).toHaveLength(0);
    expect(await db.select().from(schema.taxEvidenceRetentionPolicy)).toHaveLength(0);
    expect(await withTenantTransaction(
      db,
      expenseScope,
      (tx) => tx.select().from(schema.taxEvidenceArtifact),
    )).toHaveLength(6);
    expect(await withTenantTransaction(
      db,
      expenseScope,
      (tx) => tx.select().from(schema.taxEvidenceAccessEvent),
    )).toHaveLength(1);
    expect(await withTenantTransaction(
      db,
      expenseScope,
      (tx) => tx.select().from(schema.taxEvidencePack),
    )).toHaveLength(1);
    expect(await withTenantTransaction(
      db,
      expenseScope,
      (tx) => tx.select().from(schema.taxEvidencePackLegalHoldEvent),
    )).toHaveLength(1);
    expect(await withTenantTransaction(
      db,
      expenseScope,
      (tx) => tx.select().from(schema.taxEvidenceRetentionPolicy),
    )).toHaveLength(1);
    const [bankAccount] = await withTenantTransaction(
      db,
      expenseScope,
      (tx) => tx.insert(schema.account).values({
        ...expenseScope,
        code: '1000',
        name: 'Cash at Bank',
        type: 'asset',
      }).returning(),
    );
    const advance = await issueCashAdvance(db, expenseScope, admin.userId, {
      advanceKey: 'pg-cash-advance-0001',
      advanceNo: 'PG-CA-0001',
      employeeId: advanceEmployee.id,
      currency: 'SGD',
      issuedAmount: '100',
      issuedDate: '2026-07-26',
      purpose: 'PostgreSQL RLS cash advance proof',
      advanceReceivableAccountId: companyClearing.id,
      employeePayableAccountId: employeePayable.id,
      bankAccountId: bankAccount.id,
    });
    const settledAdvance = await closeCashAdvance(
      db,
      expenseScope,
      admin.userId,
      advance.advance.id,
      {
        sources: [{ sourceType: 'allowance', sourceId: mileage.calculation.id }],
        employeeRepaidAmount: '70',
        reason: 'PostgreSQL allowance and repayment reconcile exactly.',
      },
    );
    expect(settledAdvance.advance).toMatchObject({
      status: 'closed',
      employeeRepaidAmount: '70.00',
      employeePayableDifference: '0.00',
    });
    expect(await db.select().from(schema.expenseAllowanceCalculation)).toHaveLength(0);
    expect(await db.select().from(schema.cashAdvancePosting)).toHaveLength(0);
    expect(await withTenantTransaction(
      db,
      expenseScope,
      (tx) => tx.select().from(schema.cashAdvancePosting),
    )).toHaveLength(3);

    const documentScope = {
      masterFn: setup.masterFn,
      companyFn: setup.companyFn,
    };
    const documentRegistry = createDocumentStorageRegistry({});
    const documentV1 = new TextEncoder().encode('postgres-document-v1');
    const documentV2 = new TextEncoder().encode('postgres-document-v2');
    const createdDocument = await createManagedDocument(
      db,
      documentScope,
      { userId: accepted.userId },
      {
        documentKey: 'postgres:receipt:1',
        purpose: 'receipt',
        ownerUserId: accepted.userId,
        originalFileName: 'receipt.txt',
        mimeType: 'text/plain',
        retentionUntil: new Date('2033-12-31T00:00:00.000Z'),
        content: documentV1,
      },
      documentRegistry,
    );
    expect(createdDocument.version).toMatchObject({
      versionNo: 1,
      storageBackend: 'database',
      sizeBytes: documentV1.byteLength,
    });
    expect((await readManagedDocument(
      db,
      documentScope,
      { userId: accepted.userId },
      createdDocument.document.id,
      documentRegistry,
    )).content).toEqual(documentV1);
    expect((await readManagedDocument(
      db,
      documentScope,
      { userId: admin.userId, canManage: true },
      createdDocument.document.id,
      documentRegistry,
    )).content).toEqual(documentV1);
    await expect(readManagedDocument(
      db,
      documentScope,
      { userId: admin.userId },
      createdDocument.document.id,
      documentRegistry,
    )).rejects.toMatchObject({ code: 'document_access_denied', status: 403 });
    await expect(readManagedDocument(
      db,
      { masterFn: setup.masterFn, companyFn: 'CROSS-TENANT' },
      { userId: accepted.userId, canManage: true },
      createdDocument.document.id,
      documentRegistry,
    )).rejects.toMatchObject({ code: 'document_missing', status: 404 });
    const appendedDocument = await appendManagedDocumentVersion(
      db,
      documentScope,
      { userId: accepted.userId },
      createdDocument.document.id,
      {
        expectedVersionNo: 1,
        mimeType: 'text/plain',
        content: documentV2,
      },
      documentRegistry,
    );
    expect(appendedDocument).toMatchObject({
      replayed: false,
      document: { currentVersionNo: 2 },
      version: { versionNo: 2, storageBackend: 'database' },
    });
    expect((await readManagedDocument(
      db,
      documentScope,
      { userId: accepted.userId },
      createdDocument.document.id,
      documentRegistry,
    )).content).toEqual(documentV2);
    expect(await db.select().from(schema.documentBlob)).toHaveLength(0);
    expect(await withTenantTransaction(
      db,
      documentScope,
      (tx) => tx.select().from(schema.documentBlob),
    )).toHaveLength(2);
    await withTenantTransaction(
      db,
      documentScope,
      async (tx) => {
        await tx.insert(schema.receiptUploadAuthorization).values({
          ...documentScope,
          versionId: appendedDocument.version.id,
          uploaderUserId: accepted.userId,
          autoSubmitAuthorized: false,
        });
        await enqueueDocumentProcessing(tx, documentScope, appendedDocument.version.id);
      },
    );
    expect(await db.select().from(schema.documentScanJob)).toHaveLength(0);
    expect(await db.select().from(schema.documentExtraction)).toHaveLength(0);
    expect(await db.select().from(schema.receiptUploadAuthorization)).toHaveLength(0);
    const processedDocument = await processDocumentJobBatch(db, {
      scanner: {
        scan: async () => ({
          status: 'clean',
          scanner: 'postgres-security-proof',
          resultCode: 'clean',
        }),
      },
      localOcr: {
        extract: async () => ({
          rawText: 'postgres ocr proof',
          model: 'local-ocr-security-proof',
          safetyClear: true,
          fields: [
            { fieldKey: 'merchant_name', value: 'Proof Merchant', sourceRef: 'page:1:block:1', confidence: 0.99 },
            { fieldKey: 'transaction_date', value: '2026-07-26', sourceRef: 'page:1:block:2', confidence: 0.99 },
            { fieldKey: 'currency', value: 'SGD', sourceRef: 'page:1:block:3', confidence: 0.99 },
            { fieldKey: 'total_amount', value: '10.00', sourceRef: 'page:1:block:4', confidence: 0.99 },
          ],
        }),
      },
      workerId: 'postgres-document-worker',
    });
    expect(processedDocument).toMatchObject({
      scansClaimed: 1,
      clean: 1,
      extractionsClaimed: 1,
      extracted: 1,
      failed: 0,
    });
    expect(await withTenantTransaction(
      db,
      documentScope,
      (tx) => tx.select().from(schema.documentExtraction),
    )).toEqual([
      expect.objectContaining({
        versionId: appendedDocument.version.id,
        provider: 'local_ocr',
        status: 'succeeded',
        rawText: 'postgres ocr proof',
      }),
    ]);
    expect(await db.select().from(schema.documentExtractionField)).toHaveLength(0);
    expect(await db.select().from(schema.receiptInboxItem)).toHaveLength(0);
    expect(await withTenantTransaction(
      db,
      documentScope,
      (tx) => tx.select().from(schema.documentExtractionField),
    )).toHaveLength(4);
    expect(await withTenantTransaction(
      db,
      documentScope,
      (tx) => tx.select().from(schema.receiptUploadAuthorization),
    )).toEqual([expect.objectContaining({
      uploaderUserId: accepted.userId,
      autoSubmitAuthorized: false,
    })]);
    expect(await withTenantTransaction(
      db,
      documentScope,
      (tx) => tx.select().from(schema.receiptInboxItem),
    )).toEqual([expect.objectContaining({
      status: 'ready',
      submissionKind: 'none',
    })]);
    const accessedDocument = await accessManagedDocument(
      db,
      documentScope,
      { userId: accepted.userId },
      createdDocument.document.id,
      {
        action: 'download',
        purpose: 'PostgreSQL tenant-scoped evidence proof.',
        accessKey: 'pg-document-access-0001',
        versionNo: appendedDocument.version.versionNo,
      },
      documentRegistry,
    );
    expect(accessedDocument.content).toEqual(documentV2);
    expect(await db.select().from(schema.documentAccessEvent)).toHaveLength(0);
    expect(await withTenantTransaction(
      db,
      documentScope,
      (tx) => tx.select().from(schema.documentAccessEvent),
    )).toEqual([expect.objectContaining({
      documentId: createdDocument.document.id,
      versionId: appendedDocument.version.id,
      actorUserId: accepted.userId,
      accessAction: 'download',
      accessPurpose: 'PostgreSQL tenant-scoped evidence proof.',
    })]);

    const postgresCompanyReceipt = await withTenantTransaction(
      db,
      documentScope,
      (tx) => createCompanyReceiptWithin(tx, documentScope, accepted.userId, {
        documentId: createdDocument.document.id,
        documentVersionId: appendedDocument.version.id,
        transactionDate: '2026-07-26',
        merchant: 'PostgreSQL Proof Merchant',
        receiptNumber: 'PG-RECEIPT-1',
        amount: '25.5000',
        currency: 'SGD',
        category: 'Operations',
        businessPurpose: 'PostgreSQL RLS proof',
        notes: null,
      }),
    );
    expect(postgresCompanyReceipt).toMatchObject({
      uploaderUserId: accepted.userId,
      documentVersionId: appendedDocument.version.id,
      status: 'ready',
      version: 1,
    });
    expect(await db.select().from(schema.companyReceipt)).toHaveLength(0);
    expect(await withTenantTransaction(
      db,
      documentScope,
      (tx) => tx.select().from(schema.companyReceipt),
    )).toEqual([expect.objectContaining({ id: postgresCompanyReceipt.id })]);
    expect(await withTenantTransaction(
      db,
      { masterFn: documentScope.masterFn, companyFn: 'CROSS-TENANT' },
      (tx) => tx.select().from(schema.companyReceipt),
    )).toHaveLength(0);

    const postgresCompanyPack = await withTenantTransaction(db, documentScope, (tx) =>
      createCompanyReceiptPackWithin(tx, documentScope, accepted.userId, 'company', {
        packKey: 'postgres-company-receipt-pack-0001',
        dateFrom: '2026-07-26',
        dateTo: '2026-07-26',
        locale: 'en',
      }));
    expect(postgresCompanyPack.pack).toMatchObject({
      visibility: 'company',
      rowCount: 1,
      documentCount: 1,
    });
    expect(await db.select().from(schema.companyReceiptPack)).toHaveLength(0);
    expect(await withTenantTransaction(
      db,
      documentScope,
      (tx) => tx.select().from(schema.companyReceiptPack),
    )).toEqual([expect.objectContaining({ id: postgresCompanyPack.pack.id })]);
    const renderedCompanyPack = await withTenantTransaction(db, documentScope, (tx) =>
      renderCompanyReceiptPackWithin(
        tx,
        documentScope,
        accepted.userId,
        'company',
        postgresCompanyPack.pack.id,
        'download',
        documentRegistry,
      ));
    expect(renderedCompanyPack.accessPurpose).toBe('receipt_pack_original_evidence_export');
    const crossTenantScope = { masterFn: documentScope.masterFn, companyFn: 'CROSS-TENANT' };
    expect(await withTenantTransaction(
      db,
      crossTenantScope,
      (tx) => tx.select().from(schema.companyReceiptPack),
    )).toHaveLength(0);
    await expect(withTenantTransaction(db, crossTenantScope, (tx) =>
      readCompanyReceiptPackWithin(
        tx,
        crossTenantScope,
        accepted.userId,
        'company',
        postgresCompanyPack.pack.id,
      )))
      .rejects.toMatchObject({ code: 'company_receipt_pack_not_found', status: 404 });
    await expect(withTenantTransaction(db, crossTenantScope, (tx) =>
      renderCompanyReceiptPackWithin(
        tx,
        crossTenantScope,
        accepted.userId,
        'company',
        postgresCompanyPack.pack.id,
        'download',
        documentRegistry,
      )))
      .rejects.toMatchObject({ code: 'company_receipt_pack_not_found', status: 404 });

    await requestPasswordReset(
      db,
      accepted.email,
      'pg-reset-request',
      lifecycle,
    );
    const [resetEvent] = await db.select().from(schema.outboxEvent)
      .where(eq(schema.outboxEvent.topic, 'auth.password-reset.requested'));
    const resetToken = decryptToken(
      (resetEvent.payload as { token: EncryptedToken }).token,
      key,
    );
    await confirmPasswordReset(db, resetToken, 'changed-password', 'pg-reset-confirm');
    await expect(confirmPasswordReset(
      db,
      resetToken,
      'changed-password',
      'pg-reset-replay',
    )).rejects.toMatchObject({ code: 'reset_invalid' });

    const fixture = await withTenantTransaction(db, {
      masterFn: setup.masterFn,
      companyFn: setup.companyFn,
    }, async (tx) => {
      const [item] = await tx.insert(schema.product).values({
        masterFn: setup.masterFn,
        companyFn: setup.companyFn,
        sku: 'PG-WIDGET',
        name: 'PostgreSQL Widget',
      }).returning({ id: schema.product.id });
      const [location] = await tx.insert(schema.warehouse).values({
        masterFn: setup.masterFn,
        companyFn: setup.companyFn,
        code: 'MAIN',
        name: 'Main Warehouse',
      }).returning({ id: schema.warehouse.id });
      await tx.insert(schema.stockLevel).values({
        masterFn: setup.masterFn,
        companyFn: setup.companyFn,
        productId: item.id,
        warehouseId: location.id,
        qty: '20',
      });
      const [buyer] = await tx.insert(schema.customer).values({
        masterFn: setup.masterFn,
        companyFn: setup.companyFn,
        code: 'PG-CUSTOMER',
        name: 'PostgreSQL Customer',
      }).returning({ id: schema.customer.id });
      const [enquiry] = await tx.insert(schema.salesEnquiry).values({
        masterFn: setup.masterFn,
        companyFn: setup.companyFn,
        docNo: 'PG-ENQ-1',
        customerId: buyer.id,
        subject: 'PostgreSQL enquiry line RLS proof',
        currency: 'SGD',
        ownerName: 'PostgreSQL Security Proof',
        enquiryDate: '2026-07-18',
      }).returning({ id: schema.salesEnquiry.id });
      const [enquiryLine] = await tx.insert(schema.salesEnquiryLine).values({
        masterFn: setup.masterFn,
        companyFn: setup.companyFn,
        enquiryId: enquiry.id,
        lineNo: 1,
        productId: item.id,
        description: 'PostgreSQL enquiry line',
        qty: '2',
        estimatedUnitPrice: '10',
      }).returning({ id: schema.salesEnquiryLine.id });
      const [deal] = await tx.insert(schema.opportunity).values({
        masterFn: setup.masterFn,
        companyFn: setup.companyFn,
        docNo: 'PG-OPP-1',
        customerId: buyer.id,
        title: 'PostgreSQL action proof',
        value: '100.00',
        currency: 'SGD',
        closeDate: '2026-07-31',
      }).returning({ id: schema.opportunity.id });
      const [trackedItem] = await tx.insert(schema.product).values({
        masterFn: setup.masterFn,
        companyFn: setup.companyFn,
        sku: 'PG-LOT-WIDGET',
        name: 'PostgreSQL Lot Widget',
        trackingType: 'lot',
      }).returning({ id: schema.product.id });
      return {
        itemId: item.id,
        trackedItemId: trackedItem.id,
        warehouseId: location.id,
        opportunityId: deal.id,
        enquiryId: enquiry.id,
        enquiryLineId: enquiryLine.id,
      };
    });
    expect(await db.select().from(schema.salesEnquiryLine)).toHaveLength(0);
    expect(await withTenantTransaction(
      db,
      { masterFn: setup.masterFn, companyFn: setup.companyFn },
      (tx) => tx.select().from(schema.salesEnquiryLine)
        .where(eq(schema.salesEnquiryLine.id, fixture.enquiryLineId)),
    )).toHaveLength(1);
    expect(await withTenantTransaction(
      db,
      { masterFn: setup.masterFn, companyFn: 'CROSS-TENANT' },
      (tx) => tx.select().from(schema.salesEnquiryLine),
    )).toHaveLength(0);
    await expect(withTenantTransaction(
      db,
      { masterFn: setup.masterFn, companyFn: setup.companyFn },
      (tx) => tx.insert(schema.salesEnquiryLine).values({
        masterFn: setup.masterFn,
        companyFn: 'CROSS-TENANT',
        enquiryId: fixture.enquiryId,
        lineNo: 2,
        productId: fixture.itemId,
        description: 'Cross-tenant write must be rejected',
        qty: '1',
        estimatedUnitPrice: '1',
      }),
    )).rejects.toMatchObject({
      cause: expect.objectContaining({
        code: '42501',
        message: expect.stringMatching(/row-level security policy/i),
      }),
    });
    const action = actionDefinitionFor('crm/opportunities', 'convert');
    expect(action).not.toBeNull();
    const actionContext = {
      db,
      session: {
        userId: admin.userId,
        masterFn: setup.masterFn,
        activeCompanyFn: setup.companyFn,
        username: admin.username,
        email: admin.email,
        fullName: admin.fullName,
      },
      resource: 'crm/opportunities',
      resourceId: fixture.opportunityId,
      action: 'convert',
      payload: {
        docNo: 'PG-SO-1',
        orderDate: '2026-07-18',
        lines: [{
          productId: fixture.itemId,
          warehouseId: fixture.warehouseId,
          qty: 2,
          unitPrice: 10,
          taxCode: 'SR',
        }],
      },
      idempotencyKey: 'pg-action-proof',
      requestId: 'pg-action-proof',
    };
    const dispatched = await dispatchAction(actionContext, action!);
    const replayed = await dispatchAction(actionContext, action!);
    expect(dispatched.replayed).toBe(false);
    expect(replayed).toEqual({ ...dispatched, replayed: true });

    const trackingProof = await withTenantTransaction(db, {
      masterFn: setup.masterFn,
      companyFn: setup.companyFn,
    }, async (tx) => {
      const scope = {
        masterFn: setup.masterFn,
        companyFn: setup.companyFn,
      };
      const bin = await createWarehouseBinWithin(tx, scope, {
        warehouseId: fixture.warehouseId,
        code: 'LOT-A',
        name: 'Lot Storage A',
      });
      const lot = await createInventoryLotWithin(tx, scope, {
        productId: fixture.trackedItemId,
        lotNo: 'PG-LOT-001',
        qualityStatus: 'released',
      });
      await receiveStockWithin(tx, scope, {
        productId: fixture.trackedItemId,
        warehouseId: fixture.warehouseId,
        binId: bin.id,
        lotId: lot.id,
        qty: 8,
        refType: 'postgres_tracking_proof',
      });
      await issueStockWithin(tx, scope, {
        productId: fixture.trackedItemId,
        warehouseId: fixture.warehouseId,
        binId: bin.id,
        lotId: lot.id,
        qty: 3,
        refType: 'postgres_tracking_proof',
      });
      return {
        binId: bin.id,
        lotId: lot.id,
        aggregateQty: await getStockQty(tx, scope, fixture.trackedItemId, fixture.warehouseId),
        locationQty: await getStockLocationQty(
          tx,
          scope,
          fixture.trackedItemId,
          fixture.warehouseId,
          bin.id,
          `lot:${lot.id}`,
        ),
      };
    });
    expect(trackingProof).toMatchObject({ aggregateQty: 5, locationQty: 5 });
    expect(await db.select().from(schema.stockLocationBalance)).toHaveLength(0);
  }, 60_000);
});
