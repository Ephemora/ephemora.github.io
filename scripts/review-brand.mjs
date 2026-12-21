// Rendert die Marken-SVGs fuer die Sichtpruefung: je Datei ein Bild auf echtem Grund,
// dazu ein Streifen mit den kleinen Auslieferungsgroessen.
import { chromium } from "/Users/mimiai/.local/lib/node_modules/playwright/index.mjs";
import { readFileSync, readdirSync, mkdirSync } from "node:fs";
import path from "node:path";

const BRAND = "public/brand";
const OUT = ".qoder-scratch/audit-2026-11-28/brand";
mkdirSync(OUT, { recursive: true });

const CARBON = "#0A0C0F";
const PAPER = "#E9E7E2";

const files = readdirSync(BRAND).filter((f) => f.endsWith(".svg"));
const uri = (svg) => "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64");
const page = await (await chromium.launch({ args: ["--use-angle=metal"] })).newPage({
  viewport: { width: 1280, height: 420 }, deviceScaleFactor: 2,
});

for (const file of files) {
  const svg = readFileSync(path.join(BRAND, file), "utf8");
  const onDark = file.includes("on-dark");
  const bg = onDark ? CARBON : PAPER;
  await page.setContent(`<!doctype html><meta charset="utf-8"><body style="margin:0;height:100vh;box-sizing:border-box;
    display:flex;align-items:center;justify-content:center;background:${bg}">
    <img src="${uri(svg)}" style="max-width:78%;max-height:78%">`, { waitUntil: "networkidle" });
  await page.screenshot({ path: path.join(OUT, file.replace(/\.svg$/, ".png")) });
}

// Kleine Groessen: Wortmarke 120/64/32 px breit, Marke 32/24/16 px — die Groessen,
// ab denen eine Wortmarke typischerweise unlesbar wird.
const strips = files.map((file) => {
  const svg = readFileSync(path.join(BRAND, file), "utf8");
  const onDark = file.includes("on-dark");
  const bg = onDark ? CARBON : PAPER;
  const fg = onDark ? PAPER : CARBON;
  const widths = file.includes("mark") ? [32, 24, 16] : [120, 64, 32];
  return `<div style="display:flex;align-items:center;gap:14px;padding:10px 14px;background:${bg};color:${fg};border-bottom:1px solid #555">
    <span style="width:300px;font:11px ui-monospace,monospace">${file}</span>
    ${widths.map((w) => `<img src="${uri(svg)}" width="${w}" style="display:block">`).join("")}
  </div>`;
}).join("");

await page.setViewportSize({ width: 1280, height: 460 });
await page.setContent(`<!doctype html><meta charset="utf-8"><body style="margin:0;background:#3a3f45">${strips}`,
  { waitUntil: "networkidle" });
await page.screenshot({ path: path.join(OUT, "kleine-groessen.png"), fullPage: true });

await page.context().browser().close();
console.log("gerendert:", files.length, "Dateien ->", OUT);
