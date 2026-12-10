import { receivableCreates } from './receivableCommands';
import { saveReorderRuleWithin } from '../modules/inventory/replenishment';
import { createWarehouseWithin } from '../modules/inventory/warehouse';
import type { DB } from '../data/db';
import type { Scope } from '../data/repo';
import {
  createInventoryAdjustmentWithin,
  createInventoryCountWithin,
  type CreateInventoryAdjustmentInput,
} from '../modules/inventory/adjustment';
import {
  createStockTransferWithin,
  type CreateStockTransferInput,
} from '../modules/inventory/transfer';
import {
  createInventoryLotWithin,
  createWarehouseBinWithin,
  registerInventorySerialWithin,
  type CreateInventoryLotInput,
  type CreateWarehouseBinInput,
  type RegisterInventorySerialInput,
} from '../modules/inventory/tracking';
import {
  createProductWithin,
  type CreateProductInput,
} from '../modules/inventory/product';
import {
  createPurchaseOrderWithin,
  type CreatePurchaseOrderInput,
} from '../modules/purchasing/createPurchaseOrder';
import {
  createPurchaseRequisitionWithin,
  type CreatePurchaseRequisitionInput,
} from '../modules/purchasing/purchaseRequisition';
import {
  createPurchaseRfqWithin,
  createSupplierQuotationWithin,
  type CreatePurchaseRfqInput,
  type CreateSupplierQuotationInput,
} from '../modules/purchasing/rfq';
import {
  createPurchaseReturnWithin,
  type CreatePurchaseReturnInput,
} from '../modules/purchasing/purchaseReturn';
import {
  createSupplierDebitNoteWithin,
  type CreateSupplierDebitNoteInput,
} from '../modules/purchasing/supplierDebitNote';
import {
  createLandedCostWithin,
  type CreateLandedCostInput,
} from '../modules/purchasing/landedCost';
import {
  createSupplierPriceListWithin,
  type CreateSupplierPriceListInput,
} from '../modules/purchasing/supplierPricing';
import {
  createOpportunity,
  type CreateOpportunityInput,
} from '../modules/crm/createOpportunity';
import {
  createContactWithin,
  type CreateContactInput,
} from '../modules/crm/contact';
import {
  createCustomerActivityWithin,
  type CreateCustomerActivityInput,
} from '../modules/crm/activity';
import {
  createCustomerWithin,
  type CreateCustomerInput,
} from '../modules/crm/customer';
import {
  createWarehousePickWithin,
  type CreateWarehousePickInput,
} from '../modules/warehouse/picking';
import {
  createWorkOrderWithin,
  type CreateWorkOrderInput,
} from '../modules/manufacturing/workOrder';
import { runMrpWithin, type RunMrpInput } from '../modules/manufacturing/mrp';
import {
  createInspectionWithin,
  createNcrWithin,
  type CreateInspectionInput,
  type CreateNcrInput,
} from '../modules/quality/inspection';
import {
  createSalesEnquiryWithin,
  createSalesQuotationWithin,
  type CreateSalesEnquiryInput,
  type CreateSalesQuotationInput,
} from '../modules/sales/quotation';
import {
  createSalesReturnWithin,
  type CreateSalesReturnInput,
} from '../modules/sales/return';
import {
  createSalesDebitNoteWithin,
  type CreateSalesDebitNoteInput,
} from '../modules/sales/debitNote';
import {
  createDiscountRuleWithin,
  createPriceListWithin,
  type CreateDiscountRuleInput,
  type CreatePriceListInput,
} from '../modules/sales/pricing';
import {
  createCreditProfileWithin,
  type CreateCreditProfileInput,
} from '../modules/sales/creditControl';
import {
  createCommissionPlanWithin,
  createCommissionRunWithin,
  type CreateCommissionPlanInput,
  type CreateCommissionRunInput,
} from '../modules/sales/commission';
import {
  createSalesOrderWithin,
  type CreateSalesOrderInput,
} from '../modules/sales/createSalesOrder';
import {
  createAssetWithin,
  type CreateAssetInput,
} from '../modules/assets/createAsset';
import {
  createDepreciationRunWithin,
  type CreateDepreciationRunInput,
} from '../modules/assets/depreciationRun';
import {
  createEmployeeWithin,
  type CreateEmployeeInput,
} from '../modules/hr/employee';
import {
  createLeaveRequestWithin,
  type CreateLeaveRequestInput,
} from '../modules/hr/leaveRequest';
import {
  createPayrollRunWithin,
  type CreatePayrollRunInput,
} from '../modules/payroll/payrollRun';
import {
  approveLeaveEncashmentWithin,
  type ApproveLeaveEncashmentInput,
} from '../modules/payroll/payrollLeave';
import {
  createProjectWithin,
  type CreateProjectInput,
} from '../modules/project/project';
import {
  createProgressClaimWithin,
  type CreateProgressClaimInput,
} from '../modules/project/progressClaim';
import {
  createProjectTimeEntryWithin,
  type CreateProjectTimeEntryInput,
} from '../modules/project/timeEntry';
import {
  createServiceContractWithin,
  type CreateServiceContractInput,
} from '../modules/service/serviceContract';
import {
  createServiceTicketWithin,
  type CreateServiceTicketInput,
} from '../modules/service/serviceTicket';
import {
  createBankReceiptWithin,
  type CreateBankReceiptInput,
} from '../modules/finance/bankReceipt';
import {
  createPaymentVoucherWithin,
  type CreatePaymentVoucherInput,
} from '../modules/finance/paymentVoucher';
import {
  createManualJournalWithin,
  type CreateManualJournalInput,
} from '../modules/finance/manualJournal';
import {
  createBankStatementWithin,
  type CreateBankStatementInput,
} from '../modules/finance/bankReconciliation';
import {
  createCustomerImportJobWithin,
  type CreateCustomerImportJobInput,
} from '../modules/integration/customerImport';

export interface CreateDefinition {
  permission: string;
  idempotency?: 'required' | 'optional';
  audit: 'required';
  execute(
    tx: DB,
    scope: Scope,
    payload: Record<string, unknown>,
    actorUserId: number,
  ): Promise<unknown>;
}

const CREATES: Record<string, CreateDefinition> = {
  'integration/import-jobs': {
    permission: 'integration.import',
    audit: 'required',
    execute(tx, scope, payload, actorUserId) {
      return createCustomerImportJobWithin(
        tx,
        scope,
        actorUserId,
        payload as unknown as CreateCustomerImportJobInput,
      );
    },
  },
  'finance/bank-statements': {
    permission: 'finance.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createBankStatementWithin(tx, scope, payload as unknown as CreateBankStatementInput);
    },
  },
  'inventory/products': {
    permission: 'inventory.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createProductWithin(tx, scope, payload as unknown as CreateProductInput);
    },
  },
  'inventory/warehouses': {
    permission: 'inventory.track',
    audit: 'required',
    execute(tx, scope, payload) {
      return createWarehouseWithin(tx, scope, payload);
    },
  },
  'inventory/replenishment': {
    permission: 'inventory.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return saveReorderRuleWithin(tx, scope, payload as unknown as Parameters<typeof saveReorderRuleWithin>[2]);
    },
  },
  'inventory/bins': {
    permission: 'inventory.track',
    audit: 'required',
    execute(tx, scope, payload) {
      return createWarehouseBinWithin(
        tx,
        scope,
        payload as unknown as CreateWarehouseBinInput,
      );
    },
  },
  'inventory/lots': {
    permission: 'inventory.track',
    audit: 'required',
    execute(tx, scope, payload) {
      return createInventoryLotWithin(
        tx,
        scope,
        payload as unknown as CreateInventoryLotInput,
      );
    },
  },
  'inventory/serials': {
    permission: 'inventory.track',
    audit: 'required',
    execute(tx, scope, payload) {
      return registerInventorySerialWithin(
        tx,
        scope,
        payload as unknown as RegisterInventorySerialInput,
      );
    },
  },
  'inventory/adjustments': {
    permission: 'inventory.adjust',
    audit: 'required',
    execute(tx, scope, payload) {
      if (payload.kind === 'count') {
        return createInventoryCountWithin(tx, scope, payload as unknown as Parameters<typeof createInventoryCountWithin>[2]);
      }
      return createInventoryAdjustmentWithin(
        tx,
        scope,
        payload as unknown as CreateInventoryAdjustmentInput,
      );
    },
  },
  'inventory/transfers': {
    permission: 'inventory.transfer',
    audit: 'required',
    execute(tx, scope, payload) {
      return createStockTransferWithin(
        tx,
        scope,
        payload as unknown as CreateStockTransferInput,
      );
    },
  },
  'warehouse/picks': {
    permission: 'inventory.transfer',
    audit: 'required',
    execute(tx, scope, payload) {
      return createWarehousePickWithin(
        tx,
        scope,
        payload as unknown as CreateWarehousePickInput,
      );
    },
  },
  'purchasing/purchase-orders': {
    permission: 'purchasing.write',
    audit: 'required',
    execute(tx, scope, payload) {
      const input = payload as unknown as CreatePurchaseOrderInput;
      if (
        typeof input.docNo !== 'string'
        || !input.docNo.trim()
        || !Number.isSafeInteger(input.supplierId)
        || input.supplierId <= 0
        || typeof input.orderDate !== 'string'
        || !/^\d{4}-\d{2}-\d{2}$/.test(input.orderDate)
        || typeof input.currency !== 'string'
        || !/^[A-Z]{3}$/.test(input.currency)
        || !Array.isArray(input.lines)
        || input.lines.length === 0
        || input.lines.some((line) =>
          !line
          || !Number.isSafeInteger(line.productId)
          || line.productId <= 0
          || !Number.isFinite(Number(line.qty))
          || Number(line.qty) <= 0
          || !Number.isFinite(Number(line.unitCost))
          || Number(line.unitCost) < 0
          || typeof line.taxCode !== 'string'
          || !line.taxCode.trim())
      ) {
        throw new RangeError(
          'docNo, supplierId, orderDate, currency and at least one valid purchase-order line are required.',
        );
      }
      return createPurchaseOrderWithin(tx, scope, input);
    },
  },
  'purchasing/purchase-requisitions': {
    permission: 'purchasing.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createPurchaseRequisitionWithin(tx, scope, payload as unknown as CreatePurchaseRequisitionInput);
    },
  },
  'purchasing/rfqs': {
    permission: 'purchasing.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createPurchaseRfqWithin(tx, scope, payload as unknown as CreatePurchaseRfqInput);
    },
  },
  'purchasing/purchase-returns': {
    permission: 'purchasing.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createPurchaseReturnWithin(tx, scope, payload as unknown as CreatePurchaseReturnInput);
    },
  },
  'purchasing/supplier-quotations': {
    permission: 'purchasing.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createSupplierQuotationWithin(
        tx,
        scope,
        payload as unknown as CreateSupplierQuotationInput,
      );
    },
  },
  'crm/contacts': {
    permission: 'crm.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createContactWithin(tx, scope, payload as unknown as CreateContactInput);
    },
  },
  'crm/customers': {
    permission: 'crm.write',
    audit: 'required',
    execute(tx, scope, payload, actorUserId) {
      return createCustomerWithin(
        tx,
        scope,
        payload as unknown as CreateCustomerInput,
        actorUserId,
      );
    },
  },
  'crm/activities': {
    permission: 'crm.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createCustomerActivityWithin(
        tx,
        scope,
        payload as unknown as CreateCustomerActivityInput,
      );
    },
  },
  'crm/opportunities': {
    permission: 'crm.write',
    audit: 'required',
    execute(tx, scope, payload, actorUserId) {
      const input = payload as unknown as CreateOpportunityInput;
      if (
        typeof input.docNo !== 'string'
        || !input.docNo.trim()
        || !Number.isSafeInteger(input.customerId)
        || input.customerId <= 0
        || typeof input.title !== 'string'
        || !input.title.trim()
        || !Number.isFinite(input.value)
        || input.value <= 0
        || typeof input.currency !== 'string'
        || !/^[A-Z]{3}$/.test(input.currency)
        || typeof input.closeDate !== 'string'
        || !/^\d{4}-\d{2}-\d{2}$/.test(input.closeDate)
        || (input.stage != null
          && !['lead', 'qualified', 'proposal', 'negotiation'].includes(input.stage))
        || (input.probability != null
          && (!Number.isFinite(input.probability)
            || input.probability < 0
            || input.probability > 100))
      ) {
        throw new RangeError(
          'docNo, customerId, title, positive value, currency and closeDate are required for an opportunity.',
        );
      }
      return createOpportunity(tx, scope, { ...input, ownerUserId: actorUserId });
    },
  },
  'manufacturing/work-orders': {
    permission: 'manufacturing.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createWorkOrderWithin(
        tx,
        scope,
        payload as unknown as CreateWorkOrderInput,
      );
    },
  },
  'manufacturing/mrp-runs': {
    permission: 'manufacturing.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return runMrpWithin(tx, scope, payload as unknown as RunMrpInput);
    },
  },
  'quality/inspections': {
    permission: 'quality.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createInspectionWithin(tx, scope, payload as unknown as CreateInspectionInput);
    },
  },
  'quality/ncrs': {
    permission: 'quality.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createNcrWithin(tx, scope, payload as unknown as CreateNcrInput);
    },
  },
  'sales/enquiries': {
    permission: 'sales.write',
    idempotency: 'required',
    audit: 'required',
    execute(tx, scope, payload) {
      return createSalesEnquiryWithin(
        tx,
        scope,
        payload as unknown as CreateSalesEnquiryInput,
      );
    },
  },
  'sales/customers': {
    permission: 'sales.write',
    audit: 'required',
    execute(tx, scope, payload, actorUserId) {
      return createCustomerWithin(
        tx,
        scope,
        payload as unknown as CreateCustomerInput,
        actorUserId,
      );
    },
  },
  'sales/orders': {
    permission: 'sales.write',
    idempotency: 'required',
    audit: 'required',
    execute(tx, scope, payload) {
      return createSalesOrderWithin(tx, scope, payload as unknown as CreateSalesOrderInput);
    },
  },
  'finance/customer-receipts': {
    ...receivableCreates['finance/customer-receipts'],
    idempotency: 'required', audit: 'required',
  },
  'sales/credit-notes': {
    ...receivableCreates['sales/credit-notes'],
    idempotency: 'required', audit: 'required',
  },
  'sales/quotations': {
    permission: 'sales.write',
    idempotency: 'required',
    audit: 'required',
    execute(tx, scope, payload) {
      return createSalesQuotationWithin(
        tx,
        scope,
        payload as unknown as CreateSalesQuotationInput,
      );
    },
  },
  'sales/returns': {
    permission: 'sales.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createSalesReturnWithin(
        tx,
        scope,
        payload as unknown as CreateSalesReturnInput,
      );
    },
  },
  'sales/debit-notes': {
    permission: 'sales.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createSalesDebitNoteWithin(
        tx,
        scope,
        payload as unknown as CreateSalesDebitNoteInput,
      );
    },
  },
  'sales/price-lists': {
    permission: 'sales.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createPriceListWithin(tx, scope, payload as unknown as CreatePriceListInput);
    },
  },
  'sales/discount-rules': {
    permission: 'sales.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createDiscountRuleWithin(tx, scope, payload as unknown as CreateDiscountRuleInput);
    },
  },
  'sales/credit-profiles': {
    permission: 'sales.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createCreditProfileWithin(tx, scope, payload as unknown as CreateCreditProfileInput);
    },
  },
  'sales/commission-plans': {
    permission: 'sales.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createCommissionPlanWithin(
        tx, scope, payload as unknown as CreateCommissionPlanInput,
      );
    },
  },
  'sales/commission-runs': {
    permission: 'sales.write',
    audit: 'required',
    execute(tx, scope, payload, actorUserId) {
      return createCommissionRunWithin(
        tx, scope, payload as unknown as CreateCommissionRunInput, actorUserId,
      );
    },
  },
  'assets/assets': {
    permission: 'asset.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createAssetWithin(tx, scope, payload as unknown as CreateAssetInput);
    },
  },
  'assets/depreciation-runs': {
    permission: 'asset.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createDepreciationRunWithin(tx, scope, payload as unknown as CreateDepreciationRunInput);
    },
  },
  'hr/employees': {
    permission: 'hr.write',
    audit: 'required',
    execute(tx, scope, payload, actorUserId) {
      return createEmployeeWithin(
        tx, scope, payload as unknown as CreateEmployeeInput, actorUserId,
      );
    },
  },
  'hr/leave-requests': {
    permission: 'hr.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createLeaveRequestWithin(tx, scope, payload as unknown as CreateLeaveRequestInput);
    },
  },
  'payroll/runs': {
    permission: 'payroll.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createPayrollRunWithin(tx, scope, payload as unknown as CreatePayrollRunInput);
    },
  },
  'payroll/leave-sources': {
    permission: 'payroll.write',
    audit: 'required',
    execute(tx, scope, payload, actorUserId) {
      return approveLeaveEncashmentWithin(tx, scope, {
        ...(payload as unknown as Omit<ApproveLeaveEncashmentInput, 'actorUserId'>),
        actorUserId,
      });
    },
  },
  'project/projects': {
    permission: 'project.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createProjectWithin(tx, scope, payload as unknown as CreateProjectInput);
    },
  },
  'project/progress-claims': {
    permission: 'project.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createProgressClaimWithin(tx, scope, payload as unknown as CreateProgressClaimInput);
    },
  },
  'project/time-entries': {
    permission: 'project.write',
    audit: 'required',
    execute(tx, scope, payload, actorUserId) {
      return createProjectTimeEntryWithin(
        tx,
        scope,
        actorUserId,
        payload as unknown as CreateProjectTimeEntryInput,
      );
    },
  },
  'finance/bank-receipts': {
    permission: 'finance.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createBankReceiptWithin(tx, scope, payload as unknown as CreateBankReceiptInput);
    },
  },
  'finance/journals': {
    permission: 'finance.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createManualJournalWithin(tx, scope, payload as unknown as CreateManualJournalInput);
    },
  },
  'finance/payment-vouchers': {
    permission: 'finance.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createPaymentVoucherWithin(tx, scope, payload as unknown as CreatePaymentVoucherInput);
    },
  },
  'purchasing/supplier-debit-notes': {
    permission: 'purchasing.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createSupplierDebitNoteWithin(tx, scope, payload as unknown as CreateSupplierDebitNoteInput);
    },
  },
  'purchasing/landed-costs': {
    permission: 'purchasing.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createLandedCostWithin(tx, scope, payload as unknown as CreateLandedCostInput);
    },
  },
  'purchasing/supplier-price-lists': {
    permission: 'purchasing.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createSupplierPriceListWithin(
        tx,
        scope,
        payload as unknown as CreateSupplierPriceListInput,
      );
    },
  },
  'service/contracts': {
    permission: 'service.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createServiceContractWithin(tx, scope, payload as unknown as CreateServiceContractInput);
    },
  },
  'service/tickets': {
    permission: 'service.write',
    audit: 'required',
    execute(tx, scope, payload) {
      return createServiceTicketWithin(tx, scope, payload as unknown as CreateServiceTicketInput);
    },
  },
};

export function createDefinitionFor(resource: string): CreateDefinition | null {
  return CREATES[resource] ?? null;
}
