import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('../web/public/assets/screens-home-dashboard.js', import.meta.url), 'utf8');

function render(routes: string[]) {
  const dashboard = { querySelectorAll: () => [], querySelector: () => null, addEventListener: () => {} };
  const root = { innerHTML: '', querySelector: () => dashboard };
  const context = {
    SCREENS: {} as Record<string, (target: typeof root) => void>,
    DB: { user: { homeWidgets: ['revenue','orders','receivables'] }, company: { name: 'Test Company', currency: 'MYR', timeZone: 'Asia/Kuala_Lumpur' },
      dashboardMetrics: { mtdSales: 813421 } },
    window: { addEventListener: () => {}, DashboardCharts: {} },
    routeAllowed: (route: string) => routes.includes(route),
    userHasAnyPermission: () => true,
    t: (key: string) => key,
    esc: (value: string) => value,
    ic: () => '',
    formatDate: () => '2026-12',
  };
  // Inspect the synchronous shell. Real data binding is covered in the browser.
  const mounted = source.replace('panels.forEach((_panel,index)=>{ void load(index); });','');
  runInNewContext(mounted, context);
  context.SCREENS.dashboard(root);
  return root.innerHTML;
}

describe('home widget ownership', () => {
  it('omits widget shells and data when their source routes are denied', () => {
    const html = render([]);
    expect(html).not.toContain('homeDashboard.orders');
    expect(html).not.toContain('homeDashboard.cash');
    expect(html).toContain('homeDashboard.limited');
  });

  it('renders independent placeholders and only links to allowed sources', () => {
    const html = render(['sales-home', 'sales-orders', 'ar-aging']);
    expect(html).toContain('aria-label="homeDashboard.load homeDashboard.revenue"');
    expect(html).toContain('aria-label="homeDashboard.load homeDashboard.receivables"');
    expect(html).not.toContain('homeDashboard.cash');
    expect(html).not.toContain('813421');
  });
});
