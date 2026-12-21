/* qa-scroll-contract.mjs — Scroll-Vertrag der Navigation (Jury-Anforderung):
   1. Neuladen beginnt immer oben (Startseite wie Produktseiten).
   2. Vorwärts-Wechsel (Startseite → Produkt, Produkt → Produkt, Produkt →
      Startseite) beginnen oben.
   3. Browser zurück/vor kehrt an die journales Position des Eintrags zurück.
   4. Rückportal mit Falz-Anker (navBack) landet am Anker — Absicht.
   5. Auf jedem Pop spielt eine Übernahme (Sheet/Portal), kein harter Schnitt.
   Läuft gegen den Dev-Server (QA_BASE, Default http://127.0.0.1:3000).
   Exit 0 = alle Verträge gehalten. */
import { mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";

const PW = "/Users/mimiai/.local/lib/node_modules/playwright/node_modules/playwright-core/index.mjs";
const SHELL = "/Users/mimiai/Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell";
const BASE = process.env.QA_BASE ?? "http://127.0.0.1:3000";
const OUT = new URL("../.qa-browser/artifacts/scroll-contract/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const { chromium } = await import(pathToFileURL(PW).href);
const browser = await chromium.launch({
  executablePath: SHELL,
  args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 160)); });

const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass });
  console.log((pass ? "PASS" : "FAIL") + "  " + name + (detail ? "  — " + detail : ""));
};
const sy = () => page.evaluate(() => Math.round(window.scrollY));
const settle = (ms = 3000) => page.waitForTimeout(ms);

/* 1+2. Reload beginnt oben */
await page.goto(`${BASE}/`, { waitUntil: "load" });
await settle(3500);
await page.evaluate(() => window.scrollTo(0, 2500));
await page.waitForTimeout(400);
await page.reload({ waitUntil: "load" });
await settle(4000);
check("Reload Startseite beginnt oben", (await sy()) === 0, `scrollY=${await sy()}`);

await page.goto(`${BASE}/world/skyline`, { waitUntil: "load" });
await settle(2500);
await page.evaluate(() => window.scrollTo(0, 1200));
await page.waitForTimeout(400);
await page.reload({ waitUntil: "load" });
await settle(3500);
check("Reload Produktseite beginnt oben", (await sy()) === 0, `scrollY=${await sy()}`);

/* 3. Startseite → Produkt (Portal-CTA) beginnt oben */
await page.goto(`${BASE}/?intro=0`, { waitUntil: "load" });
await settle(2500);
await page.evaluate(() => window.scrollTo(0, 2000));
await page.waitForTimeout(500);
const cta = page.locator('[data-portal-link][href*="/world/"]').first();
await cta.scrollIntoViewIfNeeded();
await page.waitForTimeout(400);
await cta.click();
await settle();
check("Startseite → Produkt beginnt oben", (await sy()) === 0, `scrollY=${await sy()}`);

/* 4. Produkt → Produkt (nextProduct, universelles Sheet) beginnt oben */
await page.evaluate(() => window.scrollTo(0, 1200));
await page.waitForTimeout(500);
const next = page.locator('a[class*="nextProduct"]').first();
await next.scrollIntoViewIfNeeded();
await page.waitForTimeout(400);
await next.click();
await settle();
check("Produkt → Produkt beginnt oben", (await sy()) === 0, `scrollY=${await sy()}`);

/* 5. Produkt → Startseite (Wordmark, fix im Header) beginnt oben … */
await page.evaluate(() => window.scrollTo(0, 777));
await page.waitForTimeout(400);
await page.locator('a[class*="wordmark"]').first().click();
await settle();
check("Produkt → Startseite beginnt oben", (await sy()) === 0, `scrollY=${await sy()}`);

/* … Browser zurück kehrt zu skyline @777 zurück (Journal) … */
await page.goBack();
await settle();
check("Browser zurück: Position des Eintrags (777)", (await sy()) === 777, `scrollY=${await sy()}`);

/* … Browser vorwärts kehrt zur Startseite zurück: der Forward-Eintrag ist der
   zweite Home-Besuch (Wordmark-Push) und begann oben — Journal 0. … */
await page.goForward();
await settle();
check("Browser vorwärts: Position des Eintrags (0)", (await sy()) === 0, `scrollY=${await sy()}`);

/* … zurück zu cell (777), zurück zu skyline, vorwärts → cell @777: der
   starke Forward-Beweis über einen zwischengelagerten Eintrag. … */
await page.goBack();
await settle();
check("Browser zurück (2): Position des Eintrags (777)", (await sy()) === 777, `scrollY=${await sy()}`);
await page.goBack();
await settle(3500);
await page.goForward();
await settle();
check("Browser vorwärts (2): Position des Eintrags (777)", (await sy()) === 777, `scrollY=${await sy()}`);

/* 6. Rückportal mit Falz-Anker (navBack) landet am Anker — bewusst NICHT oben. */
await page.goto(`${BASE}/world/skyline`, { waitUntil: "load" });
await settle(2500);
await page.evaluate(() => window.scrollTo(0, 1200));
await page.waitForTimeout(400);
await page.locator('a[class*="navBack"]').first().click();
await settle();
const anchorY = await sy();
const anchorOk = anchorY > 0 && new URL(page.url()).hash.length > 0;
check("Rückportal mit Falz-Anker landet am Anker", anchorOk, `scrollY=${anchorY}, hash=${new URL(page.url()).hash}`);

/* 7. Auf dem Pop spielt eine Übernahme (kein harter Schnitt): Fenster-Poll,
   denn der Sheet-Reveal ist nach ~0,5 s wieder fort. Der Trail muss per SPA-
   Navigation gebaut sein — nach page.goto wäre der Pop ein Cross-Document-
   Sprung ohne SPA-Übergang. */
await page.goto(`${BASE}/?intro=0`, { waitUntil: "load" });
await settle(2500);
await page.locator('[data-portal-link][href*="/world/"]').first().click();
await settle(3200);
await page.locator('a[class*="nextProduct"]').first().click();
await settle(3200);
await page.evaluate(() => window.scrollTo(0, 600));
await page.waitForTimeout(400);
const popPromise = page.goBack();
let overlaySeen = false;
for (let i = 0; i < 14 && !overlaySeen; i++) {
  await page.waitForTimeout(90);
  overlaySeen = await page.evaluate(() => {
    const overlay = document.querySelector(".world-transition");
    const sheet = document.querySelector("[data-route-sheet]");
    const overlayActive = !!overlay && typeof overlay.dataset.phase === "string" && overlay.dataset.phase !== "idle";
    const sheetVisible = !!sheet && sheet.style.display !== "none";
    return overlayActive || sheetVisible;
  }).catch(() => false);
}
await popPromise;
await settle();
check("Pop spielt Übernahme (Sheet/Portal aktiv)", overlaySeen);
await page.screenshot({ path: `${OUT}pop-mid-transition.png` });

const pass = results.filter((r) => r.pass).length;
console.log(`\nERRORS: ${errors.length ? errors.slice(0, 5) : "[]"}`);
console.log(`SUMMARY: ${pass}/${results.length} PASS`);
await browser.close();
process.exit(pass === results.length && errors.length === 0 ? 0 : 1);
