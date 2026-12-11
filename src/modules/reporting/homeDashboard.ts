import { and, asc, eq, inArray, lte, ne, sql, type SQLWrapper } from 'drizzle-orm';
import Decimal from 'decimal.js';
import type { DB } from '../../data/db';
import type { Scope } from '../../data/repo';
import {
  account, company, customer, glEntry, inventoryAdjustment, invoice, product, purchaseOrder,
  salesCreditNote, salesCreditNoteLine, salesDebitNote, salesOrder, salesOrderApproval,
  salesOrderLine, salesQuotation, supplierCreditNote, supplierDebitNote, supplierInvoice,
} from '../../data/schema';
import { buildArAgingReportWithin, RECEIVABLE_DUE_DAYS } from '../finance/arAging';
import { readDashboardFinanceExceptions } from '../finance/dashboardExceptions';
import { openInvoiceBalance, outstandingInvoiceAmount } from '../finance/receivables';
import { readReplenishmentSuggestionsWithin } from '../inventory/replenishment';
import { listStockValuationSummaryWithin, readStockValuationByWarehouseWithin } from '../inventory/valuation';
import { listSupplierInvoiceMatchBlockersWithin } from '../purchasing/supplierInvoiceMatch';

export const HOME_WIDGET_ACCESS = {
  revenue: ['sales', 'sales.read'],
  orders: ['sales', 'sales.read'],
  quotations: ['sales', 'sales.read'],
  receivables: ['finance', 'finance.read'],
  payables: ['purchasing', 'purchasing.read'],
  cash: ['finance', 'finance.read'],
  journals: ['finance', 'finance.read'],
  valuation: ['inventory', 'inventory.read'],
  replenishment: ['inventory', 'inventory.read'],
  customers: ['sales', 'sales.read'],
  products: ['sales', 'sales.read'],
  salesApprovals: ['sales', 'sales.read', 'sales.approve'],
  purchaseApprovals: ['purchasing', 'purchasing.read', 'purchasing.approve'],
  stockApprovals: ['inventory', 'inventory.read'],
  matching: ['purchasing', 'purchasing.read'],
} as const;

export type HomeWidget = keyof typeof HOME_WIDGET_ACCESS;
export type HomePeriod = { month: string; months: 1 | 3 };
const ATTENTION_LIMIT = 3;
const WAREHOUSE_LIMIT = 8;
const RANK_LIMIT = 5;

export function isHomeWidget(value: unknown): value is HomeWidget {
  return typeof value === 'string' && Object.hasOwn(HOME_WIDGET_ACCESS, value);
}

export function parseHomePeriod(month: unknown, months: unknown): HomePeriod | null {
  if (typeof month !== 'string' || !/^(?:19[1-9]\d|[2-9]\d{3})-(?:0[1-9]|1[0-2])$/.test(month)) return null;
  if (month.startsWith('9999-')) return null;
  if (months === '1' || months === 1) return { month, months: 1 };
  if (months === '3' || months === 3) return { month, months: 3 };
  return null;
}

function shiftMonth(month: string, offset: number): string {
  const [year, monthOfYear] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthOfYear - 1 + offset, 1)).toISOString().slice(0, 7);
}

type TenantTable = { masterFn: SQLWrapper; companyFn: SQLWrapper };

function scoped(table: TenantTable, scope: Scope) {
  return and(eq(table.masterFn, scope.masterFn), eq(table.companyFn, scope.companyFn));
}

function money(value: SQLWrapper) {
  return sql<string>`coalesce(sum(${value}), 0)::numeric(30,2)`;
}

async function readRevenue(db: DB, scope: Scope, period: HomePeriod, timeZone: string, now: Date) {
  const monthLabels = Array.from({ length: 12 }, (_, index) => shiftMonth(period.month, period.months - 12 + index));
  const end = shiftMonth(period.month, period.months);
  const month = sql<string>`to_char(${glEntry.postedAt} at time zone ${timeZone}, 'YYYY-MM')`;
  const rows = await db.select({
    month,
    value: money(sql`${glEntry.credit} - ${glEntry.debit}`),
  }).from(glEntry).innerJoin(account, and(scoped(account, scope), eq(account.id, glEntry.accountId)))
    .where(and(scoped(glEntry, scope), eq(account.code, '4000'),
      sql`${glEntry.postedAt} >= (${monthLabels[0] + '-01'}::timestamp at time zone ${timeZone})`,
      sql`${glEntry.postedAt} < (${end + '-01'}::timestamp at time zone ${timeZone})`,
      lte(glEntry.postedAt, now),
    )).groupBy(sql`1`);
  const totals = new Map(rows.map(row => [row.month, row.value]));
  const trend = monthLabels.map(label => ({ month: label, value: totals.get(label) ?? '0.00' }));
  const sumPeriod = (rows: typeof trend) =>
    rows.reduce((total, row) => total.plus(row.value), new Decimal(0)).toFixed(2);
  const split = trend.length - period.months;
  return { trend, selected: sumPeriod(trend.slice(split)), previous: sumPeriod(trend.slice(split - period.months, split)) };
}

async function readOpenOrders(db: DB, scope: Scope, currency: string, asOf: string, userIds?: number[]) {
  if (userIds?.length === 0) return '0.00';
  const [row] = await db.select({ amount: money(salesOrder.totalAmount) }).from(salesOrder)
    .where(and(scoped(salesOrder, scope), lte(salesOrder.orderDate, asOf), eq(salesOrder.currency, currency),
      inArray(salesOrder.status, ['draft', 'pending_approval']),
      userIds ? inArray(salesOrder.salespersonUserId, userIds) : undefined));
  return row.amount;
}

async function readOpenQuotations(db: DB, scope: Scope, currency: string, asOf: string) {
  const [row] = await db.select({ amount: money(salesQuotation.totalAmount) }).from(salesQuotation)
    .where(and(scoped(salesQuotation, scope), eq(salesQuotation.currency, currency),
      lte(salesQuotation.quoteDate, asOf), sql`${salesQuotation.validUntil} >= ${asOf}::date`,
      inArray(salesQuotation.status, ['draft', 'sent', 'accepted'])));
  return row.amount;
}

async function readReceivables(db: DB, scope: Scope, actorUserId: number, now: Date) {
  const { data } = await buildArAgingReportWithin(db, {
    masterFn: scope.masterFn, activeCompanyFn: scope.companyFn, actorUserId, limit: 1,
  }, now);
  const overdue = await db.select({
    id: invoice.id, number: invoice.docNo, value: outstandingInvoiceAmount,
    date: sql<string>`(${invoice.invoiceDate} + ${RECEIVABLE_DUE_DAYS}::integer)::text`,
  }).from(invoice).where(and(scoped(invoice, scope), openInvoiceBalance,
    sql`${invoice.invoiceDate} + ${RECEIVABLE_DUE_DAYS}::integer < ${data.asOf}::date`,
  )).orderBy(asc(invoice.invoiceDate), asc(invoice.id)).limit(ATTENTION_LIMIT);
  return { totals: data.totals, overdue };
}

async function readCash(db: DB, scope: Scope, period: HomePeriod, timeZone: string, now: Date) {
  const [row] = await db.select({ amount: money(sql`${glEntry.debit} - ${glEntry.credit}`) })
    .from(glEntry).innerJoin(account, and(scoped(account, scope), eq(account.id, glEntry.accountId)))
    .where(and(scoped(glEntry, scope), eq(account.code, '1000'), eq(account.type, 'asset'), lte(glEntry.postedAt, now),
      sql`${glEntry.postedAt} < (${shiftMonth(period.month, period.months) + '-01'}::timestamp at time zone ${timeZone})`));
  return row.amount;
}

async function readPayables(db: DB, scope: Scope, currency: string, asOf: string) {
  // The canonical supplier register uses the invoice date as the due date.
  const credits = db.$with('dashboard_supplier_credits').as(
    db.select({ id: supplierCreditNote.supplierInvoiceId, value: money(supplierCreditNote.totalAmount).as('credit_value') })
      .from(supplierCreditNote).where(and(scoped(supplierCreditNote, scope),
        eq(supplierCreditNote.status, 'posted'), eq(supplierCreditNote.currency, currency), lte(supplierCreditNote.noteDate, asOf),
      )).groupBy(supplierCreditNote.supplierInvoiceId),
  );
  const debits = db.$with('dashboard_supplier_debits').as(
    db.select({ id: supplierDebitNote.supplierInvoiceId, value: money(supplierDebitNote.totalAmount).as('debit_value') })
      .from(supplierDebitNote).where(and(scoped(supplierDebitNote, scope),
        eq(supplierDebitNote.status, 'posted'), eq(supplierDebitNote.currency, currency), lte(supplierDebitNote.noteDate, asOf),
      )).groupBy(supplierDebitNote.supplierInvoiceId),
  );
  const [row] = await db.with(credits, debits).select({
    amount: money(sql`greatest(${supplierInvoice.totalAmount} - coalesce(${credits.value}, 0) - coalesce(${debits.value}, 0), 0)`),
  }).from(supplierInvoice)
    .leftJoin(credits, eq(credits.id, supplierInvoice.id)).leftJoin(debits, eq(debits.id, supplierInvoice.id))
    .where(and(scoped(supplierInvoice, scope), eq(supplierInvoice.status, 'unpaid'), eq(supplierInvoice.currency, currency),
      lte(supplierInvoice.invoiceDate, asOf)));
  return row.amount;
}

function dateRange(column: SQLWrapper, period: HomePeriod, asOf: string) {
  return sql`${column} >= ${period.month + '-01'}::date
    and ${column} < ${shiftMonth(period.month, period.months) + '-01'}::date and ${column} <= ${asOf}::date`;
}

async function readTopCustomers(db: DB, scope: Scope, currency: string, period: HomePeriod, asOf: string) {
  const sales = db.select({ id: invoice.customerId, value: sql<string>`${invoice.netAmount}`.as('value') })
    .from(invoice).where(and(scoped(invoice, scope), ne(invoice.status, 'cancelled'),
      eq(invoice.currency, currency), dateRange(invoice.invoiceDate, period, asOf)));
  const credits = db.select({ id: invoice.customerId, value: sql<string>`-${salesCreditNote.netAmount}`.as('value') })
    .from(salesCreditNote).innerJoin(invoice, and(scoped(invoice, scope), eq(invoice.id, salesCreditNote.invoiceId)))
    .where(and(scoped(salesCreditNote, scope), eq(salesCreditNote.status, 'posted'),
      eq(salesCreditNote.currency, currency), dateRange(salesCreditNote.noteDate, period, asOf)));
  const debits = db.select({ id: invoice.customerId, value: sql<string>`${salesDebitNote.netAmount}`.as('value') })
    .from(salesDebitNote).innerJoin(invoice, and(scoped(invoice, scope), eq(invoice.id, salesDebitNote.invoiceId)))
    .where(and(scoped(salesDebitNote, scope), eq(salesDebitNote.status, 'posted'),
      eq(salesDebitNote.currency, currency), dateRange(salesDebitNote.noteDate, period, asOf)));
  const facts = sales.unionAll(credits).unionAll(debits).as('dashboard_customer_facts');
  const value = money(facts.value);
  return db.select({ id: customer.id, name: customer.name, value })
    .from(facts).innerJoin(customer, and(scoped(customer, scope), eq(customer.id, facts.id)))
    .groupBy(customer.id, customer.name).having(sql`${value} > 0`)
    .orderBy(sql`${value} desc`, asc(customer.id)).limit(RANK_LIMIT);
}

async function readTopProducts(db: DB, scope: Scope, currency: string, period: HomePeriod, asOf: string) {
  const sales = db.select({ id: salesOrderLine.productId, value: sql<string>`${salesOrderLine.netAmount}`.as('value') })
    .from(invoice).innerJoin(salesOrderLine, and(scoped(salesOrderLine, scope), eq(salesOrderLine.orderId, invoice.orderId)))
    .where(and(scoped(invoice, scope), ne(invoice.status, 'cancelled'),
      eq(invoice.currency, currency), dateRange(invoice.invoiceDate, period, asOf)));
  const credits = db.select({ id: salesCreditNoteLine.productId, value: sql<string>`-${salesCreditNoteLine.netAmount}`.as('value') })
    .from(salesCreditNote).innerJoin(salesCreditNoteLine, and(scoped(salesCreditNoteLine, scope),
      eq(salesCreditNoteLine.creditNoteId, salesCreditNote.id)))
    .where(and(scoped(salesCreditNote, scope), eq(salesCreditNote.status, 'posted'),
      eq(salesCreditNote.currency, currency), dateRange(salesCreditNote.noteDate, period, asOf)));
  const facts = sales.unionAll(credits).as('dashboard_product_facts');
  const value = money(facts.value);
  return db.select({ id: product.id, name: product.name, value })
    .from(facts).innerJoin(product, and(scoped(product, scope), eq(product.id, facts.id)))
    .groupBy(product.id, product.name).having(sql`${value} > 0`)
    .orderBy(sql`${value} desc`, asc(product.id)).limit(RANK_LIMIT);
}

async function readSalesApprovals(db: DB, scope: Scope) {
  return db.select({ id: salesOrder.id, number: salesOrder.docNo })
    .from(salesOrderApproval).innerJoin(salesOrder, and(scoped(salesOrder, scope), eq(salesOrder.id, salesOrderApproval.orderId)))
    .where(and(scoped(salesOrderApproval, scope), eq(salesOrderApproval.status, 'pending'),
      inArray(salesOrder.status, ['draft', 'pending_approval'])))
    .orderBy(asc(salesOrderApproval.id)).limit(ATTENTION_LIMIT);
}

export async function readHomeWidgetWithin(
  db: DB, scope: Scope, actorUserId: number, widget: HomeWidget, period: HomePeriod, now = new Date(), orderUserIds?: number[],
) {
  const [active] = await db.select({ currency: company.currency, timeZone: company.timeZone })
    .from(company).where(scoped(company, scope));
  if (!active) throw new Error('Active company is unavailable');
  const { timeZone } = active;
  const currency = active.currency.toUpperCase();
  const asOf = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const data = await (async () => {
    switch (widget) {
      case 'revenue': return readRevenue(db, scope, period, timeZone, now);
      case 'orders': return readOpenOrders(db, scope, currency, asOf, orderUserIds);
      case 'quotations': return readOpenQuotations(db, scope, currency, asOf);
      case 'receivables': return readReceivables(db, scope, actorUserId, now);
      case 'payables': return readPayables(db, scope, currency, asOf);
      case 'journals': return readDashboardFinanceExceptions(db, scope, now, timeZone);
      case 'cash': return readCash(db, scope, period, timeZone, now);
      case 'valuation': {
        const { data: positions } = await listStockValuationSummaryWithin(db, scope, { cursor: 0 });
        const warehouses = await readStockValuationByWarehouseWithin(db, scope, WAREHOUSE_LIMIT + 1);
        return { ...positions[0], warehouses: warehouses.slice(0, WAREHOUSE_LIMIT), more: warehouses.length > WAREHOUSE_LIMIT };
      }
      case 'replenishment': return readReplenishmentSuggestionsWithin(db, scope, ATTENTION_LIMIT);
      case 'customers': return readTopCustomers(db, scope, currency, period, asOf);
      case 'products': return readTopProducts(db, scope, currency, period, asOf);
      case 'salesApprovals': return readSalesApprovals(db, scope);
      case 'purchaseApprovals': return db.select({ id: purchaseOrder.id, number: purchaseOrder.docNo })
        .from(purchaseOrder).where(and(scoped(purchaseOrder, scope), eq(purchaseOrder.status, 'pending_approval')))
        .orderBy(asc(purchaseOrder.id)).limit(ATTENTION_LIMIT);
      case 'stockApprovals': return db.select({ id: inventoryAdjustment.id, number: inventoryAdjustment.docNo })
        .from(inventoryAdjustment).where(and(scoped(inventoryAdjustment, scope),
          eq(inventoryAdjustment.kind, 'count'), eq(inventoryAdjustment.status, 'pending_approval')))
        .orderBy(asc(inventoryAdjustment.id)).limit(ATTENTION_LIMIT);
      case 'matching': return listSupplierInvoiceMatchBlockersWithin(db, scope, ATTENTION_LIMIT);
    }
  })();
  return { currency, asOf, data };
}
