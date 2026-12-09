import assert from 'node:assert/strict';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const phase = process.argv[2] ?? 'before';
const pass2 = phase === 'pass2';
const pass2Captures = new Set([
  'd-dashboard', 'd-gl-healthy', 'e6b-quotation-targets', 'e10-order-draft',
  'e14a-invoice-delivery', 'f4-po-review', 'f5-po-create-pending',
  'h2-staff-detail', 'i1-language-menu', 'k-my-po-review',
]);
const origin = process.env.UX_ORIGIN || 'http://127.0.0.1:4300';
const issuer = 'https://app.pomelostem.com';
const browser = await chromium.launch();
const widths = process.env.UX_WIDTH ? [Number(process.env.UX_WIDTH)] : [1440, 375];

try {
  for (const width of widths) {
    const mobile = width === 375;
    const directory = `ux-shots/${phase}/${width}`;
    await mkdir(directory, { recursive: true });
    const context = await browser.newContext({
      viewport: { width, height: mobile ? 812 : 900 }, isMobile: mobile, hasTouch: mobile,
      serviceWorkers: 'allow', locale: 'en-SG',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    const results = { viewport: page.viewportSize(), errors: [], steps: {}, boot: {}, failures: [] };
    page.on('pageerror', error => results.errors.push({ route: new URL(page.url()).hash, message: error.message }));
    page.on('console', message => {
      if (message.type() === 'error') results.errors.push({ route: new URL(page.url()).hash, message: message.text(), source: message.location().url });
    });
    await page.addInitScript(() => {
      window.auditProgress = [];
      window.auditVisibleProgress = [];
      window.addEventListener('erp:demo-progress', e => window.auditProgress.push({ ms: Math.round(performance.now()), ...e.detail }));
      let previous = '';
      new MutationObserver(() => {
        const loader = document.getElementById('bootLoadingView');
        if (!loader) {
          if (previous && previous !== 'Loader removed') {
            previous = 'Loader removed';
            window.auditVisibleProgress.push({ ms: Math.round(performance.now()), text: previous });
          }
          return;
        }
        const next = [loader.getAttribute('aria-hidden'), ...['Title', 'Percent', 'Message'].map(key => document.getElementById('bootLoading' + key)?.textContent)].join(' | ');
        if (next !== previous) window.auditVisibleProgress.push({ ms: Math.round(performance.now()), text: next });
        previous = next;
      }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-hidden'], characterData: true });
    });
    const el = selector => page.locator(selector);
    const view = route => el(`#viewRoot[data-screen-route="${route}"]`);
    const search = async (label, route) => {
      await el('#globalSearch').click();
      await el('#palInput').fill(label);
      const index = await page.evaluate(route => palFlat.findIndex(item => item.route === route), route);
      assert(index >= 0, 'No search result for ' + label);
      await el(`#palList .pitem[data-i="${index}"]`).click();
      await view(route).waitFor();
    };
    const option = (selector, match) => el(selector + ' option').evaluateAll((options, match) =>
      options.find(option => option.value && (!match || option.text.includes(match)))?.value, match);
    const select = async (selector, match) => {
      await el(selector).waitFor();
      const value = await option(selector, match);
      assert(value, 'Missing option in ' + selector + ' for ' + match);
      await el(selector).selectOption(value);
    };
    const shot = async (name) => {
      if (pass2 && ((!mobile && name === 'd-dashboard') ||
          (!pass2Captures.has(name) && !name.endsWith('-blocked')))) return null;
      const path = `${directory}/${name}.png`;
      await page.screenshot({ path, animations: 'disabled' });
      return path;
    };
    const inspect = () => page.evaluate(() => {
      const visible = node => node.getClientRects().length && node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && !node.closest('[aria-hidden="true"], [inert]');
      const label = node => (node.getAttribute('aria-label') || node.getAttribute('aria-labelledby') && document.getElementById(node.getAttribute('aria-labelledby'))?.innerText || node.innerText || node.title || '').trim();
      const key = node => node.id ? '#' + node.id : label(node).slice(0, 70) || node.className?.baseVal || node.className || node.tagName;
      const active = [...document.querySelectorAll('button, a[href], [role="button"]')].filter(visible);
      const smallTargets = active.flatMap(node => {
        const { width, height } = node.getBoundingClientRect();
        return (width < 39.5 || height < 39.5) && !node.disabled ? [[key(node), Math.round(width), Math.round(height)]] : [];
      });
      const truncated = [...document.querySelectorAll('button, a, label, .acct-head .who b, .acct-head .who small, .pomelo-account-label, .ctxbtn b, .wiz-p')].filter(visible).filter(node => node.clientWidth && node.scrollWidth > node.clientWidth + 2 && /hidden|clip/.test(getComputedStyle(node).overflowX)).map(key);
      const text = document.querySelector('#modalEl[aria-modal="true"]')?.innerText || document.querySelector('#viewRoot')?.innerText || '';
      const targets = Object.fromEntries([...document.querySelectorAll('.sales-subnav .ssub.on, .financial-filters .btn, .financial-actions .btn, .modal-head .iconbtn.x, .modal-head .sales-enquiry-close')].filter(visible).map(node => {
        const { width, height } = node.getBoundingClientRect();
        return [key(node), [Math.round(width), Math.round(height)]];
      }));
      return { targets, width: innerWidth, rootOverflow: document.documentElement.scrollWidth - innerWidth, appOverflow: document.querySelector('#app').scrollWidth - document.querySelector('#app').clientWidth, smallTargetCount: smallTargets.length, smallTargets: smallTargets.slice(0, 28),
        unnamed: active.filter(node => !label(node)).slice(0, 25).map(key), truncated: truncated.slice(0, 25),
        heading: [...document.querySelectorAll('h1, h2')].filter(visible).map(node => node.innerText).slice(0, 4), text: text.slice(0, 220) };
    });
    const step = async (name, action, ready, timeout = 12_000) => {
      const start = performance.now();
      await action();
      if (ready) await el(ready).first().waitFor({ timeout, state: ready.includes(' option') ? 'attached' : 'visible' });
      const ms = Math.round(performance.now() - start);
      results.steps[name] = { ms, shot: await shot(name), ...await inspect() };
      console.log(width, name, ms);
    };
    const journey = async (name, action) => {
      try { await action(); }
      catch (error) {
        const screenshot = await shot(name + '-blocked').catch(() => null);
        results.failures.push({ journey: name, message: error.message, screenshot, ui: await inspect().catch(() => null) });
        console.log(width, name, 'BLOCKED', error.message.split('\n').slice(0, 3).join(' '));
        await page.keyboard.press('Escape').catch(() => {});
      }
    };
    const recordBoot = async (name, action, usable) => {
      const load = action();
      const loaderShot = el('#bootLoadingView').waitFor({ timeout: 3000 }).then(() => shot(name + '-loader')).catch(() => null);
      await load;
      await page.waitForFunction(selector => {
        const target = document.querySelector(selector);
        return window.ErpSystemData?.databaseReady && target?.checkVisibility() && !target.disabled;
      }, usable, { timeout: 60_000 });
      results.boot[name] = await page.evaluate(() => ({
        build: window.__ERP_BUILD_ID__,
        firstPaintMs: Math.round(performance.getEntriesByName('first-paint')[0]?.startTime),
        firstContentfulPaintMs: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime),
        usableMs: Math.round(performance.now()),
        loaderFinishedMs: window.auditVisibleProgress.find(stage => stage.text === 'Loader removed')?.ms ?? null,
        progress: window.auditProgress, visibleProgress: window.auditVisibleProgress,
        dbResources: performance.getEntriesByType('resource').filter(x => /\.wasm|\.data|\/db\/|runtime-impl/.test(x.name)).map(x => [new URL(x.name).pathname, Math.round(x.startTime), Math.round(x.duration), x.encodedBodySize, x.transferSize]),
      }));
      results.boot[name].loaderShot = await loaderShot;
      results.boot[name].readyShot = await shot(name + '-ready');
      console.log(width, name, results.boot[name].firstContentfulPaintMs, results.boot[name].usableMs);
    };
    try {
      await recordBoot('a-cold', () => page.goto(origin, { waitUntil: 'commit' }), '#wizardShowcase');
      await journey('b-setup', async () => {
        await step('b0-language', async () => {}, '#wizTopLang');
        for (const [name, selector] of [
          ['b1-organization', '#wizMaster'], ['b2-company', '#wizCompany'], ['b3-administrator', '#wizAdminName'],
          ['b4-modules', '#wizModuleSeg'], ['b5-ai', '#wizProvider'], ['b6-review', '#wizFinish'],
        ]) await step(name, () => el('#wizNext').click(), selector);
        await step('b7-finish', () => el('#wizFinish').click(), '#loginShowcase', 45_000);
        assert.equal(await page.evaluate(() => localStorage.getItem('aria-setup-wizard-complete')), '1');
      });
      await journey('c-showcase', async () => {
        const entry = await el('#loginShowcase').isVisible() ? '#loginShowcase' : '#wizardShowcase';
        await step('c-showcase', () => el(entry).click(), '#globalSearch', 45_000);
        await view('dashboard').waitFor();
        assert.equal(await page.evaluate(() => DB.erpSystem.scope.companyFn), 'C-SG');
      });
      await step('d-dashboard', () => view('dashboard').waitFor(), '#globalSearch');
      if (pass2) {
        await step('d-gl-healthy', async () => {
          const journal = el('.wcard[data-route="journal-entry"]');
          assert.match(await journal.innerText(), /Open journal/);
          assert.equal(await el('[data-dashboard-attention] [data-route="journal-entry"]').count(), 0);
          await journal.scrollIntoViewIfNeeded();
        });
      }
      await recordBoot('d-warm', () => page.reload({ waitUntil: 'commit' }), '#globalSearch');
      await journey('e-sales', async () => {
        await step('e1-enquiries', () => search('Enquiries', 'enquiries'), '[data-list-table]');
        await step('e2-enquiry-dialog', () => page.getByRole('button', { name: 'New enquiry', exact: true }).click(), '[data-enquiry-add-customer]');
        await step('e3-new-customer', () => el('[data-enquiry-add-customer]').click(), '#quickCustomerName');
        await el('#quickCustomerName').fill('UX Audit Trading');
        await el('#quickCustomerCode').fill('UX-AUDIT');
        await step('e4-customer-created', () => el('[data-quick-customer-create]').click(), '#salesEnquirySubject');
        await el('[data-enquiry-cancel]').click();
        await step('e5-quotation', () => search('Quotations', 'quotations'), '[data-list-table]');
        await step('e6-new-quote', () => page.getByRole('button', { name: 'New quotation', exact: true }).click(), '#newQuoteCustomer');
        if (await el('#newQuoteCustomerSearch').count()) {
          await step('e6a-customer-search', () => el('#newQuoteCustomerSearch').fill('UX Audit Trading'),
            '#newQuoteCustomer:not([disabled]) option[value]:not([value=""])', 12_000);
        }
        await select('#newQuoteCustomer', 'UX Audit Trading');
        await select('[data-line-product]', 'SG-WIDGET');
        await el('[data-line-qty]').last().fill('1');
        await el('[data-line-price]').last().fill('10');
        if (await el('[data-quote-line]').count() > 1) await el('[data-remove-line]').first().click();
        if (pass2) await step('e6b-quotation-targets', () => el('[data-quote-line]').first().scrollIntoViewIfNeeded());
        await step('e7-quote-created', () => el('[data-create-quote]').click(), '[data-quote-action="issue"]');
        await step('e8-quote-issued', () => el('[data-quote-action="issue"]').click(), '[data-quote-action="accept"]');
        await step('e9-quote-accepted', () => el('[data-quote-action="accept"]').click(), '[data-quote-action="convert-to-order"]');
        await step('e10-order-draft', () => el('[data-quote-action="convert-to-order"]').click(), '#viewRoot[data-screen-route="sales-order"] .dnum');
        const orderNo = await el('#viewRoot .dnum').innerText();
        if (pass2) await step('e10-print-order', async () => {
          await page.evaluate(() => {
            window.print = () => {
              window.printedOrder = document.querySelector('.sales-print-document h1')?.textContent;
              window.dispatchEvent(new Event('afterprint'));
            };
          });
          await el('[data-so-print]').click();
          await page.waitForFunction(no => window.printedOrder?.endsWith(no), orderNo);
          assert.equal(new URL(page.url()).hash, '#sales-order');
        });
        if (await el('[data-so-review]').count()) {
          await step('e10a-order-review', () => el('[data-so-review]').click(), '[data-sales-review-approve]');
          await step('e10b-order-approval', () => el('[data-sales-review-approve]').click(), '#salesApprovalNote');
          await el('#salesApprovalNote').fill('UX audit sales approval');
          await step('e10c-order-approved', () => el('[data-sales-decision-confirm]').click(), '[data-act="confirm-order"]');
        }
        await step('e11-order-confirmed', () => el('[data-act="confirm-order"]').click(), '[data-so-delivery]');
        await step('e13-delivery', () => el('[data-so-delivery]').click(), '[data-view-delivery-invoice]');
        const deliveryNo = await el('#viewRoot .dnum').innerText();
        await step('e14-invoice', () => el('[data-view-delivery-invoice]').click(), '#viewRoot[data-screen-route="sales-invoice"] .dochead .dnum');
        const invoice = await el('#viewRoot .dnum').innerText();
        assert.equal(invoice, 'INV-' + orderNo);
        assert((await el('#viewRoot .dochead').innerText()).includes('UX Audit Trading'));
        if (pass2) {
          await step('e14a-invoice-delivery', async () => {
            assert.equal((await el('[data-invoice-delivery]').innerText()).trim(), deliveryNo.trim());
            await el('[data-invoice-delivery]').scrollIntoViewIfNeeded();
          });
          await step('e14b-reopen-delivery', () => el('[data-invoice-delivery]').click(), '[data-view-delivery-invoice]');
          assert.equal((await el('#viewRoot .dnum').innerText()).trim(), deliveryNo.trim());
          await el('[data-view-delivery-invoice]').click();
        }
        await step('e15-invoice-pdf-control', async () => {
          const download = page.waitForEvent('download', { timeout: pass2 ? 30000 : 1500 }).catch(() => null);
          await page.getByRole('button', { name: 'Download PDF', exact: true }).click();
          const file = await download;
          results.invoicePdfDownloadObserved = Boolean(file);
          if (pass2) assert.equal(file?.suggestedFilename(), invoice + '.pdf');
        });
      });
      await journey('f-purchasing', async () => {
        await step('f1-orders', () => search('Purchase Orders', 'purchase-orders'), '[data-list-table]');
        await step('f2-new-po', () => page.getByRole('button', { name: /new purchase order|new po/i }).first().click(), '#wSup');
        const poNo = await el('#viewRoot input[readonly][value^="PO-"]').inputValue();
        await select('#wSup');
        await step('f3-po-lines', () => el('#wNext').click(), '#wPick');
        await select('#wPick');
        await el('#wAdd').click();
        await step('f4-po-review', () => el('#wNext').click(), '#wCreate');
        if (pass2) {
          assert.match(await el('#wizBody').innerText(), /9% GST, SR/);
          await page.evaluate(() => {
            const adapter = window.ErpSystemData;
            const original = adapter.create;
            const hold = new Promise(resolve => { window.releasePurchase = resolve; });
            adapter.create = async function (resource, ...args) {
              if (resource === 'purchasing/purchase-orders') await hold;
              return original.call(this, resource, ...args);
            };
          });
        }
        await step('f5-po-created', async () => {
          await el('#wCreate').click();
          if (pass2) {
            await page.waitForFunction(() => document.querySelector('#wSubmitStatus')?.textContent === 'Submitting for approval…');
            assert(await el('#wCreate').isDisabled());
            await shot('f5-po-create-pending');
            await page.evaluate(() => window.releasePurchase());
          } else if (await el('#wCreate').isVisible()) {
            await shot('f5-po-create-pending');
          }
        }, '#viewRoot[data-screen-route="purchase-orders"] [data-list-table]');
        if (pass2) await el('#toaster .toast').filter({ hasText: poNo }).waitFor();
        await step('f6-po-approvals', () => search('PO Approvals queue', 'po-approvals'), '[data-list-table] [data-row]');
        const pending = el('[data-list-table] [data-row]').filter({ hasText: poNo ?? 'Pending' }).first();
        await step('f7-po-detail', () => pending.click(), '[data-po-approve]');
        await step('f8-po-approve', () => el('[data-po-approve]').click(), '#poApprovalNote');
        await el('#poApprovalNote').fill('UX audit full receipt');
        await step('f9-po-approved', () => el('[data-po-decision-confirm]').click(), '[data-po-receive]');
        await step('f10-receive', () => el('[data-po-receive]').click(), '[data-po-receive-confirm]');
        await step('f11-received', async () => {
          await el('[data-po-receive-confirm]').click();
          await el('[data-po-receive-confirm]').waitFor({ state: 'detached' });
          await el('[data-po-receive]').waitFor({ state: 'detached' });
        }, '[data-canonical-po-approval]');
      });
      await journey('g-finance', async () => {
        await step('g-profit-loss', () => search('Income Statement', 'pnl'), '[data-financial-route="pnl"] [data-financial-section]');
        if (mobile) {
          await step('g1-report-columns', async () => {
            results.financialColumns = await el('[data-financial-statement]').evaluate(element => {
              const headers = [...element.querySelectorAll('.financial-head .financial-cell')];
              element.scrollLeft = element.scrollWidth;
              return { visible: headers.filter(header => header.checkVisibility()).map(header => header.innerText), scrollLeft: element.scrollLeft };
            });
          });
        }
      });
      await journey('h-staff', async () => {
        await step('h1-directory', () => search('Directory', 'hr-directory'), '[data-list-table] [data-row]');
        await el('[data-list-search]').fill('Lena Park');
        await step('h2-staff-detail', () => el('[data-list-table] [data-row]').filter({ hasText: 'Lena Park' }).click(), '[data-employee-edit]');
        await step('h3-edit-staff', () => el('[data-employee-edit]').click(), '#modalEl [data-master-editor-input="phone"]');
        await el('#modalEl [data-master-editor-input="phone"]').fill('+65 6123 4567');
        await step('h4-staff-saved', async () => {
          await el('#modalEl [data-master-editor-save]').click();
          await el('[data-employee-contact]').getByText('+65 6123 4567').waitFor();
        });
      });
      await journey('i-language', async () => {
        if (pass2) await el('#toaster .toast').last().waitFor({ state: 'detached' });
        await step('i1-language-menu', () => el('#langBtn').click(), '#langMenu [data-lang="zh"]');
        await step('i2-chinese', async () => {
          await el('#langMenu [data-lang="zh"]').click();
          await page.waitForFunction(() => getLang() === 'zh' && document.documentElement.lang === 'zh-Hans');
        }, '[data-employee-contact]');
        await el('#langBtn').click();
        await el('#langMenu [data-lang="en"]').click();
        await page.waitForFunction(() => getLang() === 'en');
      });
      await journey('j-pomelo', async () => {
        await context.route(issuer + '/**', async route => {
          const url = new URL(route.request().url());
          const headers = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, Idempotency-Key' };
          if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
          if (url.pathname === '/apps/api/v1/me') return route.fulfill({ headers, json: {
            sub: 'ux-audit-user', company_id: 'ux-audit-company', company_slug: 'ux-audit', company_name: 'Kuala Lumpur & Singapore Trading Operations', app_id: 'erp', role: 'owner', scopes: ['pomelo.read', 'pomelo.tickets.report'],
          } });
          return route.fulfill({ status: 204, headers });
        });
        await page.goto(origin + '/?pomelo_mock=1#dashboard', { waitUntil: 'commit' });
        await view('dashboard').waitFor({ timeout: 60_000 });
        await step('j1-pomelo-sign-in', () => el('#pomeloAccountBtn').waitFor());
        await step('j2-pomelo-linked', async () => {
          await el('#pomeloAccountBtn').click();
          await page.waitForFunction(() => window.PomeloSession.isSignedIn());
        });
        await page.evaluate(() => {
          const key = 'erp.pomelo-session.v1';
          const fixture = JSON.parse(localStorage.getItem(key));
          fixture.account.company_name = 'Kuala Lumpur & Singapore Trading Operations';
          localStorage.setItem(key, JSON.stringify(fixture));
          window.dispatchEvent(new StorageEvent('storage', { key }));
        });
        await step('j3-pomelo-menu', () => el('#pomeloAccountBtn').click(), '#pomeloMenu.show');
        await page.keyboard.press('Escape');
        await el('#avatarBtn').click();
        await step('j4-feedback', () => el('#acctMenu').getByRole('button', { name: 'Send feedback' }).click(), '#feedback-subject');
        await el('#feedback-subject').fill('Fictional UX audit');
        await el('#feedback-body').fill('Check the form on a phone.');
        await step('j5-feedback-draft', async () => {});
        await page.keyboard.press('Escape');
        await el('#modalEl').waitFor({ state: 'detached' });
      });
      if (pass2) await journey('k-malaysia-tax', async () => {
        await page.evaluate(async () => {
          await window.ErpSystemData.switchCompany('C-MY');
          await window.navigate('new-purchase-order');
        });
        await select('#wSup');
        await el('#wNext').click();
        await el('#wAdd').click();
        await el('.wPrice').fill('6');
        await step('k-my-po-review', () => el('#wNext').click(), '#wCreate');
        assert.match(await el('#wizBody').innerText(), /8% SST, SV/);
        assert.match(await el('#wizBody').innerText(), /0\.48/);
      });
    } finally {
      const steps = Object.entries(results.steps);
      const summary = pass2 ? {
        viewport: results.viewport,
        stepCount: steps.length,
        maxHorizontalOverflow: Math.max(0, ...steps.map(([, step]) => step.rootOverflow)),
        invoicePdfDownloadObserved: results.invoicePdfDownloadObserved,
        captures: (await readdir(directory)).filter(file => file.endsWith('.png')).sort(),
        errors: results.errors,
        failures: results.failures.map(({ journey, message }) => ({ journey, message })),
      } : results;
      if (pass2 && steps.some(([, step]) => step.rootOverflow > 1)) process.exitCode = 1;
      await writeFile(`${directory}/measurements.json`, JSON.stringify(summary, null, 2) + '\n');
      if ((phase === 'after' || pass2) && (results.failures.length || results.errors.length)) process.exitCode = 1;
      await context.close();
    }
  }
} finally {
  await browser.close();
}
