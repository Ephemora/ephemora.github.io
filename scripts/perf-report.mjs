#!/usr/bin/env node
/* perf-report.mjs — reproduzierbare Lab-Messung der Ephemora-Startseite.
 *
 * Methode (identisch zu .qa-browser/artifacts/perf/PERF-PROTOKOLL.md):
 *  - Playwright (playwright-core) + chrome-headless-shell, SwiftShader (Software-GL).
 *    Hinweis: Der früher genutzte Pfad …/ephemera-site-v2-atlas/node_modules/playwright-core
 *    existiert nicht mehr; Standard ist jetzt das globale Playwright 1.63.0
 *    (chromium-Revision 1243 = exakt die installierte chrome-headless-shell).
 *  - Pro Viewport (1440×900 und 390×844, deviceScaleFactor 1, kein Mobile-UA):
 *    1 Warmlauf + RUNS Läufe (Standard 3), jeder Lauf mit FRISCHEM Browser-Kontext
 *    → kalter HTTP-Cache. Berichtet wird der Median.
 *  - Kein Netzwerk-Throttling (localhost). Optional CPU-Throttling via CDP: CPU_THROTTLE=4.
 *  - Metriken: Navigation Timing (TTFB/responseStart, domInteractive,
 *    domContentLoadedEventEnd, loadEventEnd), FCP, LCP und CLS via
 *    PerformanceObserver (buffered), Transfergröße (Σ encodedBodySize aller Ressourcen
 *    + Dokument; zusätzlich Σ transferSize), DOM-Knoten nach document.fonts.ready
 *    (Cap 5 s). Erfassungsfenster: 1,2 s nach load + 0,3 s Observer-Sammelfenster.
 *
 * Env: QA_BASE (Standard: Prod-Build http://127.0.0.1:3100/Website/?intro=0),
 *      RUNS (3), CPU_THROTTLE (0 = aus), OUT (optionale JSON-Rohdaten),
 *      PLAYWRIGHT_PATH, CHROME_PATH.
 *
 * Beispiele:
 *   node scripts/perf-report.mjs
 *   QA_BASE='http://127.0.0.1:3000/?intro=0' node scripts/perf-report.mjs   # Dev-Referenz
 *   CPU_THROTTLE=4 node scripts/perf-report.mjs                             # CPU-Drossel 4x
 */
import { pathToFileURL } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';

const PLAYWRIGHT_PATH =
  process.env.PLAYWRIGHT_PATH ??
  '/Users/mimiai/.local/lib/node_modules/playwright/node_modules/playwright-core/index.mjs';
const CHROME_PATH =
  process.env.CHROME_PATH ??
  '/Users/mimiai/Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell';
const QA_BASE = process.env.QA_BASE ?? 'http://127.0.0.1:3100/Website/?intro=0';
const RUNS = Math.max(1, Number.parseInt(process.env.RUNS ?? '3', 10));
const CPU_THROTTLE = Number.parseFloat(process.env.CPU_THROTTLE ?? '0') || 0;
const OUT = process.env.OUT ?? '';
const SETTLE_MS = 1200;

const VIEWPORTS = [
  { label: 'Desktop 1440×900', width: 1440, height: 900 },
  { label: 'Mobil 390×844', width: 390, height: 844 },
];
const LAUNCH_ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'];

const median = (arr) => {
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
const ms = (v) => `${Math.round(v)}`.padStart(6);
const kb = (v) => (v / 1024).toFixed(1).padStart(6);
const clsF = (v) => v.toFixed(3).padStart(6);

async function measure(page) {
  await page.goto(QA_BASE, { waitUntil: 'load', timeout: 120000 });
  await page.waitForTimeout(SETTLE_MS);
  return page.evaluate(async () => {
    const nav = performance.getEntriesByType('navigation')[0];
    const res = performance.getEntriesByType('resource');
    const fcp =
      performance.getEntriesByType('paint').find((p) => p.name === 'first-contentful-paint')
        ?.startTime ?? 0;
    await Promise.race([
      (document.fonts && document.fonts.ready) || Promise.resolve(),
      new Promise((r) => setTimeout(r, 5000)),
    ]).catch(() => null);

    const collect = (type) =>
      new Promise((resolve) => {
        try {
          let value = 0;
          const po = new PerformanceObserver((list) => {
            for (const e of list.getEntries()) {
              if (type === 'largest-contentful-paint') value = e.startTime;
              else if (!e.hadRecentInput) value += e.value;
            }
          });
          po.observe({ type, buffered: true });
          setTimeout(() => {
            try { po.disconnect(); } catch { /* ignore */ }
            resolve(value);
          }, 300);
        } catch {
          resolve(0);
        }
      });

    const [lcp, cls] = await Promise.all([
      collect('largest-contentful-paint'),
      collect('layout-shift'),
    ]);
    const nodes = document.getElementsByTagName('*').length;
    const encodedRes = res.reduce((a, r) => a + (r.encodedBodySize || 0), 0);
    const transferRes = res.reduce((a, r) => a + (r.transferSize || 0), 0);
    return {
      ttfb: nav ? nav.responseStart : 0,
      domInteractive: nav ? nav.domInteractive : 0,
      domContentLoadedEventEnd: nav ? nav.domContentLoadedEventEnd : 0,
      loadEventEnd: nav ? nav.loadEventEnd : 0,
      fcp,
      lcp,
      cls,
      nodes,
      documentEncoded: nav ? nav.encodedBodySize || 0 : 0,
      encodedTotal: encodedRes + (nav ? nav.encodedBodySize || 0 : 0),
      transferTotal: transferRes + (nav ? nav.transferSize || 0 : 0),
      resourceCount: res.length,
      resources: res.map((r) => ({
        name: r.name,
        encodedBodySize: r.encodedBodySize || 0,
        transferSize: r.transferSize || 0,
      })),
    };
  });
}

const { chromium } = await import(pathToFileURL(PLAYWRIGHT_PATH).href);
const browser = await chromium.launch({ executablePath: CHROME_PATH, args: LAUNCH_ARGS });
const playwrightVersion = JSON.parse(
  readFileSync(new URL('package.json', pathToFileURL(PLAYWRIGHT_PATH)), 'utf8'),
).version;

const results = [];
try {
  for (const vp of VIEWPORTS) {
    const ctxOpts = { viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 };
    // Warmlauf (eigener Kontext, Ergebnisse werden verworfen): kompiliert im Dev
    // on-demand, wärmt den Prod-Server und stabilisiert die Messläufe.
    {
      const ctx = await browser.newContext(ctxOpts);
      const page = await ctx.newPage();
      if (CPU_THROTTLE > 0) {
        const cdp = await ctx.newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_THROTTLE });
      }
      await page.goto(QA_BASE, { waitUntil: 'load', timeout: 120000 });
      await page.waitForTimeout(SETTLE_MS);
      await ctx.close();
    }
    const runs = [];
    for (let i = 0; i < RUNS; i++) {
      const ctx = await browser.newContext(ctxOpts);
      const page = await ctx.newPage();
      if (CPU_THROTTLE > 0) {
        const cdp = await ctx.newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_THROTTLE });
      }
      runs.push(await measure(page));
      await ctx.close();
    }
    results.push({ label: vp.label, width: vp.width, height: vp.height, runs });
  }
} finally {
  await browser.close();
}

const METRICS = [
  ['TTFB (ms)', 'ttfb', ms],
  ['domInteractive (ms)', 'domInteractive', ms],
  ['domContentLoadedEventEnd (ms)', 'domContentLoadedEventEnd', ms],
  ['loadEventEnd (ms)', 'loadEventEnd', ms],
  ['FCP (ms)', 'fcp', ms],
  ['LCP (ms)', 'lcp', ms],
  ['CLS', 'cls', clsF],
  ['Transfer encoded (KB)', 'encodedTotal', kb],
  ['Transfer wire (KB, inkl. Header)', 'transferTotal', kb],
  ['DOM-Knoten', 'nodes', ms],
];

console.log('== Ephemora Performance-Messung ==');
console.log(`Basis:       ${QA_BASE}`);
console.log(`Läufe:       ${RUNS} pro Viewport (+ 1 Warmlauf, verworfen) — Median berichtet`);
console.log(`CPU-Throttle:${CPU_THROTTLE > 0 ? ` CDP ${CPU_THROTTLE}×` : ' keines'} | Netz: localhost, ungedrosselt`);
console.log(`Browser:     chrome-headless-shell ${browser.version()} (SwiftShader, Software-GL)`);
console.log(`Playwright:  playwright-core ${playwrightVersion}`);
for (const group of results) {
  console.log(`\n--- ${group.label} ---`);
  console.log('Metrik                            |  Median |  Lauf 1 |  Lauf 2 |  Lauf 3');
  for (const [label, key, fmt] of METRICS) {
    const vals = group.runs.map((r) => r[key]);
    const cells = vals.map((v) => fmt(v)).join(' | ');
    console.log(`${label.padEnd(33)} | ${fmt(median(vals))} | ${cells}`);
  }
}

if (OUT) {
  writeFileSync(
    OUT,
    JSON.stringify(
      {
        qaBase: QA_BASE,
        runs: RUNS,
        cpuThrottle: CPU_THROTTLE,
        settleMs: SETTLE_MS,
        browser: browser.version(),
        playwright: playwrightVersion,
        chromePath: CHROME_PATH,
        launchArgs: LAUNCH_ARGS,
        capturedAt: new Date().toISOString(),
        results,
      },
      null,
      2,
    ),
  );
  console.log(`\nRohdaten: ${OUT}`);
}
