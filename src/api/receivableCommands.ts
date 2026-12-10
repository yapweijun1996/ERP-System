import type { DB } from '../data/db';
import type { Scope } from '../data/repo';
import { createInvoiceCreditWithin } from '../modules/sales/salesCredit';
import { allocateCustomerReceiptWithin, applySalesCreditWithin, createCustomerReceiptWithin,
  refundSalesCreditWithin, reverseCustomerReceiptWithin } from '../modules/finance/receivables';

/** Explicit sales AR write contracts reused by the API and the browser Demo. */
export const receivableCreates = {
  'finance/customer-receipts': { permission: 'finance.write', execute: createCustomerReceiptWithin },
  'sales/credit-notes': { permission: 'sales.write', execute: createInvoiceCreditWithin },
} as const;

type ReceivableAction = {
  permission: 'finance.write';
  execute: (tx: DB, scope: Scope, id: number, payload: unknown) => Promise<unknown>;
};

export const receivableActions: Readonly<Record<string, ReceivableAction>> = {
  'finance/customer-receipts/allocate': { permission: 'finance.write', execute: allocateCustomerReceiptWithin },
  'finance/customer-receipts/reverse': { permission: 'finance.write', execute: reverseCustomerReceiptWithin },
  'sales/credit-notes/apply': { permission: 'finance.write', execute: applySalesCreditWithin },
  'sales/credit-notes/refund': { permission: 'finance.write', execute: refundSalesCreditWithin },
};
