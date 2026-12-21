#!/usr/bin/env node
/* Mobile geometry gate for the paper homepage — the checks the DOM-based
   quality gate cannot see. Owns four contracts:

   1. Filing row "FILED 2026" (canvas, deckel bottom − 54): its band must be
      free of content on mobile (row is suppressed there) AND on desktop
      (row must actually show). Band formula mirrors TrustHomeScripts'
      filingClear check and foldMap's anchorAt().
   2. Burger icon renders three visible lines (hit-test, not screenshots).
   3. Hero teaser: hidden on mobile, mounted and drawn on desktop, never
      overlapping the hero copy.
   4. Pipeline diagram scrolls horizontally on mobile instead of shrinking
      its handwriting; hint visible there, off on desktop.

   Usage: node scripts/qa-home-mobile.mjs   (dev server or export at QA_BASE) */
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "/Users/mimiai/ephemora-site-v2-atlas/node_modules/playwright-core/index.mjs";

/* ?intro=0 keeps the intro overlay out; the teaser draws immediately. */
const BASE = (process.env.QA_BASE || "http://127.0.0.1:3000").replace(/\/+$/, "") + "/?intro=0";
const OUT = process.env.QA_OUT || ".qa-browser/artifacts/home-mobile";
const SHELL = "/Users/mimiai/Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell";

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: SHELL, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const report = { base: BASE, filing: [], burger: [], teaser: [], diagram: [], errors: [] };

const filingBand = (page, label) =>
  page.evaluate((label) => {
    /* foldMap.anchorAt: sectionTop − 0.58·innerHeight, geclamped auf
       [0, maxScroll] — dieselbe Formel wie buildFoldModel im Bundle. */
    const products = document.getElementById("products");
    if (!products) return { label, error: "no #products" };
    const ih = innerHeight;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - ih);
    const deckelBottom = Math.max(0, Math.min(maxScroll, products.getBoundingClientRect().top + scrollY - ih * 0.58));
    const bandTop = deckelBottom - 66;
    const bandBottom = deckelBottom - 26;
    /* Die Zeile ist ~93 px breit (mono 11 px + 3 px letter-spacing ab x 20);
       Boxen, die sie um weniger als 24 px horizontal schneiden, lassen die
       beabsichtigte Randlage auf Desktop unbestraft. */
    const lineLeft = 18;
    const lineRight = 122;
    const hits = [];
    for (const el of document.querySelectorAll("main h1, main h2, main h3, main p, main a, main li, main article")) {
      const r = el.getBoundingClientRect();
      if (r.width < 40 || r.height < 10) continue;
      if (r.bottom + scrollY <= bandTop || r.top + scrollY >= bandBottom) continue;
      const overlap = Math.min(lineRight, r.x + r.width) - Math.max(lineLeft, r.x);
      if (overlap > 24) hits.push(`${(el.textContent || "").trim().slice(0, 40)} (overlap ${Math.round(overlap)}px)`);
    }
    /* Canvas-Evidenz: steht „FILED 2026" tatsächlich im Papier? Das Canvas
       ist transparent (das Papierkorn kommt vom .site-Hintergrund), also ist
       der Alpha-Kanal das theme-agnostische Kriterium — Luminanz-Abweichung
       kollabiert bei near-black Tinte nach dem Premultiply-Roundtrip.
       Referenzstreifen stellt sicher, dass sonst nichts im Fenster liegt
       (Konturen gibt es nur unterhalb des Deckels, die Blindprägung rechts). */
    const canvas = document.getElementById("foldStage");
    if (!canvas || bandBottom <= 0) return { label, hits, error: "no #foldStage" };
    const ctx = canvas.getContext("2d");
    const dpr = canvas.width / innerWidth;
    const y0 = Math.round((deckelBottom - 60) * dpr);
    const h = Math.round(14 * dpr);
    if (y0 < 0 || y0 + h > canvas.height) return { label, hits, error: "band offscreen" };
    const opak = (x0css, x1css) => {
      const data = ctx.getImageData(Math.round(x0css * dpr), y0, Math.round((x1css - x0css) * dpr), h).data;
      let c = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 40) c += 1;
      return c;
    };
    const textPixels = opak(18, 122);
    const refPixels = opak(200, 360);
    if (refPixels > 20) return { label, hits, error: `noisy reference strip (${refPixels}px)` };
    return { label, bandTop: Math.round(bandTop), bandBottom: Math.round(bandBottom), hits, textPixels, expectDrawn: hits.length === 0 };
  }, label);

const burgerLines = (page) =>
  page.evaluate(() => {
    const btn = document.getElementById("menuBtn");
    const span = btn?.querySelector("span");
    if (!btn || !span) return { error: "no #menuBtn span" };
    const r = span.getBoundingClientRect();
    if (r.width < 4) return { error: "span collapsed" };
    /* Hit-Tests auf Pseudo-Boxen landen auf ihrem Ursprungselement. */
    const at = (y) => document.elementFromPoint(r.x + r.width / 2, y) === span;
    return {
      top: at(r.y - 5), /* ::before bei −6..−4 */
      mid: at(r.y + 1),
      bottom: at(r.y + 7), /* ::after bei +6..+8 */
    };
  });

const teaserState = (page) =>
  page.evaluate(() => {
    const host = document.querySelector("[data-hero-teaser]");
    if (!host) return { error: "no [data-hero-teaser]" };
    const cs = getComputedStyle(host);
    const svg = host.querySelector("svg");
    const hero = document.querySelector("main h1");
    const hr = hero?.getBoundingClientRect();
    const tr = host.getBoundingClientRect();
    const overlapCopy = !!(hr && hr.right > tr.left && tr.right > hr.left && hr.bottom > tr.top && tr.top < hr.bottom);
    return {
      display: cs.display,
      visible: cs.display !== "none" && tr.width > 0 && tr.height > 0,
      paths: svg ? svg.querySelectorAll("path").length : 0,
      done: svg ? svg.querySelectorAll("g[data-done]").length : 0,
      overlapCopy,
      hostW: Math.round(tr.width),
    };
  });

const diagramState = (page) =>
  page.evaluate(() => {
    const wrap = document.querySelector('[class*="diagramScroll"]');
    const hint = document.querySelector('[class*="diagramHint"]');
    if (!wrap) return { error: "no diagram wrap" };
    return {
      scrollable: wrap.scrollWidth > wrap.clientWidth + 1,
      scrollWidth: wrap.scrollWidth,
      clientWidth: wrap.clientWidth,
      hintShown: hint ? hint.getBoundingClientRect().height > 0 : false,
    };
  });

try {
  for (const [label, viewport] of [
    ["mobile", { width: 390, height: 844 }],
    ["narrow", { width: 320, height: 700 }],
    ["desktop", { width: 1440, height: 900 }],
  ]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: "networkidle" });
    /* Font-Load verschiebt die Hero-Boxen und triggert das letzte
       relayoutMap + setModel; der Canvas-Zustand ist ab fonts.ready stabil
       (gemessen). Scrollen als Render-Trigger ist bewusst vermieden — der
       Micro-Scroll faltete den Zustand verworfen um. */
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(2200);

    /* 1) Filing-Zeile: Kollision ⇒ unterdrückt, frei ⇒ gezeichnet.
       Gemessen: ~148 Alpha-Pixel bei gezeichneter Zeile, 0 bei unterdrückter. */
    const filing = await filingBand(page, label);
    if (filing.error) report.errors.push(`${label}: ${filing.error}`);
    else if (filing.expectDrawn ? filing.textPixels < 60 : filing.textPixels > 20) {
      report.filing.push({ label, expect: filing.expectDrawn ? "drawn" : "suppressed", textPixels: filing.textPixels, hits: filing.hits });
    }

    /* 3) Teaser: mobil display:none, desktop sichtbar + gezeichnet. */
    const teaser = await teaserState(page);
    if (label === "desktop") {
      await page.waitForTimeout(1400); /* drawOnce läuft 2200 ms */
      const drawn = await teaserState(page);
      if (!drawn.visible || drawn.paths < 8 || drawn.done < 8 || drawn.overlapCopy) {
        report.teaser.push({ label, expect: "visible, 8 strokes drawn, no copy overlap", ...drawn });
      }
    } else if (teaser.visible) {
      report.teaser.push({ label, expect: "hidden", ...teaser });
    }

    if (label === "mobile" || label === "narrow") {
      /* 2) Burger: drei sichtbare Linien. */
      const burger = await burgerLines(page);
      if (burger.error || !(burger.top && burger.mid && burger.bottom)) report.burger.push({ label, expect: "3 lines", ...burger });
      /* 4) Diagramm: horizontal scrollbar, Hinweis sichtbar. */
      const diagram = await diagramState(page);
      if (diagram.error || !diagram.scrollable || (label === "mobile" && !diagram.hintShown)) {
        report.diagram.push({ label, expect: "scrollable + hint", ...diagram });
      }
      await page.evaluate(() => document.getElementById("how")?.scrollIntoView({ block: "start", behavior: "instant" }));
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${OUT}/${label}-how.png` });
      await page.evaluate(() => scrollTo(0, 0));
      await page.waitForTimeout(400);
    } else {
      /* Desktop: Diagramm statisch, kein Hinweis. */
      const diagram = await diagramState(page);
      if (diagram.error || diagram.scrollable || diagram.hintShown) {
        report.diagram.push({ label, expect: "static, no hint", ...diagram });
      }
    }

    await page.screenshot({ path: `${OUT}/${label}-top.png` });
    await context.close();
  }
} finally {
  await browser.close();
}

writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));

const failures = report.filing.length + report.burger.length + report.teaser.length + report.diagram.length + report.errors.length;
for (const r of report.filing) console.log(`FAIL filing-band ${r.label}: ${JSON.stringify(r.hits)}`);
for (const r of report.burger) console.log(`FAIL burger ${r.label}: ${JSON.stringify(r)}`);
for (const r of report.teaser) console.log(`FAIL teaser ${r.label}: ${JSON.stringify(r)}`);
for (const r of report.diagram) console.log(`FAIL diagram ${r.label}: ${JSON.stringify(r)}`);
for (const e of report.errors) console.log(`FAIL ${e}`);
console.log(`${failures ? "FAIL" : "PASS"} qa-home-mobile | filing=${report.filing.length} burger=${report.burger.length} teaser=${report.teaser.length} diagram=${report.diagram.length} errors=${report.errors.length}`);
process.exitCode = failures ? 1 : 0;
