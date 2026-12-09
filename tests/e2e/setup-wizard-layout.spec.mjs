#!/usr/bin/env node
/*
 * First-run setup wizard layout contract.
 *
 * The compact Language step must fit its standard portrait and split-pane
 * viewports without scrolling. Longer data-entry steps remain independently
 * scrollable; this test also protects the progress rail from horizontal
 * overflow on iOS-sized viewports.
 */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const WEB_DIR = path.join(ROOT, 'web');
const DIST_INDEX = path.join(WEB_DIR, 'dist', 'index.html');
const PORT = process.env.SETUP_WIZARD_E2E_PORT || '4321';
const BASE_URL = `http://localhost:${PORT}`;
const TIMEOUT = 60000;

// Only fresh, isolated localhost contexts with fictional fixtures are captured.
// Never serialize storage, cookies, requests, DB state or console arguments.
function diagnosticText(value) {
  return String(value).replace(/(?:Bearer\s+)[^\s"']+/gi, 'Bearer [redacted]')
    .replace(/((?:password|token|secret|authorization|api[_-]?key)\s*[=:]\s*)[^\s,;]+/gi, '$1[redacted]')
    .replace(/demo1234|fixture-only-password/g, '[fixture credential]')
    .slice(0, 1200);
}

function captureRuntimeErrors(page) {
  const errors = [];
  const record = (message) => {
    // Preserve the test's failure signal while bounding diagnostic memory/output.
    if (errors.length < 40) errors.push(diagnosticText(message));
  };
  page.on('pageerror', (error) => record(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') record(`console: ${message.text()}`);
  });
  return errors;
}

async function saveFailureDiagnostics(page, label, error, runtimeErrors) {
  try {
    const url = new URL(page.url());
    if (url.origin !== BASE_URL) return;
    const directory = path.join(ROOT, 'output', 'setup-wizard-failures');
    mkdirSync(directory, { recursive: true });
    const mode = process.env.SETUP_WIZARD_E2E_MODULE_ONLY === '1' ? 'targeted' : 'full';
    const basename = path.join(directory, `${mode}-${label}`);
    const rendered = await page.evaluate(() => {
      const visibleText = (selector) => [...document.querySelectorAll(selector)]
        .filter(element => element.getClientRects().length && getComputedStyle(element).visibility !== 'hidden')
        .slice(0, 8).map(element => (element.innerText || '').slice(0, 1200));
      return {
        errors: visibleText('[role="alert"], #wizErr, #loginError, .error-state'),
        settings: visibleText('[data-canonical-system-settings] [data-company-profile] .cp-facts'),
        headings: visibleText('h1, h2, h3'),
      };
    });
    writeFileSync(`${basename}.json`, JSON.stringify({
      label, route: diagnosticText(url.pathname + url.hash.split('?')[0]),
      error: diagnosticText(error.message),
      rendered: Object.fromEntries(Object.entries(rendered).map(([key, values]) => [key, values.map(diagnosticText)])),
      runtimeErrors,
    }, null, 2));
    await page.screenshot({ path: `${basename}.png`, fullPage: false, timeout: 5000,
      mask: [page.locator('input, textarea, [contenteditable="true"]')] });
    console.error(`Saved fictional setup failure diagnostics: ${path.relative(ROOT, basename)}.{json,png}`);
  } catch (diagnosticError) {
    // Evidence collection must not replace the original test failure.
    console.error(`Could not save setup diagnostics: ${diagnosticText(diagnosticError.message)}`);
  }
}

function assertResponsiveProgress(viewport, progress, stage) {
  if (viewport.width > 980) return;
  if (progress.stepCount !== 7) {
    throw new Error(`${viewport.label} ${stage}: expected seven setup markers, got ${progress.stepCount}`);
  }
  if (progress.scrollWidth > progress.clientWidth + 1) {
    throw new Error(`${viewport.label} ${stage}: progress rail horizontal overflow ${progress.scrollWidth}>${progress.clientWidth}`);
  }
  if (progress.lastStepRight > progress.right + 1) {
    throw new Error(`${viewport.label} ${stage}: last marker extends beyond the progress rail`);
  }
  if (progress.rowCount !== 1) {
    throw new Error(`${viewport.label} ${stage}: progress markers wrapped into ${progress.rowCount} rows`);
  }
  if (progress.currentLabelDisplay === 'none' || progress.currentLabelWidth < 1 || !progress.currentAriaLabel) {
    throw new Error(`${viewport.label} ${stage}: current progress label is not visibly and accessibly named`);
  }
}

async function runModuleVisibilityAfterSetup(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const page = await context.newPage();
  const runtimeErrors = captureRuntimeErrors(page);
  try {
    await page.goto(`${BASE_URL}/?module-visibility-e2e=${Date.now()}`, {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    await page.locator('#setupWizardView').waitFor({ state: 'visible', timeout: TIMEOUT });

    for (const selector of ['#wizMaster', '#wizCompany', '#wizAdminName', '#wizModuleSeg', '#wizProvider', '#wizFinish']) {
      await page.locator('#wizNext').click();
      await page.locator(selector).waitFor({ state: 'visible', timeout: TIMEOUT });
      if (selector === '#wizModuleSeg') {
        const selectedBeforeFinish = await page.locator('#wizModuleSeg input[data-module-key]:checked').evaluateAll((inputs) => inputs.map((input) => input.dataset.moduleKey));
        if (JSON.stringify(selectedBeforeFinish) !== JSON.stringify(['hr', 'expenses_tax'])) {
          throw new Error(`fresh setup defaults unexpectedly changed: ${JSON.stringify(selectedBeforeFinish)}`);
        }
      }
    }

    const setupDocument = await page.evaluate(() => performance.timeOrigin);
    await page.locator('#wizFinish').click();
    await page.waitForFunction(() => localStorage.getItem('aria-setup-wizard-complete') === '1', null, { timeout: TIMEOUT });
    await page.locator('#loginEmail').waitFor({ state: 'visible', timeout: TIMEOUT });
    if (await page.evaluate(() => performance.timeOrigin) !== setupDocument) {
      throw new Error('finishing Demo setup reopened the document and database');
    }
    await page.locator('#loginEmail').fill('admin.acme@acme.co');
    await page.locator('#loginPassword').fill('demo1234');
    await page.locator('#loginForm button[type="submit"]').click();
    await page.locator('#globalSearch').waitFor({ state: 'visible', timeout: TIMEOUT });
    await page.waitForFunction(() => typeof DB !== 'undefined'
      && DB.user?.email === 'admin.acme@acme.co'
      && Array.isArray(DB.erpSystem?.modules), null, { timeout: TIMEOUT });

    const state = await page.evaluate(() => ({
      companyFn: DB.erpSystem.scope.companyFn,
      companyName: DB.company.name,
      country: DB.company.country,
      currency: DB.company.currency,
      taxRegime: DB.company.taxRegime,
      enabledModules: DB.erpSystem.modules
        .filter((module) => module.enabled === true)
        .map((module) => module.moduleKey || module.module_key)
        .sort(),
    }));
    if (state.companyFn === 'C-SG'
      || state.companyName !== 'Acme Singapore'
      || state.country !== 'SG' || state.currency !== 'SGD' || state.taxRegime !== 'GST'
      || JSON.stringify(state.enabledModules) !== JSON.stringify(['expenses_tax', 'hr'])) {
      throw new Error(`setup did not activate the new Company's selected modules: ${JSON.stringify(state)}`);
    }

    await page.locator('#globalSearch').click();
    await page.locator('#palette').waitFor({ state: 'visible', timeout: TIMEOUT });
    const commands = await page.locator('#palList .pitem[data-i] > span:not(.meta)').allTextContents();
    const forbidden = ['Sales Dashboard', 'Sales Orders', 'Purchasing Dashboard', 'Stock on Hand', 'Work Orders'];
    const leaked = commands.filter((command) => forbidden.includes(command.trim()));
    if (leaked.length) {
      throw new Error(`disabled module commands leaked after setup: ${JSON.stringify({ state, leaked })}`);
    }
    if (!commands.some((command) => command.trim() === 'Human Resources')
      || !commands.some((command) => command.trim() === 'Leave Approval')) {
      throw new Error(`enabled HR commands disappeared after setup: ${JSON.stringify({ state, commands })}`);
    }
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('#palette')?.getAttribute('aria-hidden') === 'true', null, { timeout: TIMEOUT });
    await page.evaluate(() => navigate('sys-settings'));
    const companyFacts = page.locator('[data-canonical-system-settings] [data-company-profile] .cp-facts');
    await companyFacts.waitFor({ state: 'visible', timeout: TIMEOUT });
    const displayedFacts = await companyFacts.innerText();
    if (!['Acme Singapore', 'SG', 'SGD', 'GST'].every(fact => displayedFacts.includes(fact))) {
      throw new Error(`System Settings did not read back the new Company facts: ${displayedFacts}`);
    }
    await page.locator('#cpDateFormat').selectOption('DD/MM/YYYY');
    await page.locator('[data-policy-save]').click();
    await page.getByText('Company policy saved.', { exact: true }).waitFor({ state: 'visible', timeout: TIMEOUT });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('[data-canonical-system-settings]').waitFor({ state: 'visible', timeout: TIMEOUT });
    if (await page.locator('#cpDateFormat').inputValue() !== 'DD/MM/YYYY') {
      throw new Error('New Company policy did not persist after reload');
    }
    if (runtimeErrors.length) throw new Error(`module visibility emitted runtime errors: ${runtimeErrors.join(' | ')}`);
    console.log('PASS setup module visibility E2E: selected modules control the post-setup command palette');
  } catch (error) {
    await saveFailureDiagnostics(page, 'module-visibility', error, runtimeErrors);
    throw error;
  } finally {
    await context.close();
  }
}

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

async function main() {
  const preview = await startPreview();
  const browser = await chromium.launch({ headless: true });
  const viewports = process.env.SETUP_WIZARD_E2E_MODULE_ONLY === '1' ? [] : [
    { label: 'desktop', width: 1280, height: 900 },
    { label: 'split-pane', width: 753, height: 837 },
    { label: 'reported-pane', width: 603, height: 837 },
    { label: 'iPhone', width: 390, height: 844 },
    { label: 'small-mobile', width: 375, height: 812 },
  ];

  try {
    for (const viewport of viewports) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      const runtimeErrors = captureRuntimeErrors(page);
      try {
        await page.goto(`${BASE_URL}/?setup-wizard-e2e=${viewport.label}-${Date.now()}`, {
          waitUntil: 'domcontentloaded',
          timeout: 30000,
        });
        await page.locator('#setupWizardView').waitFor({ state: 'visible', timeout: TIMEOUT });
        await page.locator('#wizLangSeg .wiz-language-card').first().waitFor({ state: 'visible', timeout: TIMEOUT });

        const layout = await page.evaluate(() => {
          const panel = document.querySelector('#setupWizardView .wizard-panel');
          const continueButton = document.querySelector('#wizNext');
          const cards = [...document.querySelectorAll('#wizLangSeg .wiz-language-card')];
          const backgrounds = [...document.querySelectorAll('[data-background-value]')];
          const palettes = [...document.querySelectorAll('[data-color-palette-value]')];
          const stepper = document.querySelector('#setupWizardView .stepper');
          const steps = stepper ? [...stepper.querySelectorAll('.step')] : [];
          const currentStep = stepper?.querySelector('.step.current');
          const currentLabel = currentStep?.querySelector('.step-label');
          if (!panel || !continueButton || !stepper || !currentStep || !currentLabel) {
            throw new Error('setup wizard language step or progress rail did not render');
          }
          panel.scrollLeft = 999;
          panel.scrollTop = 999;
          window.scrollTo(0, 999);
          const stepperRect = stepper.getBoundingClientRect();
          const panelRect = panel.getBoundingClientRect();
          const continueRect = continueButton.getBoundingClientRect();
          return {
            panelClientWidth: panel.clientWidth,
            panelScrollWidth: panel.scrollWidth,
            panelScrollLeft: panel.scrollLeft,
            panelClientHeight: panel.clientHeight,
            panelScrollHeight: panel.scrollHeight,
            panelScrollTop: panel.scrollTop,
            panelOverflowX: getComputedStyle(panel).overflowX,
            cards: cards.length,
            backgrounds: backgrounds.map((option) => ({
              value: option.getAttribute('data-background-value'),
              role: option.getAttribute('role'),
              checked: option.getAttribute('aria-checked'),
            })),
            palettes: palettes.map((option) => ({
              value: option.getAttribute('data-color-palette-value'),
              role: option.getAttribute('role'),
              checked: option.getAttribute('aria-checked'),
            })),
            smallestCardHeight: Math.min(...cards.map((card) => card.getBoundingClientRect().height)),
            widestCardScrollDelta: Math.max(...cards.map((card) => card.scrollWidth - card.clientWidth)),
            lowestCardBottom: Math.max(...cards.map((card) => card.getBoundingClientRect().bottom)),
            panelBottom: panelRect.bottom,
            continueBottom: continueRect.bottom,
            continueVisible: Boolean(continueButton.offsetParent),
            documentClientWidth: document.documentElement.clientWidth,
            documentScrollWidth: document.documentElement.scrollWidth,
            documentClientHeight: document.documentElement.clientHeight,
            documentScrollHeight: document.documentElement.scrollHeight,
            documentScrollTop: document.scrollingElement?.scrollTop || 0,
            progress: {
              stepCount: steps.length,
              clientWidth: stepper.clientWidth,
              scrollWidth: stepper.scrollWidth,
              right: stepperRect.right,
              lastStepRight: steps.at(-1).getBoundingClientRect().right,
              rowCount: new Set(steps.map((step) => Math.round(step.getBoundingClientRect().top))).size,
              currentLabelDisplay: getComputedStyle(currentLabel).display,
              currentLabelWidth: currentLabel.getBoundingClientRect().width,
              currentAriaLabel: currentStep.getAttribute('aria-label'),
            },
          };
        });

        if (viewport.width <= 980 && layout.panelScrollWidth > layout.panelClientWidth + 1) {
          throw new Error(`${viewport.label}: wizard panel horizontal overflow ${layout.panelScrollWidth}>${layout.panelClientWidth}`);
        }
        if (layout.documentScrollWidth > layout.documentClientWidth + 1) {
          throw new Error(`${viewport.label}: document horizontal overflow ${layout.documentScrollWidth}>${layout.documentClientWidth}`);
        }
        if (viewport.width <= 980 && layout.panelScrollLeft !== 0) {
          throw new Error(`${viewport.label}: wizard panel starts with horizontal scrollLeft ${layout.panelScrollLeft}`);
        }
        if (layout.panelScrollHeight > layout.panelClientHeight + 1 || layout.panelScrollTop !== 0) {
          throw new Error(`${viewport.label}: language panel does not fit without vertical scrolling: ${layout.panelScrollHeight}>${layout.panelClientHeight}, scrollTop ${layout.panelScrollTop}`);
        }
        if (layout.documentScrollHeight > layout.documentClientHeight + 1 || layout.documentScrollTop !== 0) {
          throw new Error(`${viewport.label}: language page does not fit without document scrolling: ${layout.documentScrollHeight}>${layout.documentClientHeight}, scrollTop ${layout.documentScrollTop}`);
        }
        if (layout.lowestCardBottom > layout.panelBottom + 1 || layout.continueBottom > layout.panelBottom + 1) {
          throw new Error(`${viewport.label}: language choice or Continue button is clipped: ${JSON.stringify(layout)}`);
        }
        if (layout.smallestCardHeight < 44 || layout.widestCardScrollDelta > 1) {
          throw new Error(`${viewport.label}: language cards lost touch size or overflowed: ${JSON.stringify(layout)}`);
        }
        if (viewport.width > 980 && layout.panelOverflowX !== 'hidden') {
          throw new Error(`${viewport.label}: desktop wizard panel should clip decorative overflow`);
        }
        if (layout.cards !== 5 || !layout.continueVisible) {
          throw new Error(`${viewport.label}: language cards or Continue button regressed: ${JSON.stringify(layout)}`);
        }
        if (layout.backgrounds.length !== 4
          || layout.backgrounds.some((option) => option.role !== 'radio')
          || layout.backgrounds.filter((option) => option.checked === 'true').length !== 1) {
          throw new Error(`${viewport.label}: background style chooser did not render accessible options: ${JSON.stringify(layout.backgrounds)}`);
        }
        if (layout.palettes.length !== 6
          || layout.palettes.some((option) => option.role !== 'radio')
          || layout.palettes.filter((option) => option.checked === 'true').length !== 1) {
          throw new Error(`${viewport.label}: colour palette chooser did not render accessible options: ${JSON.stringify(layout.palettes)}`);
        }
        await page.locator('[data-background-value="mist"]').click();
        const backgroundState = await page.evaluate(() => ({
          applied: document.documentElement.getAttribute('data-background'),
          selected: document.querySelector('[data-background-value="mist"]')?.getAttribute('aria-checked'),
        }));
        if (backgroundState.applied !== 'mist' || backgroundState.selected !== 'true') {
          throw new Error(`${viewport.label}: selecting a background style did not update the active theme: ${JSON.stringify(backgroundState)}`);
        }
        await page.locator('[data-background-value="aurora"]').click();
        await page.locator('[data-color-palette-value="royal"]').click();
        const paletteState = await page.evaluate(() => ({
          applied: document.documentElement.getAttribute('data-palette'),
          accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
          selected: document.querySelector('[data-color-palette-value="royal"]')?.getAttribute('aria-checked'),
        }));
        if (paletteState.applied !== 'royal' || !paletteState.accent || paletteState.selected !== 'true') {
          throw new Error(`${viewport.label}: selecting a colour palette did not update the active theme: ${JSON.stringify(paletteState)}`);
        }
        await page.locator('[data-color-palette-value="aria"]').click();
        assertResponsiveProgress(viewport, layout.progress, 'language');

        if (viewport.width <= 560) {
          await page.locator('#wizLangSeg button[data-v="zh"]').click();
          const localizedLayout = await page.evaluate(() => {
            const panel = document.querySelector('#setupWizardView .wizard-panel');
            const continueButton = document.querySelector('#wizNext');
            if (!panel || !continueButton) throw new Error('localized language step did not render');
            panel.scrollTop = 999;
            window.scrollTo(0, 999);
            const panelRect = panel.getBoundingClientRect();
            const continueRect = continueButton.getBoundingClientRect();
            return {
              panelClientHeight: panel.clientHeight,
              panelScrollHeight: panel.scrollHeight,
              panelScrollTop: panel.scrollTop,
              panelBottom: panelRect.bottom,
              continueBottom: continueRect.bottom,
              documentClientHeight: document.documentElement.clientHeight,
              documentScrollHeight: document.documentElement.scrollHeight,
              documentScrollTop: document.scrollingElement?.scrollTop || 0,
              language: document.documentElement.lang,
            };
          });
          if (localizedLayout.language !== 'zh-Hans'
            || localizedLayout.panelScrollHeight > localizedLayout.panelClientHeight + 1
            || localizedLayout.panelScrollTop !== 0
            || localizedLayout.documentScrollHeight > localizedLayout.documentClientHeight + 1
            || localizedLayout.documentScrollTop !== 0
            || localizedLayout.continueBottom > localizedLayout.panelBottom + 1) {
            throw new Error(`${viewport.label}: compact Chinese language step regressed: ${JSON.stringify(localizedLayout)}`);
          }
        }

        if (viewport.width <= 980) {
          await page.locator('#wizNext').click();
          await page.locator('#wizMaster').waitFor({ state: 'visible', timeout: TIMEOUT });
          const progressed = await page.evaluate(() => {
            const stepper = document.querySelector('#setupWizardView .stepper');
            const steps = stepper ? [...stepper.querySelectorAll('.step')] : [];
            const currentStep = stepper?.querySelector('.step.current');
            const currentLabel = currentStep?.querySelector('.step-label');
            if (!stepper || !currentStep || !currentLabel) throw new Error('setup wizard progress rail did not update');
            const stepperRect = stepper.getBoundingClientRect();
            return {
              stepCount: steps.length,
              clientWidth: stepper.clientWidth,
              scrollWidth: stepper.scrollWidth,
              right: stepperRect.right,
              lastStepRight: steps.at(-1).getBoundingClientRect().right,
              rowCount: new Set(steps.map((step) => Math.round(step.getBoundingClientRect().top))).size,
              currentLabelDisplay: getComputedStyle(currentLabel).display,
              currentLabelWidth: currentLabel.getBoundingClientRect().width,
              currentAriaLabel: currentStep.getAttribute('aria-label'),
            };
          });
          assertResponsiveProgress(viewport, progressed, 'organization');
        }

        if (viewport.label === 'desktop') {
          await page.locator('#wizNext').click();
          await page.locator('#wizMaster').waitFor({ state: 'visible', timeout: TIMEOUT });
          await page.locator('#wizNext').click();
          await page.locator('#wizCompany').waitFor({ state: 'visible', timeout: TIMEOUT });
          await page.locator('#wizNext').click();
          await page.locator('#wizAdminName').waitFor({ state: 'visible', timeout: TIMEOUT });
          const adminForm = await page.evaluate(() => {
            const wizard = document.querySelector('#setupWizardView');
            const body = document.querySelector('#wizStepBody');
            const intro = body?.querySelector('.wiz-p');
            const fields = body?.querySelector('.wiz-admin-fields');
            const items = [...(fields?.querySelectorAll('.fld') || [])];
            const actions = body?.querySelector('.wiz-admin-actions');
            const header = document.querySelector('.wizard-brandbar');
            const footer = document.querySelector('.wizard-savebar');
            const introGap = intro && fields ? fields.getBoundingClientRect().top - intro.getBoundingClientRect().bottom : 0;
            const fieldGaps = items.slice(1).map((item, index) => item.getBoundingClientRect().top - items[index].getBoundingClientRect().bottom);
            const lastField = items[items.length - 1];
            const actionGap = lastField && actions ? actions.getBoundingClientRect().top - lastField.getBoundingClientRect().bottom : 0;
            return {
              fieldCount: items.length,
              introGap,
              fieldGaps,
              actionGap,
              wizardScrollTop: wizard?.scrollTop || 0,
              headerTop: header?.getBoundingClientRect().top || 0,
              footerBottom: footer?.getBoundingClientRect().bottom || 0,
              viewportHeight: innerHeight,
              actions: [...(body?.querySelectorAll('.wiz-admin-actions button') || [])].map((button) => button.textContent.trim()),
            };
          });
          if (adminForm.fieldCount !== 5
            || adminForm.introGap < 9
            || adminForm.fieldGaps.some((gap) => gap < 9)
            || adminForm.actionGap < 11
            || adminForm.wizardScrollTop !== 0
            || adminForm.headerTop < 0
            || adminForm.footerBottom > adminForm.viewportHeight + 1
            || JSON.stringify(adminForm.actions) !== JSON.stringify(['Generate secure password', 'Copy credentials', 'Download credentials'])) {
            throw new Error(`desktop: admin form spacing or credential controls regressed: ${JSON.stringify(adminForm)}`);
          }
          await page.locator('#wizGeneratePassword').click();
          const generatedPassword = await page.evaluate(() => ({
            password: document.querySelector('#wizAdminPassword')?.value || '',
            confirmation: document.querySelector('#wizAdminPasswordConfirm')?.value || '',
            status: document.querySelector('#wizErr')?.textContent || '',
          }));
          if (generatedPassword.password.length !== 20
            || generatedPassword.password !== generatedPassword.confirmation
            || generatedPassword.status !== 'A secure password was generated.') {
            throw new Error(`desktop: secure password generation regressed: ${JSON.stringify({ passwordLength: generatedPassword.password.length, confirmationMatches: generatedPassword.password === generatedPassword.confirmation, status: generatedPassword.status })}`);
          }
          await page.locator('#wizNext').click();
          await page.locator('#wizModuleSeg input[data-module-key]').first().waitFor({ state: 'visible', timeout: TIMEOUT });

          const moduleState = await page.evaluate(() => {
            const inputs = [...document.querySelectorAll('#wizModuleSeg input[data-module-key]')];
            return {
              count: inputs.length,
              selected: inputs.filter((input) => input.checked).map((input) => input.dataset.moduleKey),
              hasPlannedAttendance: document.querySelector('.wiz-module-plan')?.textContent || '',
              horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            };
          });
          if (moduleState.count !== 17
            || JSON.stringify(moduleState.selected) !== JSON.stringify(['hr', 'expenses_tax'])
            || !moduleState.hasPlannedAttendance.includes('Time & attendance')
            || moduleState.horizontalOverflow > 1) {
            throw new Error(`desktop: module activation defaults or layout regressed: ${JSON.stringify(moduleState)}`);
          }

          const refreshedModuleState = await page.evaluate(() => ({
            refreshed: typeof window.refreshSetupWizard === 'function' && window.refreshSetupWizard(),
            currentStep: document.querySelector('.step.current .step-label')?.textContent?.trim() || '',
            count: document.querySelectorAll('#wizModuleSeg input[data-module-key]').length,
          }));
          if (!refreshedModuleState.refreshed
            || refreshedModuleState.currentStep !== 'Modules'
            || refreshedModuleState.count !== 17) {
            throw new Error(`desktop: late demo boot refresh lost the current Modules step: ${JSON.stringify(refreshedModuleState)}`);
          }

          // Long content must scroll independently while both navigation bars stay visible.
          for (const size of [{ width: 1280, height: 900 }, { width: 603, height: 837 },
            { width: 390, height: 844 }, { width: 603, height: 420 }]) {
            await page.setViewportSize(size);
            const scrollState = await page.evaluate(() => {
              const body = document.querySelector('#wizStepBody');
              const panel = document.querySelector('.wizard-panel');
              const header = document.querySelector('.wizard-brandbar');
              const footer = document.querySelector('.wizard-savebar');
              body.scrollTop = 0;
              const initial = [header.getBoundingClientRect().top, footer.getBoundingClientRect().bottom];
              const positions = [];
              for (const fraction of [0, 0.5, 1]) {
                body.scrollTop = (body.scrollHeight - body.clientHeight) * fraction;
                const h = header.getBoundingClientRect();
                const f = footer.getBoundingClientRect();
                const b = body.getBoundingClientRect();
                positions.push({ top: h.top, bottom: f.bottom, bodyTop: b.top, bodyBottom: b.bottom,
                  headerBottom: h.bottom, footerTop: f.top });
              }
              const lastInput = body.querySelector('input[data-module-key="agent_governance"]')
                || [...body.querySelectorAll('input')].at(-1);
              lastInput.blur();
              lastInput.focus();
              const focused = lastInput.getBoundingClientRect();
              const bounds = body.getBoundingClientRect();
              return { initial, positions, height: innerHeight, bodyHeight: body.clientHeight,
                maxScroll: body.scrollHeight - body.clientHeight, panelScroll: panel.scrollTop,
                documentOverflow: document.documentElement.scrollWidth > innerWidth,
                focusedVisible: focused.top >= bounds.top && focused.bottom <= bounds.bottom };
            });
            if (scrollState.bodyHeight <= 0 || scrollState.maxScroll <= 0 || scrollState.panelScroll !== 0
              || scrollState.documentOverflow || !scrollState.focusedVisible
              || scrollState.positions.some(position => Math.abs(position.top - scrollState.initial[0]) > 1
                || Math.abs(position.bottom - scrollState.initial[1]) > 1
                || position.top < 0 || position.bottom > scrollState.height
                || position.bodyTop < position.headerBottom || position.bodyBottom > position.footerTop)) {
              throw new Error(`Persistent wizard navigation failed at ${size.width}x${size.height}: ${JSON.stringify(scrollState)}`);
            }
          }
          await page.setViewportSize({ width: viewport.width, height: viewport.height });

          for (const key of ['sales', 'crm', 'inventory', 'warehouse', 'finance', 'hr', 'bi', 'expenses_tax']) {
            const checkbox = page.locator(`#wizModuleSeg input[data-module-key="${key}"]`);
            if (await checkbox.isEnabled() && !await checkbox.isChecked()) await checkbox.click();
          }
          if (!await page.locator('#wizModuleSeg input[data-module-key="finance"]').isChecked()) {
            throw new Error('desktop: selecting Sales did not select required Finance dependency');
          }
          await page.locator('#wizNext').click();
          await page.locator('#wizProvider').waitFor({ state: 'visible', timeout: TIMEOUT });
          await page.locator('#wizNext').click();
          await page.locator('#wizFinish').waitFor({ state: 'visible', timeout: TIMEOUT });
          const summaryModules = await page.evaluate(() => {
            const row = document.querySelector('.wiz-summary-modules');
            const key = row?.querySelector('.wiz-summary-key');
            const modules = [...(row?.querySelectorAll('.wiz-summary-module') || [])];
            const keyStyle = key ? getComputedStyle(key) : null;
            const lineHeight = keyStyle ? parseFloat(keyStyle.lineHeight) : 0;
            return {
              keyText: key?.textContent?.trim() || '',
              keyLines: lineHeight ? key.getBoundingClientRect().height / lineHeight : 0,
              moduleCount: modules.length,
              moduleListDisplay: row?.querySelector('.wiz-summary-module-list')
                ? getComputedStyle(row.querySelector('.wiz-summary-module-list')).display : '',
              overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            };
          });
          if (summaryModules.keyText !== 'Active modules'
            || summaryModules.moduleCount < 8
            || summaryModules.keyLines > 1.2
            || summaryModules.moduleListDisplay !== 'flex'
            || summaryModules.overflow > 1) {
            throw new Error(`desktop: review summary active-module layout regressed: ${JSON.stringify(summaryModules)}`);
          }
        }

        if (viewport.label === 'desktop' || viewport.label === 'small-mobile') {
          await page.evaluate(async () => {
            const adapter = window.ErpSystemData;
            const changed = await adapter.db.query(
              "update master_module set enabled=false where master_fn=$1 and module_key in ('expenses_tax','inventory') returning module_key",
              [DB.erpSystem.scope.masterFn],
            );
            if (changed.rows.length !== 2) throw new Error('Existing-Master fixture was not applied');
            await adapter.refresh();
            renderSetupWizard();
          });
          await page.locator('#wizNext').click();
          await page.locator('#wizNext').click();
          await page.locator('#wizCompany').fill('Synthetic Wizard Regression');
          await page.locator('#wizNext').click();
          await page.locator('#wizAdminUsername').fill('wizard.regression');
          await page.locator('#wizAdminEmail').fill('wizard.regression@example.test');
          await page.locator('#wizAdminPassword').fill('fixture-only-password');
          await page.locator('#wizAdminPasswordConfirm').fill('fixture-only-password');
          await page.locator('#wizNext').click();
          const restricted = await page.evaluate(() => {
            const inputs = [...document.querySelectorAll('#wizModuleSeg input[data-module-key]')];
            return {
              disabled: inputs.filter(input => input.disabled).map(input => input.dataset.moduleKey),
              selected: inputs.filter(input => input.checked).map(input => input.dataset.moduleKey),
              explanation: document.querySelector('[data-module-card="expenses_tax"]').textContent,
              overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            };
          });
          if (!['expenses_tax', 'inventory', 'warehouse', 'manufacturing', 'quality'].every(key => restricted.disabled.includes(key))
            || restricted.selected.includes('expenses_tax') || !restricted.selected.includes('hr')
            || !restricted.explanation.includes('Platform activation') || restricted.overflow > 1) {
            throw new Error(`${viewport.label}: existing-Master availability regressed: ${JSON.stringify(restricted)}`);
          }
          await page.locator('#wizNext').click();
          await page.locator('#wizNext').click();
          await page.locator('#wizFinish').click();
          await page.waitForFunction(() => localStorage.getItem('aria-setup-wizard-complete') === '1', null, { timeout: TIMEOUT });
          await page.locator('#loginEmail').waitFor({ state: 'visible', timeout: TIMEOUT });
          await page.locator('#loginEmail').fill('wizard.regression@example.test');
          await page.locator('#loginPassword').fill('fixture-only-password');
          await page.locator('#loginForm button[type="submit"]').click();
          await page.waitForFunction(() => typeof DB !== 'undefined'
            && DB.user?.email === 'wizard.regression@example.test'
            && DB.company?.name === 'Synthetic Wizard Regression', null, { timeout: 15000 });
          const ownCompany = await page.evaluate(() => DB.erpSystem.scope.companyFn);
          if (await page.getByRole('menu').count() !== 0) {
            throw new Error(`${viewport.label}: closed shell menus remain accessible`);
          }
          await page.locator('#avatarBtn').click();
          await page.getByRole('menu', { name: 'Account', exact: true }).waitFor({ state: 'visible' });
          await page.keyboard.press('Escape');
          if (await page.getByRole('menu').count() !== 0) {
            throw new Error(`${viewport.label}: dismissed shell menu remains accessible`);
          }
          await page.reload({ waitUntil: 'domcontentloaded' });
          await page.waitForFunction(() => typeof DB !== 'undefined'
            && DB.user?.email === 'wizard.regression@example.test'
            && DB.company?.name === 'Synthetic Wizard Regression', null, { timeout: TIMEOUT });
          await page.evaluate(() => localStorage.setItem('aria-active-company-fn', 'C-SG'));
          await page.reload({ waitUntil: 'domcontentloaded' });
          await page.waitForFunction(() => typeof DB !== 'undefined'
            && DB.user?.email === 'wizard.regression@example.test'
            && DB.company?.name === 'Synthetic Wizard Regression', null, { timeout: TIMEOUT });
          const identity = await page.evaluate(async () => {
            const adapter = window.ErpSystemData;
            let denied = false;
            try { await adapter.switchCompany('C-SG'); } catch { denied = true; }
            const scope = DB.erpSystem.scope.companyFn;
            const removed = await adapter.db.query(
              'delete from user_company_role where user_id=(select user_id from app_user where master_fn=$1 and email=$2) returning user_id',
              [DB.erpSystem.scope.masterFn, 'wizard.regression@example.test'],
            );
            if (!removed.rows.length) throw new Error('Membership revocation fixture was not applied');
            return { denied, scope };
          });
          if (!identity.denied || identity.scope !== ownCompany) throw new Error('Company Owner crossed a membership boundary');
          await page.reload({ waitUntil: 'domcontentloaded' });
          await page.locator('#loginEmail').waitFor({ state: 'visible', timeout: TIMEOUT });
          const revoked = await page.evaluate(() => ({
            signedIn: Boolean(localStorage.getItem('aria-demo-auth')),
            email: DB.user.email, permissions: DB.user.permissionKeys, owner: DB.user.is_company_owner,
          }));
          if (revoked.signedIn || revoked.owner || revoked.permissions.length || revoked.email !== 'wizard.regression@example.test') {
            throw new Error(`Revoked membership retained or substituted authority: ${JSON.stringify(revoked)}`);
          }
        }

        if (runtimeErrors.length) {
          throw new Error(`${viewport.label}: setup wizard emitted runtime errors: ${runtimeErrors.join(' | ')}`);
        }
        console.log(`PASS setup wizard layout E2E: ${viewport.label}`);
      } catch (error) {
        await saveFailureDiagnostics(page, viewport.label, error, runtimeErrors);
        throw error;
      } finally {
        await context.close();
      }
    }
    await runModuleVisibilityAfterSetup(browser);
  } finally {
    await browser.close();
    preview.kill();
  }
}

main().catch((error) => {
  console.error(`FAIL setup wizard layout E2E: ${error.stack || error.message}`);
  process.exitCode = 1;
});
