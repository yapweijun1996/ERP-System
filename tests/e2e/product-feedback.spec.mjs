import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const ISSUER = 'https://app.pomelostem.com';
const COMPANY = 'feedback-demo';
const COMPANY_NAME = 'Kuala Lumpur & Singapore Trading Operations';
const TOKEN = 'demo-browser-pomelo-feedback-token';
const IMAGE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/2ioAAAAASUVORK5CYII=', 'base64');
const texts = {
  en: ['Send feedback', 'My feedback'], ms: ['Hantar maklum balas', 'Maklum balas saya'],
  zh: ['发送反馈', '我的反馈'], ja: ['フィードバックを送信', '自分のフィードバック'], vi: ['Gửi phản hồi', 'Phản hồi của tôi'],
};
const portReservation = createServer().listen(0, '127.0.0.1');
await once(portReservation, 'listening');
const { port } = portReservation.address();
await new Promise((resolve, reject) => portReservation.close((error) => error ? reject(error) : resolve()));
const base = `http://127.0.0.1:${port}`;
const preview = spawn('./node_modules/.bin/vite', ['preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
  cwd: new URL('../../web/', import.meta.url), stdio: ['ignore', 'ignore', 'inherit'],
});
let browser;
let navigation = 0;

async function boot(page, query = '', route = 'dashboard') {
  const params = new URLSearchParams(query);
  params.set('feedback-e2e', String(++navigation));
  await page.goto(`${base}/?${params}#${route}`);
  await page.locator('#app[aria-hidden="false"]').waitFor();
  await page.locator(`#viewRoot[data-screen-route="${route}"]`).waitFor();
  await page.waitForFunction(() => typeof window.ErpFeedbackForm?.parseTicketReport === 'function');
}

async function open(page, name = texts.en[0]) {
  await page.locator('#avatarBtn').click();
  await page.locator('#acctMenu').getByRole('button', { name }).click();
  const dialog = page.getByRole('dialog', { name, exact: true });
  await dialog.waitFor();
  return dialog;
}

async function noOverflow(page) {
  const metrics = await page.evaluate(() => {
    const modal = document.querySelector('.feedback-modal');
    const body = modal?.querySelector('.modal-body');
    return {
      page: document.documentElement.scrollWidth - window.innerWidth,
      modal: modal ? modal.scrollWidth - modal.clientWidth : 0,
      body: body ? body.scrollWidth - body.clientWidth : 0,
    };
  });
  for (const [surface, overflow] of Object.entries(metrics)) assert(overflow <= 1, `${surface} overflowed by ${overflow}px`);
}

try {
  let ready = false;
  for (let attempt = 0; attempt < 100 && !ready; attempt += 1) {
    ready = await fetch(base).then((response) => response.ok, () => false);
    if (!ready) await delay(150);
  }
  assert(ready, 'Built Demo did not start');
  browser = await chromium.launch();
  for (const width of [1440, 375]) {
    const page = await browser.newPage({ viewport: { width, height: 840 }, serviceWorkers: 'block' });
    page.setDefaultTimeout(35_000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`${message.location().url} ${message.text()}`);
    });
    const requests = [];
    const cors = {
      'Access-Control-Allow-Origin': base,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, Idempotency-Key',
    };
    await page.route(`${ISSUER}/**`, async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: cors });
      } else if (url.pathname === '/apps/api/v1/me') {
        await route.fulfill({ headers: cors, json: {
          sub: 'feedback-demo-actor', company_id: 'feedback-demo-company-id', company_slug: COMPANY,
          company_name: COMPANY_NAME, app_id: 'erp', role: 'owner',
          scopes: ['pomelo.read', 'pomelo.tickets.report'],
        } });
      } else if (url.pathname === '/mcp/c/' + COMPANY) {
        const rpc = request.postDataJSON();
        requests.push({ rpc, headers: request.headers() });
        await route.fulfill({ headers: cors, json: {
          jsonrpc: '2.0', id: rpc.id, result: { ticket: { id: `demo-${width}`, number: 'TK-0421', status: 'open' } },
        } });
      } else {
        await route.fulfill({ status: 204, headers: cors });
      }
    });
    await page.addInitScript(() => {
      localStorage.setItem('aria-setup-wizard-complete', '1');
      localStorage.setItem('aria-demo-auth', JSON.stringify({ signedIn: true, email: 'admin@acme.co', at: new Date(0).toISOString() }));
    });

    await boot(page);
    assert.equal(await page.evaluate(() => window.PomeloSession.signInOpen), false);
    let dialog = await open(page);
    assert.equal(await dialog.getByRole('button', { name: 'Send feedback' }).isDisabled(), true);
    assert.match(await dialog.getByRole('status').innerText(), /sign-in is currently closed/);
    assert.equal(await dialog.getByLabel('Page URL (optional)').inputValue(), base + '/#dashboard');
    const subject = `Responsive editor at ${width}px`;
    await dialog.getByLabel('Subject').fill(subject);
    await dialog.getByLabel('Description').fill('The screen is hard to read. password=do-not-send and person@example.test');
    await dialog.getByLabel('Type').selectOption('bug');
    await noOverflow(page);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.activeElement?.id === 'avatarBtn');
    await boot(page, '?pomelo_mock=1');
    dialog = await open(page);
    assert.equal(await dialog.getByLabel('Subject').inputValue(), subject);
    assert.equal(await dialog.getByLabel('Type').inputValue(), 'bug');
    assert.match(await dialog.getByLabel('Description').inputValue(), /\[redacted\]/);
    assert.equal(await dialog.getByRole('button', { name: 'Send feedback' }).isDisabled(), true);
    assert.match(await dialog.getByRole('status').innerText(), /Sign in to Pomelo to send feedback/);
    await dialog.getByRole('button', { name: 'Sign in with Pomelo' }).click();
    await page.waitForFunction(() => window.PomeloSession.isSignedIn());
    assert.equal(await dialog.getByRole('button', { name: 'Send feedback' }).isEnabled(), true);

    for (const [locale, [send]] of Object.entries(texts)) {
      await page.evaluate((value) => setLang(value), locale);
      const translated = page.getByRole('dialog', { name: send, exact: true });
      await translated.waitFor();
      assert.equal(await translated.locator('#feedback-subject').inputValue(), subject);
      await noOverflow(page);
    }
    await page.evaluate(() => setLang('en'));
    dialog = page.getByRole('dialog', { name: 'Send feedback', exact: true });
    const fileInput = dialog.getByLabel('Screenshots (optional)');
    await fileInput.setInputFiles([{ name: 'too-large.png', mimeType: 'image/png', buffer: Buffer.alloc(513 * 1024) }]);
    assert.match(await dialog.getByRole('status').innerText(), /Choose up to 3 valid images/);
    const attachment = { name: 'editor.png', mimeType: 'image/png', buffer: IMAGE };
    await fileInput.setInputFiles([attachment, { ...attachment, name: 'extra.png' }]);
    const attachments = dialog.locator('.feedback-file-list li');
    assert.equal(await attachments.count(), 2);
    await attachments.last().getByRole('button', { name: 'Remove' }).click();
    assert.equal(await attachments.count(), 1);
    await noOverflow(page);
    await dialog.getByRole('button', { name: 'Send feedback' }).click();
    const sent = page.getByRole('dialog', { name: 'Feedback sent', exact: true });
    await sent.waitFor();
    const ticketUrl = `${ISSUER}/app/tickets/demo-${width}`;
    assert.equal(await sent.getByRole('link', { name: 'TK-0421' }).getAttribute('href'), ticketUrl);
    assert.equal(requests.length, 1);
    const [{ rpc, headers }] = requests;
    assert.equal(rpc.method, 'tools/call');
    assert.equal(rpc.params.name, 'report_ticket');
    assert.equal(headers['idempotency-key'], rpc.id);
    assert.ok(headers.authorization?.startsWith('Bearer '));
    assert.ok(!JSON.stringify(rpc).includes('do-not-send'));
    assert.ok(!JSON.stringify(rpc).includes('person@example.test'));
    assert.deepEqual(rpc.params.arguments.screenshots, [{ filename: 'editor.png', mimeType: 'image/png', data: IMAGE.toString('base64') }]);
    assert.equal(rpc.params.arguments.pageUrl, base + '/#dashboard');
    assert.equal(rpc.params.arguments.subject, subject);
    assert.equal(rpc.params.arguments.kind, 'bug');
    await noOverflow(page);
    await sent.getByRole('button', { name: 'Close', exact: true }).last().click();
    await boot(page, '?pomelo_mock=1', 'settings');
    const settings = page.locator('#set-feedback');
    if (width === 375) await settings.scrollIntoViewIfNeeded();
    else await page.getByRole('button', { name: 'My feedback', exact: true }).click();
    const linked = settings.getByRole('link', { name: 'TK-0421' });
    try {
      await linked.waitFor({ timeout: 10_000 });
    } catch (error) {
      const diagnostic = await page.evaluate(async () => {
        const adapter = window.ErpSystemData;
        return {
          status: document.querySelector('.feedback-list-message')?.textContent,
          mode: adapter.mode,
          signedIn: window.PomeloSession.isSignedIn(),
          stored: (await adapter.db.query('select id, master_fn, company_fn, ticket_number from feedback_reference')).rows,
          scoped: await adapter.listFeedback().catch((error) => ({ code: error.code ?? error.name })),
        };
      });
      throw new Error('Feedback history did not render: ' + JSON.stringify(diagnostic), { cause: error });
    }
    assert.equal(await linked.getAttribute('href'), ticketUrl);
    assert.match(await settings.innerText(), new RegExp(subject));
    assert.match(await settings.innerText(), /Open/);
    await noOverflow(page);

    await page.evaluate((token) => {
      const session = JSON.parse(localStorage.getItem('erp.pomelo-session.v1'));
      if (session) localStorage.setItem('erp.pomelo-session.v1', JSON.stringify({ ...session, tokens: { ...session.tokens, accessToken: token } }));
    }, TOKEN);
    // The seeded token above is a different bearer for the same verified account.
    await boot(page, '', 'settings');
    await page.locator('#set-feedback').getByRole('link', { name: 'TK-0421' }).waitFor();
    const account = page.locator('#pomeloAccountBtn');
    await page.waitForFunction(name => window.PomeloSession.getAccount()?.company_name === name, COMPANY_NAME);
    await account.click();
    const accountMenu = page.getByRole('menu', { name: 'Pomelo account' });
    assert.equal(await accountMenu.locator('#pomeloMenuCompany').innerText(), COMPANY_NAME);
    assert.match(await accountMenu.locator('#pomeloMenuCredit').innerText(), /AI credit/);
    const accountBounds = await accountMenu.boundingBox();
    assert(accountBounds.x >= 0 && accountBounds.x + accountBounds.width <= width + 1);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.activeElement?.id === 'pomeloAccountBtn');
    const topbar = page.locator('.topbar');
    assert.equal(await topbar.getByRole('button', { name: 'Account', exact: true }).count(), 1);
    assert.equal(await topbar.getByRole('button', { name: 'Notifications', exact: true }).count(), 1);
    assert.equal(requests.length, 1);
    assert.deepEqual(errors, []);
    console.log(`Product feedback passed at ${width}px (five languages, draft, attachment, ticket and persisted list)`);
    await page.close();
  }
} finally {
  if (browser) await browser.close();
  const exit = once(preview, 'exit');
  if (preview.exitCode === null && preview.signalCode === null) {
    preview.kill();
    await exit;
  }
}
