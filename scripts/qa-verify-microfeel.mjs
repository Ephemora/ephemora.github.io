#!/usr/bin/env node
/* Targeted post-fix verification:
   1) 320px screenshots of the Run-it panel and CellRunDemo panel (wrapped pre)
   2) focus-visible underline on the back links (::after scaleX)
   3) focus-visible wax tooltip (opacity)
   4) family card lift on hover
   Writes into ./.qa-browser. Usage: node scripts/qa-verify-microfeel.mjs */
import { chromium } from "/Users/mimiai/ephemora-site-v2-atlas/node_modules/playwright-core/index.mjs";
const BASE = (process.env.QA_BASE || "http://127.0.0.1:4411/Website").replace(/\/+$/, "");
const U = (p) => BASE + (p === "/" ? "/" : p) + "/";
const SHELL = "/Users/mimiai/Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell";
const OUT = new URL("../.qa-browser/", import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: SHELL, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });

// 1) 320px: wrapped pre screenshots
const mp = await browser.newPage({ viewport: { width: 320, height: 700 }, deviceScaleFactor: 2 });
await mp.goto(BASE + "/world/cell", { waitUntil: "domcontentloaded", timeout: 30000 });
await mp.waitForTimeout(900);
const pres = await mp.$$("pre");
for (const [i, name] of [[0, "after-320-runpanel-pre.png"], [1, "after-320-cellrun-pre.png"]]) {
  if (pres[i]) { await pres[i].scrollIntoViewIfNeeded(); await mp.waitForTimeout(250); await mp.screenshot({ path: OUT + name }); }
}
const preWrap = await mp.evaluate(() => {
  const el = document.querySelectorAll("pre")[1];
  if (!el) return null;
  const cs = getComputedStyle(el);
  return { whiteSpace: cs.whiteSpace, overflowX: cs.overflowX, offsetW: el.offsetWidth, scrollW: el.scrollWidth };
});
console.log("320 cellrun pre:", JSON.stringify(preWrap));
await mp.close();

// 2-4) desktop checks
const dp = await browser.newPage({ viewport: { width: 1280, height: 800 } });
// back-link focus-visible underline
await dp.goto(BASE + "/world/cell", { waitUntil: "domcontentloaded", timeout: 30000 });
await dp.waitForTimeout(800);
const backLink = dp.locator('a[href="/"].nav-link.link-ink').first();
await backLink.focus();
await dp.waitForTimeout(500); // let the .34s underline transition finish before reading
const underline = await dp.evaluate(() => {
  const el = document.querySelector('a[href="/"].nav-link.link-ink');
  const cs = getComputedStyle(el, "::after");
  return { transform: cs.transform, matchesFV: el.matches(":focus-visible") };
});
console.log("back-link focus ::after:", JSON.stringify(underline));
await dp.screenshot({ path: OUT + "after-focus-backlink.png" });
// wax tooltip on focus-visible: reach it via keyboard Tab to the fixed seal button
const seal = dp.locator('button[aria-label^="Evidence for"]').first();
await seal.focus();
await dp.waitForTimeout(400); // let the .2s tooltip opacity transition finish before reading
const tip = await dp.evaluate(() => {
  const btn = document.querySelector('button[aria-label^="Evidence for"]');
  const badge = btn?.querySelector("span[aria-hidden]");
  return badge ? { opacity: getComputedStyle(badge).opacity, hasBtnPress: btn.classList.contains("btn-press") } : null;
});
console.log("seal tooltip on focus:", JSON.stringify(tip));
await dp.screenshot({ path: OUT + "after-focus-seal-tooltip.png" });
// family card hover lift on home
await dp.goto(U("/"), { waitUntil: "domcontentloaded", timeout: 30000 });
await dp.waitForTimeout(1200);
// dismiss cover if present
const coverBtn = dp.locator("#paper-cover button:not([disabled])").first();
try { await coverBtn.waitFor({ state: "visible", timeout: 15000 }); await coverBtn.click({ force: true }); await dp.waitForTimeout(800); } catch {}
const fam = dp.locator('a[href="/world/cell"].lift-hover').first();
const famBefore = await fam.evaluate((el) => getComputedStyle(el).transform);
await fam.hover();
await dp.waitForTimeout(500);
const famAfter = await fam.evaluate((el) => getComputedStyle(el).transform);
console.log("family card transform:", famBefore, "-> hover:", famAfter);
await dp.screenshot({ path: OUT + "after-family-hover.png" });
await dp.close();
await browser.close();
console.log("done");
