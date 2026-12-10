#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const port = process.env.STOCK_COUNT_E2E_PORT || '4387';
const base = `http://localhost:${port}`;
const web = new URL('../../web/', import.meta.url);
const screenshots = new URL('../../docs/screenshots/stock-count/', import.meta.url);
const pass10Screenshots = new URL('../../docs/screenshots/pass10/', import.meta.url);
const preview = spawn(new URL('node_modules/.bin/vite', web).pathname, ['preview', '--port', port, '--strictPort'], {
  cwd: web, stdio: 'ignore',
});

async function waitForPreview() {
  for (let attempt = 0; attempt < 80; attempt++) {
    if (preview.exitCode !== null) throw new Error('Vite preview exited before startup');
    if ((await fetch(base).catch(() => null))?.ok) return;
    await delay(250);
  }
  throw new Error('Vite preview did not start');
}

async function runApproval(page, width) {
  await page.evaluate(() => navigate('stock-counts'));
  await page.getByRole('button', { name: '盘点审批设置' }).click();
  const policy = page.getByRole('dialog', { name: '盘点审批设置' });
  await policy.locator('[data-master-editor-input="threshold"]').fill('5.00');
  await policy.getByRole('button', { name: '保存', exact: true }).click();
  await policy.waitFor({ state: 'hidden' });

  const trackingType = width === 1440 ? 'lot' : 'serial';
  const fixture = await page.evaluate(async type => {
    const api = window.ErpSystemData;
    const { data: warehouse } = await api.create('inventory/warehouses', { code: 'APPROVAL-WH', name: '审批测试仓' });
    const { data: products } = await listAllPages('inventory/products');
    const product = products.find(row => row.sku === (type === 'lot' ? 'DEMO-SG-P020' : 'DEMO-SG-P037'));
    const { data: identity } = await (type === 'lot'
      ? api.create('inventory/lots', { productId: product.id, lotNo: 'LOT-298' })
      : api.create('inventory/serials', { productId: product.id, serialNo: 'SER-298' }));
    return { warehouseId: warehouse.id, productId: product.id, trackingId: identity.id };
  }, trackingType);
  await page.evaluate(() => navigate('stock-counts'));
  await page.getByRole('button', { name: '新建盘点' }).click();
  const field = key => page.locator(`[data-master-editor-input="${key}"]`);
  await field('warehouseId').selectOption(String(fixture.warehouseId));
  await field('productId').selectOption(String(fixture.productId));
  await field('trackingId').selectOption(String(fixture.trackingId));
  await field('reference').fill('盘点差异审批');
  await page.getByRole('button', { name: '开始盘点' }).click();

  const workspace = page.locator('[data-count-workspace]');
  const input = workspace.locator('[data-count-line]');
  if (trackingType === 'lot') await input.fill('2');
  else {
    assert((await input.boundingBox()).height >= 44);
    await input.selectOption({ label: '在库' });
  }
  const docNo = await page.locator('#viewRoot h1').innerText();
  await page.getByRole('button', { name: '差异预览' }).click();
  const preview = page.getByRole('dialog', { name: '差异预览' });
  await preview.getByRole('button', { name: '提交审批' }).click();
  await workspace.getByText('待审批', { exact: true }).waitFor();
  assert.equal(await workspace.getByRole('button', { name: '复核库存盘点' }).count(), 0);
  const pending = await page.evaluate(async no => {
    const api = window.ErpSystemData;
    const { data: counts } = await api.list('inventory/adjustments', { kind: 'count' });
    const count = counts.find(row => row.docNo === no);
    const { data: movements } = await api.list('inventory/stock-movements', { refType: 'inventory_adjustment', refId: count.id });
    const { data: journal } = await api.list('finance/gl-entries', { journalRef: no });
    return { count, movements, journal };
  }, docNo);
  assert.equal(pending.count.approvalThreshold, '5.00');
  assert.deepEqual(pending.movements, []);
  assert.deepEqual(pending.journal, []);
  if (process.env.ERP_CAPTURE_PASS10 === '1') {
    await mkdir(pass10Screenshots, { recursive: true });
    await page.waitForFunction(() => !document.querySelector('#toaster .toast'));
    await page.screenshot({ path: new URL(`stock-count-pending-${width}.jpg`, pass10Screenshots).pathname, quality: 90, animations: 'disabled' });
  }

  await page.evaluate(async id => {
    await window.ErpSystemData.switchUser('manager@acme.co');
    await navigate('stock-counts', { countId: id });
  }, pending.count.id);
  await workspace.getByRole('button', { name: '复核库存盘点' }).click();
  const review = page.getByRole('dialog', { name: '复核库存盘点' });
  const approve = review.getByRole('button', { name: '审批并过账' });
  await approve.waitFor();
  await page.waitForFunction(() => {
    const modal = document.querySelector('#modalEl.show');
    return modal && Number(getComputedStyle(modal).opacity) >= 0.99;
  });
  assert.match(await review.innerText(), trackingType === 'lot' ? /LOT-298/ : /SER-298/);
  if (width === 375) assert((await approve.boundingBox()).height >= 44);
  if (process.env.ERP_CAPTURE_PASS10 === '1') {
    await page.screenshot({ path: new URL(`stock-count-approval-${width}.jpg`, pass10Screenshots).pathname, quality: 90, animations: 'disabled' });
  }
  await approve.click();
  await workspace.getByText('已过账', { exact: true }).waitFor();
  await page.evaluate(() => window.ErpSystemData.switchUser('admin@acme.co'));
  const applied = await page.evaluate(async ({ id, docNo }) => {
    const api = window.ErpSystemData;
    const { data: movements } = await api.list('inventory/stock-movements', { refType: 'inventory_adjustment', refId: id });
    const { data: journal } = await api.list('finance/gl-entries', { journalRef: docNo });
    const { data: [summary] } = await api.list('inventory/valuation-summary');
    return { movements, journal, difference: summary.difference };
  }, { id: pending.count.id, docNo });
  assert.equal(applied.movements.length, 1);
  assert.equal(applied.movements[0][trackingType === 'lot' ? 'lotId' : 'serialId'], fixture.trackingId);
  assert.equal(applied.journal.length, 2);
  assert.equal(applied.journal.reduce((net, leg) => net + Number(leg.debit) - Number(leg.credit), 0), 0);
  assert.equal(applied.difference, '0.00');
}

async function runJourney(browser, width, height, counted, expectedImpact) {
  const context = await browser.newContext({
    viewport: { width, height }, hasTouch: width === 375, isMobile: width === 375, serviceWorkers: 'block',
  });
  const page = await context.newPage();
  const errors = [];
  page.setDefaultTimeout(90_000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' || message.text().startsWith('Missing i18n key')) errors.push(message.text());
  });
  try {
    await page.addInitScript(() => {
      localStorage.setItem('aria-lang', 'zh');
      localStorage.setItem('aria-setup-wizard-complete', '1');
      localStorage.setItem('aria-active-company-fn', 'C-SG');
      localStorage.setItem('aria-active-user-email', 'admin@acme.co');
      localStorage.setItem('aria-demo-auth', JSON.stringify({
        signedIn: true, email: 'admin@acme.co', at: new Date(0).toISOString(),
      }));
    });
    await page.goto(`${base}/#stock-counts`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: '库存盘点', exact: true }).waitFor();
    await page.locator('[data-list-empty]').getByText('暂无盘点记录', { exact: true }).waitFor();
    const fixture = await page.evaluate(async () => {
      const api = window.ErpSystemData;
      const { data: warehouse } = await api.create('inventory/warehouses', { code: 'COUNT-WH', name: '盘点测试仓' });
      const { data: product } = await api.create('inventory/products', {
        sku: 'COUNT-E2E', name: '测试物料', category: 'Components', uom: 'unit', standardCost: '6.50', reorderPoint: '0', reorderQty: '0',
      });
      const { data: opening } = await api.create('inventory/adjustments', {
        docNo: 'COUNT-E2E-OPENING', warehouseId: warehouse.id, adjustmentDate: workingPeriodEndDate(), reason: 'Test opening',
        lines: [{ productId: product.id, countedQty: '10' }],
      });
      await api.action('inventory/adjustments', opening.id, 'post', {}, 'stock-count-e2e-opening');
      const { data: [valuation] } = await api.list('inventory/valuation-summary');
      return { warehouseId: warehouse.id, productId: product.id, reconciliation: valuation.difference };
    });
    assert.equal(fixture.reconciliation, '0.00');
    await page.evaluate(() => navigate('stock-counts'));
    await page.getByRole('button', { name: '新建盘点' }).click();
    const field = key => page.locator(`[data-master-editor-input="${key}"]`);
    await field('warehouseId').selectOption(String(fixture.warehouseId));
    await field('productId').selectOption(String(fixture.productId));
    await field('reference').fill('仓库复盘');
    await page.getByRole('button', { name: '开始盘点' }).click();

    const countPage = page.locator('[data-count-workspace]');
    const input = countPage.locator('input[data-count-line]');
    const previewButton = page.getByRole('button', { name: '差异预览' });
    await input.fill(counted);
    const docNo = await page.locator('#viewRoot h1').innerText();
    assert.match(docNo, /^COUNT-/);
    assert.match(await countPage.innerText(), /盘点测试仓/);
    assert.match(await countPage.innerText(), /测试物料/);
    if (width === 375) {
      for (const locator of [input, previewButton]) {
        assert((await locator.boundingBox()).height >= 44);
      }
    }
    if (process.env.ERP_CAPTURE_STOCK_COUNT === '1') {
      await mkdir(screenshots, { recursive: true });
      await input.blur();
      await previewButton.evaluate(button => button.scrollIntoView({ block: 'center' }));
      await page.screenshot({ path: new URL(`count-${width}.jpg`, screenshots).pathname, quality: 88 });
    }

    await previewButton.click();
    const modal = page.getByRole('dialog', { name: '差异预览' });
    await modal.locator('[data-count-apply]').waitFor();
    await modal.evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
    const impact = new RegExp(Math.abs(Number(expectedImpact)).toFixed(2).replace('.', '\\.'));
    assert.match(await modal.locator('.sumrow').innerText(), impact);
    const before = await page.evaluate(async no => {
      const api = window.ErpSystemData;
      const { data: counts } = await api.list('inventory/adjustments', { kind: 'count' });
      const count = counts.find(row => row.docNo === no);
      const { data: lines } = await api.list('inventory/adjustment-lines', { adjustmentId: count.id });
      const { data: movements } = await api.list('inventory/stock-movements', { refType: 'inventory_adjustment', refId: count.id });
      return { count, line: lines[0], movements };
    }, docNo);
    assert.equal(Number(before.line.countedQty), Number(counted));
    assert.equal(before.line.valueImpact, expectedImpact);
    assert.equal(before.movements.length, 0);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert(overflow <= 1, `Page overflow at ${width}px`);
    const modalBounds = await modal.boundingBox();
    assert(modalBounds.x >= 0 && modalBounds.width <= width && modalBounds.y >= 0 && modalBounds.height <= height);
    if (process.env.ERP_CAPTURE_STOCK_COUNT === '1') {
      await page.screenshot({ path: new URL(`difference-${width}.jpg`, screenshots).pathname, quality: 88 });
    }

    await modal.locator('[data-count-apply]').click();
    await countPage.getByText('已过账', { exact: true }).waitFor();
    const after = await page.evaluate(async ({ id, docNo }) => {
      const api = window.ErpSystemData;
      const { data: movements } = await api.list('inventory/stock-movements', { refType: 'inventory_adjustment', refId: id });
      const { data: valuation } = await api.list('inventory/valuation-layers', { movementId: movements[0].id });
      const { data: journal } = await api.list('finance/gl-entries', { journalRef: docNo });
      const { data: [summary] } = await api.list('inventory/valuation-summary');
      const audit = await api.db.query(
        "select action from audit_log where master_fn=$1 and company_fn=$2 and entity='inventory/adjustments' and entity_id=$3 order by id",
        ['M1', 'C-SG', String(id)],
      );
      return { movements, valuation, journal, difference: summary.difference, audit: audit.rows.map(row => row.action) };
    }, { id: before.count.id, docNo });
    assert.equal(after.movements.length, 1);
    assert.equal(after.movements[0].direction, Number(counted) > 10 ? 'in' : 'out');
    assert.equal(Number(after.movements[0].qty), Math.abs(Number(counted) - 10));
    assert.equal(after.valuation[0].value, expectedImpact);
    assert.equal(after.journal.length, 2);
    assert.equal(after.journal.reduce((net, leg) => net + Number(leg.debit) - Number(leg.credit), 0), 0);
    assert.equal(after.difference, '0.00');
    assert.deepEqual(after.audit, ['create', 'save-count', 'post']);
    await page.getByRole('button', { name: '查看库存估值' }).click();
    await page.locator('[data-list-kpis] .so-kpi').filter({ hasText: '对账差额' }).getByText(/0\.00/).waitFor();
    await runApproval(page, width);
    assert.deepEqual(errors, [], `Browser errors at ${width}px`);
    console.log(`PASS stock count ${width}x${height}: ${expectedImpact}, tracked count approval, reconciliation ${after.difference}, 0 browser errors`);
  } finally {
    await context.close();
  }
}

try {
  await waitForPreview();
  const browser = await chromium.launch({ headless: true });
  try {
    await runJourney(browser, 1440, 900, '12', '13.00');
    await runJourney(browser, 375, 812, '7', '-19.50');
  } finally {
    await browser.close();
  }
} finally {
  if (preview.exitCode === null) {
    preview.kill();
    await once(preview, 'exit');
  }
}
