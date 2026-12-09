import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const candidates = [
  ['before', process.env.UX_BASELINE || 'http://127.0.0.1:4302'],
  ['after', process.env.UX_ORIGIN || 'http://127.0.0.1:4300'],
];
const browser = await chromium.launch();
const measurements = [];

try {
  for (const width of [1440, 375]) {
    for (const [revision, origin] of candidates) {
      const mobile = width === 375;
      const context = await browser.newContext({
        viewport: { width, height: mobile ? 812 : 900 }, isMobile: mobile, hasTouch: mobile,
        serviceWorkers: 'allow', locale: 'en-SG',
      });
      try {
        const page = await context.newPage();
        await page.addInitScript(() => {
          window.bootBenchmark = { stages: [], loaderFinishedMs: null };
          window.addEventListener('erp:demo-progress', event => {
            window.bootBenchmark.stages.push({ ms: Math.round(performance.now()), ...event.detail });
          });
          let loaderSeen = false;
          new MutationObserver(() => {
            if (document.getElementById('bootLoadingView')) loaderSeen = true;
            else if (loaderSeen && window.bootBenchmark.loaderFinishedMs === null) {
              window.bootBenchmark.loaderFinishedMs = Math.round(performance.now());
            }
          }).observe(document, { childList: true, subtree: true });
        });
        const measure = async warm => {
          if (warm) await page.reload({ waitUntil: 'commit' });
          else await page.goto(origin, { waitUntil: 'commit' });
          await page.waitForFunction(() => {
            const entry = document.getElementById('wizardShowcase');
            return entry?.checkVisibility() && !entry.disabled && window.ErpSystemData?.databaseReady;
          }, null, { timeout: 60_000 });
          const metrics = await page.evaluate(() => ({
            ...window.bootBenchmark,
            fpMs: Math.round(performance.getEntriesByName('first-paint')[0]?.startTime),
            fcpMs: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime),
          }));
          measurements.push({ revision, width, warm, ...metrics });
          console.log(revision, width, warm ? 'warm' : 'cold', metrics.fcpMs, metrics.loaderFinishedMs);
        };
        await measure(false);
        await measure(true);
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await writeFile('ux-shots/bootstrap-benchmark.json', JSON.stringify(measurements, null, 2) + '\n');
  await browser.close();
}
