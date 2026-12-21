// Liefert die PNGs zum Markenpack und beweist die Mindestgroessen an gerenderten Bildern.
// Die Zahlen kommen aus den ViewBoxes: cap/Wortmarkenbreite = 20.6/170.11 = 0.1211,
// Haarstrich/Markenfliesse = 0.0496*0.64 = 0.0317, verstaerkter Strich = 0.0878.
import { chromium } from "/Users/mimiai/.local/lib/node_modules/playwright/index.mjs";
import { readFileSync, readdirSync, mkdirSync } from "node:fs";
import path from "node:path";

const BRAND = "public/brand";
const PNG = "public/brand/png";
const OUT = ".qoder-scratch/audit-2026-11-28/brand";
mkdirSync(PNG, { recursive: true });
mkdirSync(OUT, { recursive: true });

const CARBON = "#0A0C0F";
const PAPER = "#E9E7E2";
const uri = (svg) => "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64");
const read = (f) => readFileSync(path.join(BRAND, f), "utf8");

const browser = await chromium.launch({ args: ["--use-angle=metal"] });
const page = await browser.newPage({ viewport: { width: 1200, height: 760 }, deviceScaleFactor: 1 });

// PNG-Auslieferung: jede Variante in 1x und 2x ihrer Nenngroesse.
const sizes = {
  "ephemora-wordmark-on-light": [170, 28],
  "ephemora-wordmark-on-dark": [170, 28],
  "ephemora-mark-on-light": [64, 64],
  "ephemora-mark-on-dark": [64, 64],
  "ephemora-mark-filled-on-light": [64, 64],
  "ephemora-mark-filled-on-dark": [64, 64],
  "ephemora-lockup-horizontal-on-light": [509, 100],
  "ephemora-lockup-horizontal-on-dark": [509, 100],
  "ephemora-lockup-stacked-on-light": [379, 184],
  "ephemora-lockup-stacked-on-dark": [379, 184],
};
for (const [name, [w, h]] of Object.entries(sizes)) {
  const svg = read(`${name}.svg`);
  const onDark = name.includes("on-dark");
  for (const scale of [1, 2]) {
    await page.setViewportSize({ width: w * scale + 8, height: h * scale + 8 });
    await page.setContent(`<!doctype html><meta charset="utf-8"><body style="margin:0;background:${onDark ? CARBON : PAPER}">
      <img src="${uri(svg)}" width="${w * scale}" height="${h * scale}" style="display:block">`,
      { waitUntil: "networkidle" });
    await page.screenshot({ path: path.join(PNG, `${name}@${scale}x.png`),
      clip: { x: 0, y: 0, width: w * scale, height: h * scale } });
  }
}

// Mindestgroessen-Beweis: unterhalb der dokumentierten Grenze muss es unlesbar werden,
// oberhalb muss es stehen. Beide Seiten werden gezeigt, nicht nur die gute.
const proof = [
  ["Wortmarke 66 px (Grenze)", "ephemora-wordmark-on-light", 66],
  ["Wortmarke 80 px (Minimum)", "ephemora-wordmark-on-light", 80],
  ["Wortmarke 160 px", "ephemora-wordmark-on-light", 160],
  ["Marke 32 px (unter Minimum)", "ephemora-mark-on-light", 32],
  ["Marke 40 px (Minimum)", "ephemora-mark-on-light", 40],
  ["Marke gefüllt 16 px (Minimum)", "ephemora-mark-filled-on-dark", 16],
  ["Marke gefüllt 32 px", "ephemora-mark-filled-on-dark", 32],
  ["Lockup horizontal 204 px (Minimum)", "ephemora-lockup-horizontal-on-light", 204],
  ["Lockup gestapelt 152 px (Minimum)", "ephemora-lockup-stacked-on-light", 152],
].map(([label, file, w]) => {
  const svg = read(`${file}.svg`);
  const onDark = file.includes("on-dark");
  return `<div style="display:flex;align-items:center;gap:16px;padding:12px 16px;background:${onDark ? CARBON : PAPER}">
    <span style="width:280px;font:12px ui-monospace,monospace;color:${onDark ? PAPER : CARBON}">${label}</span>
    <img src="${uri(svg)}" width="${w}" style="display:block">
  </div>`;
}).join("");

await page.setViewportSize({ width: 1200, height: 700 });
await page.setContent(`<!doctype html><meta charset="utf-8"><body style="margin:0">${proof}`,
  { waitUntil: "networkidle" });
await page.screenshot({ path: path.join(OUT, "mindestgroessen.png"), fullPage: true });

// Schutzraum-Nachweis: der gestrichelte Rahmen sitzt exakt in der dokumentierten
// Distanz um das Logo herum.
const clearspace = [
  ["Wortmarke 160 px, Schutzraum 0.5 × Versalhöhe", "ephemora-wordmark-on-light", 160, 160 * (20.6 / 170.11) / 2],
  ["Marke 64 px, Schutzraum 0.25 × fliesse", "ephemora-mark-on-light", 64, 16],
  ["Lockup horizontal 300 px, Schutzraum 0.5 × Versalhöhe", "ephemora-lockup-horizontal-on-light", 300, 300 * (59.7 / 508.57) / 2],
  ["Lockup gestapelt 240 px, Schutzraum 0.5 × Versalhöhe", "ephemora-lockup-stacked-on-light", 240, 240 * (59.7 / 378.57) / 2],
].map(([label, file, w, pad]) => {
  const svg = read(`${file}.svg`);
  return `<div style="display:flex;align-items:center;gap:16px;padding:12px 16px;background:${PAPER}">
    <span style="width:320px;font:12px ui-monospace,monospace;color:${CARBON}">${label}<br>= ${pad.toFixed(1)} px</span>
    <span style="display:inline-block;border:1px dashed #E8543F;padding:${pad}px;background:${PAPER}">
      <img src="${uri(svg)}" width="${w}" style="display:block">
    </span>
  </div>`;
}).join("");

await page.setContent(`<!doctype html><meta charset="utf-8"><body style="margin:0">${clearspace}`,
  { waitUntil: "networkidle" });
await page.screenshot({ path: path.join(OUT, "schutzraum.png"), fullPage: true });

await browser.close();
console.log("PNGs:", Object.keys(sizes).length * 2, "->", PNG);
