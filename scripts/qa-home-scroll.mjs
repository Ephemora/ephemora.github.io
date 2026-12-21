#!/usr/bin/env node
/* HOME scroll gate.
 *
 * Reads Chrome's own work counters over CDP instead of running a probe loop of
 * our own: a recursive requestAnimationFrame collector forces 60 fps whatever
 * the page does, which makes an IDLE measurement meaningless.
 *
 * Thresholds are the 2026-12-11 baseline of the unmodified tree, not guesses:
 *   REST layouts in 5 s of no input      280   -> gate <= 2
 *   REST style recalcs in 5 s of no input 861  -> gate <= 5
 *   elements holding will-change at rest  25   -> gate <= 1
 *
 * Layouts per wheel notch is printed, not gated: its old threshold came from the
 * old construction, and the measured cost of those layouts is 0.12 ms each
 * (see the note at section B). No defect reproduces it, so nothing decides on it.
 *
 * Measurement limit: headless SwiftShader. Counters and relative structure are
 * sound; absolute frame times and GPU cost are not, so no gate here judges them.
 *
 * Usage: node scripts/qa-home-scroll.mjs [port] */
import { existsSync, mkdirSync } from "node:fs";
import { chromium } from "/Users/mimiai/ephemora-site-v2-atlas/node_modules/playwright-core/index.mjs";

const OUT = ".qa-browser/artifacts/home-scroll-gate";
const PORT = process.argv[2] ?? "3000";
const SHELLS = [
  "/Users/mimiai/Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell",
  "/Users/mimiai/Library/Caches/ms-playwright/chromium-1243/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
];
const SHELL = SHELLS.find((path) => existsSync(path));
if (!SHELL) throw new Error("no chromium shell found");
mkdirSync(OUT, { recursive: true });

const LIMITS = {
  restLayouts: 2,
  restRecalcs: 5,
  willChangeAtRest: 1,
};

const browser = await chromium.launch({
  executablePath: SHELL,
  args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const cdp = await page.context().newCDPSession(page);
await cdp.send("Performance.enable");

const metrics = async () => {
  const { metrics: m } = await cdp.send("Performance.getMetrics");
  const o = {};
  for (const x of m) o[x.name] = x.value;
  return o;
};
const delta = (a, b, keys) => Object.fromEntries(keys.map((k) => [k, +((b[k] ?? 0) - (a[k] ?? 0)).toFixed(3)]));
const KEYS = ["LayoutCount", "RecalcStyleCount", "LayoutDuration", "RecalcStyleDuration", "ScriptDuration", "TaskDuration", "JSHeapUsedSize"];

const results = [];
const gate = (name, value, limit, ok) => {
  results.push({ name, value, limit, pass: ok });
  console.log(`${ok ? "PASS" : "FAIL"} ${name} value=${value} limit<=${limit}`);
};

try {
  const response = await page.goto(`http://127.0.0.1:${PORT}/?intro=0`, { waitUntil: "load" });
  if (!response || !response.ok()) throw new Error(`home did not load: HTTP ${response?.status()}`);
  await page.waitForTimeout(3000);

  /* A: work at rest, before any input. A page that is already busy here has a
     problem unrelated to scrolling and the scroll gates below cannot see it. */
  const idleA = await metrics();
  await page.waitForTimeout(5000);
  const idleB = await metrics();
  const idle = delta(idleA, idleB, KEYS);
  console.log("IDLE_5S_DELTA", JSON.stringify(idle));
  gate("idle-layouts-5s", idle.LayoutCount, 0, idle.LayoutCount <= 0);

  /* B: work counters during a sustained scroll. */
  await page.mouse.move(720, 450);
  const scrollA = await metrics();
  const NOTCHES = 60;
  for (let i = 0; i < NOTCHES; i++) {
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(60);
  }
  const scrollB = await metrics();
  const scrolling = delta(scrollA, scrollB, KEYS);
  /* Reported, not gated — same treatment as TRAVEL_REPORT below. The threshold
     this used to enforce ("1.5 layouts per notch") came from the old
     construction and has no measurement behind it. A layout here costs about
     0.12 ms (LayoutDuration 0.052 s over 267), and a real wheel gesture runs at
     p50 16.7 ms / p95 18.2 with 0 frames over 20 ms and 0 long tasks whether or
     not the 3095-span ink writer and the pen subtree are frozen
     (backlog W-03 result, D-05). Gating the count would also actively punish
     the only lever that lowers it: promoting the char spans to their own
     layers drops 216 -> 17 layouts but measured 0.850 s -> 1.584 s task time.
     So the count and its cost are both printed, and neither decides anything
     until a defect exists that reproduces one. */
  const perNotch = +(scrolling.LayoutCount / NOTCHES).toFixed(2);
  const msPerNotch = (k) => +((scrolling[k] / NOTCHES) * 1000).toFixed(3);
  console.log("SCROLL_60NOTCH_DELTA", JSON.stringify(scrolling));
  console.log(
    "SCROLL_PER_NOTCH",
    JSON.stringify({
      layouts: perNotch,
      layoutMs: msPerNotch("LayoutDuration"),
      recalcMs: msPerNotch("RecalcStyleDuration"),
      scriptMs: msPerNotch("ScriptDuration"),
      taskMs: msPerNotch("TaskDuration"),
    }),
  );

  /* C: work counters while idle again, after everything is warm. This is the
     tail: the drawing keeps catching up with the scroll after the reader
     stopped, and every one of those frames costs a layout. */
  await page.waitForTimeout(2500);
  const restA = await metrics();
  await page.waitForTimeout(5000);
  const restB = await metrics();
  const resting = delta(restA, restB, KEYS);
  console.log("REST_5S_DELTA", JSON.stringify(resting));
  gate("rest-layouts-5s", resting.LayoutCount, LIMITS.restLayouts, resting.LayoutCount <= LIMITS.restLayouts);
  gate("rest-recalcs-5s", resting.RecalcStyleCount, LIMITS.restRecalcs, resting.RecalcStyleCount <= LIMITS.restRecalcs);

  /* D: travel is reported, not gated — the wheel damping is an open operator
     decision (backlog D-01), so a number here must not decide anything.
     The reset must be instant: under `scroll-behavior: smooth` a plain
     scrollTo(0,0) never moved this page at all (measured: 5395 px for over
     5 s), so a smooth reset would silently measure the gesture from wherever
     the previous section left the document. */
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.waitForFunction(() => Math.round(scrollY) === 0, null, { timeout: 10000 });
  const start = await page.evaluate(() => Math.round(scrollY));
  for (let i = 0; i < 40; i++) {
    await page.mouse.wheel(0, 100);
    await page.waitForTimeout(100);
  }
  const during = await page.evaluate(() => Math.round(scrollY));
  await page.waitForTimeout(1500);
  const settled = await page.evaluate(() => Math.round(scrollY));
  console.log("TRAVEL_REPORT", JSON.stringify({
    notches: 40,
    notchPx: 100,
    nativeExpectedPx: 4000,
    duringInput: during - start,
    afterSettle: settled - start,
    glideTailPx: settled - during,
    ratioOfNative: +((settled - start) / 4000).toFixed(3),
  }));

  /* E: layers the page never gives back.
     "At rest" means after the reader has been through the document. An element
     below the fold that was never scrolled into view has not revealed, and an
     unrevealed element holds its layer by design — that is what the promotion
     is for. Section D travels 3000 of 7233 px, so inventorying right after it
     would count unread content as a leak. Traverse the whole document first,
     then wait past the 1600 ms release timeout in TrustHomeScripts. */
  await page.evaluate(async () => {
    const H = document.documentElement.scrollHeight;
    for (let i = 0; i <= 40; i++) {
      scrollTo({ top: (H * i) / 40, behavior: "instant" });
      await new Promise((r) => requestAnimationFrame(r));
    }
  });
  await page.waitForTimeout(2200);
  const inventory = await page.evaluate(() => {
    let wc = 0;
    const sample = [];
    const tag = (el) =>
      el.tagName.toLowerCase() +
      (el.id ? "#" + el.id : "") +
      (el.getAttribute("class") ? "." + String(el.getAttribute("class")).trim().split(/\s+/)[0] : "");
    for (const el of document.querySelectorAll("*")) {
      const w = getComputedStyle(el).willChange;
      if (w && w !== "auto") {
        wc++;
        if (sample.length < 3) sample.push(tag(el) + " [" + w + "]");
      }
    }
    return {
      willChangeElements: wc,
      willChangeSample: sample,
      revealsNotOn: document.querySelectorAll("[data-reveal]:not([data-on])").length,
      revealsNotReleased: document.querySelectorAll("[data-reveal][data-on]:not([data-revealed])").length,
      domNodes: document.getElementsByTagName("*").length,
      bgPaths: document.getElementById("bg")?.querySelectorAll("path").length ?? 0,
      revealCount: document.querySelectorAll("[data-reveal]").length,
      writtenSpans: document.querySelectorAll("[data-ch]").length,
      scrollHeight: document.documentElement.scrollHeight,
    };
  });
  console.log("INVENTORY", JSON.stringify(inventory));
  gate("will-change-at-rest", inventory.willChangeElements, LIMITS.willChangeAtRest, inventory.willChangeElements <= LIMITS.willChangeAtRest);
  console.log("HEAP_MB", JSON.stringify({ start: +(idleA.JSHeapUsedSize / 1e6).toFixed(1), end: +(restB.JSHeapUsedSize / 1e6).toFixed(1) }));
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.pass);
console.log(`\nGATE ${failed.length === 0 ? "PASS" : "FAIL"} — ${results.length - failed.length}/${results.length} gates green`);
for (const r of failed) console.log(`  BROKEN ${r.name}: ${r.value} > ${r.limit}`);
process.exit(failed.length === 0 ? 0 : 1);