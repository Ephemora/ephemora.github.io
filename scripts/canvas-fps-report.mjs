#!/usr/bin/env node
/* Canvas-FPS-Report — „Das gefaltete Protokoll“ (Homepage, canvas#foldStage).
 *
 * Was gemessen wird (alles im Tab, nicht invasiv — kein Instrumentierungs-Code
 * in der App):
 *   - rAF-Fps über ein Zeitfenster (Standard 10 s): Deltas zwischen
 *     requestAnimationFrame-Ticks via performance.now().
 *   - 1 %-Low-Fps = 1000 / P99(Framezeit) (nearest-rank über die Deltas).
 *   - rAF-Gaps: Deltas > 50 ms (≈ 3+ verpasste 60-Hz-Vsyncs).
 *   - Long Tasks: PerformanceObserver('longtask') — Hauptthread-Tasks > 50 ms,
 *     Anzahl + kumulierte Busy-Zeit.
 *
 * Methodik — bewusst ehrlich gekennzeichnet:
 *   - baseline: chrome-headless-shell + --use-gl=swiftshader. Software-Raster,
 *     KEINE Prognose für reale GPU-Fps; dient nur als reproduzierbare
 *     Referenz-/Smoke-Basis.
 *   - gpu: reguläres Chromium HEADED ohne SwiftShader-Flags — auf macOS rendert
 *     Chrome dann über Metal/ANGLE (Fenster öffnet sich kurz). Schlägt der
 *     headed-Start fehl, Ausweichwege in dieser Reihenfolge, jeweils im
 *     renderer-Feld gekennzeichnet: (2) headless + --use-angle=metal
 *     (ANNÄHERUNG, kein Display-Compositor), (3) SwiftShader (reine Software).
 *   - „gpu“ misst die GPU des Macs, der den Browser fährt — KEIN
 *     Mittelklasse-Telefon. Mobile-Zeilen sind Emulation: Viewport 390×844 +
 *     DPR 2, aber kein Touch (pointer:fine bleibt aktiv, der Wheel-Glide der
 *     Seite läuft). Bei ≤ 820 px schaltet die Seite in den LOW-Pfad (flache
 *     Karte ohne Gradients/Staub, Canvas-DPR 1) — das ist das ausgelieferte
 *     Mobilverhalten, kein Messfehler; im Pfad-Feld pro Zeile ausgewiesen.
 *   - --throttle N: CDP Emulation.setCPUThrottlingRate — CPU-Drosselung als
 *     grobe Annäherung an ein schwächeres Gerät; die GPU bleibt die des Macs.
 *   - --fullpencil erzwingt (?fullpencil) den Volllauf-Pfad auch schmal —
 *     Worst-Case-Zeile, kein Standardverhalten.
 *   - Für einen 2D-Canvas gibt es keinen programmatischen Renderer-String;
 *     protokolliert werden Launch-Flags, Headless-Zustand und die von Chrome
 *     gemeldeten GPU-Geräte (CDP SystemInfo) — Hinweise, keine Nachweise.
 *
 * Benutzung:
 *   node scripts/canvas-fps-report.mjs [--mode baseline|gpu|both] [--base URL]
 *        [--cases hero,scroll,fold] [--viewports desktop,desktop2,mobile]
 *        [--duration 10000] [--throttle 0] [--fullpencil] [--out datei.json]
 *   QA_BASE (env) setzt die Basis-URL, Voreinstellung http://127.0.0.1:3000.
 *   PW_CORE (env) setzt den playwright-core-Pfad; Voreinstellungen siehe unten.
 *
 * Lastfälle:
 *   hero   — Ruhig am Seitenanfang, keine Eingabe (Canvas rendert dort nur bei
 *            y/p-Änderung oder lebenden Effekten — im Ruhezustand idelt es).
 *   scroll — kontinuierliches Pumpen vertrauenswürdiger Wheel-Events: erst bis
 *            zum Dokumentende, dann zurück (nimmt den Wheel-Glide der Seite).
 *   fold   — langsames Pendeln um die #products-Position (±350 px, Periode
 *            4 s): genau dort öffnen sich die Falze, Staub und Nachfedern
 *            arbeiten.
 */
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const TICK_MS = 70;      /* Wheel-Pumpe: ein Event je Tick */
const GAP_MS = 50;       /* rAF-Delta ab dem ein Frame als Lücke zählt */
const FOLD_PERIOD = 4000;/* Pendelperiode des Falz-Falls (ms) */

/* ---------- Argumente ---------- */
const args = {};
for (let i = 2; i < process.argv.length; i += 1) {
  const a = process.argv[i];
  if (!a.startsWith("--")) continue;
  const key = a.slice(2);
  const next = process.argv[i + 1];
  if (next === undefined || next.startsWith("--")) args[key] = true;
  else { args[key] = next; i += 1; }
}
const BASE = (typeof args.base === "string" ? args.base : process.env.QA_BASE ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const MODE = typeof args.mode === "string" ? args.mode : "both";
const DURATION = Number(args.duration ?? 10000);
const THROTTLE = Number(args.throttle ?? 0);
const FULLPENCIL = Boolean(args.fullpencil);
const OUT = typeof args.out === "string" ? args.out : null;
const CASES = String(args.cases ?? "hero,scroll,fold").split(",").map((s) => s.trim()).filter(Boolean);
const VIEWPORTS_ARG = typeof args.viewports === "string" ? args.viewports.split(",").map((s) => s.trim()).filter(Boolean) : null;

const VIEWPORTS = {
  desktop:  { key: "desktop",  label: "1440x900",      width: 1440, height: 900, dpr: 1 },
  desktop2: { key: "desktop2", label: "1440x900 DPR2", width: 1440, height: 900, dpr: 2 },
  mobile:   { key: "mobile",   label: "390x844",       width: 390,  height: 844, dpr: 2 },
};
const DEFAULT_VIEWPORTS = { baseline: ["desktop", "mobile"], gpu: ["desktop", "desktop2", "mobile"] };

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const r1 = (v) => Math.round(v * 10) / 10;

/* ---------- playwright-core finden ---------- */
async function loadPlaywright() {
  const candidates = [
    process.env.PW_CORE,
    /* Historischer Pfad aus dem QA-Auftrag (Projekt inzwischen entfernt): */
    "/Users/mimiai/ephemera-site-v2-atlas/node_modules/playwright-core/index.mjs",
    /* Global installiertes Playwright (npm -g): */
    "/Users/mimiai/.local/lib/node_modules/playwright/node_modules/playwright-core/index.mjs",
    new URL("../node_modules/playwright-core/index.mjs", import.meta.url).pathname,
  ].filter(Boolean);
  for (const p of candidates) {
    if (!existsSync(p)) continue;
    const pw = await import(pathToFileURL(p).href);
    let version = "";
    try { version = JSON.parse(await readFile(p.replace(/index\.mjs$/, "package.json"), "utf8")).version; } catch {}
    return { pw, path: p, version };
  }
  throw new Error("playwright-core nicht gefunden — PW_CORE env setzen. Kandidaten: " + candidates.join(" | "));
}

/* ---------- Chromium-Binaries ---------- */
function findBrowserBinaries() {
  const root = process.env.PW_BROWSERS ?? "/Users/mimiai/Library/Caches/ms-playwright";
  const out = { root, headlessShell: null, regular: null };
  if (!existsSync(root)) return out;
  for (const dir of readdirSync(root)) {
    const base = `${root}/${dir}`;
    if (dir.startsWith("chromium_headless_shell-")) {
      for (const sub of ["chrome-headless-shell-mac-arm64/chrome-headless-shell", "chrome-headless-shell-mac/chrome-headless-shell"]) {
        const p = `${base}/${sub}`;
        if (existsSync(p)) { out.headlessShell = p; break; }
      }
    } else if (dir.startsWith("chromium-")) {
      for (const sub of [
        "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
        "chrome-mac/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
        "chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium",
        "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
      ]) {
        const p = `${base}/${sub}`;
        if (existsSync(p)) { out.regular = p; break; }
      }
    }
  }
  return out;
}

/* ---------- Browser-Start ---------- */
async function launchFor(pw, bins, mode) {
  if (mode === "baseline") {
    if (!bins.headlessShell) throw new Error("chrome-headless-shell nicht gefunden unter " + bins.root);
    const launchArgs = ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"];
    const browser = await pw.chromium.launch({ headless: true, executablePath: bins.headlessShell, args: launchArgs });
    return { browser, label: "SwiftShader (Software-Raster, headless)", headless: true, args: launchArgs, exec: bins.headlessShell, renderer: "SwiftShader" };
  }
  if (bins.regular) {
    try {
      const browser = await pw.chromium.launch({ headless: false, executablePath: bins.regular });
      return { browser, label: "Reguläres Chromium, headed — macOS Metal/ANGLE erwartet", headless: false, args: [], exec: bins.regular, renderer: "GPU-headed" };
    } catch (e) {
      console.warn(`[gpu] headed-Start fehlgeschlagen (${String(e?.message ?? e).split("\n")[0]})`);
    }
  }
  if (bins.regular) {
    try {
      const launchArgs = ["--no-sandbox", "--use-angle=metal"];
      const browser = await pw.chromium.launch({ headless: true, executablePath: bins.regular, args: launchArgs });
      return { browser, label: "Reguläres Chromium, headless --use-angle=metal (ANNÄHERUNG, kein Display-Compositor)", headless: true, args: launchArgs, exec: bins.regular, renderer: "GPU-metal-headless (Annäherung)" };
    } catch (e) {
      console.warn(`[gpu] --use-angle=metal fehlgeschlagen (${String(e?.message ?? e).split("\n")[0]})`);
    }
  }
  if (bins.headlessShell) {
    const launchArgs = ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"];
    const browser = await pw.chromium.launch({ headless: true, executablePath: bins.headlessShell, args: launchArgs });
    return { browser, label: "Ausweich: SwiftShader headless — KEIN GPU-Lauf", headless: true, args: launchArgs, exec: bins.headlessShell, renderer: "SwiftShader (Ausweich)" };
  }
  throw new Error("kein Chromium gefunden unter " + bins.root);
}

/* ---------- Metrik ---------- */
function frameStats(deltas, elapsedMs) {
  const frames = deltas.length;
  if (!frames) return { frames: 0, elapsedMs: r1(elapsedMs), avgFps: 0, low1Fps: 0, p50: 0, p95: 0, p99: 0, gaps: 0, maxFrameMs: 0 };
  const sorted = [...deltas].sort((a, b) => a - b);
  const pick = (p) => sorted[clamp(Math.floor(p * sorted.length), 0, sorted.length - 1)];
  return {
    frames,
    elapsedMs: r1(elapsedMs),
    avgFps: r1(1000 / (sorted.reduce((s, v) => s + v, 0) / frames)),
    low1Fps: r1(1000 / pick(0.99)),
    p50: r1(pick(0.5)),
    p95: r1(pick(0.95)),
    p99: r1(pick(0.99)),
    gaps: deltas.filter((d) => d > GAP_MS).length,
    maxFrameMs: r1(sorted[sorted.length - 1]),
  };
}

/* ---------- Fahrer (vertrauenswürdige Wheel-Events über den Glide) ---------- */
async function driveScroll(page, durationMs, maxScroll) {
  const t0 = Date.now();
  const half = durationMs / 2;
  const perTick = clamp(maxScroll / Math.max(1, (durationMs * 0.45) / TICK_MS), 60, 600);
  let dir = 1;
  while (Date.now() - t0 < durationMs) {
    if (dir === 1 && Date.now() - t0 >= half) dir = -1;
    try { await page.mouse.wheel(0, dir * perTick); } catch { break; }
    await page.waitForTimeout(TICK_MS);
  }
}
async function driveFold(page, durationMs, center, maxScroll) {
  const amp = Math.max(80, Math.min(350, center, maxScroll - center));
  const t0 = Date.now();
  while (Date.now() - t0 < durationMs) {
    const el = Date.now() - t0;
    const target = clamp(center + amp * Math.sin((2 * Math.PI * el) / FOLD_PERIOD), 0, maxScroll);
    let y = 0;
    try { y = await page.evaluate(() => window.scrollY); } catch { break; }
    const dy = clamp(0.8 * (target - y), -500, 500);
    if (Math.abs(dy) > 1) { try { await page.mouse.wheel(0, dy); } catch { break; } }
    await page.waitForTimeout(TICK_MS);
  }
}

/* ---------- Ein Lauf ---------- */
async function runOne({ browser, mode, renderer, vpKey, caseKey, durationMs, throttle, fullpencil, base, gpuDevices = "" }) {
  const vp = VIEWPORTS[vpKey];
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: vp.dpr,
    reducedMotion: "no-preference",
  });
  try {
    const page = await context.newPage();
    if (throttle > 1) {
      const cdp = await context.newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle });
    }

    await page.goto(base + (fullpencil ? "?fullpencil" : ""), { waitUntil: "load", timeout: 120000 });
    await page.waitForFunction(() => { const c = document.querySelector("#foldStage"); return !!c && c.width > 0; }, undefined, { timeout: 30000 });
    await page.waitForTimeout(2000); /* Idle-Warmup: Kacheln vorgenerieren lassen */

    await page.evaluate(() => {
      window.__qaLT = [];
      try {
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) window.__qaLT.push({ s: Math.round(e.startTime), d: Math.round(e.duration) });
        }).observe({ type: "longtask", buffered: true });
      } catch { /* kein longtask-Support */ }
    });

    const geo = await page.evaluate(() => {
      const products = document.querySelector("#products");
      return {
        maxScroll: Math.max(0, document.documentElement.scrollHeight - innerHeight),
        vh: innerHeight,
        productsTop: products ? products.getBoundingClientRect().top + window.scrollY : Math.round((document.documentElement.scrollHeight - innerHeight) * 0.35),
      };
    });
    const foldCenter = clamp(geo.productsTop - geo.vh * 0.5, 0, geo.maxScroll);
    if (caseKey === "fold") {
      await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), foldCenter);
      await page.waitForTimeout(1800); /* Falz öffnen, Staub ausklingen lassen */
    } else {
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await page.waitForTimeout(caseKey === "hero" ? 1800 : 1000);
    }

    const ltStart = await page.evaluate(() => window.__qaLT.length);
    const measure = page.evaluate(async (dur) => {
      const deltas = [];
      let last = performance.now();
      const t0 = last;
      await new Promise((res) => {
        const frame = (now) => {
          deltas.push(now - last);
          last = now;
          if (now - t0 >= dur) res();
          else requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      });
      return { deltas, elapsed: performance.now() - t0 };
    }, durationMs);
    const drive = caseKey === "hero" ? null
      : caseKey === "scroll" ? driveScroll(page, durationMs, geo.maxScroll)
      : driveFold(page, durationMs, foldCenter, geo.maxScroll);
    if (drive) await drive;
    const m = await measure;
    const lt = await page.evaluate((i) => window.__qaLT.slice(i), ltStart);
    const probe = await page.evaluate(() => {
      const c = document.querySelector("#foldStage");
      let attrs = null;
      try { attrs = c?.getContext("2d")?.getContextAttributes?.() ?? null; } catch {}
      return {
        dpr: window.devicePixelRatio,
        inner: [window.innerWidth, window.innerHeight],
        canvasBacking: c ? [c.width, c.height] : [0, 0],
        canvasAttrs: attrs,
        foldP: document.documentElement.dataset.foldP ?? null,
        lowMedia: window.matchMedia("(max-width: 820px)").matches,
      };
    });

    return {
      mode, renderer, case: caseKey, viewport: vp.label, vpKey,
      devDpr: probe.dpr, canvasBacking: probe.canvasBacking.join("x"),
      path: fullpencil ? "FULL (?fullpencil erzwungen)" : probe.lowMedia ? "LOW (≤820px)" : "FULL",
      throttle: throttle > 1 ? `${throttle}x CPU` : "1x",
      fullpencil,
      ...frameStats(m.deltas, m.elapsed),
      longtasks: lt.length,
      longtaskBusyMs: Math.round(lt.reduce((s, e) => s + e.d, 0)),
      maxLongtaskMs: lt.reduce((mx, e) => Math.max(mx, e.d), 0),
      foldP: probe.foldP,
      gpuDevices,
    };
  } finally {
    await context.close();
  }
}

/* ---------- Hauptprogramm ---------- */
const { pw, path: pwPath, version: pwVersion } = await loadPlaywright();
const bins = findBrowserBinaries();
const modes = MODE === "both" ? ["baseline", "gpu"] : [MODE];
if (MODE !== "both" && MODE !== "baseline" && MODE !== "gpu") throw new Error("unbekannter --mode: " + MODE);

const rows = [];
const metas = {};
let currentBrowser = null;
process.on("SIGINT", async () => { try { await currentBrowser?.close(); } catch {} process.exit(130); });

console.log(`canvas-fps-report — Basis ${BASE}, Fenster ${DURATION} ms, Wheel-Tick ${TICK_MS} ms, playwright-core ${pwVersion}`);
console.log(`Browser-Root: ${bins.root}\n  headless-shell: ${bins.headlessShell ?? "—"}\n  reguläres Chromium: ${bins.regular ?? "—"}`);

for (const mode of modes) {
  const launch = await launchFor(pw, bins, mode);
  currentBrowser = launch.browser;
  /* GPU-Geräteangabe (Hinweis, kein Aktivitätsnachweis) — SystemInfo hängt am
     Browser-Target, nicht an der Page-Session. */
  let gpuDevices = "";
  try {
    const bcdp = await launch.browser.newBrowserCDPSession();
    const info = await bcdp.send("SystemInfo.getInfo");
    gpuDevices = (info?.gpu?.devices ?? [])
      .map((d) => [d.vendorString, d.deviceString].filter(Boolean).join(" ") || `0x${(d.vendorId ?? 0).toString(16)}/0x${(d.deviceId ?? 0).toString(16)}`)
      .join(" | ");
  } catch { /* SystemInfo optional */ }
  metas[mode] = { label: launch.label, headless: launch.headless, args: launch.args, exec: launch.exec, renderer: launch.renderer, gpuDevices };
  console.log(`    gpu (SystemInfo): ${gpuDevices || "—"}`);
  console.log(`\n=== ${mode.toUpperCase()}: ${launch.label}`);
  console.log(`    exec: ${launch.exec}`);
  console.log(`    args: ${launch.args.join(" ") || "—"}`);
  const vpKeys = VIEWPORTS_ARG ?? DEFAULT_VIEWPORTS[mode] ?? Object.keys(VIEWPORTS);
  for (const vpKey of vpKeys) {
    if (!VIEWPORTS[vpKey]) throw new Error("unbekannter Viewport: " + vpKey);
    for (const caseKey of CASES) {
      process.stdout.write(`  ${vpKey}/${caseKey} ... `);
      try {
        const row = await runOne({ browser: launch.browser, mode, renderer: launch.renderer, vpKey, caseKey, durationMs: DURATION, throttle: THROTTLE, fullpencil: FULLPENCIL, base: BASE, gpuDevices });
        rows.push(row);
        console.log(`avg ${row.avgFps} fps | 1%-low ${row.low1Fps} | gaps ${row.gaps} | longtasks ${row.longtasks} (${row.longtaskBusyMs} ms) | ${row.path}, Canvas ${row.canvasBacking}, DPR ${row.devDpr}${row.throttle !== "1x" ? `, ${row.throttle}` : ""}`);
      } catch (e) {
        console.log("FEHLER: " + String(e?.message ?? e).split("\n")[0]);
        rows.push({ mode, renderer: launch.renderer, case: caseKey, viewport: VIEWPORTS[vpKey].label, vpKey, error: String(e?.message ?? e) });
      }
    }
  }
  await launch.browser.close();
  currentBrowser = null;
}

/* ---------- Tabellen ---------- */
const ok = rows.filter((r) => !r.error);
const bad = rows.filter((r) => r.error);
if (ok.length) {
  const head = ["renderer", "case", "viewport", "path", "throttle", "avgFps", "1%low", "p99ms", "gaps>50ms", "longtasks", "busyMs", "maxFrame", "canvas"];
  const widths = head.map((h) => h.length);
  const cells = ok.map((r) => [r.renderer, r.case, r.viewport, r.path, r.throttle, r.avgFps, r.low1Fps, r.p99, r.gaps, r.longtasks, r.longtaskBusyMs, r.maxFrameMs, `${r.canvasBacking}@${r.devDpr}`]);
  for (const c of cells) c.forEach((v, i) => { widths[i] = Math.max(widths[i], String(v).length); });
  const line = (arr) => arr.map((v, i) => String(v).padEnd(widths[i])).join("  ");
  console.log("\n" + line(head));
  console.log(widths.map((w) => "-".repeat(w)).join("  "));
  for (const c of cells) console.log(line(c));
  if (bad.length) for (const r of bad) console.log(`FEHLER  ${r.mode}/${r.vpKey}/${r.case}: ${r.error}`);

  console.log("\nMarkdown:\n");
  console.log(`| Renderer | Fall | Viewport | Pfad | Drossel | Ø fps | 1 %-Low | p99 ms | Gaps>50 ms | Longtasks | Busy ms | max. Frame |`);
  console.log(`|---|---|---|---|---|---|---|---|---|---|---|---|`);
  for (const r of ok) {
    console.log(`| ${r.renderer} | ${r.case} | ${r.viewport} | ${r.path} | ${r.throttle} | ${r.avgFps} | ${r.low1Fps} | ${r.p99} | ${r.gaps} | ${r.longtasks} | ${r.longtaskBusyMs} | ${r.maxFrameMs} |`);
  }
  for (const r of bad) console.log(`| ${r.renderer} | ${r.case} | ${r.viewport} | — | — | FEHLER: ${String(r.error).slice(0, 80)} | | | | | | |`);
}

if (OUT) {
  mkdirSync(OUT.replace(/\/[^/]+$/, ""), { recursive: true });
  const payload = {
    meta: {
      createdAt: new Date().toISOString(),
      base: BASE, durationMs: DURATION, tickMs: TICK_MS, gapMs: GAP_MS, foldPeriodMs: FOLD_PERIOD,
      throttle: THROTTLE, fullpencil: FULLPENCIL, cases: CASES,
      node: process.version, platform: `${process.platform} ${process.arch}`,
      playwrightCore: { path: pwPath, version: pwVersion },
      browserRoot: bins.root,
      launches: metas,
      definitions: {
        avgFps: "1000 / mittlere rAF-Framezeit",
        low1Fps: "1000 / P99(Framezeit), nearest-rank",
        gaps: "rAF-Deltas > 50 ms",
        longtasks: "PerformanceObserver('longtask'), Tasks > 50 ms",
      },
    },
    rows,
  };
  writeJson(OUT, payload);
  console.log(`\nJSON: ${OUT}`);
}
function writeJson(p, data) { import("node:fs").then((fs) => fs.writeFileSync(p, JSON.stringify(data, null, 2))); }
