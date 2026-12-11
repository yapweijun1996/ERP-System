import type { DB } from '../data/db';
import { withTenantTransaction } from '../data/tenantTransaction';
import { isHomeWidget, HOME_WIDGET_ACCESS, parseHomePeriod, readHomeWidgetWithin } from '../modules/reporting/homeDashboard';
import { ArAgingError } from '../modules/finance/arAging';
import { isModuleEnabled } from './moduleAccess';
import { hasPermission, PERMISSIONS } from './permissions';
import type { SessionData } from './session';

export class HomeWidgetError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

export async function readHomeWidgetForSession(
  db: DB, session: SessionData, widget: unknown, month: unknown, months: unknown,
) {
  if (!isHomeWidget(widget)) throw new HomeWidgetError(404, 'widget_not_found', 'Dashboard widget was not found.');
  const period = parseHomePeriod(month, months);
  if (!period) throw new HomeWidgetError(400, 'invalid_report_query', 'A valid dashboard period is required.');
  const scope = { masterFn: session.masterFn, companyFn: session.activeCompanyFn };
  const [module, ...permissions] = HOME_WIDGET_ACCESS[widget];
  return withTenantTransaction(db, scope, async tx => {
    for (const permission of [PERMISSIONS.dashboardRead, ...permissions]) {
      if (!await hasPermission(tx, session, permission)) {
        throw new HomeWidgetError(403, 'permission_denied', 'You cannot read this dashboard widget.');
      }
    }
    if (!await isModuleEnabled(tx, scope.masterFn, scope.companyFn, module)) {
      throw new HomeWidgetError(403, 'module_not_enabled', 'The source module is not enabled.');
    }
    try {
      return await readHomeWidgetWithin(tx, scope, session.userId, widget, period);
    } catch (error) {
      if (error instanceof ArAgingError && error.code === 'UNSUPPORTED_RECEIVABLE_CURRENCY') {
        throw new HomeWidgetError(422, error.code, error.message);
      }
      throw error;
    }
  });
}
