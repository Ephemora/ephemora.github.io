#!/usr/bin/env node
/* Readability gate for the paper homepage: contrast, text collisions, glyph
   collisions in large numerals, and horizontal overflow.
   Interactive target sizes are NOT measured here — scripts/qa-browser.mjs owns
   that gate with the WCAG 2.2 AA 2.5.8 rule and its inline/spacing exceptions,
   so two scripts cannot report different thresholds for the same links.
   Usage: node scripts/qa-home-quality.mjs   (dev server or export at QA_BASE) */
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "/Users/mimiai/ephemora-site-v2-atlas/node_modules/playwright-core/index.mjs";

/* ?intro=0 keeps the home intro overlay ("Der Brandakt") out of the audit. */
const BASE = (process.env.QA_BASE || "http://127.0.0.1:3000").replace(/\/+$/, "") + "/?intro=0";
const OUT = process.env.QA_OUT || ".qa-browser/artifacts/home-quality";
const SHELL = "/Users/mimiai/Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell";

const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 820, height: 1180 },
  mobile: { width: 390, height: 844 },
  narrow: { width: 320, height: 700 },
};
/* The six real home anchors; #top is the hero and is covered by the /top pass. */
const SECTIONS = ["products", "philosophy", "how", "why", "markets", "contact"];

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: SHELL, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const report = { base: BASE, contrast: [], overlaps: [], glyphCollisions: [], errors: [] };

const audit = (page, label) =>
  page.evaluate((label) => {
    const parse = (value) => {
      const m = value.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const p = m[1].split(",").map((n) => Number(n.trim()));
      return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
    };
    const lum = ({ r, g, b }) => {
      const f = (c) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const ratio = (a, b) => {
      const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
      return (x + 0.05) / (y + 0.05);
    };
    const mix = (fg, bg) => ({
      r: fg.r * fg.a + bg.r * (1 - fg.a),
      g: fg.g * fg.a + bg.g * (1 - fg.a),
      b: fg.b * fg.a + bg.b * (1 - fg.a),
      a: 1,
    });
    const bgOf = (element) => {
      const stack = [];
      let node = element;
      while (node && node.nodeType === 1) {
        const s = getComputedStyle(node);
        const c = parse(s.backgroundColor);
        if (c && c.a > 0) {
          stack.push(c);
          if (c.a === 1) break;
        }
        if (s.backgroundImage && s.backgroundImage !== "none") {
          stack.push({ r: 232, g: 225, b: 210, a: 1 });
          break;
        }
        node = node.parentElement;
      }
      let acc = { r: 255, g: 255, b: 255, a: 1 };
      for (let i = stack.length - 1; i >= 0; i -= 1) acc = mix(stack[i], acc);
      return acc;
    };
    const box = (element) => {
      const r = element.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    };
    const inViewport = (b) => b.w > 0 && b.h > 0 && b.y < innerHeight && b.y + b.h > 0;
    const shown = (element) =>
      element.checkVisibility({ visibilityProperty: true, opacityProperty: true, contentVisibilityAuto: true }) &&
      element.getClientRects().length > 0;

    const contrast = [];
    const seen = new Set();
    for (const element of document.querySelectorAll("a, button, h1, h2, h3, p, span, li, dt, dd, figcaption, summary")) {
      const text = element.textContent?.trim() ?? "";
      if (!text || [...element.children].some((c) => c.textContent?.trim())) continue;
      const style = getComputedStyle(element);
      if (!shown(element) || Number(style.opacity) < 0.9) continue;
      const b = box(element);
      if (!inViewport(b)) continue;
      const fg = parse(style.color);
      if (!fg) continue;
      const bg = bgOf(element);
      const cr = ratio(mix(fg, bg), bg);
      const px = Number.parseFloat(style.fontSize);
      const large = px >= 24 || (px >= 18.66 && Number(style.fontWeight) >= 700);
      const need = large ? 3 : 4.5;
      if (cr >= need) continue;
      const key = `${element.tagName}|${text.slice(0, 40)}|${Math.round(cr * 10)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      contrast.push({ label, tag: element.tagName, cls: String(element.className).slice(0, 60), text: text.slice(0, 48), ratio: Number(cr.toFixed(2)), need, fontSize: px, fg: style.color, box: b });
    }

    const leaves = [...document.querySelectorAll("a, p, span, h1, h2, h3, figcaption, strong, em, b, i")]
      .filter((element) => element.textContent?.trim() && !element.querySelector("a,p,span,h1,h2,h3,strong,em,b,i"))
      .filter((element) => shown(element) && Number(getComputedStyle(element).opacity) > 0.9)
      .map((element) => ({ element, b: box(element) }))
      .filter(({ b }) => inViewport(b) && b.w > 12 && b.h > 8);

    const related = (node, cand) => node === cand.element || cand.element.contains(node) || node.contains(cand.element);
    const opaque = (node) => {
      const m = getComputedStyle(node).backgroundColor.match(/rgba?\(([^)]+)\)/);
      if (!m) return false;
      const p = m[1].split(",").map((n) => Number(n.trim()));
      return p.length > 3 ? p[3] === 1 : true;
    };

    const overlaps = [];
    for (let i = 0; i < leaves.length; i += 1) {
      for (let j = i + 1; j < leaves.length; j += 1) {
        const A = leaves[i];
        const B = leaves[j];
        if (A.element.contains(B.element) || B.element.contains(A.element)) continue;
        const sharedAnchor = A.element.closest("a");
        if (sharedAnchor && sharedAnchor === B.element.closest("a")) continue;
        const ox = Math.min(A.b.x + A.b.w, B.b.x + B.b.w) - Math.max(A.b.x, B.b.x);
        const oy = Math.min(A.b.y + A.b.h, B.b.y + B.b.h) - Math.max(A.b.y, B.b.y);
        if (ox <= 2 || oy <= 2) continue;
        const smaller = Math.min(A.b.w * A.b.h, B.b.w * B.b.h);
        if (smaller <= 0 || (ox * oy) / smaller < 0.25) continue;
        const ta = A.element.textContent.trim().slice(0, 30);
        const tb = B.element.textContent.trim().slice(0, 30);
        if (ta === tb) continue;
        const ix = Math.max(A.b.x, B.b.x);
        const iy = Math.max(A.b.y, B.b.y);
        let bothPainted = 0;
        for (let si = 0; si < 3 && !bothPainted; si += 1) {
          for (let sj = 0; sj < 3 && !bothPainted; sj += 1) {
            const px = Math.min(innerWidth - 1, Math.max(0, ix + ((si + 0.5) / 3) * ox));
            const py = Math.min(innerHeight - 1, Math.max(0, iy + ((sj + 0.5) / 3) * oy));
            const stack = document.elementsFromPoint(px, py);
            const ai = stack.findIndex((n) => related(n, A));
            const bi = stack.findIndex((n) => related(n, B));
            if (ai < 0 || bi < 0) continue;
            const lower = ai > bi ? A : B;
            const covered = stack.slice(0, Math.max(ai, bi)).some((n) => opaque(n) && !related(n, lower));
            if (!covered) bothPainted += 1;
          }
        }
        if (!bothPainted) continue;
        overlaps.push({ label, a: ta, b: tb, aBox: A.b, bBox: B.b, overlapPct: Math.round(((ox * oy) / smaller) * 100) });
      }
    }

    const glyphCollisions = [];
    const cache = new Map();
    for (const element of document.querySelectorAll("body *")) {
      const text = element.textContent?.trim() ?? "";
      if (!/^\d{2,}$/.test(text) || !shown(element)) continue;
      const style = getComputedStyle(element);
      const size = Number.parseFloat(style.fontSize);
      if (!(size >= 32) || !inViewport(box(element))) continue;
      const key = `${style.fontWeight}|${style.fontSize}|${style.fontFamily}`;
      let g = cache.get(key);
      if (!g) {
        g = document.createElement("canvas").getContext("2d");
        g.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        cache.set(key, g);
      }
      const track = style.letterSpacing === "normal" ? 0 : Number.parseFloat(style.letterSpacing) || 0;
      const metrics = [...text].map((d) => {
        const r = g.measureText(d);
        return { rsb: r.width - r.actualBoundingBoxRight, lsb: -r.actualBoundingBoxLeft };
      });
      for (let i = 0; i + 1 < metrics.length; i += 1) {
        const gap = metrics[i].rsb + track + metrics[i + 1].lsb;
        if (gap < size * 0.03) {
          glyphCollisions.push({ label, text, pair: text.slice(i, i + 2), gapPx: Number(gap.toFixed(2)), size, track: Number(track.toFixed(2)), cls: String(element.className).slice(0, 50) });
        }
      }
    }

    return { label, overflow: document.documentElement.scrollWidth - innerWidth, contrast, overlaps, glyphCollisions };
  }, label);

const dedupe = (rows, keyOf) => {
  const map = new Map();
  for (const row of rows) if (!map.has(keyOf(row))) map.set(keyOf(row), row);
  return [...map.values()];
};

try {
  for (const [label, viewport] of Object.entries(VIEWPORTS)) {
    const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.on("pageerror", (e) => report.errors.push(`${label} pageerror: ${e.message}`));
    page.on("console", (m) => { if (m.type() === "error") report.errors.push(`${label} console: ${m.text()}`); });
    await page.goto(BASE, { waitUntil: "load" });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((r) => setTimeout(r, 900));
    });
    const collect = (r) => {
      report.contrast.push(...r.contrast);
      report.overlaps.push(...r.overlaps);
      report.glyphCollisions.push(...r.glyphCollisions);
      if (r.overflow > 1) report.errors.push(`${r.label}: horizontal overflow ${r.overflow}px`);
    };
    collect(await audit(page, `${label}/top`));
    await page.screenshot({ path: `${OUT}/${label}-top.png` });
    if (label === "desktop" || label === "tablet" || label === "mobile") {
      for (const id of SECTIONS) {
        await page.evaluate((id) => document.getElementById(id)?.scrollIntoView({ block: "start", behavior: "instant" }), id);
        await page.waitForTimeout(300);
        collect(await audit(page, `${label}/${id}`));
        await page.screenshot({ path: `${OUT}/${label}-${id}.png` });
      }
    }
    if (label === "mobile") {
      await page.locator("#menuBtn").click();
      await page.waitForTimeout(300);
      collect(await audit(page, `${label}/menu`));
      await page.screenshot({ path: `${OUT}/${label}-menu.png` });
    }
    await context.close();
  }
} finally {
  await browser.close();
}

report.contrast = dedupe(report.contrast, (r) => `${r.tag}|${r.text}|${r.ratio}`);
report.overlaps = dedupe(report.overlaps, (r) => `${r.a}|${r.b}`);
report.glyphCollisions = dedupe(report.glyphCollisions, (r) => `${r.text}|${r.pair}`);
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));

const failures = report.contrast.length + report.overlaps.length + report.glyphCollisions.length + report.errors.length;
for (const r of report.contrast) console.log(`FAIL contrast ${r.ratio} < ${r.need} | ${r.label} ${r.cls} "${r.text}"`);
for (const r of report.overlaps) console.log(`FAIL overlap ${r.overlapPct}% | ${r.label} "${r.a}" <> "${r.b}"`);
for (const r of report.glyphCollisions) console.log(`FAIL glyph gap ${r.gapPx}px @${r.size}px | ${r.label} "${r.text}" ${r.cls}`);
for (const e of report.errors) console.log(`FAIL ${e}`);
console.log(`${failures ? "FAIL" : "PASS"} qa-home-quality | contrast=${report.contrast.length} overlap=${report.overlaps.length} glyph=${report.glyphCollisions.length} errors=${report.errors.length}`);
process.exitCode = failures ? 1 : 0;
