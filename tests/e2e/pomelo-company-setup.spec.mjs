import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:net';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const COMPANY = 'Pomelo STEM Pte Ltd';
const CODE = 'POMELOSTEMPTELTD';
const TIMEOUT = 60_000;
const output = process.env.POMELO_SETUP_SCREENSHOTS_DIR;
const reservation = createServer().listen(0, '127.0.0.1');
await once(reservation, 'listening');
const { port } = reservation.address();
await new Promise((resolve, reject) => reservation.close((error) => error ? reject(error) : resolve()));
const base = `http://127.0.0.1:${port}`;
const preview = spawn('./node_modules/.bin/vite', ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: new URL('../../web/', import.meta.url),
  stdio: ['ignore', 'ignore', 'inherit'],
});

async function screenshot(page, stage, viewport) {
  if (!output) return;
  await page.screenshot({ path: path.join(output, `pomelo-${stage}-${viewport.width}x${viewport.height}.png`), animations: 'disabled' });
}

async function checkPanel(page, selectors) {
  const result = await page.evaluate((ids) => {
    const body = document.querySelector('#wizStepBody');
    return {
      horizontalOverflow: Math.max(document.documentElement.scrollWidth - innerWidth, body.scrollWidth - body.clientWidth),
      onScreen: ids.every((id) => {
        const rect = document.getElementById(id).getBoundingClientRect();
        return rect.top >= 0 && rect.bottom <= innerHeight && rect.left >= 0 && rect.right <= innerWidth;
      }),
    };
  }, selectors);
  assert(result.horizontalOverflow <= 1, `Unexpected horizontal overflow: ${result.horizontalOverflow}px`);
  assert(result.onScreen, 'Expected all primary controls in view');
}

async function runSetup(browser, viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: viewport.width < 500 });
  const page = await context.newPage();
  const errors = [];
  page.setDefaultTimeout(TIMEOUT);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.addInitScript(() => localStorage.setItem('aria-lang', 'zh'));
  try {
    await page.goto(`${base}/?pomelo_mock=1`, { waitUntil: 'domcontentloaded' });
    const signIn = page.getByRole('button', { name: '使用 Pomelo 登录', exact: true });
    const showcase = page.getByRole('button', { name: '仅在此浏览器试用示例', exact: true });
    await signIn.waitFor();
    assert.match(await signIn.getAttribute('class'), /\bprimary\b/);
    assert.match(await showcase.getAttribute('class'), /\bsoft\b/);
    assert.equal(await page.locator('#wizMaster').count(), 0);
    await checkPanel(page, ['wizPomeloSignIn', 'wizardShowcase']);
    await screenshot(page, 'sign-in', viewport);

    await signIn.click();
    const confirm = page.getByRole('heading', { name: '确认公司资料' });
    await confirm.waitFor();
    assert.equal(await page.getByLabel('组织名称', { exact: true }).inputValue(), COMPANY);
    assert.equal(await page.locator('#wizOrganizationCode').inputValue(), CODE);
    assert.equal(await page.getByLabel('公司名称', { exact: true }).inputValue(), COMPANY);
    assert.equal(await page.getByRole('radio', { name: '马来西亚' }).getAttribute('aria-checked'), 'true');
    assert.equal(await page.locator('#wizStepBody').getByText('MYR', { exact: true }).isVisible(), true);
    await checkPanel(page, ['wizMaster', 'wizOrganizationCode', 'wizCompany', 'wizCountrySeg', 'wizNext']);
    await screenshot(page, 'confirm-company', viewport);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await confirm.waitFor();
    assert.equal(await signIn.count(), 0);

    const edited = viewport.width > 500;
    if (edited) {
      await page.locator('#wizMaster').fill('Pomelo Test Group');
      await page.locator('#wizOrganizationCode').fill('POMELOTEST');
      await page.locator('#wizCompany').fill('Pomelo Test Singapore');
      await page.getByRole('radio', { name: '新加坡' }).click();
      assert.equal(await page.locator('#wizCompany').inputValue(), 'Pomelo Test Singapore');
      assert.equal(await page.locator('#wizStepBody').getByText('SGD', { exact: true }).isVisible(), true);
    }
    await page.locator('#wizNext').click();
    assert.equal(await page.locator('#wizAdminName').inputValue(), '');
    assert.equal(await page.locator('#wizAdminUsername').inputValue(), 'admin.pomelostempteltd');
    assert.equal(await page.locator('#wizAdminEmail').inputValue(), '');
    assert.equal(await page.locator('#wizAdminPassword').inputValue(), '');
    await page.locator('#wizAdminName').fill('ERP Test Administrator');
    await page.locator('#wizAdminEmail').fill('erp-admin@example.test');
    await page.locator('#wizGeneratePassword').click();
    for (const selector of ['#wizModuleSeg', '#wizProvider', '#wizFinish']) {
      await page.locator('#wizNext').click();
      await page.locator(selector).waitFor();
    }
    const documentStart = await page.evaluate(() => performance.timeOrigin);
    await page.locator('#wizFinish').click();
    const dashboard = page.locator('#app[aria-hidden="false"] #viewRoot[data-screen-route="dashboard"]');
    await dashboard.waitFor();
    assert.equal(await page.evaluate(() => performance.timeOrigin), documentStart);
    const getWorkspace = () => page.evaluate(() => ({
      company: DB.company.name, currency: DB.company.currency,
      organization: DB.erpSystem.master.name, code: DB.erpSystem.master.login_code,
      pomeloCompanyId: DB.erpSystem.master.pomelo_company_id,
    }));
    const expected = {
      company: edited ? 'Pomelo Test Singapore' : COMPANY,
      currency: edited ? 'SGD' : 'MYR',
      organization: edited ? 'Pomelo Test Group' : COMPANY,
      code: edited ? 'POMELOTEST' : CODE,
      pomeloCompanyId: 'mock-company',
    };
    assert.deepEqual(await getWorkspace(), expected);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await dashboard.waitFor();
    assert.deepEqual(await getWorkspace(), expected);

    if (edited) {
      // A second tab replaced the active Pomelo company at the same origin.
      await page.evaluate(() => {
        const key = 'erp.pomelo-session.v1';
        const session = JSON.parse(localStorage.getItem(key));
        session.account.company_id = 'different-company';
        session.account.company_name = 'Different Pomelo Company';
        localStorage.setItem(key, JSON.stringify(session));
        window.dispatchEvent(new StorageEvent('storage', { key }));
      });
      await page.getByRole('heading', { name: '此工作区已关联其他公司' }).waitFor();
      assert.equal(await dashboard.isVisible(), false);
      assert.equal(await page.locator('#wizCompany').count(), 0);
      await showcase.click();
      await dashboard.waitFor();
      assert.deepEqual(await getWorkspace(), { ...expected, company: 'Acme Singapore', currency: 'SGD' });
      await page.locator('#ctxCompany').click();
      assert.doesNotMatch(await page.locator('#companyMenu').innerText(), /Pomelo Test/);
      assert.equal(await page.locator('#companyMenu [data-co-action="master"]').count(), 0);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await dashboard.waitFor();
      assert.deepEqual(await getWorkspace(), { ...expected, company: 'Acme Singapore', currency: 'SGD' });
    }
    assert.deepEqual(errors, []);
    console.log(`PASS Pomelo setup ${viewport.width}x${viewport.height}${edited ? ' with edits and cross-company sample entry' : ''}`);
  } finally {
    await context.close();
  }
}

async function checkOsEntry(browser) {
  const page = await browser.newPage({ serviceWorkers: 'block' });
  const osUrl = new URL('http://localhost:4197/');
  const appOrigin = base.replace('127.0.0.1', 'localhost');
  const bridgeToken = 'local-os-fixture';
  let popups = 0;
  page.on('popup', () => { popups += 1; });
  await page.addInitScript(() => {
    localStorage.setItem('erp.pomelo-session.v1', JSON.stringify({
      tokens: { accessToken: 'local-standalone-fixture', expiresAt: Date.now() + 900_000 },
      account: { company_id: 'cached-company', company_name: 'Cached standalone company' },
    }));
  });
  const osServer = createHttpServer((_, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html' });
    response.end(`<script>
      addEventListener('message', (event) => {
        if (event.origin !== ${JSON.stringify(appOrigin)} || event.data?.type !== 'hello') return;
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = ({ data }) => {
          const token = { accessToken: ${JSON.stringify(bridgeToken)}, expiresAt: Date.now() + 900000 };
          port1.postMessage({ v: 1, id: data.id, ok: true, data: data.type === 'token.get' ? token : {} });
        };
        event.source.postMessage({ pomeloOs: 1, type: 'welcome' }, event.origin, [port2]);
      });
    </script><iframe src="${appOrigin}/?host=os" title="ERP" style="width:100%;height:800px"></iframe>`);
  });
  await page.route('https://app.pomelostem.com/apps/api/v1/me', (route) => {
    const headers = { 'Access-Control-Allow-Origin': appOrigin, 'Access-Control-Allow-Headers': 'authorization' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const fromBridge = route.request().headers().authorization === `Bearer ${bridgeToken}`;
    return route.fulfill({ headers, json: fromBridge
      ? { company_id: 'os-company', company_name: COMPANY, company_slug: 'pomelo-os', company_country: 'SG', company_currency: 'SGD' }
      : { company_id: 'cached-company', company_name: 'Cached standalone company' },
    });
  });
  try {
    osServer.listen(Number(osUrl.port), '127.0.0.1');
    await once(osServer, 'listening');
    await page.goto(osUrl.href);
    const frame = page.frameLocator('iframe');
    await frame.getByRole('heading', { name: 'Confirm company details' }).waitFor({ timeout: TIMEOUT });
    assert.equal(await frame.locator('#wizCompany').inputValue(), COMPANY);
    assert.equal(await frame.locator('#wizOrganizationCode').inputValue(), 'POMELOOS');
    assert.equal(await frame.getByRole('radio', { name: 'Singapore' }).getAttribute('aria-checked'), 'true');
    assert.equal(popups, 0);
    console.log('PASS Pomelo OS bridge reaches company confirmation with no popup');
  } finally {
    await page.close();
    osServer.close();
  }
}

async function checkPagesEntry(browser) {
  const page = await browser.newPage({ serviceWorkers: 'block' });
  const url = `${base}/?pomelo_mock=1&pages=1`;
  await page.route(url, async (route) => {
    const response = await route.fetch();
    const html = (await response.text()).replace('</head>', '<meta name="erp-host" content="github-pages"></head>');
    await route.fulfill({ response, body: html });
  });
  try {
    await page.goto(url);
    await page.getByRole('heading', { name: 'Choose your language' }).waitFor({ timeout: TIMEOUT });
    assert.equal(await page.locator('#wizPomeloSignIn').count(), 0);
    await page.locator('#wizNext').click();
    assert.equal(await page.locator('#wizMaster').inputValue(), 'Acme Group');
    console.log('PASS GitHub Pages keeps the existing wizard even with local mock sign-in enabled');
  } finally {
    await page.close();
  }
}

let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 100 && !ready; attempt += 1) {
    ready = await fetch(base).then((response) => response.ok, () => false);
    if (!ready) await delay(150);
  }
  assert(ready, 'Built Demo did not start');
  if (output) await mkdir(output, { recursive: true });
  browser = await chromium.launch();
  await runSetup(browser, { width: 1440, height: 900 });
  await runSetup(browser, { width: 375, height: 812 });
  await checkOsEntry(browser);
  await checkPagesEntry(browser);
} finally {
  await browser?.close();
  preview.kill('SIGTERM');
}
