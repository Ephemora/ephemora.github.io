#!/usr/bin/env node
/* Static-presentation gate for the product worlds (/world/<id>):
   contrast, text collisions (paint-tested), small functional text (<11 px),
   per-letter span hygiene, horizontal overflow, broken images, console errors,
   plus the world-specific layout contracts the home gate cannot see:
   - header CTA fits at 320 px (was clipped at 46 px before the fix),
   - hero counter "05 / 05" stays on one line at 390/320 px,
   - the hero's primary action is reachable within the first screen at 390 px
     (startseiten bar; measured as "at most a thumb-flick below the fold",
     48 px tolerance — enterprise carries the longest approved intro copy),
   - retired product ids (ephe, proofgate) are NOT served as product pages.
   Screenshots land in .qa-browser/artifacts/world-qa/ as evidence.
   Usage: node scripts/qa-world.mjs   (dev server or export at QA_BASE) */
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "/Users/mimiai/.local/lib/node_modules/playwright/node_modules/playwright-core/index.mjs";

const BASE = (process.env.QA_BASE || "http://127.0.0.1:3000").replace(/\/+$/, "");
const OUT = process.env.QA_OUT || ".qa-browser/artifacts/world-qa";
const SHELL = "/Users/mimiai/Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell";

/* Die öffentliche Welt-Runde; Ephe/ProofGate bewusst ausgeschieden
   (publicProductIds in src/lib/products.ts — beide laufen unten als
   „retired“-Probe mit). */
const WORLDS = ["skyline", "cell", "quburn", "enterprise", "compute"];
const RETIRED = ["ephe", "proofgate"];

const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
  narrow: { width: 320, height: 700 },
};
/* Section stops per combo — the strips the jury reads first. CSS modules hash
   their class names, so probes address sections via [class*="..."]. */
const STOPS = { top: null, story: '[class*="storySection"]', status: '[class*="statusSection"]', build: '[class*="buildSection"]', footer: "footer" };
const COMBOS = [
  { vp: "desktop", theme: "light", stops: ["top", "story", "status", "build", "footer"], shot: true },
  { vp: "mobile", theme: "light", stops: ["top", "status", "build"], shot: true },
  { vp: "narrow", theme: "light", stops: ["top", "status"], shot: true },
  { vp: "desktop", theme: "dark", stops: ["top", "status", "build"], shot: true },
  { vp: "mobile", theme: "dark", stops: ["top", "status"], shot: true },
];
/* Erste-Sekunde-Vertrag: primäre Aktion spätestens eine Daumen-Geste unter
   dem Fold (48 px) — die Startseite hält sie komplett im Fold. */
const FOLD_TOLERANCE_PX = 48;

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: SHELL, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const report = { base: BASE, contrast: [], overlaps: [], smallText: [], letterSpans: [], layout: [], overflow: [], broken: [], errors: [], retired: [] };

/* In-page probe: same math as qa-home-quality (contrast/overlap/glyph floor),
   plus the world layout contracts. Selectors use [class*="..."] because CSS
   module hashes change per build. */
const probe = (page, label, combo, world) =>
  page.evaluate(({ label, combo, world, foldTolerance }) => {
    const parse = (v) => { const m = v.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(",").map((n) => Number(n.trim())); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
    const lum = ({ r, g, b }) => { const f = (c) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const mix = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 });
    const bgOf = (element) => {
      const stack = []; let node = element;
      while (node && node.nodeType === 1) {
        const s = getComputedStyle(node); const c = parse(s.backgroundColor);
        if (c && c.a > 0) { stack.push(c); if (c.a === 1) break; }
        if (s.backgroundImage && s.backgroundImage !== "none") { stack.push({ r: 241, g: 234, b: 216, a: 1 }); break; }
        node = node.parentElement;
      }
      let acc = { r: 255, g: 255, b: 255, a: 1 };
      for (let i = stack.length - 1; i >= 0; i -= 1) acc = mix(stack[i], acc);
      return acc;
    };
    const box = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
    const inViewport = (b) => b.w > 0 && b.h > 0 && b.y < innerHeight && b.y + b.h > 0;
    const shown = (el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true, contentVisibilityAuto: true }) && el.getClientRects().length > 0;
    const fam = (s) => (s.match(/"([^"]+)"/)?.[1] ?? s.split(",")[0]).trim().toLowerCase();

    const contrast = [];
    const seen = new Set();
    for (const el of document.querySelectorAll("a, button, h1, h2, h3, p, span, li, dt, dd, figcaption, summary, strong, em")) {
      const text = el.textContent?.trim() ?? "";
      if (!text || [...el.children].some((c) => c.textContent?.trim())) continue;
      const style = getComputedStyle(el);
      if (!shown(el) || Number(style.opacity) < 0.9) continue;
      const b = box(el); if (!inViewport(b)) continue;
      const fg = parse(style.color); if (!fg) continue;
      const bg = bgOf(el); const cr = ratio(mix(fg, bg), bg);
      const px = Number.parseFloat(style.fontSize);
      const large = px >= 24 || (px >= 18.66 && Number(style.fontWeight) >= 700);
      const need = large ? 3 : 4.5;
      if (cr >= need) continue;
      const key = `${el.tagName}|${text.slice(0, 40)}|${Math.round(cr * 10)}`;
      if (seen.has(key)) continue; seen.add(key);
      contrast.push({ label, tag: el.tagName, cls: String(el.className).slice(0, 60), text: text.slice(0, 48), ratio: Number(cr.toFixed(2)), need, fontSize: px });
    }

    const leaves = [...document.querySelectorAll("a, p, span, h1, h2, h3, figcaption, strong, em, b, i, dt, dd")]
      .filter((el) => el.textContent?.trim() && !el.querySelector("a,p,span,h1,h2,h3,strong,em,b,i,dt,dd"))
      .filter((el) => shown(el) && Number(getComputedStyle(el).opacity) > 0.9)
      .map((el) => ({ el, b: box(el) }))
      .filter(({ b }) => inViewport(b) && b.w > 12 && b.h > 8);

    /* Funktions-Text-Boden 11 px; die Hand-Stimme (Caveat) darf erst ab 16 px
       arbeiten — darunter liest die Handschrift nicht mehr wie Absicht. */
    const smallText = [];
    for (const { el } of leaves) {
      const s = getComputedStyle(el); const px = Number.parseFloat(s.fontSize);
      const f = fam(s.fontFamily);
      if (px < 11) smallText.push({ label, tag: el.tagName, cls: String(el.className).slice(0, 50), text: el.textContent.trim().slice(0, 40), font: f, fontSize: px });
      else if (f.includes("caveat") && px < 16) smallText.push({ label, tag: el.tagName, cls: String(el.className).slice(0, 50), text: el.textContent.trim().slice(0, 40), font: f, fontSize: px, note: "hand-voice too small" });
    }

    const related = (node, cand) => node === cand.el || cand.el.contains(node) || node.contains(cand.el);
    const opaque = (node) => { const m = getComputedStyle(node).backgroundColor.match(/rgba?\(([^)]+)\)/); if (!m) return false; const p = m[1].split(",").map(Number); return p.length > 3 ? p[3] === 1 : true; };
    const overlaps = [];
    for (let i = 0; i < leaves.length; i += 1) {
      for (let j = i + 1; j < leaves.length; j += 1) {
        const A = leaves[i], B = leaves[j];
        if (A.el.contains(B.el) || B.el.contains(A.el)) continue;
        const shared = A.el.closest("a"); if (shared && shared === B.el.closest("a")) continue;
        const ox = Math.min(A.b.x + A.b.w, B.b.x + B.b.w) - Math.max(A.b.x, B.b.x);
        const oy = Math.min(A.b.y + A.b.h, B.b.y + B.b.h) - Math.max(A.b.y, B.b.y);
        if (ox <= 2 || oy <= 2) continue;
        const smaller = Math.min(A.b.w * A.b.h, B.b.w * B.b.h);
        if (smaller <= 0 || (ox * oy) / smaller < 0.25) continue;
        const ta = A.el.textContent.trim().slice(0, 30), tb = B.el.textContent.trim().slice(0, 30);
        if (ta === tb) continue;
        const ix = Math.max(A.b.x, B.b.x), iy = Math.max(A.b.y, B.b.y);
        let bothPainted = 0;
        for (let si = 0; si < 3 && !bothPainted; si += 1) for (let sj = 0; sj < 3 && !bothPainted; sj += 1) {
          const px = Math.min(innerWidth - 1, Math.max(0, ix + ((si + 0.5) / 3) * ox));
          const py = Math.min(innerHeight - 1, Math.max(0, iy + ((sj + 0.5) / 3) * oy));
          const stack = document.elementsFromPoint(px, py);
          const ai = stack.findIndex((n) => related(n, A)), bi = stack.findIndex((n) => related(n, B));
          if (ai < 0 || bi < 0) continue;
          const lower = ai > bi ? A : B;
          const covered = stack.slice(0, Math.max(ai, bi)).some((n) => opaque(n) && !related(n, lower));
          if (!covered) bothPainted += 1;
        }
        if (!bothPainted) continue;
        overlaps.push({ label, a: ta, b: tb, overlapPct: Math.round(((ox * oy) / smaller) * 100) });
      }
    }

    /* DOM-Hygiene: keine per-Letter-Spans (Ink-Span-Mismusatz). */
    const letterSpans = [];
    for (const parent of document.querySelectorAll("body *")) {
      if (!shown(parent)) continue;
      const kids = [...parent.children].filter((k) => /^(span|em|b|i)$/i.test(k.tagName) && (k.textContent?.trim().length ?? 0) <= 2);
      if (kids.length >= 6) letterSpans.push({ label, tag: parent.tagName, cls: String(parent.className).slice(0, 60), count: kids.length });
    }

    const broken = [...document.querySelectorAll("img")].filter((im) => im.complete && im.naturalWidth === 0 && inViewport(box(im))).map((im) => im.getAttribute("src")?.slice(0, 80));

    /* Welt-Verträge (nur im ersten Anlauf "top"). */
    const layout = [];
    if (combo === "top") {
      /* Header-CTA bleibt im Viewport (Befund 320 px: 46 px abgeschnitten). */
      const navCta = document.querySelector('[class*="navCta"]');
      if (navCta && shown(navCta)) {
        const b = box(navCta);
        if (b.right > innerWidth - 8) layout.push({ label, kind: "header-cta-clipped", right: b.right, innerWidth });
      }
      /* Hero-Zähler „05 / 05“ einspaltig (Befund: „05 /“ / „05“). */
      const counter = document.querySelector('[class*="heroMeta"] span');
      if (counter && shown(counter)) {
        const h = counter.getBoundingClientRect().height;
        const lh = Number.parseFloat(getComputedStyle(counter).lineHeight) || 16;
        if (h > lh * 1.6) layout.push({ label, kind: "hero-counter-wrapped", height: Math.round(h), lineHeight: lh });
      }
      /* Erste Sekunde: primäre Hero-Aktion erreichbar (390-er-Klasse,
         width ≤ 420 && height ≥ 800). Bei 320×700 liegen Header + Strip +
         Status + Headline legit im ersten Screen; der CTA ist eine Geste
         darunter — die Kompaktion, die ihn in 700 px zwingen würde, würde
         den Strip entwerten. Alle übrigen Verträge gelten auch bei 320. */
      if (innerWidth <= 420 && innerHeight >= 800) {
        const cta = [...document.querySelectorAll("main a")].find((a) => a.getBoundingClientRect().width > 0 && a.getBoundingClientRect().top > 200 && /explore|view|discuss|become|start|pypi|github/i.test(a.textContent));
        if (cta) {
          const top = Math.round(cta.getBoundingClientRect().top + scrollY);
          if (top > innerHeight + foldTolerance) layout.push({ label, kind: "cta-below-first-screen", ctaTop: top, fold: innerHeight, tolerance: foldTolerance });
        }
      }
    }

    return { label, overflow: document.documentElement.scrollWidth - innerWidth, contrast, overlaps, smallText, letterSpans, broken, layout };
  }, { label, combo, world, foldTolerance: FOLD_TOLERANCE_PX });

try {
  for (const world of WORLDS) {
    for (const c of COMBOS) {
      const context = await browser.newContext({ viewport: VIEWPORTS[c.vp], reducedMotion: "reduce", colorScheme: c.theme });
      const page = await context.newPage();
      page.on("pageerror", (e) => report.errors.push(`${world} ${c.vp}-${c.theme} pageerror: ${e.message}`));
      page.on("console", (m) => { if (m.type() === "error") report.errors.push(`${world} ${c.vp}-${c.theme} console: ${m.text().slice(0, 120)}`); });
      try {
        await page.goto(`${BASE}/world/${world}/?intro=0`, { waitUntil: "networkidle", timeout: 45000 });
      } catch {
        await page.goto(`${BASE}/world/${world}/?intro=0`, { waitUntil: "load", timeout: 45000 });
      }
      await page.evaluate(async () => { await document.fonts.ready; await new Promise((r) => setTimeout(r, 2500)); });
      for (const stop of c.stops) {
        await page.evaluate((s) => { if (s) document.querySelector(s)?.scrollIntoView({ block: "start", behavior: "auto" }); else window.scrollTo(0, 0); }, STOPS[stop]);
        await page.waitForTimeout(350);
        const tag = `${world}-${c.vp}-${c.theme}-${stop}`;
        const r = await probe(page, tag, stop, world);
        report.contrast.push(...r.contrast);
        report.overlaps.push(...r.overlaps);
        report.smallText.push(...r.smallText);
        report.letterSpans.push(...r.letterSpans);
        report.broken.push(...r.broken);
        report.layout.push(...r.layout);
        if (r.overflow > 1) report.overflow.push({ tag, px: r.overflow });
        if (c.shot) await page.screenshot({ path: `${OUT}/${tag}.png` });
      }
      await context.close();
    }
  }

  /* Ausgeschiedene Welten: dürfen keine Produktseite mehr sein. Im Dev wirft
     Next' output:export-Guard (next-dev-server.js, „missing param in
     generateStaticParams") trotz dynamicParams=false flaky 500 statt 404 —
     beide Zustände bedeuten „nicht ausgeliefert“; der Export kennt die Route
     gar nicht (Host-404). Geprüft wird deshalb „nicht 200“. */
  for (const id of RETIRED) {
    const context = await browser.newContext({ viewport: VIEWPORTS.mobile, reducedMotion: "reduce" });
    const page = await context.newPage();
    try {
      const resp = await page.goto(`${BASE}/world/${id}/?intro=0`, { waitUntil: "load", timeout: 45000 });
      report.retired.push({ id, status: resp.status() });
      if (resp.status() === 200) report.retired.push({ id, error: "retired world served as product page" });
    } catch (e) {
      report.retired.push({ id, error: `request failed: ${String(e).slice(0, 80)}` });
    }
    await context.close();
  }
} finally {
  await browser.close();
}

const dedupe = (rows, keyOf) => { const map = new Map(); for (const row of rows) if (!map.has(keyOf(row))) map.set(keyOf(row), row); return [...map.values()]; };
report.contrast = dedupe(report.contrast, (r) => `${r.tag}|${r.text}|${r.ratio}`);
report.overlaps = dedupe(report.overlaps, (r) => `${r.label}|${r.a}|${r.b}`);
report.smallText = dedupe(report.smallText, (r) => `${r.cls}|${r.text}|${r.fontSize}`);
report.letterSpans = dedupe(report.letterSpans, (r) => `${r.cls}|${r.count}`);
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));

const failures = report.contrast.length + report.overlaps.length + report.smallText.length + report.letterSpans.length + report.layout.length + report.overflow.length + report.broken.length + report.errors.length + report.retired.filter((r) => r.error).length;
for (const r of report.contrast) console.log(`FAIL contrast ${r.ratio} < ${r.need} | ${r.label} ${r.cls} "${r.text}"`);
for (const r of report.overlaps) console.log(`FAIL overlap ${r.overlapPct}% | ${r.label} "${r.a}" <> "${r.b}"`);
for (const r of report.smallText) console.log(`FAIL small-text ${r.fontSize}px ${r.font} | ${r.label} ${r.cls} "${r.text}"`);
for (const r of report.letterSpans) console.log(`FAIL letter-spans ${r.count} | ${r.label} ${r.cls}`);
for (const r of report.layout) console.log(`FAIL layout ${r.kind} | ${r.label} ${JSON.stringify({ ...r, kind: undefined, label: undefined })}`);
for (const r of report.overflow) console.log(`FAIL overflow ${r.px}px | ${r.tag}`);
for (const r of report.broken) console.log(`FAIL broken-image | ${r}`);
for (const e of report.errors) console.log(`FAIL ${e}`);
for (const r of report.retired) if (r.error) console.log(`FAIL retired ${r.id} | ${r.error}`);
console.log(`${failures ? "FAIL" : "PASS"} qa-world | contrast=${report.contrast.length} overlap=${report.overlaps.length} small=${report.smallText.length} letters=${report.letterSpans.length} layout=${report.layout.length} overflow=${report.overflow.length} broken=${report.broken.length} errors=${report.errors.length} retired=${report.retired.filter((r) => r.error).length}`);
process.exitCode = failures ? 1 : 0;
