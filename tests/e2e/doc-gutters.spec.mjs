import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../../', import.meta.url));
const url = 'http://127.0.0.1:4392/';
const routes = [
  { route: 'sales-order', params: { no: 'SO-2' } },
  { route: 'work-order', params: {} },
  { route: 'quotation', params: {} },
  { route: 'delivery-order', params: {} },
  { route: 'sales-invoice', params: {} },
  { route: 'supplier-invoice', params: {} },
];
const viewports = [
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
  { width: 375, height: 812 },
];
const preview = spawn(process.execPath, [
  fileURLToPath(new URL('../../web/node_modules/vite/bin/vite.js', import.meta.url)),
  'preview', '--host', '127.0.0.1', '--port', '4392', '--strictPort',
], { cwd: root + '/web', stdio: 'ignore' });
let browser;
let failures = 0;
try {
  let serving = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    assert.equal(preview.exitCode, null, 'vite preview exited before becoming ready');
    try { serving = (await fetch(url)).ok; } catch {}
    if (serving) break;
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  assert.ok(serving, 'vite preview did not become ready on port 4392');
  browser = await chromium.launch({
    headless: true,
    ...(process.env.DEMO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.DEMO_CHROMIUM_EXECUTABLE } : {}),
  });
  const context = await browser.newContext({ viewport: viewports[0], serviceWorkers: 'block' });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('console', message => { if (message.type() === 'error') errors.push({ type: 'console', message: message.text() }); });
  page.on('pageerror', error => errors.push({ type: 'pageerror', message: error.message }));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.ErpSystemData?.databaseReady === true, null, { timeout: 180000 });
  await page.evaluate(() => localStorage.setItem('aria-setup-wizard-complete', '1'));
  // Re-enter the login surface after the first-boot wizard, retaining the seeded DB.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.ErpSystemData?.databaseReady === true, null, { timeout: 180000 });
  await page.waitForFunction(() => {
    const button = document.querySelector('#loginShowcase');
    return button && !button.disabled;
  });
  await page.locator('#loginShowcase').click();
  await page.locator('#globalSearch').waitFor({ timeout: 180000 });

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    for (const target of routes) {
      let metrics;
      let failure;
      try {
        // The real router writes #route and retains params separately; query-string
        // hashes do not implement the sales-order {no} contract.
        await page.evaluate(async ({ route, params }) => {
          if (!await window.navigate(route, params)) throw new Error(`Navigation failed: ${route}`);
        }, target);
        await page.locator('#viewRoot .docpage').waitFor();
        await page.evaluate(async () => {
          await document.fonts.ready;
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        });
        metrics = await page.evaluate(() => {
          const doc = document.querySelector('#viewRoot .docpage');
          const child = doc.firstElementChild;
          const wrap = doc.closest('.docwrap');
          const master = doc.closest('.master');
          const pagehead = master.querySelector('.pagehead');
          const breadcrumb = pagehead?.querySelector('.crumb') || doc.querySelector('.crumb');
          if (!child || !wrap || !breadcrumb) throw new Error('Missing document content, wrapper or breadcrumb');
          const bounds = child.getBoundingClientRect();
          const wrapLeft = wrap.getBoundingClientRect().left + wrap.clientLeft;
          const wrapRight = wrapLeft + wrap.clientWidth;
          // Older invoice documents put their breadcrumb inside the document.
          // Check the independent shell gutter too, so a narrow centred document
          // cannot pass merely because its own breadcrumb shares its left edge.
          const gutter = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--page-gutter'));
          return {
            hash: location.hash,
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth,
            contentWidth: wrap.clientWidth,
            left: bounds.left,
            breadcrumbLeft: breadcrumb.getBoundingClientRect().left,
            reference: pagehead ? 'pagehead' : 'inline-breadcrumb',
            expectedLeft: wrapLeft + gutter,
            leftGutter: bounds.left - wrapLeft,
            rightGutter: wrapRight - bounds.right,
          };
        });
        assert.equal(metrics.hash, `#${target.route}`, 'route must remain on the requested document');
        assert.ok(metrics.scrollWidth <= metrics.innerWidth + 1, 'page has horizontal overflow');
        if (viewport.width >= 1280) {
          assert.ok(Math.abs(metrics.leftGutter - metrics.rightGutter) <= 2, 'document gutters are asymmetric');
          assert.ok(Math.abs(metrics.left - metrics.breadcrumbLeft) <= 16, 'document and breadcrumb left edges differ');
          assert.ok(Math.abs(metrics.left - metrics.expectedLeft) <= 16, 'document does not use the shell gutter');
        }
        assert.equal(errors.length, 0, 'browser console/page errors occurred');
      } catch (error) {
        failures++;
        failure = error.message;
      }
      console.log(JSON.stringify({ ...target, viewport, status: failure ? 'FAIL' : 'PASS', metrics, errors: [...errors], ...(failure ? { failure } : {}) }));
    }
  }
  assert.equal(failures, 0, `${failures} document gutter scenarios failed`);

  await page.evaluate(async () => {
    window.print = () => { window.printInvoked = true; };
    await window.navigate('sales-order', { no: 'SO-2' });
  });
  const orderNo = await page.locator('#viewRoot .dnum').innerText();
  await page.locator('[data-so-print]').click();
  await page.waitForFunction(() => window.printInvoked);
  await page.emulateMedia({ media: 'print' });
  const print = page.locator('.sales-print-document');
  assert.ok(await print.isVisible(), 'browser print should show the document');
  assert.ok(!(await page.locator('#viewRoot').isVisible()), 'print should omit application chrome');
  assert.ok((await print.locator('h1').innerText()).endsWith(orderNo), 'print selected a different order');
  assert.ok(await print.locator('tbody tr').count(), 'printed order is missing its lines');
  assert.equal(new URL(page.url()).hash, '#sales-order');
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await page.emulateMedia({ media: 'screen' });

  await page.evaluate(() => window.navigate('sales-invoice'));
  const invoiceNo = await page.locator('#viewRoot .dnum').innerText();
  const download = page.waitForEvent('download');
  await page.locator('[data-invoice-pdf]').click();
  const file = await download;
  assert.equal(file.suggestedFilename(), `${invoiceNo}.pdf`);
  const pdf = await PDFDocument.load(await readFile(await file.path()));
  assert.ok(pdf.getTitle().endsWith(invoiceNo) && pdf.getPageCount() > 0);
  assert.equal(new URL(page.url()).hash, '#sales-invoice');
  assert.deepEqual(errors, []);
  console.log('PASS selected sales order print and invoice PDF download');

  const linked = await page.evaluate(async () => {
    const adapter = window.ErpSystemData;
    const delivery = (await adapter.list('sales/deliveries', { status: 'delivered', limit: 1 })).data[0];
    const invoice = (await adapter.get('sales/invoices', delivery.invoiceId)).data;
    await window.navigate('sales-invoice', { no: invoice.docNo });
    return delivery.docNo;
  });
  const reverseLink = page.locator('[data-invoice-delivery]');
  assert.equal(await reverseLink.innerText(), linked);
  await reverseLink.click();
  await page.waitForFunction(() => location.hash === '#delivery-order' &&
    document.querySelector('#viewRoot .dnum')?.textContent.trim(), null);
  assert.equal((await page.locator('#viewRoot .dnum').innerText()).trim(), linked);

  const serviceInvoice = await page.evaluate(async () => {
    const adapter = window.ErpSystemData;
    const buyer = (await adapter.list('sales/customers', { limit: 1 })).data[0];
    const warehouse = (await adapter.list('inventory/warehouses', { limit: 1 })).data[0];
    const order = (await adapter.create('sales/orders', {
      docNo: 'SO-UX-SERVICE', customerId: buyer.id, currency: 'SGD', orderDate: '2026-06-30',
      lines: [{ lineType: 'non_stock', description: 'Installation', qty: 1, unitPrice: 15, taxCode: 'SR' }],
    })).data;
    await adapter.action('sales/orders', order.orderId, 'approve', { note: 'Approved for service invoice verification' }, 'service-order-approve');
    const invoice = (await adapter.action('sales/orders', order.orderId, 'confirm',
      { warehouseId: warehouse.id }, 'service-order-confirm')).data;
    await window.navigate('sales-invoice', { no: invoice.invDocNo });
    return invoice.invDocNo;
  });
  assert.equal((await page.locator('#viewRoot .dnum').innerText()).trim(), serviceInvoice);
  assert.ok(await page.locator('[data-invoice-no-delivery]').isVisible());
  assert.equal(await page.locator('[data-invoice-delivery]').count(), 0);
  assert.deepEqual(errors, []);
  console.log('PASS stock invoice delivery link and service invoice without delivery');
} finally {
  try { await browser?.close(); } finally { preview.kill('SIGTERM'); }
}
