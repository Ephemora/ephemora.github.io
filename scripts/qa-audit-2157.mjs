/* EPHEMØRA — Audit 2157 — hard acceptance harness (QA / Qualitätskontrolle).
   Read-only against src/. Captures + metrics only, never mutates the app.
   Scope (lead brief):
     (a) cover  (b) 7 journey STOPS (scroll to section anchors)
     (c) 7 subworlds /world/{cell,ephe,proofgate,enterprise,quburn}
     viewports: 1440x900, 768x1024, 390x844, 320x568
     + reduced-motion run + a hover/click case (Klick Produktform -> /world/[id])
   Per capture: console errors/warnings (WebGL-excluded), horizontal overflow +
   offenders, layout-break (visible el beyond viewport), missing-fallback
   (broken images / network failures / failed-request), empty-area (unrevealed
   [data-reveal] in view, no visible text). Canvas presence + canvas readiness.
   Black canvas is a CAPTURE-LIMIT (software WebGL) — detected separately by the
   luminance pass, never counted as an app FAIL here.
   Artifacts: .qa-browser/artifacts/audit-2157/*.png  + report.json
*/
import { chromium } from "file:///Users/mimiai/ephemora-site-v2-atlas/node_modules/playwright-core/index.mjs";
import fs from "node:fs";
import path from "node:path";

const BASE = (process.env.QA_BASE || "http://127.0.0.1:4411/Website").replace(/\/+$/, "");
const U = (p) => BASE + (p === "/" ? "/" : p) + "/";
const ROOT = process.cwd();
const ART = path.join(ROOT, ".qa-browser", "artifacts", "audit-2157");
fs.mkdirSync(ART, { recursive: true });

const EXES = [
  "/Users/mimiai/Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-mac-arm64/chrome-headless-shell",
  "/Users/mimiai/Library/Caches/ms-playwright/chromium-1243/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
];
const EXE = EXES.find((p) => fs.existsSync(p));
if (!EXE) throw new Error("no chromium executable found in ms-playwright cache");

const VIEWPORTS = [
  { name: "desktop", w: 1440, h: 900 },
  { name: "tablet", w: 768, h: 1024 },
  { name: "phone", w: 390, h: 844 },
  { name: "phone-sm", w: 320, h: 568 },
];
const STOPS = ["hero","vision","cell","proofgate","enterprise","quburn","thread"];
const WORLDS = ["cell","ephe","proofgate","enterprise","quburn"];

// WebGL / GPU / three renderer noise — excluded from the error/warning verdict.
const WEBGL_NOISE = /webgl|three\.js|threejs|swiftshader|angle|gpu|shader|KHR_|context lost|GL_|WebGLRenderer|Automatic fallback|Failed to create (?:a )?WebGL|deprecat\w* (?:WebGL|gl\.)|R3F|react-three|powerPreference|precision|drawbuffer|framebuffer/i;
const FAVICON_NOISE = /favicon/i;
const isNoise = (t) => WEBGL_NOISE.test(t) || FAVICON_NOISE.test(t);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const report = {
  meta: { base: BASE, t0: new Date().toISOString(), exe: EXE, viewports: VIEWPORTS.map(v=>v.name), stops: STOPS, worlds: WORLDS },
  captures: [],
  clickCase: null,
  reduced: null,
};

function newConsoleCollector(page, bag) {
  page.on("console", (m) => {
    const t = m.text();
    if (FAVICON_NOISE.test(t)) return;
    const rec = { type: m.type(), text: t.slice(0, 400) };
    if (m.type() === "error" && !isNoise(t)) bag.errors.push(rec);
    else if (m.type() === "warning" && !isNoise(t)) bag.warnings.push(rec);
    else if (!isNoise(t)) bag.info.push(rec);
    else bag.webglNoise.push(rec);
  });
  page.on("pageerror", (e) => bag.pageErrors.push(String(e).slice(0, 400)));
  page.on("requestfailed", (r) => {
    const u = r.url();
    if (/favicon|\.svg|fonts\.g|gstatic/i.test(u)) return;
    bag.netFailures.push({ url: u.slice(0, 200), err: r.failure()?.errorText?.slice(0,120) });
  });
  page.on("response", (r) => {
    if (r.status() >= 400 && !/favicon|\.ico/i.test(r.url()))
      bag.netErrors.push({ url: r.url().slice(0,200), status: r.status() });
  });
}

/* ---- in-page metric probe (runs in the browser). Self-contained: only browser
   globals + the {vw,vh} arg, so Playwright can serialize it directly. ---- */
function probe({ vw, vh }) {
  const doc = document.documentElement;
  const out = {};
  out.scrollWidth = doc.scrollWidth;
  out.clientWidth = doc.clientWidth;
  out.scrollHeight = doc.scrollHeight;
  out.overflowX = Math.max(0, doc.scrollWidth - doc.clientWidth);

  // horizontal overflow offenders: visible elements whose right edge crosses the viewport
  const offenders = [];
  const all = document.querySelectorAll("body *");
  let brokenImgs = 0, imgTotal = 0, canvas = null;
  for (const el of all) {
    const tag = el.tagName;
    if (tag === "CANVAS" && !canvas) canvas = el;
    if (tag === "IMG") {
      imgTotal++;
      if (el.complete && el.naturalWidth === 0) brokenImgs++;
    }
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0") continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    // ignore full-bleed fixed backdrops (canvas/veil) — intended
    const fullBleed = cs.position === "fixed" && r.width >= vw * 0.9;
    if (!fullBleed && (r.right > vw + 2 || r.left < -2)) {
      if (offenders.length < 8)
        offenders.push({ tag, id: el.id || "", cls: (el.className?.toString?.() || "").slice(0, 60), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width) });
    }
  }
  out.overflowOffenders = offenders;
  out.brokenImages = brokenImgs;
  out.imgTotal = imgTotal;

  // canvas state
  out.hasCanvas = !!canvas;
  if (canvas) {
    const r = canvas.getBoundingClientRect();
    out.canvasSize = { w: Math.round(r.width), h: Math.round(r.height), bw: canvas.width, bh: canvas.height };
  }

  // empty-area: visible text density in viewport + unrevealed [data-reveal]
  let textLen = 0;
  let visibleEls = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    const s = (n.textContent || "").trim();
    if (!s) continue;
    const parent = n.parentElement;
    if (!parent) continue;
    const cs = getComputedStyle(parent);
    if (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0") continue;
    if (cs.position === "fixed") { /* count fixed header text too */ }
    const r = parent.getBoundingClientRect();
    if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue;
    textLen += s.length;
    visibleEls++;
  }
  out.visibleTextChars = textLen;
  out.visibleTextNodes = visibleEls;

  const unrevealed = [];
  document.querySelectorAll("[data-reveal]").forEach((el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > vh) return; // only care about in-view
    if (parseFloat(cs.opacity) < 0.9 || cs.visibility === "hidden")
      unrevealed.push({ kind: el.dataset.kind || "", cls: (el.className?.toString?.()||"").slice(0,50), top: Math.round(r.top) });
  });
  out.unrevealed = unrevealed;

  // sr-only text still present (a11y fallback)
  out.bodyTextChars = (document.body.innerText || "").replace(/\s+/g," ").trim().length;
  return out;
}

async function gotoAndSettle(page, url, readyProbe, { timeout = 45000 } = {}) {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  // settle: wait for a custom condition if given, plus two rAF ticks + network-ish quiet
  if (readyProbe) {
    try { await page.waitForFunction(readyProbe, null, { timeout, polling: 200 }); }
    catch { /* recorded via metrics afterwards */ }
  }
  await sleep(1200); // let ScrollTrigger/GSAP + fonts land
  return true;
}

async function capture(page, ctx, { label, url, kind, tag }) {
  const vp = page.viewportSize();
  const rec = {
    label, url, kind, viewport: tag,
    t: new Date().toISOString(),
    consoleErrors: [], consoleWarnings: [], consoleInfo: [], webglNoise: [],
    pageErrors: [], netFailures: [], netErrors: [],
    metrics: null, screenshot: null, verdict: "PENDING", notes: [],
  };
  rec.metrics = await page.evaluate(probe, { vw: vp.width, vh: vp.height });
  const file = `${tag}__${label}.png`;
  const full = kind === "world" || rec.metrics.scrollHeight > vp.height * 2.4;
  try {
    await page.screenshot({ path: path.join(ART, file), fullPage: false });
    rec.screenshot = file;
  } catch (e) { rec.notes.push("screenshot-failed:" + String(e).slice(0,80)); }
  report.captures.push(rec);
  console.log(`  [${tag}] ${label}: overflowX=${rec.metrics.overflowX} canvas=${rec.metrics.hasCanvas} text=${rec.metrics.visibleTextChars} unrevealed=${rec.metrics.unrevealed.length} err=${rec.consoleErrors.length} warn=${rec.consoleWarnings.length}`);
  return rec;
}

const PRED_COVER = () => {
  const c = document.getElementById("paper-cover");
  if (!c) return false;
  const b = c.querySelector("button");
  return !!b && !b.disabled;
};

async function newPage(browser, vp, opts = {}) {
  const context = await browser.newContext({
    viewport: { width: vp.w, height: vp.h },
    deviceScaleFactor: 1,
    reducedMotion: opts.reduced ? "reduce" : "no-preference",
    hasTouch: vp.w < 500,
    isMobile: false,
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 EPHEMORA-QA/2157",
  });
  const page = await context.newPage();
  const bag = page; // collectors push onto page-level arrays via closures below
  const errors=[],warnings=[],info=[],noise=[],perr=[],nf=[],ne=[];
  page.on("console",(m)=>{const t=m.text();if(FAVICON_NOISE.test(t))return;const rec={type:m.type(),text:t.slice(0,400)};if(m.type()==="error"&&!isNoise(t))errors.push(rec);else if(m.type()==="warning"&&!isNoise(t))warnings.push(rec);else if(!isNoise(t))info.push(rec);else noise.push(rec);});
  page.on("pageerror",(e)=>perr.push(String(e).slice(0,400)));
  page.on("requestfailed",(r)=>{const u=r.url();if(/favicon|fonts\.g|gstatic/i.test(u))return;nf.push({url:u.slice(0,200),err:r.failure()?.errorText?.slice(0,120)});});
  page.on("response",(r)=>{if(r.status()>=400&&!/favicon|\.ico/i.test(r.url()))ne.push({url:r.url().slice(0,200),status:r.status()});});
  return { context, page, bag: { errors, warnings, info, noise, perr, nf, ne } };
}

function applyBag(rec, bag) {
  rec.consoleErrors = bag.errors.slice();
  rec.consoleWarnings = bag.warnings.slice();
  rec.consoleInfo = bag.info.slice();
  rec.webglNoise = bag.noise.slice();
  rec.pageErrors = bag.perr.slice();
  rec.netFailures = bag.nf.slice();
  rec.netErrors = bag.ne.slice();
}

async function runViewport(browser, vp, reduced = false) {
  const tag = vp.name + (reduced ? "-rm" : "");
  console.log(`\n=== VIEWPORT ${tag} (${vp.w}x${vp.h}) ===`);

  /* ---------- COVER + JOURNEY (home) ---------- */
  const { context, page, bag } = await newPage(browser, vp, { reduced });
  await gotoAndSettle(page, U("/"), PRED_COVER);
  await capture(page, context, { label: "00-cover", url: U("/"), kind: "cover", tag });
  applyBag(await lastRec(), bag);

  // Enter the world
  let entered = false;
  try {
    await page.click("#paper-cover button", { timeout: 8000 });
    await page.waitForFunction(() => {
      const m = document.getElementById("top");
      const c = document.getElementById("paper-cover");
      const mEntered = m && m.getAttribute("inert") === null;
      const cGone = !c || c.getAttribute("aria-hidden") === "true" || parseFloat(getComputedStyle(c).opacity) < 0.05;
      return mEntered && cGone;
    }, null, { timeout: 15000, polling: 200 });
    entered = true;
  } catch (e) {
    report.captures.at(-1).notes.push("ENTER-FAILED:" + String(e).slice(0, 120));
  }
  await sleep(800);
  await capture(page, context, { label: "01-entered", url: U("/"), kind: "cover", tag });
  applyBag(report.captures.at(-1), bag);
  report.captures.at(-1).entered = entered;

  // Scroll to each of the 9 STOPS via #top > section index
  for (let i = 0; i < STOPS.length; i++) {
    const stop = STOPS[i];
    try {
      await page.evaluate((idx) => {
        const secs = document.querySelectorAll("#top > section");
        const s = secs[idx] || secs[secs.length - 1];
        if (s) s.scrollIntoView({ behavior: "instant", block: "start" });
      }, i);
    } catch {}
    await sleep(900); // reveal + camera dolly
    await capture(page, context, { label: `10-stop-${String(i).padStart(2,"0")}-${stop}`, url: U("/"), kind: "journey", tag });
    applyBag(report.captures.at(-1), bag);
    report.captures.at(-1).stopIndex = i;
    const jt = await page.evaluate(() => document.getElementById("top")?.dataset?.journeyT ?? null);
    report.captures.at(-1).journeyT = jt;
  }
  await context.close();

  /* ---------- SUBWORLDS ---------- */
  if (!reduced) {
    for (const id of WORLDS) {
      const w = await newPage(browser, vp, {});
      await gotoAndSettle(w.page, `${BASE}/world/${id}`, () => !!document.querySelector("canvas"));
      await capture(w.page, w.context, { label: `20-world-${id}`, url: `${BASE}/world/${id}`, kind: "world", tag });
      applyBag(report.captures.at(-1), w.bag);
      await w.context.close();
    }
  }
  return tag;
}

function lastRec() { return report.captures.at(-1); }

async function runClickCase(browser) {
  const vp = VIEWPORTS[0];
  const { context, page, bag } = await newPage(browser, vp, {});
  const result = { viewport: vp.name, navigated: false, target: null, strategy: null, attempts: 0, consoleErrors: [], pageErrors: [], notes: [] };
  await gotoAndSettle(page, U("/"), PRED_COVER);
  try {
    await page.click("#paper-cover button", { timeout: 8000 });
    await page.waitForFunction(() => { const m=document.getElementById("top"); return m && m.getAttribute("inert")===null; }, null, { timeout: 15000 });
  } catch (e) { result.notes.push("enter-fail:" + String(e).slice(0,100)); }
  await sleep(600);

  // Park camera at ProofGate (stop index 3) so a non-cell product form is centered.
  await page.evaluate(() => { const s=document.querySelectorAll("#top > section")[4]; if(s) s.scrollIntoView({behavior:"instant",block:"start"}); });
  await sleep(1200);

  // Grid-scan the canvas. Only click where the top element is the canvas (so we
  // actually hit the R3F raycaster, not the pointer-events-auto product card).
  const points = [];
  const cols = 9, rows = 6;
  for (let c=0;c<cols;c++) for (let r=0;r<rows;r++)
    points.push([Math.round(((c+0.5)/cols)*vp.w), Math.round(((r+0.5)/rows)*vp.h)]);
  for (const [x,y] of points) {
    if (result.navigated) break;
    const onCanvas = await page.evaluate(([px,py]) => { const el=document.elementFromPoint(px,py); return !!el && el.tagName==="CANVAS"; }, [x,y]);
    if (!onCanvas) continue;
    result.attempts++;
    await page.mouse.move(x,y); await sleep(40);
    await page.mouse.click(x,y); await sleep(350);
    const url = page.url();
    if (/\/world\/[a-z]+/.test(url)) {
      result.navigated = true; result.target = url; result.strategy = "canvas-grid-click@proofgate-zone";
      result.clickPoint = [x,y];
      break;
    }
  }
  await sleep(600);
  try { await page.screenshot({ path: path.join(ART, `desktop__30-click-after.png`) }); result.screenshot = "desktop__30-click-after.png"; } catch {}
  result.consoleErrors = bag.errors.slice();
  result.pageErrors = bag.perr.slice();
  if (!result.navigated) result.notes.push("no navigation to /world/* after canvas grid-click — product-form click not wired or un-hittable in headless");
  report.clickCase = result;
  console.log(`\n=== CLICK CASE === navigated=${result.navigated} target=${result.target} attempts=${result.attempts} notes=${result.notes.join(";")}`);
  await context.close();
}

async function main() {
  const browser = await chromium.launch({
    executablePath: EXE,
    headless: true,
    args: [
      "--use-gl=angle", "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist",
      "--enable-webgl", "--disable-dev-shm-usage", "--no-sandbox",
      "--force-color-profile=srgb",
    ],
  });
  try {
    for (const vp of VIEWPORTS) await runViewport(browser, vp, false);
    // reduced-motion: single desktop pass — cover + 2 journey stops + 1 world
    const rm = VIEWPORTS[0];
    console.log("\n=== REDUCED MOTION (desktop) ===");
    const { context, page, bag } = await newPage(browser, rm, { reduced: true });
    report.reduced = { viewport: rm.name + "-rm", captures: [] };
    await gotoAndSettle(page, U("/"), PRED_COVER);
    await capture(page, context, { label: "40-rm-cover", url: BASE+"/", kind:"cover", tag:"desktop-rm" });
    applyBag(report.captures.at(-1), bag);
    await page.evaluate(()=>{const s=document.querySelectorAll("#top > section")[2]; if(s) s.scrollIntoView({behavior:"instant",block:"start"});});
    await sleep(600);
    await capture(page, context, { label: "41-rm-journey-cell", url: BASE+"/", kind:"journey", tag:"desktop-rm" });
    applyBag(report.captures.at(-1), bag);
    await context.close();
    const w = await newPage(browser, rm, { reduced: true });
    await gotoAndSettle(w.page, BASE + "/world/cell", () => !!document.querySelector("canvas"));
    await capture(w.page, w.context, { label: "42-rm-world-cell", url: BASE+"/world/cell", kind:"world", tag:"desktop-rm" });
    applyBag(report.captures.at(-1), w.bag);
    await w.context.close();

    await runClickCase(browser);
  } finally {
    report.meta.t1 = new Date().toISOString();
    fs.writeFileSync(path.join(ART, "report.json"), JSON.stringify(report, null, 2));
    console.log("\nCaptures:", report.captures.length, "report.json written to", ART);
    await browser.close();
  }
}

main().catch((e) => { console.error("HARNESS ERROR", e); fs.writeFileSync(path.join(ART,"report-error.txt"), String(e.stack||e)); process.exit(1); });
