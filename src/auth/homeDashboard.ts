import type { DB } from '../data/db';
import { withTenantTransaction } from '../data/tenantTransaction';
import {
  isHomeWidget, HOME_WIDGET_ACCESS, parseHomePeriod, readHomeWidgetWithin, type HomeWidget,
} from '../modules/reporting/homeDashboard';
import { ArAgingError } from '../modules/finance/arAging';
import { authorize, principalFromSession } from './authorization';
import { resolveScopedUserIds } from './dataScope';
import { isModuleEnabled } from './moduleAccess';
import { canonicalPermissionForResource, registerRoutePermission } from './permissionRegistry';
import {
  effectiveCapabilities, effectiveCapabilitiesWithin, hasPermission, PERMISSIONS, scopeGrantsForResource,
  type EffectiveCapability,
} from './permissions';
import type { SessionData } from './session';

const sourceResource: Record<HomeWidget, string> = {
  revenue: 'sales/analytics',
  orders: 'sales/orders',
  quotations: 'sales/quotations',
  receivables: 'finance/reports/ar-aging',
  payables: 'purchasing/supplier-invoices',
  cash: 'finance/gl-entries',
  journals: 'finance/gl-entries',
  valuation: 'inventory/valuation',
  replenishment: 'inventory/replenishment',
  customers: 'sales/analytics',
  products: 'sales/invoices',
  salesApprovals: 'sales/order-approvals',
  purchaseApprovals: 'purchasing/purchase-order-approvals',
  stockApprovals: 'inventory/adjustments',
  matching: 'purchasing/purchase-orders',
};

// The static Demo runtime does not import the API resource registry.
const sourcePermission = new Map(Object.keys(HOME_WIDGET_ACCESS).filter(isHomeWidget).map(widget => {
  const [, read] = HOME_WIDGET_ACCESS[widget];
  const permission = canonicalPermissionForResource(sourceResource[widget], 'view', read);
  registerRoutePermission(permission);
  return [widget, permission] as const;
}));

export class HomeWidgetError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

function widgetScope(capabilities: EffectiveCapability, session: SessionData, widget: HomeWidget) {
  const grants = scopeGrantsForResource(capabilities, sourceResource[widget]);
  const companyGrants = grants.filter(grant => grant.scope === 'company');
  if (companyGrants.length && companyGrants.every(grant =>
    grant.targetType === 'none' || grant.targetType === 'company' && grant.targetId === session.activeCompanyFn)) return null;
  return widget === 'orders' ? grants.filter(grant => grant.scope !== 'company') : [];
}

/** Shell projection only. Every widget read rechecks source authorization. */
export async function listHomeWidgetAccess(db: DB, session: SessionData): Promise<HomeWidget[]> {
  const capabilities = await effectiveCapabilities(db, session);
  return Object.keys(HOME_WIDGET_ACCESS).filter(isHomeWidget).filter(widget => {
    const [, read, ...extra] = HOME_WIDGET_ACCESS[widget];
    const permission = sourcePermission.get(widget)!;
    const grants = widgetScope(capabilities, session, widget);
    return capabilities.permissions.includes(PERMISSIONS.dashboardRead)
      && [permission, read].some(key => capabilities.permissions.includes(key))
      && extra.every(key => capabilities.permissions.includes(key))
      && (grants === null || grants.length > 0);
  });
}

export async function readHomeWidgetForSession(
  db: DB, session: SessionData, widget: unknown, month: unknown, months: unknown,
) {
  if (!isHomeWidget(widget)) throw new HomeWidgetError(404, 'widget_not_found', 'Dashboard widget was not found.');
  const period = parseHomePeriod(month, months);
  if (!period) throw new HomeWidgetError(400, 'invalid_report_query', 'A valid dashboard period is required.');
  const scope = { masterFn: session.masterFn, companyFn: session.activeCompanyFn };
  const [module, , ...extra] = HOME_WIDGET_ACCESS[widget];
  const resourceKey = sourceResource[widget];
  return withTenantTransaction(db, scope, async tx => {
    const decision = await authorize(tx, {
      principal: principalFromSession(session),
      permissionKey: sourcePermission.get(widget)!, resourceKey,
    });
    if (!decision.allowed || !await hasPermission(tx, session, PERMISSIONS.dashboardRead)) {
      throw new HomeWidgetError(403, 'permission_denied', 'You cannot read this dashboard widget.');
    }
    for (const permission of extra) {
      if (!await hasPermission(tx, session, permission)) {
        throw new HomeWidgetError(403, 'permission_denied', 'You cannot read this dashboard widget.');
      }
    }
    if (!await isModuleEnabled(tx, scope.masterFn, scope.companyFn, module)) {
      throw new HomeWidgetError(403, 'module_not_enabled', 'The source module is not enabled.');
    }
    const capabilities = await effectiveCapabilitiesWithin(tx, session);
    const grants = widgetScope(capabilities, session, widget);
    if (grants?.length === 0) {
      throw new HomeWidgetError(403, 'data_scope_denied', 'This dashboard widget requires an appropriate data scope.');
    }
    const orderUserIds = grants === null ? undefined : new Set<number>();
    if (grants && orderUserIds) {
      for (const grant of grants) {
        for (const userId of await resolveScopedUserIds(tx, session, grant.scope, grant)) orderUserIds.add(userId);
      }
    }
    try {
      return await readHomeWidgetWithin(tx, scope, session.userId, widget, period, undefined,
        orderUserIds && [...orderUserIds]);
    } catch (error) {
      if (error instanceof ArAgingError && error.code === 'UNSUPPORTED_RECEIVABLE_CURRENCY') {
        throw new HomeWidgetError(422, error.code, error.message);
      }
      throw error;
    }
  });
}
