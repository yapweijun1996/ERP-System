#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const port = process.env.INVENTORY_E2E_PORT || '4381';
const base = `http://localhost:${port}`;
const command = new URL('../../web/node_modules/.bin/vite', import.meta.url);
const preview = spawn(command.pathname, ['preview', '--port', port, '--strictPort'], {
  cwd: new URL('../../web/', import.meta.url), stdio: 'ignore',
});
const timeout = 120_000;

async function waitForPreview() {
  for (let retry = 0; retry < 100; retry++) {
    if (preview.exitCode !== null) throw new Error('Vite preview exited before starting');
    const response = await fetch(base).catch(() => null);
    if (response?.ok) return;
    await delay(250);
  }
  throw new Error('Vite preview did not start');
}

async function runJourney(browser, width, method) {
  const fifo = method === 'fifo';
  const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.setDefaultTimeout(timeout);
  const errors = [];
  let stage = 'startup';
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', error => errors.push(error.message));
  const go = (route, params) => page.evaluate(([routeName, routeParams]) => window.navigate(routeName, routeParams),
    [route, params]);
  const screen = route => page.locator(`#viewRoot[data-screen-route="${route}"]`);
  const rowWith = (route, text) => screen(route).locator('[data-list-table] [data-row]').filter({ hasText: text });
  const field = key => page.locator(`[data-master-editor-input="${key}"]`);
  const checkLayout = async () => {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow <= 1, `${stage} viewport overflow: ${overflow}px`);
  };
  try {
    await page.addInitScript(() => {
      if (localStorage.getItem('aria-demo-auth')) return;
      localStorage.setItem('aria-setup-wizard-complete', '1');
      localStorage.setItem('aria-active-company-fn', 'C-SG');
      localStorage.setItem('aria-active-user-email', 'admin@acme.co');
      localStorage.setItem('aria-lang', 'en');
      localStorage.setItem('aria-demo-auth', JSON.stringify({
        signedIn: true, email: 'admin@acme.co', at: new Date(0).toISOString(),
      }));
    });
    await page.goto(`${base}/#inv-valuation`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.ErpSystemData?.mode === 'pglite' || window.__ERP_DEMO_FAILURE__);
    assert.equal(await page.evaluate(() => window.__ERP_DEMO_FAILURE__?.code ?? null), null);
    await screen('inv-valuation').locator('[data-list-route="inv-valuation"]').waitFor();
    if (fifo) {
      stage = 'switch empty company to FIFO';
      await page.evaluate(async () => {
        const api = window.ErpSystemData;
        const email = 'inventory-owner@example.test';
        const password = 'Fictional-inventory-owner';
        const company = await api.completeSetup({
          companyName: 'Inventory Test', organizationCode: 'INVENTORY-QA', country: 'SG',
          adminName: 'Inventory Test Owner', adminUsername: 'inventory-owner',
          adminEmail: email, adminPassword: password,
          moduleKeys: api.setupModuleCatalog().filter(module => module.available).map(module => module.key),
        });
        await api.login(email, password);
        await api.create('inventory/warehouses', { code: 'FIFO-MAIN', name: 'FIFO Main Warehouse' });
        await api.create('inventory/warehouses', { code: 'FIFO-RESERVE', name: 'FIFO Reserve Warehouse' });
        await api.create('sales/customers', { code: 'FIFO-BUYER', name: 'FIFO Customer' });
        // Seed an explicit business approval grant for the disposable test actor.
        await api.db.transaction(async tx => {
          const scope = [company.masterFn, company.companyFn];
          await tx.query(
            'insert into supplier (master_fn, company_fn, code, name) values ($1, $2, $3, $4)',
            [...scope, 'FIFO-VENDOR', 'FIFO Supplier'],
          );
          const { rows: [role] } = await tx.query(
            "insert into role (master_fn, company_fn, name) values ($1, $2, 'Inventory test approver') returning role_id",
            scope,
          );
          await tx.query(
            "insert into role_permission (master_fn, role_id, permission_key) values ($1, $2, 'purchasing.approve'), ($1, $2, 'sales.approve')",
            [company.masterFn, role.role_id],
          );
          await tx.query('insert into user_company_role (user_id, company_fn, role_id) values ($1, $2, $3)',
            [company.userId, company.companyFn, role.role_id]);
        });
      });
      await go('inv-valuation');
      await screen('inv-valuation').getByRole('button', { name: 'Costing method', exact: true }).click();
      await field('method').selectOption('fifo');
      await page.getByRole('button', { name: 'Save costing method', exact: true }).click();
      await screen('inv-valuation').locator('[data-list-kpis]').getByText('First in, first out (FIFO)', { exact: true }).waitFor();
    }

    stage = 'seed test records';
    const fixture = await page.evaluate(async fifo => {
      const api = window.ErpSystemData;
      const [warehouses, customers, suppliers] = await Promise.all([
        api.list('inventory/warehouses'), api.list('sales/customers'), api.list('purchasing/suppliers'),
      ]);
      const main = warehouses.data.find(row => row.code === (fifo ? 'FIFO-MAIN' : 'WH-SALES'));
      const reserve = warehouses.data.find(row => row.code === (fifo ? 'FIFO-RESERVE' : 'DEMO-SG-RESERVE'));
      const vendor = suppliers.data.find(row => row.code === 'SUPP1') ?? suppliers.data[0];
      const item = (await api.create('inventory/products', {
        sku: 'INV-E2E', name: 'Inventory journey item', uom: 'unit', category: 'Components',
        standardCost: 8, reorderPoint: 0, reorderQty: 0,
      })).data;
      const order = (await api.create('purchasing/purchase-orders', {
        docNo: 'PO-INVENTORY-E2E', supplierId: vendor.id, warehouseId: main.id,
        orderDate: '2026-07-27', currency: 'SGD',
        lines: [{ productId: item.id, qty: 10, unitCost: 8, taxCode: 'SR' }],
      })).data;
      await api.action('purchasing/purchase-orders', order.id, 'approve', { note: 'Inventory test approval' });
      return {
        main: main.id, reserve: reserve.id, vendorId: vendor.id, itemId: item.id,
        purchaseId: order.id, customerId: customers.data[0].id,
      };
    }, fifo);

    stage = 'warehouse pickers';
    await go('new-purchase-order');
    assert.equal(await page.locator('#wWarehouse').inputValue(), String(fixture.main));
    await go('new-sales-order');
    assert.equal(await page.locator('#canonicalSoWarehouse').inputValue(), String(fixture.main));

    stage = 'receive';
    await go('po-approval', { purchaseOrderId: fixture.purchaseId });
    await page.locator('[data-po-receive]').click();
    assert.equal(await page.locator('[data-po-receive-warehouse]').inputValue(), String(fixture.main));
    await page.locator('[data-po-receive-confirm]').click();
    await page.locator('[data-po-receive-confirm]').waitFor({ state: 'detached' });
    await checkLayout();

    stage = 'receive and invoice journals';
    const purchaseJournals = await page.evaluate(async purchaseId => {
      const api = window.ErpSystemData;
      const receipt = (await api.list('purchasing/goods-receipts', { orderId: purchaseId })).data[0];
      const invoiceNo = 'BILL-INVENTORY-E2E';
      await api.action('purchasing/purchase-orders', purchaseId, 'post-invoice', {
        docNo: invoiceNo, invoiceDate: '2026-07-27',
        evidence: { currency: 'SGD', taxAmount: '7.20', lines: [{ lineNo: 1, qty: '10', netAmount: '80.00' }] },
      });
      const accounts = new Map((await api.list('finance/accounts')).data.map(row => [row.id, row.code]));
      const legs = async journalRef => (await api.list('finance/gl-entries', { journalRef })).data.map(row => (
        [accounts.get(row.accountId), row.debit, row.credit]
      )).sort((left, right) => left[0].localeCompare(right[0]));
      return { receipt: await legs(receipt.docNo), invoice: await legs(invoiceNo) };
    }, fixture.purchaseId);
    assert.deepEqual(purchaseJournals, {
      receipt: [['1400', '80.00', '0.00'], ['2115', '0.00', '80.00']],
      invoice: [['1200', '7.20', '0.00'], ['2100', '0.00', '87.20'], ['2115', '80.00', '0.00']],
    });

    stage = 'transfer';
    await go('stock-transfers');
    await screen('stock-transfers').getByRole('button', { name: 'New transfer', exact: true }).click();
    await field('from').selectOption(String(fixture.main));
    await field('to').selectOption(String(fixture.reserve));
    await field('productId').selectOption(String(fixture.itemId));
    await field('qty').fill('4');
    await page.locator('[data-master-editor-save]').click();
    await page.locator('[data-complete-transfer]').click();
    await rowWith('stock-transfers', 'INV-E2E').getByText('Completed', { exact: true }).waitFor();
    await checkLayout();

    if (fifo) {
      stage = 'receive a newer FIFO layer';
      await page.evaluate(async ({ vendorId, itemId, reserve }) => {
        const api = window.ErpSystemData;
        const order = (await api.create('purchasing/purchase-orders', {
          docNo: 'PO-FIFO-NEWER', supplierId: vendorId, warehouseId: reserve,
          orderDate: '2026-07-28', currency: 'SGD',
          lines: [{ productId: itemId, qty: 2, unitCost: 12, taxCode: 'SR' }],
        })).data;
        await api.action('purchasing/purchase-orders', order.id, 'approve', { note: 'FIFO test approval' });
        await api.action('purchasing/purchase-orders', order.id, 'receive', {
          warehouseId: reserve, docNo: 'GR-FIFO-NEWER', receivedDate: '2026-07-28',
        });
      }, fixture);
    }

    stage = 'deliver';
    const salesOrderId = await page.evaluate(async ({ itemId, customerId, reserve }) => {
      const api = window.ErpSystemData;
      const result = await api.create('sales/orders', {
        docNo: 'SO-INVENTORY-E2E', customerId, warehouseId: reserve, orderDate: '2026-07-27',
        currency: 'SGD', approvalReason: 'Inventory workflow verification',
        lines: [{ productId: itemId, qty: 1, unitPrice: 15, taxCode: 'SR' }],
      });
      await api.action('sales/orders', result.data.id, 'approve', { note: 'Inventory test approval' });
      return result.data.id;
    }, fixture);
    await go('sales-order', { no: 'SO-INVENTORY-E2E' });
    assert.equal(await page.locator('[data-so-warehouse]').inputValue(), String(fixture.reserve));
    await page.locator('[data-act="confirm-order"]').click();
    await page.locator('[data-so-delivery]').click();
    await screen('delivery-order').getByText(fifo ? 'FIFO Reserve Warehouse' : 'Singapore Reserve Warehouse',
      { exact: true }).first().waitFor();
    await checkLayout();
    const deliveryJournal = await page.evaluate(async orderId => {
      const api = window.ErpSystemData;
      const delivery = (await api.list('sales/deliveries', { orderId })).data[0];
      const accounts = new Map((await api.list('finance/accounts')).data.map(row => [row.id, row.code]));
      const entries = (await api.list('finance/gl-entries', { journalRef: delivery.docNo })).data;
      return entries.map(row => [accounts.get(row.accountId), row.debit, row.credit]);
    }, salesOrderId);
    assert.deepEqual(deliveryJournal, [['1400', '0.00', '8.00'], ['5000', '8.00', '0.00']]);

    stage = 'valuation';
    await go('inv-valuation');
    const main = rowWith('inv-valuation', 'INV-E2E').filter({ hasText: fifo ? 'FIFO-MAIN' : 'WH-SALES' });
    const reserve = rowWith('inv-valuation', 'INV-E2E').filter({ hasText: fifo ? 'FIFO-RESERVE' : 'DEMO-SG-RESERVE' });
    await main.getByText('6', { exact: true }).waitFor();
    await reserve.getByText(fifo ? '5' : '3', { exact: true }).waitFor();
    await main.getByText(fifo ? /52\.36$/ : /48\.00$/).waitFor();
    await reserve.getByText(fifo ? /43\.64$/ : /24\.00$/).waitFor();
    const reconcile = screen('inv-valuation').locator('[data-list-kpis] .so-kpi').filter({ hasText: 'Reconciliation difference' });
    await reconcile.getByText(/0\.00$/).waitFor();
    const summary = await page.evaluate(async () => (await window.ErpSystemData.list('inventory/valuation-summary')).data[0]);
    assert.equal(summary.method, method);
    assert.equal(summary.difference, '0.00');
    assert.equal(Number(summary.inventoryValue), Number(summary.glValue));
    await checkLayout();

    stage = 'replenishment';
    await go('replenishment');
    await screen('replenishment').getByRole('button', { name: 'New reorder rule', exact: true }).click();
    for (const [key, id] of [['productId', fixture.itemId], ['warehouseId', fixture.reserve], ['supplierId', fixture.vendorId]]) {
      await field(key).selectOption(String(id));
    }
    for (const [key, value] of [['minQty', fifo ? '7' : '5'], ['maxQty', fifo ? '13' : '11'], ['multipleQty', '5'], ['unitCost', '8']]) {
      await field(key).fill(value);
    }
    await page.locator('[data-master-editor-save]').click();
    const suggestion = rowWith('replenishment', 'INV-E2E');
    await suggestion.getByText('10', { exact: true }).waitFor();
    await checkLayout();
    await screen('replenishment').getByRole('button', { name: 'Create draft purchase orders', exact: true }).click();
    await rowWith('purchase-orders', 'PO-REPL-').first().waitFor();
    const drafts = await page.evaluate(async ({ itemId, reserve }) => {
      const api = window.ErpSystemData;
      const orders = await api.list('purchasing/purchase-orders', { status: 'draft' });
      const matches = [];
      for (const order of orders.data.filter(row => row.warehouseId === reserve)) {
        const lines = await api.list('purchasing/purchase-order-lines', { orderId: order.id });
        if (lines.data.some(line => line.productId === itemId && Number(line.qty) === 10)) matches.push(order);
      }
      return matches;
    }, fixture);
    assert.equal(drafts.length, 1);
    assert.equal(drafts[0].supplierId, fixture.vendorId);
    assert.equal(drafts[0].status, 'draft');

    stage = 'persistent reload';
    await page.reload({ waitUntil: 'domcontentloaded' });
    await rowWith('purchase-orders', drafts[0].docNo).waitFor();
    await checkLayout();
    assert.deepEqual(errors, []);
    console.log(`PASS ${width}px ${method}: receipt, transfer, delivery at 8.00, GL difference 0.00, draft PO 10; console errors 0`);
  } catch (error) {
    console.error(`Inventory journey ${width}px ${method} failed at ${stage} (${page.url()})`, errors, await page.evaluate(() => ({
      mode: window.ErpSystemData?.mode,
      screen: document.querySelector('#viewRoot')?.dataset.screenRoute,
      text: document.querySelector('#viewRoot')?.innerText.slice(0, 800),
    })));
    throw error;
  } finally {
    await context.close();
  }
}

try {
  await waitForPreview();
  const browser = await chromium.launch({ headless: true });
  try {
    for (const width of [1440, 375]) {
      for (const method of ['average', 'fifo']) await runJourney(browser, width, method);
    }
  } finally {
    await browser.close();
  }
} finally {
  if (preview.exitCode === null && preview.signalCode === null) {
    preview.kill();
    await once(preview, 'exit');
  }
}
