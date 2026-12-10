#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const port = process.env.PASS10_E2E_PORT || '4398';
const base = `http://localhost:${port}`;
const web = new URL('../../web/', import.meta.url);
const screenshots = new URL('../../docs/screenshots/pass10/', import.meta.url);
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

async function capture(page, name, width) {
  if (process.env.ERP_CAPTURE_PASS10 !== '1') return;
  await mkdir(screenshots, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: new URL(`${name}-${width}.jpg`, screenshots).pathname, quality: 90, animations: 'disabled' });
}

async function assertTouchTarget(locator) {
  const bounds = await locator.boundingBox();
  assert(bounds && bounds.height >= 44 && bounds.width >= 44, `Touch target ${JSON.stringify(bounds)}`);
}

async function assertPageFits(page) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
}

async function finance(page, width, height) {
  const statement = page.locator('[data-financial-statement]');
  const cogs = statement.locator('.financial-account-row').getByText('销售成本', { exact: true });
  await cogs.waitFor();
  assert(!/Cost of Goods Sold/.test(await statement.innerText()));
  const run = page.locator('[data-financial-run]');
  const budget = page.getByRole('button', { name: '预算管理' });
  if (width === 375) {
    for (const button of [run, budget]) await assertTouchTarget(button);
  }
  await assertPageFits(page);
  const value = statement.locator('.financial-account-row .financial-cell.r').first();
  assert.equal(await value.evaluate(node => getComputedStyle(node).textAlign), 'right');

  await page.evaluate(() => {
    const reports = window.ErpSystemData.financeReports;
    const original = reports.profitLoss;
    reports.profitLoss = async function (filters) {
      await new Promise(resolve => { window.pass10ReleaseReport = resolve; });
      const result = await original(filters);
      reports.profitLoss = original;
      return { ...result, data: { ...result.data, sections: [] } };
    };
  });
  await run.click();
  await page.locator('[data-financial-run][aria-busy="true"][disabled]').waitFor();
  assert.equal(await statement.getAttribute('aria-busy'), 'true');
  await page.evaluate(() => window.pass10ReleaseReport());
  await statement.getByText('没有已过账损益活动', { exact: true }).waitFor();
  await run.click();
  await cogs.waitFor();
  assert.equal(await statement.getAttribute('aria-busy'), 'false');
  await capture(page, 'finance-pnl', width);

  await budget.click();
  const modal = page.getByRole('dialog', { name: '预算管理' });
  await modal.waitFor();
  const close = modal.getByRole('button', { name: '关闭' }).last();
  if (width === 375) await assertTouchTarget(close);
  const box = await modal.boundingBox();
  assert(box.height < height - 40 && box.width <= width, `Budget editor size ${JSON.stringify(box)}`);
  await close.click();
  await modal.waitFor({ state: 'hidden' });
}

async function sales(page, width) {
  await page.evaluate(() => navigate('sales-invoice'));
  await page.getByRole('heading', { name: /销售发票/ }).waitFor();
  await page.locator('#viewRoot').getByText('发票总额', { exact: true }).waitFor();
  const text = await page.locator('#viewRoot').innerText();
  assert(!/Invoice total|Invoice lines|Due date|No payments recorded/.test(text));
  await assertPageFits(page);
  const amount = page.locator('.docmain table.lines tbody .tnum').first();
  assert.equal(await amount.evaluate(node => getComputedStyle(node).textAlign), 'right');
  const pdf = page.locator('[data-invoice-pdf]');
  if (width === 375) {
    await assertTouchTarget(pdf);
    await assertTouchTarget(page.locator('[data-invoice-delivery]'));
  }
  await capture(page, 'sales-invoice', width);

  await page.evaluate(() => {
    const adapter = window.ErpSystemData;
    const original = adapter.get;
    adapter.get = async function (resource, id) {
      if (resource === 'sales/invoices') {
        await new Promise(resolve => { window.pass10ReleaseInvoice = resolve; });
        adapter.get = original;
      }
      return original(resource, id);
    };
  });
  await pdf.click();
  await page.locator('[data-invoice-pdf][aria-busy="true"][disabled]').waitFor();
  const downloaded = page.waitForEvent('download');
  await page.evaluate(() => window.pass10ReleaseInvoice());
  assert.match((await downloaded).suggestedFilename(), /\.pdf$/);
  await page.locator('[data-invoice-pdf]:not([aria-busy])').waitFor();
}

try {
  await waitForPreview();
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[1440, 900], [375, 812]]) {
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: width === 375,
        isMobile: width === 375, serviceWorkers: 'block' });
      try {
        const page = await context.newPage();
        page.setDefaultTimeout(60_000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => {
          if (message.type() === 'error' || message.text().startsWith('Missing i18n key')) errors.push(message.text());
        });
        await page.addInitScript(() => {
          localStorage.setItem('aria-lang', 'zh');
          localStorage.setItem('aria-setup-wizard-complete', '1');
          localStorage.setItem('aria-active-company-fn', 'C-SG');
          localStorage.setItem('aria-active-user-email', 'admin@acme.co');
          localStorage.setItem('aria-demo-auth', JSON.stringify({
            signedIn: true, email: 'admin@acme.co', at: new Date(0).toISOString(),
          }));
        });
        await page.goto(`${base}/#pnl`, { waitUntil: 'domcontentloaded' });
        await finance(page, width, height);
        await sales(page, width);
        assert.deepEqual(errors, [], `Browser errors at ${width}px`);
        console.log(`PASS finance and sales ${width}x${height}: localized empty state, delayed actions, compact dialog and 0 browser errors`);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
} finally {
  if (preview.exitCode === null) {
    preview.kill();
    await once(preview, 'exit');
  }
}
