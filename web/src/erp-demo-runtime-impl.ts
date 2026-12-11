import {
  createReplenishmentOrdersWithin, listReplenishmentWithin, saveReorderRuleWithin,
} from '../../src/modules/inventory/replenishment';
import { submitDraftPurchaseOrderWithin } from '../../src/modules/purchasing/purchaseOrderApproval';
import { createWarehouseWithin, listDefaultWarehouseWithin } from '../../src/modules/inventory/warehouse';
import {
  reconcileDemoInventoryOpeningWithin, seedShowcaseTransfersWithin,
} from '../../src/demo/inventoryOpening';
import { seedDemoCashOpeningWithin } from '../../src/demo/cashOpening';
import { listStockValuationSummaryWithin, listStockValuationWithin, setInventoryCostingWithin } from '../../src/modules/inventory/valuation';
import { readDashboardFinanceExceptions } from '../../src/modules/finance/dashboardExceptions';
import { createDemoFeedbackCommands, type DemoFeedbackSession } from '../../src/modules/product/demoFeedback';
import { assertDemoSchemaAsset, ensureDemoMigrationIdentity, initializeDemoDatabase, preflightDemoBootstrap, upgradeDemoSchema } from '../../src/demo/migrationIdentity';
import { ensureDemoUniqueIndexes } from '../../src/demo/schemaIntegrity';
import { listOrganizationWithin, saveOrganizationWithin, assignEmployeeOrganizationWithin, OrganizationError, type OrganizationKind } from '../../src/modules/hr/organization';
import { resolveHrEmployeeAccessWithin, assertHrEmploymentEndAccessWithin, assertHrCompanyAccessWithin } from '../../src/auth/hrDataAccess';
import { accessDemoDocumentWithin } from '../../src/data/demoDocumentAccess';
import { readSetupModuleCatalogWithin } from '../../src/auth/moduleProvisioning';
import { createDemoReceiptAssistantCommands } from '../../src/data/demoReceiptAssistant';
import { createCompanyReceiptPackCommands, CompanyReceiptPackError } from '../../src/modules/expenses/companyReceiptPackCommands';
import { createAgentExecutionIntentCommands } from '../../src/modules/agent/agentExecutionIntentCommands';
import { PGlite, type Transaction } from '@electric-sql/pglite';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import * as schema from '../../src/data/schema';
import type { DB } from '../../src/data/db';
import type { Scope } from '../../src/data/repo';
import { seedDemo } from '../../src/data/seed';
import { hasPermission } from '../../src/auth/permissions';
import { receivableActions, receivableCreates } from '../../src/api/receivableCommands';
import { beginIdempotentRequest, completeIdempotentRequest } from '../../src/api/idempotency';
import { appendAudit, listEntityAudit } from '../../src/api/audit';
import { validateReceiptUpload } from '../../src/modules/documents/receiptValidation';
import {
  activeEmployeeSecret,
  createEmployeeAccount,
  offboardEmployeeAccount,
  readEmployeeAccount,
  resetEmployeeAccount,
  type CreateEmployeeAccountInput,
  type OffboardEmployeeInput,
  type ResetEmployeeAccountInput,
} from '../../src/modules/hr/employeeAccount';
import {
  listAvailableLeaveTypesWithin,
  listActorLeaveWithin,
  listTeamLeaveWithin,
  resolveActorEmployeeWithin,
  resolveCompanyEmployeeIdsWithin,
  resolveDirectReportEmployeeIdsWithin,
  resolveTeamEmployeeIdsWithin,
} from '../../src/modules/hr/actorScope';
import { listTeamCalendarWithin } from '../../src/modules/hr/teamCalendar';
import {
  cancelStaffAppointmentWithin,
  createStaffAppointmentWithin,
  listStaffAppointmentsWithin,
  updateStaffAppointmentWithin,
} from '../../src/modules/hr/appointment';
import { enqueueStaffAppointmentCalendarSyncWithin } from '../../src/modules/hr/calendarSync';
import { listStaffCalendarWithin } from '../../src/modules/hr/staffCalendar';
import { listCalendarHolidaysWithin } from '../../src/modules/hr/holidayCalendar';
import {
  createCalendarHolidayDraftWithin,
  decideCalendarHolidayWithin,
  submitCalendarHolidayWithin,
  updateCalendarHolidayDraftWithin,
} from '../../src/modules/hr/holidayManagement';
import {
  amendLeaveApplicationWithin,
  createLeaveDraftWithin,
  decideGovernedLeaveWithin,
  readGovernedLeaveWithin,
  requestApprovedLeaveCancellationWithin,
  submitLeaveApplicationWithin,
  voidOwnLeaveApplicationWithin,
  withdrawLeaveApplicationWithin,
  type LeaveApplicationActor,
  type LeaveRevisionInput,
} from '../../src/modules/hr/leaveApplication';
import {
  listMyLeaveApprovalsWithin,
  readMyLeaveApprovalWithin,
} from '../../src/modules/hr/leaveApproval';
import {
  confirmLeaveApprovalWorkflowWithin,
  createLeaveApprovalWorkflowDraftWithin,
  listLeaveApprovalWorkflowsWithin,
  retireLeaveApprovalWorkflowWithin,
  type LeaveApprovalWorkflowInput,
} from '../../src/modules/hr/leaveApprovalWorkflow';
import {
  listEmployeeExpenseClaimsWithin,
  readEmployeeExpenseClaimWithin,
} from '../../src/modules/expenses/presentation';
import {
  listMaskedPayoutProfilesWithin,
  readOwnMaskedPayoutProfileWithin,
  revealPayoutProfileWithin,
  upsertOwnPayoutProfileWithin,
  verifyPayoutProfileWithin,
  type EncryptedPayoutEnvelope,
  type PayoutDetailsInput,
} from '../../src/modules/expenses/payoutProfiles';
import {
  createReimbursementBatchWithin,
  listOpenReimbursementPayablesWithin,
  listReimbursementBatchesWithin,
  releaseReimbursementBatchWithin,
  replaceReimbursementBatchLinesWithin,
  type ReimbursementBatchInput,
} from '../../src/modules/expenses/reimbursementBatches';
import {
  renderCompanyReceiptPackPdf,
  type CompanyReceiptPackFacts,
} from '../../src/modules/expenses/companyReceiptPackPdf';
import {
  createCompanyReceiptWithin,
  listCompanyReceiptEvidenceWithin,
  readCompanyReceiptWithin,
  readCompanyReceiptConfirmationWithin,
  updateCompanyReceiptWithin,
  type CompanyReceiptReadVisibility,
  voidCompanyReceiptWithin,
} from '../../src/modules/expenses/companyReceipt';
import {
  normalizeCompanyReceiptPackFilters,
  selectCompanyReceiptPackSelectionWithin,
} from '../../src/modules/expenses/companyReceiptPackSelection';
import {
  executeCompanyReceiptPackPurge,
  initiateCompanyReceiptPackPurgeWithin,
  reviewCompanyReceiptPackPurgeWithin,
  setCompanyReceiptPackLegalHoldWithin,
} from '../../src/modules/expenses/companyReceiptPackGovernance';
import type { EvidencePdfDocument } from '../../src/modules/documents/evidencePdf';
import {
  accessReimbursementBankExportWithin,
  configureReimbursementBankTemplateWithin,
  generateReimbursementBankExportWithin,
  importReimbursementBankResultsWithin,
  listReimbursementPaymentEvidenceWithin,
  type BankExportInput,
  type BankResultImportInput,
  type BankTemplateInput,
  type ReimbursementPaymentCrypto,
} from '../../src/modules/expenses/reimbursementPayments';
import {
  createApprovalDelegationWithin,
  listApprovalDelegationCandidatesWithin,
  listApprovalDelegationsWithin,
  revokeApprovalDelegationWithin,
} from '../../src/modules/approval/workflow';
import {
  convertOpportunityToSalesOrderWithin,
  type ConvertOpportunityInput,
} from '../../src/modules/crm/convertOpportunityToSalesOrder';
import {
  createOpportunity,
  type CreateOpportunityInput,
} from '../../src/modules/crm/createOpportunity';
import {
  createContactWithin,
  type CreateContactInput,
} from '../../src/modules/crm/contact';
import {
  createCustomerWithin,
  updateCustomerWithin,
  type CreateCustomerInput,
  type UpdateCustomerInput,
} from '../../src/modules/crm/customer';
import {
  createCustomerActivityWithin,
  type CreateCustomerActivityInput,
} from '../../src/modules/crm/activity';
import { markOpportunityLostWithin } from '../../src/modules/crm/opportunityLifecycle';
import {
  createPurchaseOrder,
  createPurchaseOrderWithin,
  getPurchaseOrderTax,
  type CreatePurchaseOrderInput,
} from '../../src/modules/purchasing/createPurchaseOrder';
import {
  postSupplierInvoice,
  postSupplierInvoiceWithin,
  type PostSupplierInvoiceInput,
} from '../../src/modules/purchasing/postSupplierInvoice';
import { SupplierInvoiceMatchError } from '../../src/modules/purchasing/errors';
import { recordSupplierInvoiceMatchFailure } from '../../src/modules/purchasing/supplierInvoiceMatch';
import {
  receiveGoods,
  receiveGoodsWithin,
  type ReceiveGoodsInput,
} from '../../src/modules/purchasing/receiveGoods';
import {
  createPurchaseReturnWithin,
  rejectPurchaseReturnWithin,
  shipAndCreditPurchaseReturnWithin,
  type CreatePurchaseReturnInput,
  type ShipAndCreditPurchaseReturnInput,
} from '../../src/modules/purchasing/purchaseReturn';
import {
  createSupplierDebitNoteWithin,
  postSupplierDebitNoteWithin,
  type CreateSupplierDebitNoteInput,
} from '../../src/modules/purchasing/supplierDebitNote';
import {
  updateSupplierWithin,
  type UpdateSupplierInput,
} from '../../src/modules/purchasing/supplier';
import {
  allocateLandedCostWithin,
  createLandedCostWithin,
  type CreateLandedCostInput,
} from '../../src/modules/purchasing/landedCost';
import {
  activateSupplierPriceListWithin,
  createSupplierPriceListWithin,
  type CreateSupplierPriceListInput,
} from '../../src/modules/purchasing/supplierPricing';
import { listVendorPerformanceWithin } from '../../src/modules/purchasing/vendorPerformance';
import {
  listPurchasePriceVarianceWithin,
  listPurchasingAnalyticsWithin,
} from '../../src/modules/purchasing/analytics';
import {
  decidePurchaseOrderWithin,
  type DecidePurchaseOrderInput,
} from '../../src/modules/purchasing/purchaseOrderApproval';
import {
  confirmDraftSalesOrderWithin,
  confirmSalesOrder,
  type ConfirmDraftOrderInput,
  type ConfirmOrderInput,
} from '../../src/modules/sales/confirmOrder';
import {
  createSalesOrderWithin,
  type CreateSalesOrderInput,
} from '../../src/modules/sales/createSalesOrder';
import {
  decideSalesOrderWithin,
  type DecideSalesOrderInput,
} from '../../src/modules/sales/salesOrderApproval';
import { listSalesAnalyticsWithin } from '../../src/modules/sales/analytics';
import { listReportingAnalyticsWithin } from '../../src/modules/reporting/analytics';
import { listIntegrationEventsWithin } from '../../src/modules/integration/eventLog';
import {
  createCustomerImportJobWithin,
  listCustomerImportJobsWithin,
  runCustomerImportJobWithin,
  type CreateCustomerImportJobInput,
} from '../../src/modules/integration/customerImport';
import {
  completeDemoSetupWithin,
  getDemoPomeloCompanyIdWithin,
  type CompleteDemoSetupInput,
} from '../../src/modules/setup/completeDemoSetup';
import { COMMERCIAL_MODULE_CATALOG } from '../../src/auth/moduleCatalog';
import {
  createInventoryAdjustmentWithin,
  createInventoryCountWithin,
  saveInventoryCountWithin,
  postInventoryAdjustmentWithin,
  approveInventoryCountWithin,
  reopenInventoryCountWithin,
  setStockCountApprovalThresholdWithin,
  type CreateInventoryAdjustmentInput,
} from '../../src/modules/inventory/adjustment';
import {
  completeStockTransferWithin,
  createStockTransferWithin,
  type CreateStockTransferInput,
} from '../../src/modules/inventory/transfer';
import {
  createInventoryLotWithin,
  createWarehouseBinWithin,
  registerInventorySerialWithin,
  type CreateInventoryLotInput,
  type CreateWarehouseBinInput,
  type RegisterInventorySerialInput,
} from '../../src/modules/inventory/tracking';
import {
  createProductWithin,
  updateProductWithin,
  type CreateProductInput,
  type UpdateProductInput,
} from '../../src/modules/inventory/product';
import {
  completeWarehousePickWithin,
  createWarehousePickWithin,
  recordWarehousePickWithin,
  type CreateWarehousePickInput,
  type RecordPickInput,
} from '../../src/modules/warehouse/picking';
import {
  completeWorkOrderWithin,
  createWorkOrderWithin,
  issueWorkOrderMaterialsWithin,
  releaseWorkOrderWithin,
  reportWorkOrderOperationWithin,
  type ReportWorkOrderOperationInput,
  type CreateWorkOrderInput,
} from '../../src/modules/manufacturing/workOrder';
import { runMrpWithin, type RunMrpInput } from '../../src/modules/manufacturing/mrp';
import {
  completeInspectionWithin,
  createInspectionWithin,
  createNcrWithin,
  disposeNcrWithin,
  type CompleteInspectionInput,
  type CreateInspectionInput,
  type CreateNcrInput,
} from '../../src/modules/quality/inspection';
import {
  convertEnquiryToQuotationWithin,
  convertQuotationToOrderWithin,
  createSalesEnquiryWithin,
  createSalesQuotationWithin,
  getSalesEnquiryAggregateWithin,
  replaceSalesEnquiryLinesWithin,
  reviseSalesQuotationWithin,
  saveSalesEnquiryDraftWithin,
  transitionQuotationWithin,
  type ConvertEnquiryInput,
  type CreateSalesEnquiryInput,
  type CreateSalesQuotationInput,
  type ReplaceSalesEnquiryLinesInput,
  type SaveSalesEnquiryDraftInput,
} from '../../src/modules/sales/quotation';
import {
  createSalesReturnWithin,
  receiveAndCreditSalesReturnWithin,
  rejectSalesReturnWithin,
  type CreateSalesReturnInput,
  type CreditSalesReturnInput,
} from '../../src/modules/sales/return';
import {
  createSalesDebitNoteWithin,
  postSalesDebitNoteWithin,
  type CreateSalesDebitNoteInput,
} from '../../src/modules/sales/debitNote';
import {
  activateDiscountRuleWithin,
  activatePriceListWithin,
  createDiscountRuleWithin,
  createPriceListWithin,
  type CreateDiscountRuleInput,
  type CreatePriceListInput,
} from '../../src/modules/sales/pricing';
import {
  createCreditProfileWithin,
  placeCreditHoldWithin,
  releaseCreditHoldWithin,
  type CreateCreditProfileInput,
} from '../../src/modules/sales/creditControl';
import {
  activateCommissionPlanWithin,
  approveCommissionRunWithin,
  createCommissionPlanWithin,
  createCommissionRunWithin,
  listSalespeopleWithin,
  type CreateCommissionPlanInput,
  type CreateCommissionRunInput,
} from '../../src/modules/sales/commission';
import {
  createAssetWithin,
  type CreateAssetInput,
} from '../../src/modules/assets/createAsset';
import {
  createDepreciationRunWithin,
  postDepreciationRunWithin,
  type CreateDepreciationRunInput,
} from '../../src/modules/assets/depreciationRun';
import {
  createEmployeeWithin,
  endEmployeeEmploymentWithin,
  updateEmployeeWithin,
  type CreateEmployeeInput,
  type EndEmployeeEmploymentInput,
  type UpdateEmployeeInput,
} from '../../src/modules/hr/employee';
import { projectEmployeeAnnualLeaveWithin } from '../../src/modules/hr/leaveBalance';
import {
  createLeaveRequestWithin,
  decideLeaveRequestWithin,
  type CreateLeaveRequestInput,
} from '../../src/modules/hr/leaveRequest';
import {
  createPayrollRunWithin,
  postPayrollRunWithin,
  type CreatePayrollRunInput,
} from '../../src/modules/payroll/payrollRun';
import {
  approveLeaveEncashmentWithin,
  type ApproveLeaveEncashmentInput,
} from '../../src/modules/payroll/payrollLeave';
import {
  createProjectWithin,
  type CreateProjectInput,
} from '../../src/modules/project/project';
import {
  createProgressClaimWithin,
  postProgressClaimWithin,
  type CreateProgressClaimInput,
} from '../../src/modules/project/progressClaim';
import {
  createProjectTimeEntryWithin,
  voidProjectTimeEntryWithin,
  type CreateProjectTimeEntryInput,
} from '../../src/modules/project/timeEntry';
import {
  createServiceContractWithin,
  type CreateServiceContractInput,
} from '../../src/modules/service/serviceContract';
import {
  assignServiceTicketWithin,
  createServiceTicketWithin,
  resolveServiceTicketWithin,
  type CreateServiceTicketInput,
} from '../../src/modules/service/serviceTicket';
import {
  createPurchaseRequisitionWithin,
  decidePurchaseRequisitionWithin,
  type CreatePurchaseRequisitionInput,
  type DecidePurchaseRequisitionInput,
} from '../../src/modules/purchasing/purchaseRequisition';
import {
  convertSupplierQuotationToPurchaseOrderWithin,
  createPurchaseRfqWithin,
  createSupplierQuotationWithin,
  transitionPurchaseRfqWithin,
  type CreatePurchaseRfqInput,
  type CreateSupplierQuotationInput,
} from '../../src/modules/purchasing/rfq';
import {
  createBankReceiptWithin,
  type CreateBankReceiptInput,
} from '../../src/modules/finance/bankReceipt';
import {
  createPaymentVoucherWithin,
  type CreatePaymentVoucherInput,
} from '../../src/modules/finance/paymentVoucher';
import {
  createManualJournalWithin,
  postManualJournalWithin,
  reverseManualJournalWithin,
  type CreateManualJournalInput,
  type ReverseManualJournalInput,
} from '../../src/modules/finance/manualJournal';
import {
  createBankStatementWithin,
  matchBankStatementLineWithin,
  reconcileBankStatementWithin,
  unmatchBankStatementLineWithin,
  type CreateBankStatementInput,
  type MatchBankStatementLineInput,
} from '../../src/modules/finance/bankReconciliation';
import {
  listAuditLog,
  listCompanyUsers,
  listRolePermissions,
  listRoleScopes,
  listRoles,
} from '../../src/api/admin';
import {
  createInvitationRecordWithin,
  cloneRoleTemplateWithin,
  createRoleWithin,
  listRoleTemplates,
  setRolePermissionWithin,
  setRoleResourceScopeWithin,
  setUserActiveWithin,
  setUserRolesWithin,
} from '../../src/auth/adminLifecycle';
import {
  activateStaffOnboardingWithin,
  type StaffOnboardingCredential,
  createStaffOnboardingDraftWithin,
  type StaffOnboardingDraftInput,
} from '../../src/modules/hr/staffOnboarding';
import type { SessionData } from '../../src/auth/session';
import { listHomeWidgetAccess, readHomeWidgetForSession } from '../../src/auth/homeDashboard';
import ExcelJS from 'exceljs';
import {
  buildProfitLossReport,
  getProfitLossOptions,
  type ProfitLossRequest,
} from '../../src/modules/finance/profitLoss';
import {
  buildArAgingReport,
  buildCustomerStatement,
  getArAgingOptions,
  type ArAgingRequest,
} from '../../src/modules/finance/arAging';
import {
  approveBudgetWithin,
  createBudgetVersionWithin,
  importBudgetLinesWithin,
  listBudgetLinesWithin,
  listBudgetVersionsWithin,
  type BudgetImportRow,
} from '../../src/modules/finance/budget';
import { listPersonalActivityWithin } from '../../src/modules/account/activity';
import {
  dismissNotificationWithin,
  listNotificationsWithin,
  markNotificationReadWithin,
} from '../../src/modules/account/notification';
import {
  checkConnectorHealthWithin,
  listConnectorsWithin,
  setConnectorEnabledWithin,
} from '../../src/modules/integration/connector';
import {
  configureDocumentProcessingPolicyWithin,
  getDocumentProcessingPolicyWithin,
  type DocumentProcessingPolicyInput,
} from '../../src/modules/documents/processingPolicy';
import {
  getMasterControlWithin,
  getSystemSettingsWithin,
  setAccountingPeriodStatusWithin,
  updateCompanyPolicyWithin,
  updateDocumentSequenceWithin,
  type UpdateCompanyPolicyInput,
  type UpdateSequenceInput,
} from '../../src/modules/admin/controlPlane';
import {
  updateCompanyProfileWithin,
  type UpdateCompanyProfileInput,
} from '../../src/modules/admin/companyProfile';

type DemoOrm = PgliteDatabase<typeof schema>;

function createOrm(client: PGlite | Transaction): DemoOrm {
  return drizzle(client as PGlite, { schema });
}

function asDomainDb(db: DemoOrm): DB {
  return db as unknown as DB;
}

/* Synthetic session for the 3 lifecycle.ts admin functions, which take a real
   SessionData (masterFn/activeCompanyFn/userId) rather than a bare Scope. email/
   fullName are never read by these three functions -- confirmed by reading their
   bodies -- so empty placeholders are safe here. */
function demoSession(scope: Scope, actorUserId: number): SessionData {
  return {
    userId: actorUserId,
    masterFn: scope.masterFn,
    activeCompanyFn: scope.companyFn,
    username: 'demo',
    email: '',
    fullName: null,
    accountState: 'active',
    passwordChangeRequired: false,
  };
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/* Demo-only invitation creation. The real src/auth/lifecycle.ts createInvitation()
   hard-depends on node:crypto (AES-256-GCM token encryption + an email outbox event)
   which cannot run in a browser bundle. The browser demo has no email worker to
   deliver an invitation link anyway, so this computes the token via the Web Crypto
   API (available natively in the browser) and delegates the actual validation and
   userInvitation insert to createInvitationRecordWithin -- identical logic to
   createInvitation(), just fed a pre-computed hash instead of calling
   encryptToken()/newOpaqueToken() and skipping the outbox event entirely (nothing
   would ever consume it in-browser). */
async function createDemoInvitation(
  db: DemoOrm,
  scope: Scope,
  actorUserId: number,
  input: { email: string; roleId: number },
) {
  const randomBytes = crypto.getRandomValues(new Uint8Array(32));
  const token = Array.from(randomBytes).map((b) => b.toString(16).padStart(2, '0')).join('');
  const tokenHash = await sha256Hex(token);
  const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
  return createInvitationRecordWithin(
    asDomainDb(db),
    demoSession(scope, actorUserId),
    { email: input.email, roleId: input.roleId, tokenHash, expiresAt },
    'demo',
  );
}

const receiptPackCommands = createCompanyReceiptPackCommands(sha256Hex);
const receiptIntentCommands = createAgentExecutionIntentCommands({
  ...receiptPackCommands,
  sha256: sha256Hex,
  appendAudit,
  isPackError: (error) => error instanceof CompanyReceiptPackError,
});

const demoFeedback = createDemoFeedbackCommands();

export const erpDemoRuntime = Object.freeze({
  readDashboardFinanceExceptions(db: DemoOrm, scope: Scope, asOf: Date, timeZone: string) {
    return readDashboardFinanceExceptions(asDomainDb(db), scope, asOf, timeZone);
  },
  feedback: {
    submit(db: DemoOrm, scope: Scope, session: DemoFeedbackSession, input: unknown, key: string) {
      return demoFeedback.submit(asDomainDb(db), scope, session, input, key);
    },
    list(db: DemoOrm, scope: Scope, session: DemoFeedbackSession, before?: number) {
      return demoFeedback.list(asDomainDb(db), scope, session, before);
    },
  },
  openDatabase(dataDir: string) {
    const client = new PGlite(dataDir);
    return { client, orm: createOrm(client) };
  },
  createOrm,
  sha256Hex,
  ensureDemoUniqueIndexes,
  ensureDemoMigrationIdentity,
  assertDemoSchemaAsset,
  preflightDemoBootstrap,
  upgradeDemoSchema,
  initializeDemoDatabase,
  setupModuleCatalog: Object.freeze(COMMERCIAL_MODULE_CATALOG.map((definition) => Object.freeze({
    ...definition,
    dependencies: Object.freeze([...definition.dependencies]),
  }))),
  commands: Object.freeze({
    listHomeWidgetAccess(db: DemoOrm, scope: Scope, actorUserId: number) {
      return listHomeWidgetAccess(asDomainDb(db), demoSession(scope, actorUserId));
    },
    readHomeWidget(db: DemoOrm, scope: Scope, actorUserId: number, widget: string, month: string, months: number) {
      return readHomeWidgetForSession(asDomainDb(db), demoSession(scope, actorUserId), widget, month, months);
    },
    readSetupModuleCatalogWithin(db: DemoOrm, masterFn: string) {
      return readSetupModuleCatalogWithin(asDomainDb(db), masterFn);
    },
    accessDemoDocument: accessDemoDocumentWithin,
    companyReceiptPackCommands: receiptPackCommands,
    agentExecutionIntentCommands: receiptIntentCommands,
    receiptAssistantCommands: createDemoReceiptAssistantCommands(receiptIntentCommands),
    validateReceiptUpload,
    renderCompanyReceiptPackPdf(
      pack: CompanyReceiptPackFacts,
      documents: EvidencePdfDocument[],
    ) {
      return renderCompanyReceiptPackPdf(pack, documents);
    },
    createCompanyReceiptWithin(
      db: DemoOrm, scope: Scope, actorUserId: number, input: Parameters<typeof createCompanyReceiptWithin>[3],
    ) {
      return createCompanyReceiptWithin(asDomainDb(db), scope, actorUserId, input);
    },
    readCompanyReceiptWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      receiptId: number,
      visibility: CompanyReceiptReadVisibility,
    ) {
      return readCompanyReceiptWithin(
        asDomainDb(db), scope, actorUserId, receiptId, visibility,
      );
    },
    selectCompanyReceiptPackWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      visibility: CompanyReceiptReadVisibility,
      input: { search?: unknown; dateFrom?: unknown; dateTo?: unknown },
    ) {
      return selectCompanyReceiptPackSelectionWithin(
        asDomainDb(db),
        scope,
        actorUserId,
        visibility,
        normalizeCompanyReceiptPackFilters(input),
        sha256Hex,
      );
    },
    listCompanyReceiptEvidenceWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      options: Parameters<typeof listCompanyReceiptEvidenceWithin>[3] = {},
    ) {
      return listCompanyReceiptEvidenceWithin(asDomainDb(db), scope, actorUserId, options);
    },
    readCompanyReceiptConfirmationWithin(
      db: DemoOrm, scope: Scope, actorUserId: number, documentVersionId: number,
    ) {
      return readCompanyReceiptConfirmationWithin(asDomainDb(db), scope, actorUserId, documentVersionId);
    },
    updateCompanyReceiptWithin(
      db: DemoOrm, scope: Scope, actorUserId: number, receiptId: number, expectedVersion: unknown,
      input: Parameters<typeof updateCompanyReceiptWithin>[5],
    ) {
      return updateCompanyReceiptWithin(asDomainDb(db), scope, actorUserId, receiptId, expectedVersion, input);
    },
    voidCompanyReceiptWithin(
      db: DemoOrm, scope: Scope, actorUserId: number, receiptId: number, expectedVersion: unknown, reason: unknown,
    ) {
      return voidCompanyReceiptWithin(asDomainDb(db), scope, actorUserId, receiptId, expectedVersion, reason);
    },
    setCompanyReceiptPackLegalHoldWithin(
      db: DemoOrm, scope: Scope, actorUserId: number, packId: number, expectedVersion: number,
      legalHold: boolean, reason: unknown,
    ) {
      return setCompanyReceiptPackLegalHoldWithin(
        asDomainDb(db), scope, actorUserId, packId, expectedVersion, legalHold, reason,
      );
    },
    initiateCompanyReceiptPackPurgeWithin(
      db: DemoOrm, scope: Scope, actorUserId: number, packId: number, reason: unknown, now?: Date,
    ) {
      return initiateCompanyReceiptPackPurgeWithin(
        asDomainDb(db), scope, actorUserId, packId, reason, now,
      );
    },
    reviewCompanyReceiptPackPurgeWithin(
      db: DemoOrm, scope: Scope, reviewerUserId: number, requestId: number, expectedVersion: number,
      decision: 'approve' | 'reject', reason: unknown, now?: Date,
    ) {
      return reviewCompanyReceiptPackPurgeWithin(
        asDomainDb(db), scope, reviewerUserId, requestId, expectedVersion, decision, reason, now,
      );
    },
    executeCompanyReceiptPackPurge(
      db: DemoOrm, scope: Scope, actorUserId: number, packId: number, requestId: number,
      expectedVersion: number, now?: Date,
    ) {
      return executeCompanyReceiptPackPurge(
        asDomainDb(db), scope, actorUserId, packId, requestId, expectedVersion, now,
      );
    },
    async writeReceivableWithin(
      db: DemoOrm, scope: Scope, actorUserId: number, resource: string,
      id: number | null, action: string, payload: Record<string, unknown>, key: string,
    ) {
      const tx = asDomainDb(db);
      const create = Object.hasOwn(receivableCreates, resource)
        ? receivableCreates[resource as keyof typeof receivableCreates] : null;
      const definition = receivableActions[`${resource}/${action}`];
      const permission = id == null ? create?.permission : definition?.permission;
      if (!permission || !await hasPermission(tx, demoSession(scope, actorUserId), permission)) {
        throw new Error('Permission denied.');
      }
      if (!key || key.length > 200 || 'masterFn' in payload || 'companyFn' in payload) {
        throw new Error('Invalid request or idempotency key.');
      }
      const operation = id == null ? `${resource}:create` : `${resource}:${id}:${action}`;
      const claim = await beginIdempotentRequest(tx, { ...scope, actorUserId }, key, operation, payload);
      if (claim.kind === 'replay') return claim.body;
      if (claim.kind === 'conflict') throw new Error('This idempotency key has already been used.');
      const data = id == null ? await create!.execute(tx, scope, payload)
        : await definition.execute(tx, scope, id, payload);
      const body = { data, meta: {} };
      await appendAudit(tx, {
        ...scope, actorUserId, requestId: key, entity: resource, action,
        entityId: id ?? (data as { id: number }).id, after: data,
      });
      await completeIdempotentRequest(tx, claim.recordId, id == null ? 201 : 200, body);
      return body;
    },
    hasPermissionWithin(
      db: DemoOrm,
      scope: Scope,
      userId: number,
      permissionKey: string,
    ) {
      return hasPermission(
        asDomainDb(db),
        demoSession(scope, userId),
        permissionKey,
      );
    },
    resolveActorEmployeeWithin(db: DemoOrm, scope: Scope, userId: number) {
      return resolveActorEmployeeWithin(asDomainDb(db), scope, userId);
    },
    listActorLeaveWithin(db: DemoOrm, scope: Scope, employeeId: number) {
      return listActorLeaveWithin(asDomainDb(db), scope, employeeId);
    },
    listAvailableLeaveTypesWithin(db: DemoOrm, scope: Scope) {
      return listAvailableLeaveTypesWithin(asDomainDb(db), scope);
    },
    listEmployeeExpenseClaimsWithin(
      db: DemoOrm,
      scope: Scope,
      ownerUserId: number,
    ) {
      return listEmployeeExpenseClaimsWithin(asDomainDb(db), scope, ownerUserId);
    },
    readEmployeeExpenseClaimWithin(
      db: DemoOrm,
      scope: Scope,
      ownerUserId: number,
      claimId: number,
    ) {
      return readEmployeeExpenseClaimWithin(
        asDomainDb(db), scope, ownerUserId, claimId,
      );
    },
    readOwnMaskedPayoutProfileWithin(
      db: DemoOrm,
      scope: Scope,
      ownerUserId: number,
    ) {
      return readOwnMaskedPayoutProfileWithin(asDomainDb(db), scope, ownerUserId);
    },
    listMaskedPayoutProfilesWithin(db: DemoOrm, scope: Scope) {
      return listMaskedPayoutProfilesWithin(asDomainDb(db), scope);
    },
    upsertOwnPayoutProfileWithin(
      db: DemoOrm,
      scope: Scope,
      ownerUserId: number,
      expectedVersion: number | null,
      input: PayoutDetailsInput,
      encrypt: (plaintext: string) => EncryptedPayoutEnvelope | Promise<EncryptedPayoutEnvelope>,
    ) {
      return upsertOwnPayoutProfileWithin(
        asDomainDb(db), scope, ownerUserId, expectedVersion, input, encrypt,
      );
    },
    verifyPayoutProfileWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      employeeId: number,
      expectedVersion: number,
      reason: string,
    ) {
      return verifyPayoutProfileWithin(
        asDomainDb(db), scope, actorUserId, employeeId, expectedVersion, reason,
      );
    },
    revealPayoutProfileWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      employeeId: number,
      purpose: string,
      decrypt: (envelope: EncryptedPayoutEnvelope) => string | Promise<string>,
    ) {
      return revealPayoutProfileWithin(
        asDomainDb(db), scope, actorUserId, employeeId, purpose, decrypt,
      );
    },
    listOpenReimbursementPayablesWithin(
      db: DemoOrm,
      scope: Scope,
      currency: string,
    ) {
      return listOpenReimbursementPayablesWithin(asDomainDb(db), scope, currency);
    },
    listReimbursementBatchesWithin(db: DemoOrm, scope: Scope) {
      return listReimbursementBatchesWithin(asDomainDb(db), scope);
    },
    createReimbursementBatchWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      input: ReimbursementBatchInput,
    ) {
      return createReimbursementBatchWithin(
        asDomainDb(db), scope, actorUserId, input,
      );
    },
    replaceReimbursementBatchLinesWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      batchId: number,
      expectedVersion: number,
      postingIds: number[],
    ) {
      return replaceReimbursementBatchLinesWithin(
        asDomainDb(db), scope, actorUserId, batchId, expectedVersion, postingIds,
      );
    },
    releaseReimbursementBatchWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      batchId: number,
      expectedVersion: number,
      reason: string,
    ) {
      return releaseReimbursementBatchWithin(
        asDomainDb(db),
        scope,
        actorUserId,
        batchId,
        expectedVersion,
        reason,
        (value) => sha256Hex(JSON.stringify(value)),
        new Date(),
      );
    },
    listReimbursementPaymentEvidenceWithin(db: DemoOrm, scope: Scope) {
      return listReimbursementPaymentEvidenceWithin(asDomainDb(db), scope);
    },
    configureReimbursementBankTemplateWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      input: BankTemplateInput,
    ) {
      return configureReimbursementBankTemplateWithin(
        asDomainDb(db), scope, actorUserId, input,
      );
    },
    generateReimbursementBankExportWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      input: BankExportInput,
      crypto: ReimbursementPaymentCrypto,
    ) {
      return generateReimbursementBankExportWithin(
        asDomainDb(db), scope, actorUserId, input, crypto,
      );
    },
    accessReimbursementBankExportWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      exportId: number,
      accessKey: string,
      purpose: string,
      crypto: ReimbursementPaymentCrypto,
    ) {
      return accessReimbursementBankExportWithin(
        asDomainDb(db), scope, actorUserId, exportId, accessKey, purpose, crypto,
      );
    },
    importReimbursementBankResultsWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      input: BankResultImportInput,
    ) {
      return importReimbursementBankResultsWithin(
        asDomainDb(db), scope, actorUserId, input, sha256Hex,
      );
    },
    readGovernedLeaveWithin(
      db: DemoOrm,
      scope: Scope,
      actor: LeaveApplicationActor,
      requestId: number,
    ) {
      return readGovernedLeaveWithin(asDomainDb(db), scope, actor, requestId);
    },
    createLeaveDraftWithin(
      db: DemoOrm,
      scope: Scope,
      actor: LeaveApplicationActor,
      employeeId: number,
      input: LeaveRevisionInput,
    ) {
      return createLeaveDraftWithin(asDomainDb(db), scope, actor, employeeId, input);
    },
    amendLeaveApplicationWithin(
      db: DemoOrm,
      scope: Scope,
      actor: LeaveApplicationActor,
      requestId: number,
      expectedVersion: number,
      input: LeaveRevisionInput,
    ) {
      return amendLeaveApplicationWithin(
        asDomainDb(db), scope, actor, requestId, expectedVersion, input,
      );
    },
    submitLeaveApplicationWithin(
      db: DemoOrm,
      scope: Scope,
      actor: LeaveApplicationActor,
      requestId: number,
      expectedVersion: number,
    ) {
      return submitLeaveApplicationWithin(
        asDomainDb(db), scope, actor, requestId, expectedVersion,
      );
    },
    withdrawLeaveApplicationWithin(
      db: DemoOrm,
      scope: Scope,
      actor: LeaveApplicationActor,
      requestId: number,
      expectedVersion: number,
      reason: string,
    ) {
      return withdrawLeaveApplicationWithin(
        asDomainDb(db), scope, actor, requestId, expectedVersion, reason,
      );
    },
    voidOwnLeaveApplicationWithin(
      db: DemoOrm,
      scope: Scope,
      actor: LeaveApplicationActor,
      requestId: number,
      expectedVersion: number,
      reason: string,
    ) {
      return voidOwnLeaveApplicationWithin(
        asDomainDb(db), scope, actor, requestId, expectedVersion, reason,
      );
    },
    requestApprovedLeaveCancellationWithin(
      db: DemoOrm,
      scope: Scope,
      actor: LeaveApplicationActor,
      requestId: number,
      expectedVersion: number,
      reason: string,
    ) {
      return requestApprovedLeaveCancellationWithin(
        asDomainDb(db), scope, actor, requestId, expectedVersion, reason,
      );
    },
    listMyLeaveApprovalsWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      now?: Date,
    ) {
      return listMyLeaveApprovalsWithin(
        asDomainDb(db),
        scope,
        actorUserId,
        now,
      );
    },
    readMyLeaveApprovalWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      requestId: number,
    ) {
      return readMyLeaveApprovalWithin(asDomainDb(db), scope, actorUserId, requestId);
    },
    listLeaveApprovalWorkflowsWithin(db: DemoOrm, scope: Scope) {
      return listLeaveApprovalWorkflowsWithin(asDomainDb(db), scope);
    },
    createLeaveApprovalWorkflowDraftWithin(
      db: DemoOrm,
      scope: Scope,
      input: LeaveApprovalWorkflowInput,
    ) {
      return createLeaveApprovalWorkflowDraftWithin(asDomainDb(db), scope, input);
    },
    confirmLeaveApprovalWorkflowWithin(
      db: DemoOrm,
      scope: Scope,
      versionId: number,
      actorUserId: number,
    ) {
      return confirmLeaveApprovalWorkflowWithin(asDomainDb(db), scope, versionId, actorUserId);
    },
    retireLeaveApprovalWorkflowWithin(db: DemoOrm, scope: Scope, versionId: number) {
      return retireLeaveApprovalWorkflowWithin(asDomainDb(db), scope, versionId);
    },
    decideGovernedLeaveWithin(
      db: DemoOrm,
      scope: Scope,
      actor: LeaveApplicationActor,
      requestId: number,
      expectedVersion: number,
      decision: 'approved' | 'rejected',
      reason?: string | null,
    ) {
      return decideGovernedLeaveWithin(
        asDomainDb(db), scope, actor, requestId, expectedVersion, decision, reason,
      );
    },
    listApprovalDelegationsWithin(
      db: DemoOrm,
      scope: Scope,
      authorityEmployeeId: number,
    ) {
      return listApprovalDelegationsWithin(asDomainDb(db), scope, authorityEmployeeId);
    },
    listApprovalDelegationCandidatesWithin(
      db: DemoOrm,
      scope: Scope,
      authorityEmployeeId: number,
    ) {
      return listApprovalDelegationCandidatesWithin(
        asDomainDb(db), scope, authorityEmployeeId,
      );
    },
    createApprovalDelegationWithin(
      db: DemoOrm,
      scope: Scope,
      input: Parameters<typeof createApprovalDelegationWithin>[2],
    ) {
      return createApprovalDelegationWithin(asDomainDb(db), scope, input);
    },
    revokeApprovalDelegationWithin(
      db: DemoOrm,
      scope: Scope,
      input: Parameters<typeof revokeApprovalDelegationWithin>[2],
    ) {
      return revokeApprovalDelegationWithin(asDomainDb(db), scope, input);
    },
    resolveTeamEmployeeIdsWithin(db: DemoOrm, scope: Scope, employeeId: number) {
      return resolveTeamEmployeeIdsWithin(asDomainDb(db), scope, employeeId);
    },
    resolveDirectReportEmployeeIdsWithin(db: DemoOrm, scope: Scope, employeeId: number) {
      return resolveDirectReportEmployeeIdsWithin(asDomainDb(db), scope, employeeId);
    },
    resolveCompanyEmployeeIdsWithin(db: DemoOrm, scope: Scope) {
      return resolveCompanyEmployeeIdsWithin(asDomainDb(db), scope);
    },
    listTeamLeaveWithin(db: DemoOrm, scope: Scope, employeeIds: number[]) {
      return listTeamLeaveWithin(asDomainDb(db), scope, employeeIds);
    },
    listTeamCalendarWithin(
      db: DemoOrm,
      scope: Scope,
      employeeIds: number[],
      query: Parameters<typeof listTeamCalendarWithin>[3],
    ) {
      return listTeamCalendarWithin(asDomainDb(db), scope, employeeIds, query);
    },
    listStaffCalendarWithin(
      db: DemoOrm,
      scope: Scope,
      employeeIds: number[],
      query: Parameters<typeof listStaffCalendarWithin>[3],
    ) {
      return listStaffCalendarWithin(asDomainDb(db), scope, employeeIds, query);
    },
    listStaffAppointmentsWithin(
      db: DemoOrm,
      scope: Scope,
      employeeIds: number[],
      query: Parameters<typeof listStaffAppointmentsWithin>[3],
    ) {
      return listStaffAppointmentsWithin(asDomainDb(db), scope, employeeIds, query);
    },
    createStaffAppointmentWithin(
      db: DemoOrm,
      scope: Scope,
      input: Parameters<typeof createStaffAppointmentWithin>[2],
      actorUserId: number,
    ) {
      return createStaffAppointmentWithin(asDomainDb(db), scope, input, actorUserId);
    },
    enqueueStaffAppointmentCalendarSyncWithin(
      db: DemoOrm,
      scope: Scope,
      input: Parameters<typeof enqueueStaffAppointmentCalendarSyncWithin>[2],
      now?: Date,
    ) {
      return enqueueStaffAppointmentCalendarSyncWithin(asDomainDb(db), scope, input, now);
    },
    updateStaffAppointmentWithin(
      db: DemoOrm,
      scope: Scope,
      appointmentId: number,
      expectedVersion: number,
      input: Parameters<typeof updateStaffAppointmentWithin>[4],
      actorUserId: number,
    ) {
      return updateStaffAppointmentWithin(
        asDomainDb(db), scope, appointmentId, expectedVersion, input, actorUserId,
      );
    },
    cancelStaffAppointmentWithin(
      db: DemoOrm,
      scope: Scope,
      appointmentId: number,
      expectedVersion: number,
      actorUserId: number,
    ) {
      return cancelStaffAppointmentWithin(
        asDomainDb(db), scope, appointmentId, expectedVersion, actorUserId,
      );
    },
    listCalendarHolidaysWithin(
      db: DemoOrm,
      scope: Scope,
      query: Parameters<typeof listCalendarHolidaysWithin>[2],
    ) {
      return listCalendarHolidaysWithin(asDomainDb(db), scope, query);
    },
    createCalendarHolidayDraftWithin(
      db: DemoOrm,
      scope: Scope,
      input: Parameters<typeof createCalendarHolidayDraftWithin>[2],
    ) {
      return createCalendarHolidayDraftWithin(asDomainDb(db), scope, input);
    },
    updateCalendarHolidayDraftWithin(
      db: DemoOrm,
      scope: Scope,
      holidayId: number,
      expectedVersion: number,
      input: Parameters<typeof updateCalendarHolidayDraftWithin>[4],
    ) {
      return updateCalendarHolidayDraftWithin(
        asDomainDb(db), scope, holidayId, expectedVersion, input,
      );
    },
    submitCalendarHolidayWithin(
      db: DemoOrm,
      scope: Scope,
      holidayId: number,
      expectedVersion: number,
      actorUserId: number,
    ) {
      return submitCalendarHolidayWithin(
        asDomainDb(db), scope, holidayId, expectedVersion, actorUserId,
      );
    },
    decideCalendarHolidayWithin(
      db: DemoOrm,
      scope: Scope,
      holidayId: number,
      expectedVersion: number,
      decision: 'approve' | 'reject',
      actorUserId: number,
      reason?: string,
    ) {
      return decideCalendarHolidayWithin(
        asDomainDb(db), scope, holidayId, expectedVersion, decision, actorUserId, reason,
      );
    },
    readEmployeeAccount(db: DemoOrm, scope: Scope, employeeId: number) {
      return readEmployeeAccount(asDomainDb(db), scope, employeeId);
    },
    activeEmployeeSecret(db: DemoOrm, scope: Scope, employeeId: number) {
      return activeEmployeeSecret(asDomainDb(db), scope, employeeId);
    },
    createEmployeeAccount(db: DemoOrm, scope: Scope, input: CreateEmployeeAccountInput) {
      return createEmployeeAccount(asDomainDb(db), scope, input);
    },
    resetEmployeeAccount(db: DemoOrm, scope: Scope, input: ResetEmployeeAccountInput) {
      return resetEmployeeAccount(asDomainDb(db), scope, input);
    },
    async offboardEmployeeAccount(db: DemoOrm, scope: Scope, input: OffboardEmployeeInput) {
      await assertHrCompanyAccessWithin(asDomainDb(db), demoSession(scope, input.actorUserId));
      return offboardEmployeeAccount(asDomainDb(db), scope, input);
    },
    getArAgingOptions(
      db: DemoOrm,
      input: Pick<ArAgingRequest, 'masterFn' | 'activeCompanyFn' | 'actorUserId'>,
    ) {
      return getArAgingOptions(asDomainDb(db), input);
    },
    buildCustomerStatement(db: DemoOrm, input: Parameters<typeof buildCustomerStatement>[1]) {
      return buildCustomerStatement(asDomainDb(db), input);
    },
    buildArAgingReport(db: DemoOrm, input: ArAgingRequest) {
      return buildArAgingReport(asDomainDb(db), input);
    },
    getProfitLossOptions(
      db: DemoOrm,
      input: Pick<ProfitLossRequest, 'masterFn' | 'activeCompanyFn' | 'actorUserId'>,
    ) {
      return getProfitLossOptions(asDomainDb(db), input);
    },
    buildProfitLossReport(db: DemoOrm, input: ProfitLossRequest) {
      return buildProfitLossReport(asDomainDb(db), input);
    },
    listBudgetVersionsWithin(
      db: DemoOrm,
      scope: Scope,
      fiscalYear?: number,
    ) {
      return listBudgetVersionsWithin(asDomainDb(db), scope, fiscalYear);
    },
    listBudgetLinesWithin(db: DemoOrm, scope: Scope, budgetVersionId: number) {
      return listBudgetLinesWithin(asDomainDb(db), scope, budgetVersionId);
    },
    createBudgetVersionWithin(
      db: DemoOrm,
      scope: Scope,
      input: { fiscalYear: unknown; name: unknown; currency: unknown },
    ) {
      return createBudgetVersionWithin(asDomainDb(db), scope, input);
    },
    importBudgetLinesWithin(
      db: DemoOrm,
      scope: Scope,
      budgetVersionId: number,
      rows: BudgetImportRow[],
    ) {
      return importBudgetLinesWithin(asDomainDb(db), scope, budgetVersionId, rows);
    },
    approveBudgetWithin(
      db: DemoOrm,
      scope: Scope,
      budgetVersionId: number,
      actorUserId: number,
    ) {
      return approveBudgetWithin(asDomainDb(db), scope, budgetVersionId, actorUserId);
    },
    async buildProfitLossXlsx(report: Awaited<ReturnType<typeof buildProfitLossReport>>) {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Profit & Loss');
      sheet.columns = [
        { header: 'Account', key: 'account', width: 38 },
        { header: 'This period', key: 'period', width: 18 },
        { header: 'YTD', key: 'ytd', width: 18 },
        { header: 'Comparison', key: 'comparison', width: 18 },
        { header: 'Variance', key: 'variance', width: 18 },
      ];
      for (const section of report.data.sections) {
        const subtotal = sheet.addRow({
          account: section.key.replaceAll('_', ' '),
          period: Number(section.actualPeriod),
          ytd: Number(section.actualYtd),
          comparison: Number(section.comparisonYtd),
          variance: Number(section.varianceYtd),
        });
        subtotal.font = { bold: true };
        section.rows.forEach((row) => sheet.addRow({
          account: `${row.accountCode} · ${row.accountName}`,
          period: Number(row.actualPeriod),
          ytd: Number(row.actualYtd),
          comparison: Number(row.comparisonYtd),
          variance: Number(row.varianceYtd),
        }));
      }
      const bytes = await workbook.xlsx.writeBuffer();
      return new Uint8Array(bytes);
    },
    createCustomerImportJobWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      input: CreateCustomerImportJobInput,
    ) {
      return createCustomerImportJobWithin(asDomainDb(db), scope, actorUserId, input);
    },
    runCustomerImportJobWithin(db: DemoOrm, scope: Scope, jobId: number) {
      return runCustomerImportJobWithin(asDomainDb(db), scope, jobId);
    },
    listIntegrationEventsWithin(
      db: DemoOrm,
      scope: Scope,
      input: { cursor?: number; limit?: number },
    ) {
      return listIntegrationEventsWithin(asDomainDb(db), scope, input);
    },
    listCustomerImportJobsWithin(
      db: DemoOrm,
      scope: Scope,
      input: { cursor?: number; limit?: number },
    ) {
      return listCustomerImportJobsWithin(asDomainDb(db), scope, input);
    },
    listReportingAnalyticsWithin(
      db: DemoOrm,
      scope: Scope,
      input: { cursor?: number; limit?: number },
    ) {
      return listReportingAnalyticsWithin(asDomainDb(db), scope, input);
    },
    seedDemo(db: DemoOrm) {
      return seedDemo(asDomainDb(db));
    },
    createStaffOnboardingDraftWithin(
      db: DemoOrm, scope: Scope, actorUserId: number, input: StaffOnboardingDraftInput,
    ) {
      return createStaffOnboardingDraftWithin(
        asDomainDb(db), demoSession(scope, actorUserId), input, 'demo',
      );
    },
    activateStaffOnboardingWithin(
      db: DemoOrm, scope: Scope, actorUserId: number, draftId: number,
      expectedVersion: number, credential: StaffOnboardingCredential | null,
    ) {
      return activateStaffOnboardingWithin(
        asDomainDb(db), demoSession(scope, actorUserId), draftId,
        expectedVersion, credential, 'demo',
      );
    },
    createProductWithin(db: DemoOrm, scope: Scope, input: CreateProductInput) {
      return createProductWithin(asDomainDb(db), scope, input);
    },
    updateProductWithin(db: DemoOrm, scope: Scope, productId: number, input: UpdateProductInput) {
      return updateProductWithin(asDomainDb(db), scope, productId, input);
    },
    updateCustomerWithin(db: DemoOrm, scope: Scope, customerId: number, input: UpdateCustomerInput) {
      return updateCustomerWithin(asDomainDb(db), scope, customerId, input);
    },
    updateSupplierWithin(db: DemoOrm, scope: Scope, supplierId: number, input: UpdateSupplierInput) {
      return updateSupplierWithin(asDomainDb(db), scope, supplierId, input);
    },
    createWarehouseBinWithin(db: DemoOrm, scope: Scope, input: CreateWarehouseBinInput) {
      return createWarehouseBinWithin(asDomainDb(db), scope, input);
    },
    createInventoryLotWithin(db: DemoOrm, scope: Scope, input: CreateInventoryLotInput) {
      return createInventoryLotWithin(asDomainDb(db), scope, input);
    },
    registerInventorySerialWithin(
      db: DemoOrm,
      scope: Scope,
      input: RegisterInventorySerialInput,
    ) {
      return registerInventorySerialWithin(asDomainDb(db), scope, input);
    },
    createInventoryAdjustmentWithin(
      db: DemoOrm,
      scope: Scope,
      input: CreateInventoryAdjustmentInput,
    ) {
      return createInventoryAdjustmentWithin(asDomainDb(db), scope, input);
    },
    seedShowcaseTransfersWithin(db: DemoOrm) {
      return seedShowcaseTransfersWithin(asDomainDb(db));
    },
    reconcileDemoInventoryOpeningWithin(db: DemoOrm) {
      return reconcileDemoInventoryOpeningWithin(asDomainDb(db));
    },
    seedDemoCashOpeningWithin(db: DemoOrm) {
      return seedDemoCashOpeningWithin(asDomainDb(db));
    },
    saveReorderRuleWithin(db: DemoOrm, scope: Scope, input: Parameters<typeof saveReorderRuleWithin>[2]) {
      return saveReorderRuleWithin(asDomainDb(db), scope, input);
    },
    listReplenishmentWithin(db: DemoOrm, scope: Scope, input: { cursor: number; limit: number }) {
      return listReplenishmentWithin(asDomainDb(db), scope, input);
    },
    createReplenishmentOrdersWithin(db: DemoOrm, scope: Scope, input: Parameters<typeof createReplenishmentOrdersWithin>[2]) {
      return createReplenishmentOrdersWithin(asDomainDb(db), scope, input);
    },
    submitDraftPurchaseOrderWithin(db: DemoOrm, scope: Scope, orderId: number) {
      return submitDraftPurchaseOrderWithin(asDomainDb(db), scope, orderId);
    },
    createWarehouseWithin(db: DemoOrm, scope: Scope, input: Parameters<typeof createWarehouseWithin>[2]) {
      return createWarehouseWithin(asDomainDb(db), scope, input);
    },
    listDefaultWarehouseWithin(db: DemoOrm, scope: Scope, input: { cursor: number }) {
      return listDefaultWarehouseWithin(asDomainDb(db), scope, input);
    },
    listStockValuationWithin(db: DemoOrm, scope: Scope, input: { cursor: number; limit: number }) {
      return listStockValuationWithin(asDomainDb(db), scope, input);
    },
    listStockValuationSummaryWithin(db: DemoOrm, scope: Scope, input: { cursor: number }) {
      return listStockValuationSummaryWithin(asDomainDb(db), scope, input);
    },
    setInventoryCostingWithin(db: DemoOrm, scope: Scope, method: unknown) {
      return setInventoryCostingWithin(asDomainDb(db), scope, method);
    },
    createInventoryCountWithin(db: DemoOrm, scope: Scope, input: Parameters<typeof createInventoryCountWithin>[2]) {
      return createInventoryCountWithin(asDomainDb(db), scope, input);
    },
    saveInventoryCountWithin(db: DemoOrm, scope: Scope, id: number, input: Parameters<typeof saveInventoryCountWithin>[3]) {
      return saveInventoryCountWithin(asDomainDb(db), scope, id, input);
    },
    postInventoryAdjustmentWithin(db: DemoOrm, scope: Scope, adjustmentId: number, expectedVersion: unknown, actorUserId: number) {
      return postInventoryAdjustmentWithin(asDomainDb(db), scope, adjustmentId, expectedVersion, actorUserId);
    },
    approveInventoryCountWithin(db: DemoOrm, scope: Scope, id: number, version: unknown, actorUserId: number) {
      return approveInventoryCountWithin(asDomainDb(db), scope, id, version, actorUserId);
    },
    reopenInventoryCountWithin(db: DemoOrm, scope: Scope, id: number, version: unknown, actorUserId: number) {
      return reopenInventoryCountWithin(asDomainDb(db), scope, id, version, actorUserId);
    },
    setStockCountApprovalThresholdWithin(db: DemoOrm, scope: Scope, threshold: unknown) {
      return setStockCountApprovalThresholdWithin(asDomainDb(db), scope, threshold);
    },
    createStockTransferWithin(db: DemoOrm, scope: Scope, input: CreateStockTransferInput) {
      return createStockTransferWithin(asDomainDb(db), scope, input);
    },
    completeStockTransferWithin(db: DemoOrm, scope: Scope, transferId: number) {
      return completeStockTransferWithin(asDomainDb(db), scope, transferId);
    },
    createWarehousePickWithin(db: DemoOrm, scope: Scope, input: CreateWarehousePickInput) {
      return createWarehousePickWithin(asDomainDb(db), scope, input);
    },
    recordWarehousePickWithin(db: DemoOrm, scope: Scope, input: RecordPickInput) {
      return recordWarehousePickWithin(asDomainDb(db), scope, input);
    },
    completeWarehousePickWithin(db: DemoOrm, scope: Scope, pickId: number) {
      return completeWarehousePickWithin(asDomainDb(db), scope, pickId);
    },
    createWorkOrderWithin(db: DemoOrm, scope: Scope, input: CreateWorkOrderInput) {
      return createWorkOrderWithin(asDomainDb(db), scope, input);
    },
    releaseWorkOrderWithin(db: DemoOrm, scope: Scope, workOrderId: number) {
      return releaseWorkOrderWithin(asDomainDb(db), scope, workOrderId);
    },
    issueWorkOrderMaterialsWithin(db: DemoOrm, scope: Scope, workOrderId: number) {
      return issueWorkOrderMaterialsWithin(asDomainDb(db), scope, workOrderId);
    },
    reportWorkOrderOperationWithin(
      db: DemoOrm,
      scope: Scope,
      input: ReportWorkOrderOperationInput,
    ) {
      return reportWorkOrderOperationWithin(asDomainDb(db), scope, input);
    },
    completeWorkOrderWithin(db: DemoOrm, scope: Scope, workOrderId: number) {
      return completeWorkOrderWithin(asDomainDb(db), scope, workOrderId);
    },
    runMrpWithin(db: DemoOrm, scope: Scope, input: RunMrpInput) {
      return runMrpWithin(asDomainDb(db), scope, input);
    },
    createInspectionWithin(db: DemoOrm, scope: Scope, input: CreateInspectionInput) {
      return createInspectionWithin(asDomainDb(db), scope, input);
    },
    completeInspectionWithin(db: DemoOrm, scope: Scope, input: CompleteInspectionInput) {
      return completeInspectionWithin(asDomainDb(db), scope, input);
    },
    createNcrWithin(db: DemoOrm, scope: Scope, input: CreateNcrInput) {
      return createNcrWithin(asDomainDb(db), scope, input);
    },
    disposeNcrWithin(
      db: DemoOrm,
      scope: Scope,
      ncrId: number,
      disposition: 'release' | 'scrap',
    ) {
      return disposeNcrWithin(asDomainDb(db), scope, ncrId, disposition);
    },
    createSalesEnquiryWithin(
      db: DemoOrm,
      scope: Scope,
      input: CreateSalesEnquiryInput,
    ) {
      return createSalesEnquiryWithin(asDomainDb(db), scope, input);
    },
    createSalesQuotationWithin(
      db: DemoOrm,
      scope: Scope,
      input: CreateSalesQuotationInput,
    ) {
      return createSalesQuotationWithin(asDomainDb(db), scope, input);
    },
    getSalesEnquiryAggregateWithin(db: DemoOrm, scope: Scope, enquiryId: number) {
      return getSalesEnquiryAggregateWithin(asDomainDb(db), scope, enquiryId);
    },
    replaceSalesEnquiryLinesWithin(
      db: DemoOrm,
      scope: Scope,
      enquiryId: number,
      input: ReplaceSalesEnquiryLinesInput,
    ) {
      return replaceSalesEnquiryLinesWithin(asDomainDb(db), scope, enquiryId, input);
    },
    saveSalesEnquiryDraftWithin(
      db: DemoOrm,
      scope: Scope,
      enquiryId: number,
      input: SaveSalesEnquiryDraftInput,
    ) {
      return saveSalesEnquiryDraftWithin(asDomainDb(db), scope, enquiryId, input);
    },
    convertEnquiryToQuotationWithin(
      db: DemoOrm,
      scope: Scope,
      enquiryId: number,
      input: ConvertEnquiryInput,
    ) {
      return convertEnquiryToQuotationWithin(asDomainDb(db), scope, enquiryId, input);
    },
    transitionQuotationWithin(
      db: DemoOrm,
      scope: Scope,
      quotationId: number,
      transition: 'issue' | 'accept',
      version?: number,
    ) {
      return transitionQuotationWithin(asDomainDb(db), scope, quotationId, transition, version);
    },
    reviseSalesQuotationWithin(db: DemoOrm, scope: Scope, quotationId: number,
      input: Parameters<typeof reviseSalesQuotationWithin>[3]) {
      return reviseSalesQuotationWithin(asDomainDb(db), scope, quotationId, input);
    },
    convertQuotationToOrderWithin(
      db: DemoOrm,
      scope: Scope,
      quotationId: number,
      input: Parameters<typeof convertQuotationToOrderWithin>[3],
    ) {
      return convertQuotationToOrderWithin(asDomainDb(db), scope, quotationId, input);
    },
    createSalesReturnWithin(
      db: DemoOrm,
      scope: Scope,
      input: CreateSalesReturnInput,
    ) {
      return createSalesReturnWithin(asDomainDb(db), scope, input);
    },
    receiveAndCreditSalesReturnWithin(
      db: DemoOrm,
      scope: Scope,
      returnId: number,
      input: CreditSalesReturnInput,
    ) {
      return receiveAndCreditSalesReturnWithin(asDomainDb(db), scope, returnId, input);
    },
    rejectSalesReturnWithin(db: DemoOrm, scope: Scope, returnId: number) {
      return rejectSalesReturnWithin(asDomainDb(db), scope, returnId);
    },
    createSalesDebitNoteWithin(
      db: DemoOrm,
      scope: Scope,
      input: CreateSalesDebitNoteInput,
    ) {
      return createSalesDebitNoteWithin(asDomainDb(db), scope, input);
    },
    postSalesDebitNoteWithin(db: DemoOrm, scope: Scope, debitNoteId: number) {
      return postSalesDebitNoteWithin(asDomainDb(db), scope, debitNoteId);
    },
    createPriceListWithin(db: DemoOrm, scope: Scope, input: CreatePriceListInput) {
      return createPriceListWithin(asDomainDb(db), scope, input);
    },
    activatePriceListWithin(db: DemoOrm, scope: Scope, priceListId: number) {
      return activatePriceListWithin(asDomainDb(db), scope, priceListId);
    },
    createDiscountRuleWithin(db: DemoOrm, scope: Scope, input: CreateDiscountRuleInput) {
      return createDiscountRuleWithin(asDomainDb(db), scope, input);
    },
    activateDiscountRuleWithin(db: DemoOrm, scope: Scope, discountRuleId: number) {
      return activateDiscountRuleWithin(asDomainDb(db), scope, discountRuleId);
    },
    createCreditProfileWithin(db: DemoOrm, scope: Scope, input: CreateCreditProfileInput) {
      return createCreditProfileWithin(asDomainDb(db), scope, input);
    },
    placeCreditHoldWithin(db: DemoOrm, scope: Scope, profileId: number, reason: string) {
      return placeCreditHoldWithin(asDomainDb(db), scope, profileId, reason);
    },
    releaseCreditHoldWithin(db: DemoOrm, scope: Scope, profileId: number) {
      return releaseCreditHoldWithin(asDomainDb(db), scope, profileId);
    },
    listSalespeopleWithin(
      db: DemoOrm,
      scope: Scope,
      input: { cursor?: number; limit?: number },
    ) {
      return listSalespeopleWithin(asDomainDb(db), scope, input);
    },
    createCommissionPlanWithin(
      db: DemoOrm,
      scope: Scope,
      input: CreateCommissionPlanInput,
    ) {
      return createCommissionPlanWithin(asDomainDb(db), scope, input);
    },
    activateCommissionPlanWithin(db: DemoOrm, scope: Scope, planId: number) {
      return activateCommissionPlanWithin(asDomainDb(db), scope, planId);
    },
    createCommissionRunWithin(
      db: DemoOrm,
      scope: Scope,
      input: CreateCommissionRunInput,
      actorUserId: number,
    ) {
      return createCommissionRunWithin(asDomainDb(db), scope, input, actorUserId);
    },
    approveCommissionRunWithin(
      db: DemoOrm,
      scope: Scope,
      runId: number,
      input: { note: string; actorUserId: number },
    ) {
      return approveCommissionRunWithin(asDomainDb(db), scope, runId, input);
    },
    createAssetWithin(db: DemoOrm, scope: Scope, input: CreateAssetInput) {
      return createAssetWithin(asDomainDb(db), scope, input);
    },
    createDepreciationRunWithin(db: DemoOrm, scope: Scope, input: CreateDepreciationRunInput) {
      return createDepreciationRunWithin(asDomainDb(db), scope, input);
    },
    postDepreciationRunWithin(db: DemoOrm, scope: Scope, runId: number) {
      return postDepreciationRunWithin(asDomainDb(db), scope, runId);
    },
    createEmployeeWithin(
      db: DemoOrm,
      scope: Scope,
      input: CreateEmployeeInput,
      actorUserId?: number | null,
    ) {
      return createEmployeeWithin(asDomainDb(db), scope, input, actorUserId);
    },
    updateEmployeeWithin(
      db: DemoOrm,
      scope: Scope,
      employeeId: number,
      input: UpdateEmployeeInput,
    ) {
      return updateEmployeeWithin(asDomainDb(db), scope, employeeId, input);
    },
    async endEmployeeEmploymentWithin(
      db: DemoOrm, scope: Scope, employeeId: number, input: EndEmployeeEmploymentInput,
    ) {
      await assertHrEmploymentEndAccessWithin(asDomainDb(db), demoSession(scope, input.actorUserId),
        employeeId, input.handoffEmployeeId ?? null);
      return endEmployeeEmploymentWithin(asDomainDb(db), scope, employeeId, input);
    },
    projectEmployeeAnnualLeaveWithin(db: DemoOrm, scope: Scope, employeeId: number) {
      return projectEmployeeAnnualLeaveWithin(asDomainDb(db), scope, employeeId);
    },
    createLeaveRequestWithin(db: DemoOrm, scope: Scope, input: CreateLeaveRequestInput) {
      return createLeaveRequestWithin(asDomainDb(db), scope, input);
    },
    decideLeaveRequestWithin(
      db: DemoOrm, scope: Scope, leaveRequestId: number,
      decision: 'approved' | 'rejected', rejectionReason?: string | null,
    ) {
      return decideLeaveRequestWithin(asDomainDb(db), scope, leaveRequestId, decision, rejectionReason);
    },
    createPayrollRunWithin(db: DemoOrm, scope: Scope, input: CreatePayrollRunInput) {
      return createPayrollRunWithin(asDomainDb(db), scope, input);
    },
    approveLeaveEncashmentWithin(
      db: DemoOrm,
      scope: Scope,
      input: ApproveLeaveEncashmentInput,
    ) {
      return approveLeaveEncashmentWithin(asDomainDb(db), scope, input);
    },
    postPayrollRunWithin(db: DemoOrm, scope: Scope, runId: number) {
      return postPayrollRunWithin(asDomainDb(db), scope, runId);
    },
    createProjectWithin(db: DemoOrm, scope: Scope, input: CreateProjectInput) {
      return createProjectWithin(asDomainDb(db), scope, input);
    },
    createProgressClaimWithin(db: DemoOrm, scope: Scope, input: CreateProgressClaimInput) {
      return createProgressClaimWithin(asDomainDb(db), scope, input);
    },
    postProgressClaimWithin(db: DemoOrm, scope: Scope, claimId: number) {
      return postProgressClaimWithin(asDomainDb(db), scope, claimId);
    },
    createProjectTimeEntryWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      input: CreateProjectTimeEntryInput,
    ) {
      return createProjectTimeEntryWithin(asDomainDb(db), scope, actorUserId, input);
    },
    voidProjectTimeEntryWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      entryId: number,
      reason: string,
    ) {
      return voidProjectTimeEntryWithin(asDomainDb(db), scope, actorUserId, entryId, reason);
    },
    createServiceContractWithin(db: DemoOrm, scope: Scope, input: CreateServiceContractInput) {
      return createServiceContractWithin(asDomainDb(db), scope, input);
    },
    createServiceTicketWithin(db: DemoOrm, scope: Scope, input: CreateServiceTicketInput) {
      return createServiceTicketWithin(asDomainDb(db), scope, input);
    },
    assignServiceTicketWithin(db: DemoOrm, scope: Scope, ticketId: number, technicianName: string) {
      return assignServiceTicketWithin(asDomainDb(db), scope, ticketId, technicianName);
    },
    resolveServiceTicketWithin(db: DemoOrm, scope: Scope, ticketId: number, diagnosis: string) {
      return resolveServiceTicketWithin(asDomainDb(db), scope, ticketId, diagnosis);
    },
    createPurchaseRequisitionWithin(db: DemoOrm, scope: Scope, input: CreatePurchaseRequisitionInput) {
      return createPurchaseRequisitionWithin(asDomainDb(db), scope, input);
    },
    decidePurchaseRequisitionWithin(
      db: DemoOrm, scope: Scope, requisitionId: number,
      input: DecidePurchaseRequisitionInput,
    ) {
      return decidePurchaseRequisitionWithin(asDomainDb(db), scope, requisitionId, input);
    },
    createBankReceiptWithin(db: DemoOrm, scope: Scope, input: CreateBankReceiptInput) {
      return createBankReceiptWithin(asDomainDb(db), scope, input);
    },
    createPaymentVoucherWithin(db: DemoOrm, scope: Scope, input: CreatePaymentVoucherInput) {
      return createPaymentVoucherWithin(asDomainDb(db), scope, input);
    },
    createManualJournalWithin(db: DemoOrm, scope: Scope, input: CreateManualJournalInput) {
      return createManualJournalWithin(asDomainDb(db), scope, input);
    },
    postManualJournalWithin(db: DemoOrm, scope: Scope, journalId: number) {
      return postManualJournalWithin(asDomainDb(db), scope, journalId);
    },
    reverseManualJournalWithin(
      db: DemoOrm,
      scope: Scope,
      journalId: number,
      input: ReverseManualJournalInput,
    ) {
      return reverseManualJournalWithin(asDomainDb(db), scope, journalId, input);
    },
    createBankStatementWithin(db: DemoOrm, scope: Scope, input: CreateBankStatementInput) {
      return createBankStatementWithin(asDomainDb(db), scope, input);
    },
    matchBankStatementLineWithin(
      db: DemoOrm,
      scope: Scope,
      lineId: number,
      input: MatchBankStatementLineInput,
    ) {
      return matchBankStatementLineWithin(asDomainDb(db), scope, lineId, input);
    },
    unmatchBankStatementLineWithin(db: DemoOrm, scope: Scope, lineId: number) {
      return unmatchBankStatementLineWithin(asDomainDb(db), scope, lineId);
    },
    reconcileBankStatementWithin(db: DemoOrm, scope: Scope, statementId: number) {
      return reconcileBankStatementWithin(asDomainDb(db), scope, statementId);
    },
    listCompanyUsers(db: DemoOrm, scope: Scope) {
      return listCompanyUsers(asDomainDb(db), scope.masterFn, scope.companyFn);
    },
    listRoles(db: DemoOrm, scope: Scope) {
      return listRoles(asDomainDb(db), scope.masterFn, scope.companyFn);
    },
    listRolePermissions(db: DemoOrm, scope: Scope) {
      return listRolePermissions(asDomainDb(db), scope.masterFn, scope.companyFn);
    },
    listAuditLog(db: DemoOrm, scope: Scope, query: { limit?: number; cursor?: number } = {}) {
      return listAuditLog(asDomainDb(db), scope.masterFn, scope.companyFn, query);
    },
    listEntityAudit(db: DemoOrm, scope: Scope, entity: string, entityId: string | number, limit = 50) {
      return listEntityAudit(asDomainDb(db), scope, entity, entityId, limit);
    },
    listPersonalActivityWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      query: { limit?: number; cursor?: number } = {},
    ) {
      return listPersonalActivityWithin(asDomainDb(db), scope, actorUserId, query);
    },
    listNotificationsWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      query: { limit?: number; cursor?: number } = {},
    ) {
      return listNotificationsWithin(asDomainDb(db), scope, actorUserId, query);
    },
    markNotificationReadWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      notificationId: number,
    ) {
      return markNotificationReadWithin(
        asDomainDb(db), scope, actorUserId, notificationId,
      );
    },
    dismissNotificationWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      notificationId: number,
    ) {
      return dismissNotificationWithin(
        asDomainDb(db), scope, actorUserId, notificationId,
      );
    },
    listConnectorsWithin(db: DemoOrm, scope: Scope) {
      return listConnectorsWithin(asDomainDb(db), scope);
    },
    getDocumentProcessingPolicyWithin(db: DemoOrm, scope: Scope) {
      return getDocumentProcessingPolicyWithin(asDomainDb(db), scope);
    },
    configureDocumentProcessingPolicyWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      input: DocumentProcessingPolicyInput,
    ) {
      return configureDocumentProcessingPolicyWithin(
        asDomainDb(db), scope, { userId: actorUserId, requestId: 'demo' }, input,
      );
    },
    setConnectorEnabledWithin(
      db: DemoOrm, scope: Scope, actorUserId: number, connectorId: number, enabled: boolean,
    ) {
      return setConnectorEnabledWithin(
        asDomainDb(db), scope, { userId: actorUserId, requestId: 'demo' }, connectorId, enabled,
      );
    },
    checkConnectorHealthWithin(db: DemoOrm, scope: Scope, actorUserId: number, connectorId: number) {
      return checkConnectorHealthWithin(
        asDomainDb(db), scope, { userId: actorUserId, requestId: 'demo' }, connectorId,
      );
    },
    getMasterControlWithin(db: DemoOrm, scope: Scope) {
      return getMasterControlWithin(asDomainDb(db), scope);
    },
    getSystemSettingsWithin(db: DemoOrm, scope: Scope) {
      return getSystemSettingsWithin(asDomainDb(db), scope);
    },
    updateCompanyProfileWithin(
      db: DemoOrm, scope: Scope, actorUserId: number, input: UpdateCompanyProfileInput,
    ) {
      return updateCompanyProfileWithin(
        asDomainDb(db), scope, { userId: actorUserId, requestId: 'demo' }, input,
      );
    },
    updateCompanyPolicyWithin(
      db: DemoOrm, scope: Scope, actorUserId: number, input: UpdateCompanyPolicyInput,
    ) {
      return updateCompanyPolicyWithin(
        asDomainDb(db), scope, { userId: actorUserId, requestId: 'demo' }, input,
      );
    },
    updateDocumentSequenceWithin(
      db: DemoOrm, scope: Scope, actorUserId: number, id: number, input: UpdateSequenceInput,
    ) {
      return updateDocumentSequenceWithin(
        asDomainDb(db), scope, { userId: actorUserId, requestId: 'demo' }, id, input,
      );
    },
    setAccountingPeriodStatusWithin(
      db: DemoOrm, scope: Scope, actorUserId: number, id: number, status: string,
    ) {
      return setAccountingPeriodStatusWithin(
        asDomainDb(db), scope, { userId: actorUserId, requestId: 'demo' }, id, status,
      );
    },
    setUserActiveWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      targetUserId: number,
      isActive: boolean,
    ) {
      return setUserActiveWithin(
        asDomainDb(db), demoSession(scope, actorUserId), targetUserId, isActive, 'demo',
      );
    },
    setUserRolesWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      targetUserId: number,
      roleIds: number[],
    ) {
      return setUserRolesWithin(
        asDomainDb(db), demoSession(scope, actorUserId), targetUserId, roleIds, 'demo',
      );
    },
    createRoleWithin(db: DemoOrm, scope: Scope, actorUserId: number, name: string) {
      return createRoleWithin(asDomainDb(db), demoSession(scope, actorUserId), name, 'demo');
    },
    cloneRoleTemplateWithin(
      db: DemoOrm, scope: Scope, actorUserId: number, templateKey: string, name?: string,
    ) {
      return cloneRoleTemplateWithin(
        asDomainDb(db), demoSession(scope, actorUserId), templateKey, name, 'demo',
      );
    },
    listRoleTemplates() {
      return listRoleTemplates();
    },
    hrEmployeeAccessWithin(db: DemoOrm, scope: Scope, actorUserId: number, resource: string, permission: string) {
      return resolveHrEmployeeAccessWithin(asDomainDb(db), demoSession(scope, actorUserId), resource, permission);
    },
    async organizationList(db: DemoOrm, scope: Scope, actorUserId: number, kind: OrganizationKind) {
      const access = await resolveHrEmployeeAccessWithin(asDomainDb(db), demoSession(scope, actorUserId), 'hr/employees', 'hr.read');
      if (access !== null) throw new OrganizationError('data_scope_denied', 'Company scope is required.', 403);
      return listOrganizationWithin(asDomainDb(db), scope, kind);
    },
    async organizationSave(db: DemoOrm, scope: Scope, actorUserId: number, kind: OrganizationKind, input: Parameters<typeof saveOrganizationWithin>[4]) {
      const access = await resolveHrEmployeeAccessWithin(asDomainDb(db), demoSession(scope, actorUserId), 'hr/employees', 'hr.write');
      if (access !== null) throw new OrganizationError('data_scope_denied', 'Company scope is required.', 403);
      return saveOrganizationWithin(asDomainDb(db), scope, { userId: actorUserId, requestId: 'demo-organization-save' }, kind, input);
    },
    async organizationAssign(db: DemoOrm, scope: Scope, actorUserId: number, input: Parameters<typeof assignEmployeeOrganizationWithin>[3]) {
      const access = await resolveHrEmployeeAccessWithin(asDomainDb(db), demoSession(scope, actorUserId), 'hr/employees', 'hr.write');
      if (access !== null) throw new OrganizationError('data_scope_denied', 'Company scope is required.', 403);
      return assignEmployeeOrganizationWithin(asDomainDb(db), scope, { userId: actorUserId, requestId: 'demo-organization-assignment' }, input);
    },
    listRoleScopes(db: DemoOrm, scope: Scope) {
      return listRoleScopes(asDomainDb(db), scope.masterFn, scope.companyFn);
    },
    setRolePermissionWithin(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      roleId: number,
      permissionKey: string,
      allowed: boolean,
    ) {
      return setRolePermissionWithin(
        asDomainDb(db), demoSession(scope, actorUserId), roleId, permissionKey, allowed, 'demo',
      );
    },
    setRoleResourceScopeWithin(
      db: DemoOrm, scope: Scope, actorUserId: number, roleId: number,
      resourceKey: string, dataScope: 'self' | 'team' | 'department' | 'company',
    ) {
      return setRoleResourceScopeWithin(
        asDomainDb(db), demoSession(scope, actorUserId), roleId,
        resourceKey, dataScope, 'demo',
      );
    },
    createInvitation(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number,
      input: { email: string; roleId: number },
    ) {
      return createDemoInvitation(db, scope, actorUserId, input);
    },
    /* Generic audit sink for the demo adapter's own create()/action() dispatch --
       see the header comment on this file's admin-lifecycle imports. Production
       writes audit through routes/resources.ts / actionDispatcher.ts; the demo
       adapter calls *Within commands directly and never went through that layer,
       so audit_log was permanently empty in browser demo mode until this call
       site existed. Best-effort by design (see erp-system-data-adapter.js's
       caller) -- an audit-write failure must never block the user-visible action
       that already succeeded. */
    appendDemoAudit(
      db: DemoOrm,
      scope: Scope,
      actorUserId: number | null,
      entity: string,
      entityId: number | string | null,
      action: string,
      before?: unknown,
      after?: unknown,
    ) {
      return appendAudit(asDomainDb(db), {
        masterFn: scope.masterFn,
        companyFn: scope.companyFn,
        actorUserId,
        requestId: 'demo',
        entity,
        entityId,
        action,
        before,
        after,
      });
    },
    confirmSalesOrder(db: DemoOrm, scope: Scope, input: ConfirmOrderInput) {
      return confirmSalesOrder(asDomainDb(db), scope, input);
    },
    confirmDraftSalesOrderWithin(db: DemoOrm, scope: Scope, input: ConfirmDraftOrderInput) {
      return confirmDraftSalesOrderWithin(asDomainDb(db), scope, input);
    },
    createSalesOrderWithin(db: DemoOrm, scope: Scope, input: CreateSalesOrderInput) {
      return createSalesOrderWithin(asDomainDb(db), scope, input);
    },
    decideSalesOrderWithin(
      db: DemoOrm,
      scope: Scope,
      orderId: number,
      input: DecideSalesOrderInput,
    ) {
      return decideSalesOrderWithin(asDomainDb(db), scope, orderId, input);
    },
    listSalesAnalyticsWithin(
      db: DemoOrm,
      scope: Scope,
      input: { cursor?: number; limit?: number },
    ) {
      return listSalesAnalyticsWithin(asDomainDb(db), scope, input);
    },
    completeDemoSetupWithin(db: DemoOrm, input: CompleteDemoSetupInput) {
      return completeDemoSetupWithin(asDomainDb(db), input);
    },
    getDemoPomeloCompanyIdWithin(db: DemoOrm, masterFn: string) {
      return getDemoPomeloCompanyIdWithin(asDomainDb(db), masterFn);
    },
    getPurchaseOrderTax(db: DemoOrm, scope: Scope, orderDate: string) {
      return getPurchaseOrderTax(asDomainDb(db), scope, orderDate);
    },
    createPurchaseOrder(db: DemoOrm, scope: Scope, input: CreatePurchaseOrderInput) {
      return createPurchaseOrder(asDomainDb(db), scope, input);
    },
    createPurchaseOrderWithin(db: DemoOrm, scope: Scope, input: CreatePurchaseOrderInput) {
      return createPurchaseOrderWithin(asDomainDb(db), scope, input);
    },
    decidePurchaseOrderWithin(
      db: DemoOrm,
      scope: Scope,
      orderId: number,
      input: DecidePurchaseOrderInput,
    ) {
      return decidePurchaseOrderWithin(asDomainDb(db), scope, orderId, input);
    },
    createPurchaseRfqWithin(db: DemoOrm, scope: Scope, input: CreatePurchaseRfqInput) {
      return createPurchaseRfqWithin(asDomainDb(db), scope, input);
    },
    transitionPurchaseRfqWithin(
      db: DemoOrm,
      scope: Scope,
      rfqId: number,
      transition: 'issue' | 'close',
    ) {
      return transitionPurchaseRfqWithin(asDomainDb(db), scope, rfqId, transition);
    },
    createSupplierQuotationWithin(
      db: DemoOrm,
      scope: Scope,
      input: CreateSupplierQuotationInput,
    ) {
      return createSupplierQuotationWithin(asDomainDb(db), scope, input);
    },
    convertSupplierQuotationToPurchaseOrderWithin(
      db: DemoOrm,
      scope: Scope,
      quotationId: number,
      input: { docNo: string; orderDate: string },
    ) {
      return convertSupplierQuotationToPurchaseOrderWithin(
        asDomainDb(db), scope, quotationId, input,
      );
    },
    receiveGoods(db: DemoOrm, scope: Scope, input: ReceiveGoodsInput) {
      return receiveGoods(asDomainDb(db), scope, input);
    },
    receiveGoodsWithin(db: DemoOrm, scope: Scope, input: ReceiveGoodsInput) {
      return receiveGoodsWithin(asDomainDb(db), scope, input);
    },
    postSupplierInvoice(db: DemoOrm, scope: Scope, input: PostSupplierInvoiceInput) {
      return postSupplierInvoice(asDomainDb(db), scope, input);
    },
    async recordSupplierInvoiceMatchFailure(
      db: DemoOrm, scope: Scope, actorUserId: number, orderId: number, invoiceNumber: unknown, error: unknown,
    ) {
      if (error instanceof SupplierInvoiceMatchError) {
        await recordSupplierInvoiceMatchFailure(asDomainDb(db), scope, actorUserId, orderId, invoiceNumber, crypto.randomUUID(), error);
      }
    },
    postSupplierInvoiceWithin(db: DemoOrm, scope: Scope, input: PostSupplierInvoiceInput) {
      return postSupplierInvoiceWithin(asDomainDb(db), scope, input);
    },
    createPurchaseReturnWithin(db: DemoOrm, scope: Scope, input: CreatePurchaseReturnInput) {
      return createPurchaseReturnWithin(asDomainDb(db), scope, input);
    },
    shipAndCreditPurchaseReturnWithin(
      db: DemoOrm,
      scope: Scope,
      returnId: number,
      input: ShipAndCreditPurchaseReturnInput,
    ) {
      return shipAndCreditPurchaseReturnWithin(asDomainDb(db), scope, returnId, input);
    },
    rejectPurchaseReturnWithin(db: DemoOrm, scope: Scope, returnId: number) {
      return rejectPurchaseReturnWithin(asDomainDb(db), scope, returnId);
    },
    createSupplierDebitNoteWithin(db: DemoOrm, scope: Scope, input: CreateSupplierDebitNoteInput) {
      return createSupplierDebitNoteWithin(asDomainDb(db), scope, input);
    },
    postSupplierDebitNoteWithin(db: DemoOrm, scope: Scope, debitNoteId: number) {
      return postSupplierDebitNoteWithin(asDomainDb(db), scope, debitNoteId);
    },
    createLandedCostWithin(db: DemoOrm, scope: Scope, input: CreateLandedCostInput) {
      return createLandedCostWithin(asDomainDb(db), scope, input);
    },
    allocateLandedCostWithin(db: DemoOrm, scope: Scope, landedCostId: number) {
      return allocateLandedCostWithin(asDomainDb(db), scope, landedCostId);
    },
    createSupplierPriceListWithin(
      db: DemoOrm,
      scope: Scope,
      input: CreateSupplierPriceListInput,
    ) {
      return createSupplierPriceListWithin(asDomainDb(db), scope, input);
    },
    activateSupplierPriceListWithin(db: DemoOrm, scope: Scope, priceListId: number) {
      return activateSupplierPriceListWithin(asDomainDb(db), scope, priceListId);
    },
    listVendorPerformanceWithin(
      db: DemoOrm,
      scope: Scope,
      input: { cursor?: number; limit?: number },
    ) {
      return listVendorPerformanceWithin(asDomainDb(db), scope, input);
    },
    listPurchasingAnalyticsWithin(
      db: DemoOrm,
      scope: Scope,
      input: { cursor?: number; limit?: number },
    ) {
      return listPurchasingAnalyticsWithin(asDomainDb(db), scope, input);
    },
    listPurchasePriceVarianceWithin(
      db: DemoOrm,
      scope: Scope,
      input: { cursor?: number; limit?: number },
    ) {
      return listPurchasePriceVarianceWithin(asDomainDb(db), scope, input);
    },
    createOpportunity(db: DemoOrm, scope: Scope, input: CreateOpportunityInput) {
      return createOpportunity(asDomainDb(db), scope, input);
    },
    createContactWithin(db: DemoOrm, scope: Scope, input: CreateContactInput) {
      return createContactWithin(asDomainDb(db), scope, input);
    },
    createCustomerWithin(
      db: DemoOrm,
      scope: Scope,
      input: CreateCustomerInput,
      ownerUserId?: number,
    ) {
      return createCustomerWithin(asDomainDb(db), scope, input, ownerUserId);
    },
    createCustomerActivityWithin(db: DemoOrm, scope: Scope, input: CreateCustomerActivityInput) {
      return createCustomerActivityWithin(asDomainDb(db), scope, input);
    },
    convertOpportunityToSalesOrderWithin(
      db: DemoOrm,
      scope: Scope,
      input: ConvertOpportunityInput,
    ) {
      return convertOpportunityToSalesOrderWithin(asDomainDb(db), scope, input);
    },
    markOpportunityLostWithin(
      db: DemoOrm,
      scope: Scope,
      opportunityId: number,
      reason: string,
    ) {
      return markOpportunityLostWithin(asDomainDb(db), scope, opportunityId, reason);
    },
  }),
});

export type ErpDemoRuntime = typeof erpDemoRuntime;
