#!/usr/bin/env node
/* Companion to qa-browser.mjs: verifies documentElement.scrollWidth ===
   innerWidth on ALL five product pages at 320/390 and writes a screenshot
   per page. Same launch config as qa-browser.mjs. Read-only against the app;
   writes only into ./.qa-browser.
   Usage: node scripts/qa-overflow-all.mjs   (dev server on :3000 must be up) */
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "/Users/mimiai/ephemora-site-v2-atlas/node_modules/playwright-core/index.mjs";

const BASE = (process.env.QA_BASE || "http://127.0.0.1:3000").replace(/\/+$/, "");
/* ?intro=0 on home: the intro overlay locks body scroll and paints its own
   fixed canvas, which would make the overflow sample meaningless. */
const U = (p) => (p === "/" ? `${BASE}/?intro=0` : `${BASE}${p}/`);
const IDS = ["skyline", "cell", "quburn", "enterprise", "compute"];
const SHELL = "/Users/mimiai/Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell";
const OUT = new URL("../.qa-browser/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const report = { meta: { BASE, at: new Date().toISOString() }, results: {} };
const browser = await chromium.launch({ executablePath: SHELL, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });

for (const vp of [{ width: 320, height: 700 }, { width: 390, height: 844 }]) {
  for (const id of IDS.concat(["home"])) {
    const page = await browser.newPage({ viewport: vp, reducedMotion: "reduce", deviceScaleFactor: 2 });
    const path = id === "home" ? "/" : `/world/${id}`;
    const tag = `overflow-${id}-${vp.width}`;
    try {
      await page.goto(U(path), { waitUntil: "domcontentloaded", timeout: 30000 });
      await page.waitForTimeout(900);
      // measure at top and at mid-scroll (lazy content can widen the doc later)
      const top = await page.evaluate(() => ({ scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth }));
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2));
      await page.waitForTimeout(350);
      const mid = await page.evaluate(() => ({ scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth }));
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(350);
      const bottom = await page.evaluate(() => ({ scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth }));
      // widest offending elements (>= viewport)
      await page.evaluate(() => window.scrollTo(0, 0));
      const offenders = await page.evaluate(() => {
        const w = window.innerWidth, out = [];
        for (const el of document.querySelectorAll("body *")) {
          const r = el.getBoundingClientRect();
          if (r.width > w + 1) out.push({ tag: el.tagName.toLowerCase(), cls: (el.className?.baseVal ?? el.className ?? "").toString().slice(0, 70), w: Math.round(r.width) });
        }
        return out.sort((a, b) => b.w - a.w).slice(0, 5);
      });
      const file = `${tag}.png`;
      await page.screenshot({ path: OUT + file, fullPage: false });
      report.results[tag] = { path, top, mid, bottom, offenders, shot: file };
      console.log(`${tag.padEnd(24)} top ${top.scrollW}/${top.innerW}  mid ${mid.scrollW}/${mid.innerW}  bottom ${bottom.scrollW}/${bottom.innerW}  offenders ${offenders.length ? JSON.stringify(offenders[0]) : "none"}`);
    } catch (e) {
      report.results[tag] = { path, error: e.message.slice(0, 120) };
      console.log(`${tag} ERROR ${e.message.slice(0, 100)}`);
    }
    await page.close();
  }
}
await browser.close();
writeFileSync(OUT + "report-overflow-all.json", JSON.stringify(report, null, 2));
console.log("\nreport:", OUT + "report-overflow-all.json");
