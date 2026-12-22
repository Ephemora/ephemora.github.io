/* Next exportiert Metadata-Bilder ohne Dateiendung; GitHub Pages liefert sie
   deshalb als application/octet-stream statt als image/png. Dieses Skript
   benennt die zur Build-Zeit erzeugten PNGs in out/ um und schreibt jede
   Referenz um, damit Scraper den Typ am Dateinamen erkennen.
   Läuft im postbuild direkt hinter next build. */
import { readdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT_DIR = fileURLToPath(new URL("../out", import.meta.url));
const TOKEN = "opengraph-image";
const SUFFIX = ".png";
const PNG_MAGIC = "89504e470d0a1a0a";
const TEXT_EXT = new Set(["", ".html", ".txt", ".js", ".mjs", ".json", ".css", ".xml", ".svg"]);

const fail = (msg) => {
  console.error(`OG-Endung FEHLGESCHLAGEN: ${msg}`);
  process.exit(1);
};
const rel = (p) => p.slice(OUT_DIR.length + 1);

async function walk(dir) {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...(await walk(full)));
    else found.push(full);
  }
  return found;
}

const bare = new RegExp(`${TOKEN}(?!\\.${SUFFIX.slice(1)})`, "g");

const initial = await walk(OUT_DIR);
const targets = initial.filter((f) => basename(f) === TOKEN);
const already = initial.filter((f) => basename(f) === TOKEN + SUFFIX);

if (targets.length === 0 && already.length === 0) {
  fail(`keine "${TOKEN}"-Datei unter out/ gefunden — Export fehlt oder Build leer`);
}
if (targets.length === 0) {
  console.log(`OG-Endung: ${already.length} Bilddatei(en) bereits umbenannt, nichts zu tun.`);
  process.exit(0);
}

for (const f of targets) {
  const head = (await readFile(f)).subarray(0, 8).toString("hex");
  if (head !== PNG_MAGIC) fail(`${rel(f)} ist kein PNG (Magie ${head})`);
}
for (const f of targets) await rename(f, f + SUFFIX);

let rewritten = 0;
for (const f of await walk(OUT_DIR)) {
  if (!TEXT_EXT.has(extname(f))) continue;
  const src = await readFile(f, "utf8");
  if (!src.includes(TOKEN)) continue;
  const next = src.replace(bare, TOKEN + SUFFIX);
  if (next !== src) {
    await writeFile(f, next);
    rewritten++;
  }
}

// Tor 1: in keiner Textdatei darf noch eine Referenz ohne Endung stehen.
for (const f of await walk(OUT_DIR)) {
  if (!TEXT_EXT.has(extname(f))) continue;
  const hits = (await readFile(f, "utf8")).match(bare);
  if (hits) fail(`${rel(f)} hält noch ${hits.length}× "${TOKEN}" ohne ${SUFFIX}`);
}

// Tor 2: jeder im HTML beworbene Bild-Verweis muss als Datei existieren.
const refRe = /(?:https?:\/\/[^/\s"'<>]+)?(\/[^\s"'<>]*opengraph-image\.png)/g;
let checked = 0;
for (const f of (await walk(OUT_DIR)).filter((x) => extname(x) === ".html")) {
  for (const m of (await readFile(f, "utf8")).matchAll(refRe)) {
    checked++;
    try {
      await stat(join(OUT_DIR, m[1]));
    } catch {
      fail(`${rel(f)} verweist auf ${m[1]}, die Datei fehlt`);
    }
  }
}
if (checked === 0) fail("kein einziger og:image-Verweis im HTML gefunden — Selektor greift ins Leere");

console.log(`OG-Endung: ${targets.length} Bild(er) umbenannt, ${rewritten} Datei(en) umgeschrieben, ${checked} Verweis(e) geprüft.`);