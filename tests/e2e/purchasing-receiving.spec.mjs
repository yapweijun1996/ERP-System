#!/usr/bin/env node
/*
 * TASK-221 procurement receiving workflow.
 *
 * The audit creates and approves a purchase order, verifies the next receive
 * action on the approval detail, reviews warehouse/date/full line quantities,
 * posts the receipt, and checks that the goods-receipt register no longer
 * advertises unsupported partial receiving or QC controls.
 */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const WEB_DIR = path.join(ROOT, 'web');
const DIST_INDEX = path.join(WEB_DIR, 'dist', 'index.html');
const PORT = process.env.PURCHASING_RECEIVING_E2E_PORT || '4326';
const BASE_URL = `http://localhost:${PORT}`;
const TIMEOUT = 60000;

if (!existsSync(DIST_INDEX)) {
  console.error('web/dist/index.html not found. Run "npm run build:demo" first.');
  process.exit(1);
}

function waitForServer(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    (async function poll() {
      while (Date.now() < deadline) {
        try {
          const response = await fetch(url);
          if (response.ok) {
            resolve();
            return;
          }
        } catch {
          // Vite is still starting.
        }
        await new Promise((resume) => setTimeout(resume, 250));
      }
      reject(new Error(`${url} did not respond within ${timeoutMs}ms`));
    }());
  });
}

async function startPreview() {
  const viteBin = path.join(WEB_DIR, 'node_modules', '.bin', 'vite');
  if (!existsSync(viteBin)) throw new Error(`${viteBin} not found — run npm ci --prefix web first.`);
  const processHandle = spawn(viteBin, ['preview', '--port', PORT, '--strictPort'], {
    cwd: WEB_DIR,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  processHandle.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
  let exited = false;
  processHandle.on('exit', () => { exited = true; });
  try {
    await waitForServer(BASE_URL, 15000);
  } catch (error) {
    processHandle.kill();
    throw exited
      ? new Error(`vite preview exited before becoming ready. stderr:\n${stderr}`)
      : error;
  }
  return processHandle;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function runViewport(browser, viewport, company, taxRate, taxCode) {
  const context = await browser.newContext({
    viewport,
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  const browserErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') browserErrors.push(`[console.error] ${message.text()}`);
  });
  page.on('pageerror', (error) => browserErrors.push(`[pageerror] ${error.message}`));

  try {
    await page.addInitScript((companyFn) => {
      localStorage.setItem('aria-setup-wizard-complete', '1');
      localStorage.setItem('aria-active-company-fn', companyFn);
      localStorage.setItem('aria-active-user-email', 'admin@acme.co');
      localStorage.setItem('aria-lang', 'en');
      localStorage.setItem('aria-demo-auth', JSON.stringify({
        signedIn: true,
        email: 'admin@acme.co',
        at: new Date(0).toISOString(),
      }));
    }, company);
    await page.goto(`${BASE_URL}/?task221-e2e=${viewport.width}#new-purchase-order`, {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    await page.locator('#wSup').waitFor({ state: 'visible', timeout: TIMEOUT });
    const docNo = await page.locator('#viewRoot input[readonly][value^="PO-"]').inputValue();
    await page.locator('#wSup').selectOption({ index: 1 });
    await page.evaluate(() => {
      const adapter = window.ErpSystemData;
      const getTax = adapter.getPurchaseOrderTax.bind(adapter);
      const hold = new Promise(resolve => { window.releasePurchaseTax = resolve; });
      adapter.getPurchaseOrderTax = async (...args) => {
        await hold;
        return getTax(...args);
      };
    });
    await page.locator('#wNext').click();
    await page.locator('#wNext[aria-busy="true"]').waitFor({ state: 'visible' });
    assert(await page.locator('#wNext').isDisabled(), 'Tax lookup should prevent a second click');
    await page.evaluate(() => window.releasePurchaseTax());
    await page.locator('#wAdd').waitFor({ state: 'visible' });
    if (viewport.width === 375) {
      assert((await page.locator('#wAdd').boundingBox()).height >= 44, 'Add line touch target is under 44px');
    }
    await page.locator('#wAdd').click();
    await page.locator('.wPrice').fill('6');
    const estimate = await page.locator('#wTotals').innerText();
    assert(estimate.includes(taxRate), `Expected ${company} tax at ${taxRate}, got ${estimate}`);
    await page.locator('#wNext').click();
    await page.locator('#wCreate').waitFor({ state: 'visible', timeout: TIMEOUT });
    assert((await page.locator('#wizBody').innerText()).includes(docNo), 'PO review lost the draft document number');
    await page.evaluate(() => {
      const adapter = window.ErpSystemData;
      const original = adapter.create;
      const hold = new Promise((resolve) => { window.releasePoWrite = resolve; });
      window.poWrites = 0;
      adapter.create = async function (resource, ...args) {
        if (resource === 'purchasing/purchase-orders') {
          window.poWrites++;
          await hold;
        }
        return original.call(this, resource, ...args);
      };
    });
    await page.locator('#wCreate').click();
    assert(await page.locator('#wCreate').isDisabled(), 'Create PO must stay disabled while pending');
    assert((await page.locator('#wCreate').innerText()).includes('Creating PO'), 'The submit label should show progress');
    assert(await page.getByRole('status').filter({ hasText: 'Submitting for approval' }).isVisible(),
      'The pending write should have an announced status');
    assert(await page.locator('#wBack').isDisabled(), 'Back must stay disabled while pending');
    assert(await page.evaluate(() => window.poWrites) === 1, 'The pending write was dispatched more than once');
    await page.evaluate(() => window.releasePoWrite());
    await page.locator('#viewRoot[data-screen-route="purchase-orders"] [data-list-table]').waitFor({ state: 'visible', timeout: TIMEOUT });
    await page.locator('#toaster .toast').filter({ hasText: docNo }).waitFor({ state: 'visible' });
    const snapshot = await page.evaluate(async (no) => {
      const orders = await window.ErpSystemData.list('purchasing/purchase-orders');
      const order = orders.data.find((row) => row.docNo === no);
      const lines = await window.ErpSystemData.list('purchasing/purchase-order-lines', { orderId: order.id });
      const [line] = lines.data;
      return { code: line.taxCode, rate: Number(line.taxRate), tax: Number(line.taxAmount) };
    }, docNo);
    assert(snapshot.code === taxCode && snapshot.rate === Number.parseFloat(taxRate)
      && snapshot.tax === (taxCode === 'SV' ? 0.48 : 0.54), 'saved PO tax did not match the estimate');
    await page.evaluate(() => window.navigate('po-approvals'));
    const pendingRow = page.locator('[data-list-table] [data-row]').filter({ hasText: docNo });
    await pendingRow.waitFor({ state: 'visible', timeout: TIMEOUT });
    const pendingRowText = await pendingRow.innerText();
    assert(/Pending/i.test(pendingRowText), 'new purchase order was not submitted for approval');

    await pendingRow.click();
    await page.locator('[data-po-approve]').waitFor({ state: 'visible', timeout: TIMEOUT });
    await page.locator('[data-po-approve]').click();
    await page.locator('#poApprovalNote').fill('Approved for full receipt workflow verification.');
    await page.locator('[data-po-decision-confirm]').click();
    await page.locator('[data-po-receive]').waitFor({ state: 'visible', timeout: TIMEOUT });
    const approvalText = await page.locator('#viewRoot').innerText();
    assert(approvalText.includes('Receive goods'), 'approved PO detail does not expose the receive action');

    await page.locator('[data-po-receive]').click();
    await page.locator('[data-po-receive-warehouse]').waitFor({ state: 'visible', timeout: TIMEOUT });
    await page.locator('[data-po-receive-date]').waitFor({ state: 'visible', timeout: TIMEOUT });
    const review = await page.evaluate(() => ({
      warehouseOptions: document.querySelectorAll('[data-po-receive-warehouse] option').length,
      date: document.querySelector('[data-po-receive-date]')?.value || '',
      quantityInputs: document.querySelectorAll('[data-po-receive-confirm] ~ input[type="number"], [data-po-receive-confirm] input[type="number"]').length,
      modalText: document.querySelector('#modalEl')?.innerText || '',
    }));
    assert(review.warehouseOptions > 0, 'receive modal does not expose a warehouse choice');
    assert(/^\d{4}-\d{2}-\d{2}$/.test(review.date), 'receive modal does not expose a valid reviewable date');
    assert(review.quantityInputs === 0, 'receive modal exposes an unsupported editable partial quantity input');
    assert(/full purchase-order quantities|kuantiti penuh|完整数量|全数量|toàn bộ số lượng/i.test(review.modalText),
      'receive modal does not explain that the current contract posts full quantities');

    await page.locator('[data-po-receive-confirm]').click();
    await page.locator('[data-po-receive-confirm]').waitFor({ state: 'detached', timeout: TIMEOUT });
    await page.waitForFunction(
      () => document.querySelectorAll('[data-po-receive]').length === 0,
      null,
      { timeout: TIMEOUT },
    );
    await page.locator('[data-canonical-po-approval]').waitFor({ state: 'visible', timeout: TIMEOUT });
    assert(await page.locator('[data-po-receive]').count() === 0, 'receive action remains after full receipt is posted');

    await page.evaluate(() => window.navigate('goods-receipts'));
    await page.locator('[data-list-table]').waitFor({ state: 'visible', timeout: TIMEOUT });
    const registerText = await page.locator('[data-list-filters], [data-list-kpis], [data-list-table]').allTextContents();
    const registerContent = registerText.join(' ');
    assert(!/Pending QC|Open inspection|Partially received|Partial receiving/i.test(registerContent),
      'goods-receipt register still advertises unsupported partial/QC controls');

    await page.evaluate(() => window.navigate('purchase-orders'));
    const receivedOrder = page.locator('[data-list-table] [data-row]').filter({ hasText: docNo });
    await receivedOrder.locator('.transaction-row-menu').click();
    await page.locator('[data-list-menu-id="inv"]').click();
    const match = page.getByRole('dialog', { name: 'Match supplier invoice' });
    const invoiceNo = `SINV-MATCH-${docNo}`;
    await match.locator('[name="docNo"]').fill(invoiceNo);
    await match.locator('[name="qty"]').fill('2');
    await match.locator('[name="netAmount"]').fill('6.01');
    await match.locator('[name="taxAmount"]').fill(snapshot.tax.toFixed(2));
    const postInvoice = match.getByRole('button', { name: 'Match and post' });
    if (viewport.width === 375) {
      assert((await postInvoice.boundingBox()).height >= 44, 'Match and post touch target is under 44px');
    }
    await postInvoice.click();
    await match.getByRole('alert').filter({ hasText: 'The expected quantity is 1' }).waitFor();
    const unposted = await page.evaluate(async journalRef => {
      const { data } = await window.ErpSystemData.list('finance/gl-entries', { journalRef });
      return data.length;
    }, invoiceNo);
    assert(unposted === 0, 'Mismatch created an invoice journal');
    await match.locator('[name="qty"]').fill('1');
    await postInvoice.click();
    const invoiceRow = page.locator('[data-list-table] [data-row]').filter({ hasText: invoiceNo });
    await invoiceRow.getByText('Matched', { exact: true }).waitFor();
    await invoiceRow.click();
    await page.locator('[data-purchasing-detail="supplier-invoice"][data-journal-balanced="true"]').waitFor();
    const evidence = await page.evaluate(async no => {
      const { data } = await window.ErpSystemData.list('purchasing/supplier-invoices');
      return data.find(row => row.docNo === no)?.threeWayMatch;
    }, invoiceNo);
    assert(evidence.priceDifference === '0.01', 'Accepted tolerance was not saved with the invoice');

    const layout = await page.evaluate(() => ({
      documentWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    if (viewport.width <= 980) {
      assert(layout.scrollWidth <= layout.documentWidth + 1,
        `mobile horizontal overflow ${layout.scrollWidth}>${layout.documentWidth}`);
    }
    assert(browserErrors.length === 0, browserErrors.join('; '));
    console.log(`PASS purchasing: ${viewport.width}px approval → receipt → mismatch blocked → matched invoice and balanced GL`);
  } finally {
    await context.close();
  }
}

async function main() {
  const preview = await startPreview();
  const browser = await chromium.launch({ headless: true });
  try {
    await runViewport(browser, { width: 1440, height: 900 }, 'C-SG', '9% GST', 'SR');
    await runViewport(browser, { width: 375, height: 812 }, 'C-MY', '8% SST', 'SV');
  } finally {
    await browser.close();
    preview.kill();
  }
  console.log('Purchasing receiving and invoice matching E2E passed on desktop and mobile.');
}

main().catch((error) => {
  console.error(`FAIL purchasing receiving E2E: ${error.stack || error.message}`);
  process.exitCode = 1;
});
