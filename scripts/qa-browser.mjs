#!/usr/bin/env node
/* Interactive browser QA for the current site: home, the five public product
   pages, the playground iframe route, and the intro overlay.
   Read-only against the app; writes screenshots and report.json under .qa-browser.
   Usage: node scripts/qa-browser.mjs            (dev server on :3000 must be up)
          QA_BASE=http://127.0.0.1:3000 node scripts/qa-browser.mjs
   Target size threshold is 24x24 CSS px (WCAG 2.2 AA, 2.5.8), not 44x44.
   There is no evidence dialog in the current markup, so no evidence checks. */
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "/Users/mimiai/ephemora-site-v2-atlas/node_modules/playwright-core/index.mjs";

const BASE = (process.env.QA_BASE || "http://127.0.0.1:3000").replace(/\/+$/, "");
const BASE_URL = new URL(`${BASE}/`);
const BASE_PATH = BASE_URL.pathname.replace(/\/+$/, "");
const SHELL = "/Users/mimiai/Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell";
const OUT = `${(process.env.QA_OUT || new URL("../.qa-browser/", import.meta.url).pathname).replace(/\/+$/, "")}/`;
const IDS = ["skyline", "cell", "quburn", "enterprise", "compute"];
const NAMES = {
  skyline: "Skyline",
  cell: "Cell",
  quburn: "QuBurn",
  enterprise: "Ephemora Enterprise",
  compute: "Compute",
};
const HOME_ANCHORS = ["products", "philosophy", "how", "why", "markets", "contact"];
const VIEWPORTS = {
  mobile: { width: 366, height: 844 },
  narrow: { width: 320, height: 700 },
  landscape: { width: 844, height: 390 },
};
const FRAME_TIMEOUT = 25000;

const appPath = (path) => {
  const clean = String(path).split("#")[0].split("?")[0].replace(/\/+$/, "");
  return `${BASE_PATH}${clean || "/"}`.replace(/\/+$/, "") + "/";
};
const hrefFor = (path) => appPath(path);
const U = (path) => {
  const [beforeHash, hash = ""] = String(path).split("#");
  const [pathname, search = ""] = beforeHash.split("?");
  const clean = pathname === "/" ? "/" : `${pathname.replace(/\/+$/, "")}/`;
  return `${BASE}${clean}${search ? `?${search}` : ""}${hash ? `#${hash}` : ""}`;
};
const routeFromUrl = (url) => {
  try {
    const pathname = new URL(url).pathname.replace(/\/+$/, "") || "/";
    return pathname.startsWith(`${BASE_PATH}/`) || pathname === BASE_PATH ? pathname.slice(BASE_PATH.length) || "/" : null;
  } catch { return null; }
};
const waitRoute = (page, path, timeout = 12000) => page.waitForURL(
  (url) => new URL(url).pathname === appPath(path),
  { timeout },
);

mkdirSync(OUT, { recursive: true });
const report = {
  meta: {
    base: BASE,
    generatedAt: new Date().toISOString(),
    viewports: VIEWPORTS,
    targetSizeMinimumPx: 24,
    limitations: [
      "No performance or frame-rate claim is made; the playground FPS readout is observed, not judged.",
      "The playground 3D app is exercised through its own HUD readouts, not pixel-measured.",
      "Playground content inside the iframe is checked for boot, controls and keyboard drive only.",
    ],
  },
  pages: {},
  checks: [],
  issues: [],
  notMeasured: [],
  shots: [],
};
const issueKeys = new Set();
const issue = (where, level, message) => {
  const key = `${level}\0${where}\0${message}`;
  if (issueKeys.has(key)) return;
  issueKeys.add(key);
  report.issues.push({ where, level, message });
};
const check = (name, ok, detail = "", level = "error") => {
  report.checks.push({ name, ok, detail, level });
  if (!ok) issue(name, level, detail || "check failed");
};
const notMeasured = (where, message) => {
  report.notMeasured.push({ where, reason: message });
  issue(where, "info", `not measured: ${message}`);
};

const browser = await chromium.launch({
  executablePath: SHELL,
  args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"],
});

function watch(page, where) {
  const errors = [];
  const currentWhere = () => routeFromUrl(page.url()) || where;
  page.on("pageerror", (error) => {
    errors.push({ type: "pageerror", message: error.message, where: currentWhere() });
    issue(currentWhere(), "error", `pageerror: ${error.message.slice(0, 220)}`);
  });
  page.on("console", (message) => {
    if (message.type() !== "error" || /favicon/i.test(message.text())) return;
    errors.push({ type: "console", message: message.text(), where: currentWhere() });
    issue(currentWhere(), "error", `console: ${message.text().slice(0, 220)}`);
  });
  page.on("requestfailed", (request) => {
    const failure = request.failure()?.errorText || "request failed";
    if (/^(?:net::?)?ERR_ABORTED$/.test(failure)) return;
    let sameOrigin = false;
    try { sameOrigin = new URL(request.url()).origin === BASE_URL.origin; } catch {}
    if (!sameOrigin) return;
    errors.push({ type: "requestfailed", message: `${request.url()} ${failure}`, where: currentWhere() });
    issue(currentWhere(), "error", `${request.url()} ${failure}`.slice(0, 220));
  });
  return errors;
}

async function shot(page, name, fullPage = false) {
  const file = `${name}.png`;
  try {
    await page.screenshot({ path: `${OUT}${file}`, fullPage });
    report.shots.push({ file, fullPage });
  } catch (error) {
    issue(name, "warning", `screenshot failed: ${error.message.slice(0, 180)}`);
  }
}

async function settle(page, minimumMs = 450) {
  await page.evaluate(async () => {
    await Promise.race([
      document.fonts?.ready ?? Promise.resolve(),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }).catch(() => {});
  await page.waitForTimeout(minimumMs);
}

async function open(page, path, where = path) {
  const response = await page.goto(U(path), { waitUntil: "domcontentloaded", timeout: 35000 });
  await page.waitForLoadState("load", { timeout: 15000 }).catch(() => {});
  await settle(page);
  const status = response?.status() ?? 200;
  check(`HTTP/browser ${where}`, status === 200, `status ${status}${response ? "" : " (same-document)"}; ${page.url()}`);
  return { status, url: page.url() };
}

async function scrollStable(page) {
  await page.evaluate(() => new Promise((resolve) => {
    const started = performance.now();
    let previous = window.scrollY;
    let stable = 0;
    const tick = () => {
      const current = window.scrollY;
      stable = Math.abs(current - previous) < 1 ? stable + 1 : 0;
      previous = current;
      if (stable >= 3 || performance.now() - started > 1600) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  })).catch(() => {});
  await page.waitForTimeout(250);
}

async function scrollPoint(page, point) {
  if (point === "top") await page.evaluate(() => window.scrollTo(0, 0));
  else if (typeof point === "number") {
    await page.evaluate((fraction) => {
      const maximum = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      window.scrollTo(0, Math.round(maximum * fraction));
    }, point);
  } else {
    const found = await page.locator(point).count();
    if (!found) throw new Error(`missing scroll target ${point}`);
    await page.locator(point).first().evaluate((element) => element.scrollIntoView({ block: "start", behavior: "auto" }));
  }
  await scrollStable(page);
}

async function overflow(page) {
  return page.evaluate(() => {
    const documentWidth = document.documentElement.scrollWidth;
    const viewportWidth = window.innerWidth;
    const offenders = [...document.querySelectorAll("body *")].filter((element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden"
        && rect.right > 0 && rect.left < viewportWidth
        && (rect.right > viewportWidth + 1 || rect.left < -1)
        && !element.closest('[aria-hidden="true"]');
    }).slice(0, 8).map((element) => ({
      tag: element.tagName.toLowerCase(),
      class: String(element.className?.baseVal ?? element.className ?? "").slice(0, 100),
      left: Math.round(element.getBoundingClientRect().left),
      right: Math.round(element.getBoundingClientRect().right),
    }));
    return {
      scrollWidth: documentWidth,
      innerWidth: viewportWidth,
      overflow: Math.max(0, documentWidth - viewportWidth),
      scrollY: Math.round(window.scrollY),
      offenders,
    };
  });
}

async function overflowSamples(page, where, points = ["top", 0.5, 1]) {
  const samples = [];
  for (const point of points) {
    await scrollPoint(page, point);
    samples.push({ point, ...(await overflow(page)) });
  }
  const worst = Math.max(...samples.map((sample) => sample.overflow));
  const clipped = samples.filter((sample) => sample.overflow > 1 || sample.offenders.length > 0);
  check(`overflow ${where}`, clipped.length === 0, `worst ${worst}px; ${JSON.stringify(clipped)}`);
  return samples;
}

/* Interactive target sizes, measured against WCAG 2.2 AA 2.5.8 (Target Size
   Minimum, 24x24 CSS px) including its two exceptions:
   - Inline: a link whose text sits inside a longer block of text.
   - Spacing: a 24 px circle centred on the target that meets no other
     target's 24 px circle (centre-to-centre distance >= 24 px).
   Returns both the real violations and the exempted small targets, so the raw
   measurement stays visible in the report instead of being hidden by a gate.
   A control wrapped in a <label> is measured on the label, because clicking
   the label is the real hit area. */
async function smallTargets(page, rootSelector = "body", minimum = 24) {
  return page.evaluate(({ selector, minimum }) => {
    const root = document.querySelector(selector) || document.body;
    const visible = (element) => {
      const style = getComputedStyle(element);
      return !element.hasAttribute("disabled") && !element.closest("[inert], [aria-hidden='true']")
        && style.display !== "none" && style.visibility !== "hidden" && Number.parseFloat(style.opacity) > 0;
    };
    const seen = new Set();
    const targets = [];
    for (const element of root.querySelectorAll('a[href], button, summary, select, textarea, input:not([type="hidden"]), [role="button"], [role="link"], [tabindex]:not([tabindex="-1"])')) {
      const hitArea = element.closest("label") && element.closest("label").contains(element) ? element.closest("label") : element;
      if (seen.has(hitArea) || !visible(hitArea)) continue;
      seen.add(hitArea);
      const rect = hitArea.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      const text = (hitArea.innerText || hitArea.getAttribute("aria-label") || element.getAttribute("aria-label") || hitArea.getAttribute("title") || "").replace(/\s+/g, " ").trim();
      targets.push({ element: hitArea, text: text.slice(0, 70), width: Math.round(rect.width), height: Math.round(rect.height), cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2 });
    }

    const inSentence = (target) => {
      if (target.element.tagName.toLowerCase() !== "a") return false;
      let block = target.element;
      while (block.parentElement && block.parentElement !== root && getComputedStyle(block).display.startsWith("inline")) block = block.parentElement;
      const own = target.text;
      const all = (block.parentElement?.textContent || "").replace(/\s+/g, " ").trim();
      return own.length > 3 && all.length > own.length + 12;
    };

    const small = targets.filter((target) => target.width < minimum || target.height < minimum);
    const violations = [];
    const exempt = [];
    for (const target of small) {
      const near = targets.some((other) => other !== target
        && Math.hypot(other.cx - target.cx, other.cy - target.cy) < minimum);
      const spacingOk = !near;
      const inlineOk = inSentence(target);
      const row = { tag: target.element.tagName.toLowerCase(), text: target.text, width: target.width, height: target.height, exemptBy: [inlineOk && "inline", spacingOk && "spacing"].filter(Boolean).join("+") || null };
      (row.exemptBy ? exempt : violations).push(row);
    }
    return { minimum, measured: targets.length, violations, exempt };
  }, { selector: rootSelector, minimum });
}

async function targetSizes(page, name, minimum = 24) {
  const result = await smallTargets(page, "body", minimum);
  check(`target size ${name}`, result.violations.length === 0,
    `${result.measured} targets, ${result.exempt.length} exempt (WCAG 2.5.8 inline/spacing), ${result.violations.length} violations: ${JSON.stringify(result.violations.slice(0, 10))}`);
  return result;
}

async function externalLinks(page) {
  return page.evaluate(() => [...document.querySelectorAll('a[href]')]
    .filter((anchor) => anchor.target === "_blank" && /^https?:/i.test(anchor.href))
    .map((anchor) => ({ href: anchor.href, rel: anchor.rel || "" })));
}

async function productLinks(page) {
  const hrefs = await page.evaluate(() => [...document.querySelectorAll('a[href]')].map((anchor) => anchor.getAttribute("href")));
  const paths = [...new Set(hrefs.map((href) => {
    try { return new URL(href, page.url()).pathname.replace(/\/+$/, ""); }
    catch { return ""; }
  }))];
  return paths.filter((pathname) => /\/world\/[^/]+$/.test(pathname)).sort();
}

// Every aria-labelledby / aria-describedby reference must resolve to a real element.
async function labelledByTargets(page) {
  return page.evaluate(() => {
    const broken = [];
    for (const attribute of ["aria-labelledby", "aria-describedby"]) {
      for (const element of document.querySelectorAll(`[${attribute}]`)) {
        for (const id of element.getAttribute(attribute).split(/\s+/).filter(Boolean)) {
          const target = document.getElementById(id);
          if (!target || !(target.textContent || "").trim()) {
            broken.push({ tag: element.tagName.toLowerCase(), attribute, id, hasTarget: !!target });
          }
        }
      }
    }
    return broken;
  });
}

async function standDownIntro(page) {
  return page.evaluate(() => {
    const skip = [...document.querySelectorAll("button")].find((element) => /skip intro/i.test(element.textContent || ""));
    if (!skip) return "no skip button";
    skip.click();
    return "clicked";
  });
}

/* locator.contentFrame() yields a FrameLocator here, not a Frame; the live
   Frame is only reachable through page.frames() once the document has loaded. */
async function playgroundFrame(page) {
  await page.waitForSelector("iframe[src*='/playground/playground.html']", { timeout: FRAME_TIMEOUT });
  for (let attempt = 0; attempt < 60; attempt++) {
    const frame = page.frames().find((candidate) => candidate !== page.mainFrame() && /\/playground\.html(\?|#|$)/.test(candidate.url()));
    if (frame) {
      await frame.waitForFunction(() => !!document.getElementById("gl"), null, { timeout: FRAME_TIMEOUT }).catch(() => {});
      return frame;
    }
    await page.waitForTimeout(250);
  }
  throw new Error("playground iframe frame unavailable");
}

async function noJsChecks() {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  try {
    for (const path of ["/", ...IDS.map((id) => `/world/${id}`)]) {
      const response = await page.goto(U(path), { waitUntil: "domcontentloaded", timeout: 35000 });
      check(`no-JS HTTP ${path}`, response?.status() === 200, `status ${response?.status() ?? 0}`);
      const heading = page.locator("main h1").first();
      check(`no-JS h1 ${path}`, await heading.isVisible(), "main h1 is not visible");
      if (path === "/") {
        check("no-JS home main", await page.locator("main#main").isVisible(), "main#main missing");
        const anchorState = {};
        for (const id of HOME_ANCHORS) anchorState[id] = await page.locator(`#${id}`).count() === 1;
        check("no-JS native home anchors", Object.values(anchorState).every(Boolean), JSON.stringify(anchorState));
        const normalized = await productLinks(page);
        check("no-JS home product links", IDS.every((id) => normalized.includes(appPath(`/world/${id}`).replace(/\/+$/, ""))), JSON.stringify(normalized));
        await page.locator('#siteNav a[href="#products"]').first().click();
        await page.waitForURL(/#products$/, { timeout: 5000 });
        check("no-JS native anchor navigation", await page.locator("#products").isVisible(), "#products not visible after native click");
      }
    }

    // The playground host is server-rendered; the 3D app inside needs JavaScript.
    const response = await page.goto(U("/playground"), { waitUntil: "domcontentloaded", timeout: 35000 });
    check("no-JS HTTP /playground", response?.status() === 200, `status ${response?.status() ?? 0}`);
    const iframe = page.locator("iframe[src*='/playground/playground.html']");
    check("no-JS playground iframe present", await iframe.count() === 1, `count ${await iframe.count()}`);
    check("no-JS playground exit link", await page.locator('a[href="/"]').first().isVisible(), "exit link missing");
    notMeasured("/playground", "the 3D app inside the iframe requires JavaScript; only the host route is checked without JS");
  } catch (error) {
    issue("no-JS", "error", error.message.slice(0, 220));
  } finally {
    await context.close();
  }
}

async function introChecks() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = watch(page, "intro");
  const rec = {};
  report.pages.intro = rec;
  try {
    await page.goto(U("/"), { waitUntil: "domcontentloaded", timeout: 35000 });
    await page.waitForTimeout(1200);
    rec.fresh = await page.evaluate(() => ({
      introLive: document.documentElement.classList.contains("intro-live"),
      overflow: getComputedStyle(document.body).overflow,
      skipButton: [...document.querySelectorAll("button")].some((element) => /skip intro/i.test(element.textContent || "")),
      canvasCount: document.querySelectorAll("canvas").length,
    }));
    check("intro plays on a fresh session", rec.fresh.introLive && rec.fresh.skipButton, JSON.stringify(rec.fresh));
    check("intro locks scroll while live", rec.fresh.introLive ? rec.fresh.overflow === "hidden" : true, JSON.stringify(rec.fresh));

    const stood = await standDownIntro(page);
    await page.waitForTimeout(900);
    rec.skipped = { action: stood, ...(await page.evaluate(() => ({
      introLive: document.documentElement.classList.contains("intro-live"),
      overflow: getComputedStyle(document.body).overflow,
      seen: sessionStorage.getItem("ephemora-intro-seen"),
    }))) };
    check("intro Skip intro releases the page", stood === "clicked" && !rec.skipped.introLive && rec.skipped.overflow !== "hidden" && rec.skipped.seen === "1", JSON.stringify(rec.skipped));

    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForTimeout(900);
    rec.revisit = await page.evaluate(() => ({
      introLive: document.documentElement.classList.contains("intro-live"),
      overflow: getComputedStyle(document.body).overflow,
    }));
    check("intro does not replay in the same session", !rec.revisit.introLive && rec.revisit.overflow !== "hidden", JSON.stringify(rec.revisit));

    const bypassContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const bypassPage = await bypassContext.newPage();
    watch(bypassPage, "intro-bypass");
    await bypassPage.goto(U("/?intro=0"), { waitUntil: "domcontentloaded", timeout: 35000 });
    await bypassPage.waitForTimeout(900);
    rec.bypass = await bypassPage.evaluate(() => ({
      introLive: document.documentElement.classList.contains("intro-live"),
      overflow: getComputedStyle(document.body).overflow,
      h1: document.querySelector("main h1")?.textContent.trim(),
    }));
    check("intro=0 bypass never blocks", !rec.bypass.introLive && rec.bypass.overflow !== "hidden" && !!rec.bypass.h1, JSON.stringify(rec.bypass));
    await bypassContext.close();
    await shot(page, "intro-after-skip");
  } catch (error) {
    issue("intro", "error", error.message.slice(0, 240));
  } finally {
    rec.consoleErrors = errors.length;
    await context.close();
  }
}

async function homeChecks() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  const errors = watch(page, "/");
  const rec = {};
  report.pages["/"] = rec;
  try {
    const opened = await open(page, "/?intro=0");
    rec.status = opened.status;
    rec.heading = (await page.locator("main h1").first().innerText()).trim();
    check("home SSR h1", rec.heading.length > 10, rec.heading);
    await shot(page, "home-00-top");

    await scrollPoint(page, "top");
    await page.keyboard.press("Tab");
    const skip = page.locator('a[href="#main"]').first();
    const skipFocused = await skip.evaluate((element) => document.activeElement === element);
    check("home skip link first focus", skipFocused, `active: ${await page.evaluate(() => document.activeElement?.outerHTML?.slice(0, 160))}`);
    const skipBox = await skip.boundingBox();
    check("home skip link visible on focus", !!skipBox && skipBox.y >= 0 && skipBox.height > 0, JSON.stringify(skipBox));
    if (skipFocused) {
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => window.location.hash === "#main", null, { timeout: 5000 });
      await page.keyboard.press("Tab");
    }
    rec.skipLink = {
      focused: skipFocused,
      mainVisible: await page.locator("#main").isVisible(),
      nextFocusInsideMain: skipFocused && await page.evaluate(() => !!document.activeElement?.closest("#main")),
    };
    check("home skip link lands in content", rec.skipLink.mainVisible && rec.skipLink.nextFocusInsideMain, JSON.stringify(rec.skipLink));

    rec.anchors = {};
    for (const id of HOME_ANCHORS) {
      await scrollPoint(page, "top");
      const before = await page.evaluate(() => window.scrollY);
      const link = page.locator(`#siteNav a[href="#${id}"]`).first();
      await link.click({ timeout: 6000 });
      await page.waitForFunction((anchor) => location.hash === `#${anchor}` && !!document.getElementById(anchor), id, { timeout: 6000 });
      await scrollStable(page);
      const after = await page.evaluate(() => window.scrollY);
      const visible = await page.locator(`#${id}`).isVisible();
      const heading = await page.locator(`#${id} h2`).first().evaluate((element) => element.textContent.trim()).catch(() => "");
      rec.anchors[id] = { before, after, hash: await page.evaluate(() => location.hash), visible, heading: heading.slice(0, 60) };
      check(`home anchor ${id}`, visible && after > before + 20 && heading.length > 0, JSON.stringify(rec.anchors[id]));
    }

    rec.deepLinks = {};
    for (const id of HOME_ANCHORS) {
      await open(page, `/#${id}`, `/#${id}`);
      await page.waitForFunction((anchor) => {
        const target = document.getElementById(anchor);
        if (!target) return false;
        const rect = target.getBoundingClientRect();
        return rect.bottom > 0 && rect.top < window.innerHeight;
      }, id, { timeout: 6000 });
      rec.deepLinks[id] = { hash: await page.evaluate(() => location.hash), visible: await page.locator(`#${id}`).isVisible() };
      check(`home deep link ${id}`, rec.deepLinks[id].visible, JSON.stringify(rec.deepLinks[id]));
    }

    rec.productLinks = await productLinks(page);
    check("home five public product routes", IDS.every((id) => rec.productLinks.includes(appPath(`/world/${id}`).replace(/\/+$/, ""))), JSON.stringify(rec.productLinks));
    check("home no non-public product routes", rec.productLinks.every((pathname) => IDS.some((id) => pathname.endsWith(`/${id}`))), JSON.stringify(rec.productLinks));

    rec.labelledBy = await labelledByTargets(page);
    check("home aria references resolve", rec.labelledBy.length === 0, JSON.stringify(rec.labelledBy));

    // Contact handoff used by every product CTA
    await open(page, "/?product=cell&intent=evaluation#contact", "/?product=cell&intent=evaluation#contact");
    rec.contactHandoff = await page.evaluate(() => {
      const checked = [...document.querySelectorAll('input[name="inquiry"]')].filter((radio) => radio.checked).map((radio) => radio.value);
      const form = document.querySelector("form[aria-label$='inquiry']");
      const select = document.querySelector("select[name='product']");
      const box = document.getElementById("contact")?.getBoundingClientRect();
      return {
        checked,
        formLabel: form?.getAttribute("aria-label") ?? null,
        productValue: select?.value ?? null,
        contactInView: box ? box.top < window.innerHeight && box.bottom > 0 : false,
      };
    });
    check("home contact handoff prefill", rec.contactHandoff.checked.includes("evaluation")
      && !!rec.contactHandoff.formLabel && rec.contactHandoff.productValue === "cell" && rec.contactHandoff.contactInView,
    JSON.stringify(rec.contactHandoff));

    await open(page, "/");
    rec.external = await externalLinks(page);
    const badRel = rec.external.filter((link) => !/(^|\s)noopener(\s|$)/i.test(link.rel));
    check("home external rel=noopener", badRel.length === 0, JSON.stringify(badRel));
    check("home has external links", rec.external.length > 0, JSON.stringify(rec.external.map((link) => link.href)));

    await scrollPoint(page, "top");
    const wheelBefore = await page.evaluate(() => window.scrollY);
    await page.mouse.move(700, 500);
    await page.mouse.wheel(0, 650);
    await page.waitForFunction((before) => window.scrollY > before + 40, wheelBefore, { timeout: 5000 });
    const wheelAfter = await page.evaluate(() => window.scrollY);
    await scrollPoint(page, "top");
    const keyBefore = await page.evaluate(() => window.scrollY);
    await page.keyboard.press("PageDown");
    await page.waitForFunction((before) => window.scrollY > before + 40, keyBefore, { timeout: 5000 });
    const keyAfter = await page.evaluate(() => window.scrollY);
    rec.scrollInput = { wheelBefore, wheelAfter, pageDownBefore: keyBefore, pageDownAfter: keyAfter };
    check("home wheel/PageDown scroll", wheelAfter > wheelBefore + 40 && keyAfter > keyBefore + 40, JSON.stringify(rec.scrollInput));

    rec.overflow = await overflowSamples(page, "home @1440");
    await scrollPoint(page, "top");
    rec.smallTargets = await targetSizes(page, "home @1440");
    await shot(page, "home-01-after-scroll-input");
  } catch (error) {
    issue("/", "error", error.message.slice(0, 240));
  } finally {
    rec.consoleErrors = errors.length;
    await context.close();
  }
}

async function historyChecks() {
  const context = await browser.newContext({ viewport: VIEWPORTS.mobile, reducedMotion: "reduce" });
  const page = await context.newPage();
  const errors = watch(page, "history");
  const rec = {};
  report.pages.history = rec;
  try {
    await open(page, "/?intro=0", "history");
    await page.evaluate(() => { window.__qaToken = Math.random(); });

    await page.locator("#menuBtn").click();
    await page.locator('#siteNav a[href="#products"]').first().click();
    await page.waitForFunction(() => window.location.hash === "#products", null, { timeout: 5000 });
    await page.locator("#menuBtn").click();
    await page.locator('#siteNav a[href="#contact"]').first().click();
    await page.waitForFunction(() => window.location.hash === "#contact", null, { timeout: 5000 });
    await page.goBack({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.location.hash === "#products", null, { timeout: 5000 });
    rec.fragmentBack = await page.evaluate(() => ({
      hash: window.location.hash,
      sameDocument: typeof window.__qaToken === "number",
    }));
    check("history fragment Back stays in document", rec.fragmentBack.sameDocument && rec.fragmentBack.hash === "#products", JSON.stringify(rec.fragmentBack));

    await page.locator("#menuBtn").click();
    await page.locator('#siteNav a[href="/playground/"]').first().click();
    await waitRoute(page, "/playground");
    await settle(page);
    rec.playgroundRoute = { url: page.url(), title: await page.title() };
    check("history mobile menu reaches playground", /Playground/.test(rec.playgroundRoute.title), JSON.stringify(rec.playgroundRoute));
    await page.goBack({ waitUntil: "domcontentloaded" });
    await waitRoute(page, "/");
    await settle(page);
    rec.backToHome = { url: page.url(), heading: (await page.locator("main h1").first().innerText()).trim() };
    check("history playground Back restores home", rec.backToHome.heading.length > 10, JSON.stringify(rec.backToHome));
  } catch (error) {
    issue("history", "error", error.message.slice(0, 260));
  } finally {
    rec.consoleErrors = errors.length;
    await context.close();
  }
}

async function mobileHomeChecks() {
  const context = await browser.newContext({ viewport: VIEWPORTS.mobile, reducedMotion: "reduce" });
  const page = await context.newPage();
  const errors = watch(page, "home-mobile-menu");
  const rec = {};
  report.pages["home-mobile-menu"] = rec;
  try {
    await open(page, "/?intro=0", "home-mobile-menu");
    const menu = page.locator("#siteNav");
    const button = page.locator("#menuBtn");
    rec.closed = await page.evaluate(() => ({
      expanded: document.getElementById("menuBtn")?.getAttribute("aria-expanded"),
      display: getComputedStyle(document.getElementById("siteNav")).display,
      box: (() => { const rect = document.getElementById("menuBtn").getBoundingClientRect(); return { width: Math.round(rect.width), height: Math.round(rect.height) }; })(),
      links: [...document.getElementById("siteNav").querySelectorAll("a")].map((anchor) => anchor.getAttribute("href")),
    }));
    check("home mobile menu closed by default", rec.closed.expanded === "false" && rec.closed.display === "none" && rec.closed.box.width >= 24 && rec.closed.box.height >= 24, JSON.stringify(rec.closed));
    check("home mobile menu links", rec.closed.links.length === 7 && rec.closed.links.includes("/playground/") && rec.closed.links.includes("#contact"), JSON.stringify(rec.closed.links));

    await button.click();
    await page.waitForTimeout(500);
    rec.open = await page.evaluate(() => ({
      expanded: document.getElementById("menuBtn")?.getAttribute("aria-expanded"),
      display: getComputedStyle(document.getElementById("siteNav")).display,
      visibleLinks: [...document.getElementById("siteNav").querySelectorAll("a")].filter((anchor) => anchor.getBoundingClientRect().height > 0).length,
    }));
    check("home mobile menu opens", rec.open.expanded === "true" && rec.open.display !== "none" && rec.open.visibleLinks === 7, JSON.stringify(rec.open));
    await shot(page, "home-mobile-menu");

    await menu.locator('a[href="#contact"]').first().click();
    await page.waitForFunction(() => window.location.hash === "#contact", null, { timeout: 5000 });
    rec.afterAnchor = await page.evaluate(() => ({
      hash: window.location.hash,
      expanded: document.getElementById("menuBtn")?.getAttribute("aria-expanded"),
      contactVisible: (() => { const rect = document.getElementById("contact").getBoundingClientRect(); return rect.top < window.innerHeight && rect.bottom > 0; })(),
    }));
    check("home mobile menu anchor closes menu and scrolls", rec.afterAnchor.hash === "#contact" && rec.afterAnchor.expanded === "false" && rec.afterAnchor.contactVisible, JSON.stringify(rec.afterAnchor));
  } catch (error) {
    issue("home-mobile-menu", "error", error.message.slice(0, 220));
  } finally {
    rec.consoleErrors = errors.length;
    await context.close();
  }

  for (const [label, viewport] of Object.entries(VIEWPORTS)) {
    const responsiveContext = await browser.newContext({ viewport, reducedMotion: "reduce" });
    const responsivePage = await responsiveContext.newPage();
    const responsiveErrors = watch(responsivePage, `home-${label}`);
    try {
      await open(responsivePage, "/?intro=0", `home-${label}`);
      const samples = await overflowSamples(responsivePage, `home @${viewport.width}x${viewport.height}`);
      await scrollPoint(responsivePage, "top");
      const small = await targetSizes(responsivePage, `home @${viewport.width}x${viewport.height}`);
      report.pages[`home-${label}`] = { overflow: samples, smallTargets: small, consoleErrors: responsiveErrors.length };
      await shot(responsivePage, `home-${label}-top`);
    } catch (error) {
      issue(`home-${label}`, "error", error.message.slice(0, 220));
    } finally {
      await responsiveContext.close();
    }
  }
}

async function reducedHomeChecks() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  const errors = watch(page, "home-reduced");
  try {
    await open(page, "/?intro=0", "home-reduced");
    const media = await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
    check("home reduced-motion media", media, `matches=${media}`);
    const sections = {};
    for (const id of HOME_ANCHORS) {
      await scrollPoint(page, `#${id}`);
      sections[id] = await page.locator(`#${id} h2`).first().evaluate((heading) => {
        const style = getComputedStyle(heading);
        const rect = heading.getBoundingClientRect();
        return { opacity: Number.parseFloat(style.opacity), visibility: style.visibility, width: rect.width, height: rect.height };
      });
    }
    const hidden = Object.entries(sections).filter(([, value]) => value.opacity < 0.9 || value.visibility !== "visible" || value.width <= 0 || value.height <= 0);
    check("home reduced-motion section headings", hidden.length === 0, JSON.stringify({ sections, hidden }));
    report.pages["home-reduced"] = { media, sections, consoleErrors: errors.length };
    await shot(page, "home-reduced-contact");
  } catch (error) {
    issue("home-reduced", "error", error.message.slice(0, 220));
  } finally {
    await context.close();
  }
}

async function productChecks() {
  const desktopContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const headings = new Map();
  for (const id of IDS) {
    const where = `/world/${id}`;
    const page = await desktopContext.newPage();
    const errors = watch(page, where);
    const rec = {};
    report.pages[where] = rec;
    try {
      const opened = await open(page, where);
      rec.status = opened.status;
      const title = page.locator("#product-title");
      rec.heading = (await title.innerText()).trim();
      headings.set(id, rec.heading);
      check(`product heading ${where}`, rec.heading.length > 10, rec.heading);
      rec.heroName = await page.evaluate((name) => {
        const hero = document.querySelector('section[aria-labelledby="product-title"]');
        return { text: (hero?.textContent || "").replace(/\s+/g, " ").trim(), hasName: (hero?.textContent || "").includes(name) };
      }, NAMES[id]);
      check(`product hero names ${where}`, rec.heroName.hasName, rec.heroName.text.slice(0, 120));

      rec.beats = await page.evaluate(() => [...document.querySelectorAll("[data-story-beat]")].map((beat) => ({
        heading: (beat.querySelector("h3")?.textContent || "").trim(),
        copy: (beat.textContent || "").replace(beat.querySelector("h3")?.textContent || "", "").trim().length,
        visible: beat.getBoundingClientRect().height > 0,
      })));
      check(`product story beats ${where}`, rec.beats.length >= 4 && rec.beats.every((beat) => beat.heading.length > 0 && beat.copy > 40 && beat.visible), JSON.stringify(rec.beats.map((beat) => [beat.heading, beat.copy, beat.visible])));

      rec.labelledBy = await labelledByTargets(page);
      check(`product aria references resolve ${where}`, rec.labelledBy.length === 0, JSON.stringify(rec.labelledBy));

      rec.skip = await page.evaluate(() => {
        const link = document.querySelector('a[href="#product-main"]');
        return { text: link?.textContent.trim() ?? null, target: !!document.getElementById("product-main") };
      });
      check(`product skip link ${where}`, rec.skip.text === "Skip to content" && rec.skip.target, JSON.stringify(rec.skip));

      rec.nav = await page.evaluate(() => [...document.querySelectorAll("header nav a")].map((anchor) => ({ text: anchor.textContent.trim(), href: anchor.getAttribute("href") })));
      check(`product nav links ${where}`, rec.nav.length === 3
        && rec.nav.some((link) => link.href === "/#products")
        && rec.nav.some((link) => link.href === "/#philosophy")
        && rec.nav.some((link) => new RegExp(`^/\\?product=${id}&intent=[a-z]+#contact$`).test(link.href)), JSON.stringify(rec.nav));

      rec.productLinks = await productLinks(page);
      check(`product no non-public routes ${where}`, rec.productLinks.every((pathname) => IDS.some((other) => pathname.endsWith(`/${other}`))), JSON.stringify(rec.productLinks));

      rec.external = await externalLinks(page);
      const badRel = rec.external.filter((link) => !/(^|\s)noopener(\s|$)/i.test(link.rel));
      check(`product external rel=noopener ${where}`, badRel.length === 0, JSON.stringify(badRel));

      rec.overflow = await overflowSamples(page, `${where} @1440`);
      await scrollPoint(page, "top");
      rec.smallTargets = await targetSizes(page, `${where} @1440`);
      await shot(page, `product-${id}-00-hero`);

      // The header CTA must hand off to the contact router with this product preselected.
      const cta = page.locator("header nav a").last();
      await cta.scrollIntoViewIfNeeded();
      await cta.click();
      await waitRoute(page, "/", 15000);
      await settle(page);
      rec.ctaHandoff = await page.evaluate((productId) => {
        const select = document.querySelector("select[name='product']");
        const form = document.querySelector("form[aria-label$='inquiry']");
        return { url: location.href, productValue: select?.value ?? null, formLabel: form?.getAttribute("aria-label") ?? null };
      }, id);
      check(`product CTA handoff ${where}`, rec.ctaHandoff.productValue === id && !!rec.ctaHandoff.formLabel, JSON.stringify(rec.ctaHandoff));
    } catch (error) {
      issue(where, "error", error.message.slice(0, 240));
    } finally {
      rec.consoleErrors = errors.length;
      await page.close();
    }
  }
  await desktopContext.close();

  const uniqueHeadings = new Set(headings.values());
  check("product headings are unique", uniqueHeadings.size === IDS.length, JSON.stringify([...headings]));

  const mobileContext = await browser.newContext({ viewport: VIEWPORTS.mobile, reducedMotion: "reduce" });
  for (const id of IDS) {
    const where = `/world/${id}`;
    const page = await mobileContext.newPage();
    const errors = watch(page, `${where}-mobile`);
    const rec = {};
    report.pages[`${where}-mobile`] = rec;
    try {
      const opened = await open(page, where, `${where}-mobile`);
      rec.status = opened.status;
      rec.headingVisible = await page.locator("#product-title").isVisible();
      rec.copy = await page.locator("#product-title + p").evaluate((paragraph) => {
        const style = getComputedStyle(paragraph);
        const rect = paragraph.getBoundingClientRect();
        return {
          fontSize: Number.parseFloat(style.fontSize),
          lineHeight: Number.parseFloat(style.lineHeight),
          width: rect.width,
          scrollWidth: paragraph.scrollWidth,
          clientWidth: paragraph.clientWidth,
          opacity: Number.parseFloat(style.opacity),
        };
      });
      check(`product mobile readable ${where}`, rec.headingVisible && rec.copy.fontSize >= 14 && rec.copy.lineHeight >= rec.copy.fontSize * 1.3
        && rec.copy.scrollWidth <= rec.copy.clientWidth + 1 && rec.copy.opacity >= 0.9, JSON.stringify(rec.copy));
      rec.overflow = await overflowSamples(page, `${where} @366`);
      await scrollPoint(page, "top");
      rec.smallTargets = await targetSizes(page, `${where} @366`);
      await shot(page, `product-${id}-mobile-hero`);
    } catch (error) {
      issue(`${where}-mobile`, "error", error.message.slice(0, 220));
    } finally {
      rec.consoleErrors = errors.length;
      await page.close();
    }
  }
  await mobileContext.close();
}

async function playgroundChecks() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = watch(page, "/playground");
  const rec = {};
  report.pages["/playground"] = rec;
  try {
    const opened = await open(page, "/playground");
    rec.status = opened.status;
    rec.host = await page.evaluate(() => ({
      title: document.title,
      iframeSrc: document.querySelector("iframe")?.getAttribute("src") ?? null,
      iframeTitle: document.querySelector("iframe")?.getAttribute("title") ?? null,
      exitHref: [...document.querySelectorAll("a")].map((anchor) => anchor.getAttribute("href")).filter(Boolean),
      h1: document.querySelector("main h1")?.textContent.trim() ?? null,
    }));
    check("playground host route", rec.host.iframeSrc?.includes("/playground/playground.html") === true && !!rec.host.iframeTitle && rec.host.title.includes("Playground"), JSON.stringify(rec.host));
    check("playground host exit link", rec.host.exitHref.includes("/"), JSON.stringify(rec.host.exitHref));

    const frame = await playgroundFrame(page);
    await page.waitForTimeout(2500);
    const readState = () => frame.evaluate(() => {
      const shown = (id) => {
        const element = document.getElementById(id);
        if (!element) return null;
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return { display: style.display, opacity: Number.parseFloat(style.opacity), width: Math.round(rect.width), height: Math.round(rect.height), text: (element.textContent || "").replace(/\s+/g, " ").trim() };
      };
      return {
        title: document.title,
        canvas: shown("gl"),
        hud: shown("hud"),
        gate: shown("gate"),
        intro: shown("intro"),
        fatal: shown("fatal"),
        fatalMsg: (document.getElementById("fatalMsg")?.textContent || "").trim(),
        fps: shown("fps"),
        camTxt: (document.getElementById("camTxt")?.textContent || "").trim(),
        pauseLabel: (document.getElementById("bPause")?.textContent || "").trim(),
      };
    });

    rec.boot = await readState();
    check("playground frame boots", rec.boot.canvas && rec.boot.canvas.width > 0 && rec.boot.canvas.height > 0
      && rec.boot.fatal?.display === "none" && rec.boot.hud && rec.boot.hud.display !== "none",
    JSON.stringify({ canvas: rec.boot.canvas, fatal: rec.boot.fatal, fatalMsg: rec.boot.fatalMsg }));
    check("playground start gate shown first", rec.boot.gate && rec.boot.gate.display !== "none", JSON.stringify(rec.boot.gate));
    await shot(page, "playground-00-gate");

    await frame.evaluate(() => document.getElementById("bStart")?.click());
    await page.waitForTimeout(1500);
    rec.started = await readState();
    check("playground Start dismisses the gate", rec.started.gate?.display === "none", JSON.stringify(rec.started.gate));
    check("playground render loop reports frame stats", /draw calls/i.test(rec.started.fps?.text || ""), JSON.stringify(rec.started.fps));

    // Step through the five-step tutorial, then drive with the keyboard.
    for (let step = 0; step < 7; step++) {
      const open = await frame.evaluate(() => getComputedStyle(document.getElementById("intro")).display !== "none");
      if (!open) break;
      await frame.evaluate(() => document.getElementById("introNext")?.click());
      await page.waitForTimeout(400);
    }
    rec.tutorialClosed = await frame.evaluate(() => getComputedStyle(document.getElementById("intro")).display === "none");
    check("playground tutorial can be stepped through", rec.tutorialClosed, JSON.stringify({ tutorialClosed: rec.tutorialClosed }));

    const speedOf = (text) => Number((text || "").match(/([-\d.]+)\s*km\/h/)?.[1] ?? NaN);
    await page.locator("iframe").first().click({ position: { x: 700, y: 520 } }).catch((error) => issue("/playground", "warning", `iframe focus click: ${error.message.slice(0, 120)}`));
    await page.waitForTimeout(300);
    rec.speedBefore = speedOf((await readState()).hud?.text);
    await page.keyboard.down("w");
    await page.waitForTimeout(2500);
    rec.speedThrottle = speedOf((await readState()).hud?.text);
    await page.keyboard.up("w");
    await page.waitForTimeout(400);
    check("playground keyboard throttle moves the car", Number.isFinite(rec.speedThrottle) && rec.speedThrottle > 0, JSON.stringify({ before: rec.speedBefore, throttle: rec.speedThrottle }));

    const camBefore = (await readState()).camTxt;
    await frame.evaluate(() => document.getElementById("bCam")?.click());
    await page.waitForTimeout(800);
    const camAfter = (await readState()).camTxt;
    rec.camera = { before: camBefore, after: camAfter };
    check("playground camera control switches view", !!camBefore && !!camAfter && camBefore !== camAfter, JSON.stringify(rec.camera));

    const pauseBefore = (await readState()).pauseLabel;
    await frame.evaluate(() => document.getElementById("bPause")?.click());
    await page.waitForTimeout(600);
    const pauseAfter = (await readState()).pauseLabel;
    rec.pause = { before: pauseBefore, after: pauseAfter };
    check("playground pause control toggles", !!pauseBefore && !!pauseAfter && pauseBefore !== pauseAfter, JSON.stringify(rec.pause));

    rec.overflow = await overflowSamples(page, "playground host @1440");
    await shot(page, "playground-01-driving");
  } catch (error) {
    issue("/playground", "error", error.message.slice(0, 240));
  } finally {
    rec.consoleErrors = errors.length;
    await context.close();
  }

  for (const [label, viewport] of Object.entries({ narrow: VIEWPORTS.narrow, mobile: VIEWPORTS.mobile })) {
    const smallContext = await browser.newContext({ viewport, reducedMotion: "reduce" });
    const smallPage = await smallContext.newPage();
    const smallErrors = watch(smallPage, `playground-${label}`);
    try {
      await open(smallPage, "/playground", `playground-${label}`);
      const samples = await overflowSamples(smallPage, `playground host @${viewport.width}`);
      const frameBox = await smallPage.locator("iframe").first().boundingBox();
      check(`playground iframe fits @${viewport.width}`, !!frameBox && frameBox.width <= viewport.width + 1 && frameBox.height > 0, JSON.stringify(frameBox));
      report.pages[`playground-${label}`] = { overflow: samples, frameBox, consoleErrors: smallErrors.length };
      await shot(smallPage, `playground-${label}`);
    } catch (error) {
      issue(`playground-${label}`, "error", error.message.slice(0, 220));
    } finally {
      await smallContext.close();
    }
  }
}

// The site must stay readable when WebGL is unavailable: the intro stands down
// and the playground shows its own fatal panel instead of a blank canvas.
async function noWebglChecks() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function patched(type, ...rest) {
      if (/webgl/i.test(String(type))) return null;
      return original.call(this, type, ...rest);
    };
  });
  const page = await context.newPage();
  const errors = watch(page, "no-webgl");
  const rec = {};
  report.pages["no-webgl"] = rec;
  try {
    for (const path of ["/", ...IDS.map((id) => `/world/${id}`)]) {
      const response = await page.goto(U(path), { waitUntil: "domcontentloaded", timeout: 35000 });
      await page.waitForTimeout(1200);
      const state = await page.evaluate(() => ({
        introLive: document.documentElement.classList.contains("intro-live"),
        overflow: getComputedStyle(document.body).overflow,
        h1: (document.querySelector("main h1")?.textContent || "").trim(),
      }));
      check(`no-WebGL ${path} renders`, response?.status() === 200 && state.h1.length > 0 && !state.introLive && state.overflow !== "hidden", JSON.stringify(state));
    }

    await page.goto(U("/playground"), { waitUntil: "domcontentloaded", timeout: 35000 });
    await page.waitForTimeout(2500);
    const frame = page.frames().find((candidate) => candidate !== page.mainFrame());
    rec.playground = frame
      ? await frame.evaluate(() => ({
        fatalShown: getComputedStyle(document.getElementById("fatal")).display !== "none",
        fatalMsg: (document.getElementById("fatalMsg")?.textContent || "").trim(),
      })).catch((error) => ({ error: error.message.slice(0, 120) }))
      : { error: "no frame" };
    check("no-WebGL playground shows its fallback", rec.playground.fatalShown === true && rec.playground.fatalMsg.length > 0, JSON.stringify(rec.playground));
    await shot(page, "no-webgl-playground");
  } catch (error) {
    issue("no-webgl", "error", error.message.slice(0, 240));
  } finally {
    rec.consoleErrors = errors.length;
    await context.close();
  }
}

try {
  await noJsChecks();
  await introChecks();
  await homeChecks();
  await historyChecks();
  await mobileHomeChecks();
  await reducedHomeChecks();
  await productChecks();
  await playgroundChecks();
  await noWebglChecks();
} catch (error) {
  issue("harness", "blocker", error.message.slice(0, 300));
} finally {
  await browser.close();
}

const failedChecks = report.checks.filter((entry) => !entry.ok);
const blockingIssues = report.issues.filter((entry) => entry.level === "error" || entry.level === "blocker");
const issueCounts = report.issues.reduce((counts, entry) => {
  counts[entry.level] = (counts[entry.level] || 0) + 1;
  return counts;
}, {});
report.summary = {
  checks: report.checks.length,
  failedChecks: failedChecks.length,
  blockingIssues: blockingIssues.length,
  issueCounts,
  notMeasured: report.notMeasured.length,
  screenshots: report.shots.length,
  status: failedChecks.length === 0 && blockingIssues.length === 0 ? "completed-without-blocking-issues" : "completed-with-blocking-issues",
};
writeFileSync(`${OUT}report.json`, JSON.stringify(report, null, 2));
console.log("\n===== BROWSER QA SUMMARY =====");
console.log(`checks: ${report.checks.length - failedChecks.length}/${report.checks.length}; issues: ${JSON.stringify(issueCounts)}; not measured: ${report.notMeasured.length}`);
console.log(`home anchors: ${JSON.stringify(Object.keys(report.pages["/"]?.anchors ?? {}))}`);
console.log(`playground: gate=${report.pages["/playground"]?.boot?.gate?.display} speed=${report.pages["/playground"]?.speedThrottle} km/h camera=${JSON.stringify(report.pages["/playground"]?.camera)}`);
for (const entry of report.issues) console.log(`[${entry.level}] ${entry.where}: ${entry.message}`);
console.log(`report: ${OUT}report.json`);
process.exitCode = blockingIssues.length === 0 ? 0 : 1;