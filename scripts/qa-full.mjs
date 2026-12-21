#!/usr/bin/env node
/* One runnable QA gate for the paper world. No framework, no fixtures.
   Usage: node scripts/qa-full.mjs   (dev server on :3000 must be up) */
import { execSync } from "node:child_process";
import { chromium } from "/Users/mimiai/ephemora-site-v2-atlas/node_modules/playwright-core/index.mjs";

const ROOT = new URL("..", import.meta.url).pathname;
const BASE = (process.env.QA_BASE || "http://127.0.0.1:3000").replace(/\/+$/, "");
/* ?intro=0 on home so the intro overlay does not lock scroll during measurement */
const U = (p) => (p === "/" ? `${BASE}/?intro=0` : `${BASE}${p}/`);
const IDS = ["skyline", "cell", "quburn", "enterprise", "compute"];
const BANNED = ["wsv", "Decoy", "Web 4.0", "m_soppa@outlook.de", "security@ephemora-cell.com", "ephem0ra-ephe@proton.me"];
const SHELL = "/Users/mimiai/Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell";

const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok, detail }); console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " | " + detail : ""}`); };

function run(name, cmd) {
  // static commands only — no user input is interpolated into the shell
  try { execSync(cmd, { cwd: ROOT, stdio: "pipe" }); check(name, true); }
  catch (e) { check(name, false, String(e.stdout || e.message).split("\n").slice(-4).join(" ")); }
}

const html = {};
const browser = await chromium.launch({ executablePath: SHELL, args: ["--no-sandbox", "--use-gl=swiftshader"] });

run("G2 evidence", "npm run verify:evidence");
run("tsc", "npx tsc --noEmit");
run("eslint", "npx eslint .");

for (const path of ["/", ...IDS.map((id) => `/world/${id}`)]) {
  try {
    const res = await fetch(U(path));
    html[path] = await res.text();
    check(`HTTP ${path}`, res.status === 200, String(res.status));
  } catch (e) { check(`HTTP ${path}`, false, e.message); }
}

const all = Object.values(html).join("\n");
for (const term of BANNED) check(`banlist ${term}`, !all.includes(term));
check("public email exact", (html["/"] || "").includes("ephem0ra@proton.me"));
check("no link to non-public products", !/\/world\/(?:ephe|proofgate)\b/.test(all));

const statusClaims = {
  skyline: ["Apache-2.0"],
  cell: ["BUSL-1.1", "PyPI"],
  quburn: ["private prototype"],
  enterprise: ["evaluation by arrangement"],
  compute: ["design partner"],
};
for (const [id, terms] of Object.entries(statusClaims)) {
  for (const term of terms) check(`${id} status claim "${term}"`, (html[`/world/${id}`] || "").includes(term));
}

for (const path of ["/", ...IDS.map((id) => `/world/${id}`)]) {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.goto(U(path), { waitUntil: "domcontentloaded", timeout: 20000 });
    await page.waitForTimeout(700);
  } catch (e) { errors.push(e.message); }
  check(`browser ${path}`, errors.length === 0, errors.join(" | ").slice(0, 300));
  await page.close();
}
const page = await browser.newPage({ viewport: { width: 320, height: 700 }, reducedMotion: "reduce" });
await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(500);
const sw = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
check("mobile 320 no overflow", sw[0] === sw[1], sw.join("/"));
await browser.close();

const failed = results.filter((r) => !r.ok);
console.log(`\nQA: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
