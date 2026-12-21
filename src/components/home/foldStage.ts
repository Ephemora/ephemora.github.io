/* Das gefaltete Protokoll — Canvas-Bühne (Schritte 2, 3, 5, 7).

   EIN Canvas 2D (fix, hinter dem Inhalt, aria-hidden) zeichnet: Papier-Wäsche
   pro Bahn, prozedurale Höhenlinien (fester Seed, A3 — keine Kopplung an das
   Playground-Terrain), die Falt-Schattierung an den dokumentverankerten
   Knicken (A1: Gradient + Stauchung ≤ 6 %, Kantenschatten), die kupferne
   Routenlinie mit Endknoten (Schritt 5) und den Graphit-Staub (Schritt 7).

   Trennung (D2/D3): Canvas = Papier & Physik; SVG = Tusche & Beschriftung.
   Das Canvas ist transparent — das Papierkorn liefert der .site-Hintergrund
   (bestehendes Raster), das hier durchscheint; keine zweite Korn-Ebene.

   Performance (Abschnitt 6): Konturen werden 1× in Kachel-Raster gerendert
   (LRU) und pro Frame nur komponiert; DPR-Cap 2; kein DOM-Layout; Zustand =
   reine Funktion von (y, p) außer dem Staub-Pool (Zeit nur nach D4 erlaubt).
   Farben kommen als Token-Schnappschuss herein (D8: der Besitzer invalidiert
   den Cache bei Theme-Wechsel — Geometrie ist farbfrei und bleibt gültig). */

export interface StageTheme {
  ink: string;
  pen: string;
  cu: string;
}

/* Die Deckel-Beschriftung ist auch für die DOM-Kollisionsprüfung der
   Homepage relevant. Die Werte hier und im Renderer müssen zusammenbleiben. */
export const FILING_LABEL = "FILED 2026";
export const FILING_LABEL_X = 20;
export const FILING_LABEL_TRACKING = 3;
export const FILING_LABEL_BASELINE_OFFSET = 54;

/* Apple-WebKit-Erkennung (Safari + alle iOS-Browser sind WebKit-pflichtig;
   Chrome/Firefox melden sich selbst und fallen heraus). SSR-sicher: auf dem
   Server gibt es kein navigator. */
const WEBKIT_ENGINE =
  typeof navigator !== "undefined" &&
  /AppleWebKit/.test(navigator.userAgent) &&
  !/Chrom(e|ium)|Edg\//.test(navigator.userAgent);

export interface StageModel {
  width: number;
  height: number;
  dpr: number;
  docHeight: number; /* maxScroll + innerHeight */
  creases: Array<{ at: number }>; /* 6 Knicke, Index k−1, Dokument-Position */
  lanes: Array<{ top: number; bottom: number }>; /* 7 Bahnen, 0 = Deckel */
  low: boolean; /* D9: flache Karte ohne Gradients/Staub */
  /* Deckel-Filing (Doppelrule + „FILED 2026“) nur zeichnen, wenn der
     Besitzer die Randlage kollisionsfrei vermessen hat — mobil fällt der
     Deckelrand in laufenden Text, dort bleibt nur die Falzlinie. */
  filingClear: boolean;
}

export interface StageState {
  y: number;
  p: number;
  f: number[]; /* f_1..f_6 */
  reduced: boolean; /* D10: komplett entfaltet, keine Animation */
  /* Nachfedern (Vorschlag 1): je Knick der normierte Ausschlag −1..1, solange
     die Klappe nach dem Öffnen über den Zielpunkt klappt; null = ruhend. */
  settle?: Array<number> | null;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
}

/* Cursor-Falte: die Hand drückt aufs Papier, das Papier faltet um die
   Druckstelle und verflacht langsam (Zeit nur hier — dasselbe Recht wie der
   Staub-Pool, D4). Die Falte ist dokumentverankert: sie bleibt am Blatt,
   wenn man während des Verflachens scrollt. */
interface Crease {
  x: number; /* Screen-x zum Poke-Zeitpunkt */
  docY: number; /* dokumentverankerte Höhe */
  ang: number; /* Bewegungsrichtung der Hand */
  r: number; /* Falten-Radius */
  born: number;
  s: number; /* Stärke 0..1 */
}

const CREASE_MAX = 9;
const CREASE_TAU = 700; /* Verflachens-Zeitkonstante ms */
const CREASE_LIFE = 2100; /* ms bis die Falte ganz verschwindet */

/* Freihand-Tinte: der Leser zeichnet per Mausdruck direkt aufs Papier (die
   Einladung dazu und die Pointer-Logik liegen beim Besitzer). Dokument-
   verankert wie die Falten — die Zeichnung bleibt am Blatt, bis sie beim
   Scrollen weich ausblendet. Zeit nur im Fade (dasselbe Recht wie Staub und
   Falten, D4); während des Zeichnens selbst ist der Zustand rein additiv. */
interface InkStroke {
  pts: Array<{ x: number; docY: number }>;
  done: boolean;
}

const INK_STROKE_MAX = 12; /* Ring: die älteste Zeichnung weicht */
const INK_POINT_MAX = 400; /* pro Strich; darüber hinaus endet er */
const INK_FADE_MS = 850; /* weiches Ausblenden beim Scrollen */
const INK_ALPHA = 0.66; /* Tinte auf DUNKLEM Papier — der alte 0.46-Wert war
   für Graphit auf hellem Papier gestimmt; Creme-Tinte braucht mehr Kraft,
   sonst bleibt der Strich ein Geist (Messbefund Mobile-Screenshot). */

/* Lichtregie: eine Quelle für die ganze Komposition, links oben. Knick,
   Wäsche und Prägung leiten ihre Richtung aus diesem Vektor ab — Schatten
   fallen nach unten rechts. Nur die Cursor-Falten folgen der Hand
   (Interaktionslicht) und der Staub wirft bewusst keinen Schatten. */
const LIGHT = { dx: 0.5, dy: 0.5 };

/* F-C „Falzschatten zähmen": die Knick-Schattierung tritt zurück — Max-Alpha
   −20 % (0.11 → 0.088), Reichweite gekürzt (120 → 96), Oberbande 38 → 30.
   Die kommende Sektion bleibt lesbar; der Falz liest sich als Kante, nicht
   als Verdunkelung des Ungelesenen. Reine Konstanten, im Knick-Loop benutzt. */
const CREASE_SHADOW = { strength: 0.088, reach: 96, above: 30 };

/* K1 „Der Falz schlägt": beim Öffnen wandert EINMAL ein Lichtstreifen von
   links nach rechts entlang der Falzkante, die Kante fängt kurz Licht —
   reine Funktion von f (scrub-treu, reversibel, seek-safe), nur im Fenster
   f ∈ (0, span); danach trägt die bestehende Nachfeder-Uhr (D4). Im LOW-
   Register nur an Falz 1 und 6 (k = 0/5) mit einem einzigen Gradient-Fill. */
const CREASE_SWEEP = { span: 0.35, alpha: 0.13, glow: 0.2 };

const TILE = 512; /* Kachel-Höhe in Dokument-px */
const GRID = 12; /* Raster-Schritt der Konturen (12 px: Bleistift-weich, günstig) */
const LEVELS = 6;
const TILE_CACHE_BYTES = 20 * 1024 * 1024; /* LRU-Budget: ~24 Kacheln à 390×512, ~7 à 1440×512 */
const DUST_MAX = 120;

/* ------- deterministisches Rauschen (A3: fester Seed, bit-exakt) ------- */

function hash2(ix: number, iy: number): number {
  let h = (Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function vnoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/* Höhenfeld: West-Ost-Kamm + Plateau — erinnert an die Silhouette der
   Spielkarte (A3), aber eigenständig prozedural gezeichnet. */
function heightAt(x: number, y: number, w: number, h: number): number {
  const base = vnoise(x * 0.0026, y * 0.0026) + 0.5 * vnoise(x * 0.0062 + 7.3, y * 0.0062 + 3.1);
  const ridgeCenter = h * 0.36 + Math.sin((x / w) * Math.PI * 2.1 + 1.7) * h * 0.045;
  const dR = (y - ridgeCenter) / (h * 0.05);
  const ridge = Math.exp(-0.5 * dR * dR) * 0.9;
  const px = (x / w - 0.3) / 0.16;
  const py = (y / h - 0.62) / 0.09;
  const plateau = Math.exp(-0.5 * (px * px + py * py)) * 0.55;
  return base * 0.78 + ridge + plateau;
}

/* Kanten: 0 oben (tl-tr), 1 rechts (tr-br), 2 unten (bl-br), 3 links (tl-bl).
   Fall = tl·8 + tr·4 + br·2 + bl·1 (Ecke über der Linie). Pro Fall 0–2
   Segmente als Kantenpaare; Sattelfälle (5, 10) über den Zellmittelwert. */
const CASE_SEGMENTS: number[][][] = [
  [], [[2, 3]], [[1, 2]], [[1, 3]], [[0, 1]], [], [[0, 2]], [[0, 3]],
  [[3, 0]], [[0, 2]], [], [[0, 1]], [[1, 3]], [[1, 2]], [[2, 3]], [],
];

function hexRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [37, 33, 26];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(c: [number, number, number], a: number): string {
  return `rgba(${c[0]},${c[1]},${c[2]},${a.toFixed(3)})`;
}

/* Torn edges: Falzkanten sind mikroskopisch wellig — lang gefalztes Papier
   fasert, die Fasern trennen leicht. Zwei Oktaven (langsame Biegung plus
   feine Unruhe) und seltene Faser-Auslenkungen, alles aus dem festen
   hash2/vnoise-Feld. Der Seed hängt nur an Dokument-Koordinaten, die Welle
   wandert also mit dem Blatt und kribbelt nie beim Scrollen. Falzlinie,
   Bahn-Wäsche und Kontur-Clip teilen dieselbe Kantenfunktion und bleiben
   deshalb bündig (creases[k].at == lanes[k].bottom == lanes[k+1].top).
   Typografische Linien (Deckel-Doppelrule) bleiben bewusst gerade. */
const EDGE_STEP = 4; /* px Abtastung der Kante */
const EDGE_AMP = 0.75; /* Welligkeit ±px */
const EDGE_FIBER_CELL = 96; /* Faser-Kandidaten-Zelle */
const EDGE_FIBER_MAX = 1.15; /* zusätzliche Faser-Auslenkung ±px */
const EDGE_AB = true; /* A/B-Probe: Welle aus */

function edgeWave(x: number, docY: number): number {
  if (EDGE_AB) return 0; /* temporärer A/B-Zustand */
  const long = (vnoise(x * 0.013, docY * 0.006) - 0.5) * 2 * 0.5;
  const fine = (vnoise(x * 0.06, docY * 0.03 + 41.7) - 0.5) * 2 * 0.25;
  let w = (long + fine) * EDGE_AMP;
  const cell = Math.floor(x / EDGE_FIBER_CELL);
  const h = hash2(cell, Math.round(docY * 2) + 9173);
  if (h > 0.833) {
    const cx = (cell + 0.3 + (h - 0.833) * 2.4) * EDGE_FIBER_CELL;
    const dx = (x - cx) / 14;
    if (dx > -1 && dx < 1) {
      const sign = hash2(cell + 51, Math.round(docY * 2) + 4211) > 0.5 ? 1 : -1;
      const bump = Math.cos(dx * Math.PI * 0.5);
      w += sign * bump * bump * (0.5 + (h - 0.833) * 5.7) * (EDGE_FIBER_MAX / 1.15);
    }
  }
  return w;
}

/* Verzahnte Kante als offener Pfad (Dokument-y docY, Screen-Offset y). */
function edgePath(c: CanvasRenderingContext2D, W: number, docY: number, y: number): void {
  c.moveTo(0, docY - y + edgeWave(0, docY));
  for (let x = EDGE_STEP; x < W; x += EDGE_STEP) {
    c.lineTo(x, docY - y + edgeWave(x, docY));
  }
  c.lineTo(W, docY - y + edgeWave(W, docY));
}

/* Geschlossene Bahnfläche mit verzahnter Ober- und Unterkante (Wäsche-Fill
   und Kontur-Clip nutzen denselben Pfad). */
function laneArea(c: CanvasRenderingContext2D, W: number, lane: { top: number; bottom: number }, y: number): void {
  edgePath(c, W, lane.top, y);
  for (let x = W; x > 0; x -= EDGE_STEP) {
    c.lineTo(x, lane.bottom - y + edgeWave(x, lane.bottom));
  }
  c.lineTo(0, lane.bottom - y + edgeWave(0, lane.bottom));
  c.closePath();
}

interface TileEntry {
  canvas: HTMLCanvasElement;
  serial: number;
  used: number;
  bytes: number;
  cssH: number; /* Kachel-Höhe in CSS-px (Backing ist dpr-fach) */
}

/** Breite der mit `fillTracked` gezeichneten Zeile in CSS-Pixeln.
 *  Die DOM-Seite benutzt dieselbe Messung, damit ihre Kollisionsbox nicht
 *  auf einer geratenen festen Breite wie 122 px beruht. */
export function measureTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  tracking: number,
): number {
  const c2 = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if (typeof c2.letterSpacing === "string") {
    const previous = c2.letterSpacing;
    c2.letterSpacing = `${tracking}px`;
    const width = ctx.measureText(text).width;
    c2.letterSpacing = previous;
    return width;
  }
  let width = 0;
  for (const ch of text) width += ctx.measureText(ch).width + tracking;
  return Math.max(0, width - tracking);
}

export class FoldStage {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private model: StageModel | null = null;
  private theme: StageTheme = { ink: "#25211a", pen: "#4a453b", cu: "#8a4f2e" };
  private themeRgb = { ink: hexRgb("#25211a"), pen: hexRgb("#4a453b"), cu: hexRgb("#8a4f2e") };
  private tileStore = new Map<number, TileEntry>();
  private tileSerial = 0; /* Theme-Serial: Farbwechsel invalidiert Kacheln */
  private tileTick = 0;
  private tileBytes = 0;
  /* Adaptive Auflösung: gemessene Renderzeit (EMA) senkt das laufende DPR
     nur auf Engines, die den Vollbild-Composite nicht schaffen; das Cap
     bleibt die Obergrenze. */
  private dprCap = 2;
  private dprRun = 2;
  private costEma = 0;
  private framesAtLevel = 0;
  /* Warmup: Kacheln werden im Idle vor-generiert, damit der Scroll-Pfad nie
     auf eine Kalterzeugung wartet (Performance-Budget Abschnitt 6). */
  private warmQueue: number[] = [];
  private warmHandle: number | null = null;
  private lastY = 0;
  private lastRenderT = -1000;
  private dust: Particle[] = [];
  private creases: Crease[] = [];
  private inkStrokes: InkStroke[] = [];
  private inkFadeT0 = -1; /* ≥ 0: Scroll-Fade läuft */
  private inkDirty = false; /* neuer Punkt — ein Paint fällig */
  private monoFontCache = "";
  /* Theme-Crossfade: Snapshot des letzten Frames im alten Theme liegt über
     dem neu gefärbten Frame und löst sich in ~260 ms auf. Kostet einen
     drawImage pro Fade-Frame, sonst nichts. */
  private fade: { img: HTMLCanvasElement; t0: number } | null = null;
  lastRenderMs = 0;

  get themeFadeAlive() {
    return this.fade !== null;
  }

  /* Monospace-Stack aus dem Design-Token (Canvas font akzeptiert var() nicht).
     Erst beim ersten Gebrauch gelesen — Next/font lädt die Familie ohnehin
     erst nach dem Hydration-Frame. */
  private monoFont(): string {
    if (!this.monoFontCache) {
      let stack = "";
      try {
        stack = getComputedStyle(document.documentElement).getPropertyValue("--font-plex-mono").trim();
      } catch {
        /* kein document — Fallback unten */
      }
      this.monoFontCache = `500 11px ${stack || "monospace"}`;
    }
    return this.monoFontCache;
  }

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: true });
  }

  setTheme(theme: StageTheme) {
    const next = `${theme.ink}|${theme.pen}|${theme.cu}`;
    if (next === `${this.theme.ink}|${this.theme.pen}|${this.theme.cu}`) return;
    /* Snapshot des alten Frames, solange der Canvas noch den alten Zustand
       trägt. Ohne bisheriges Rendering (erster Aufruf vor dem ersten Frame)
       gibt es nichts zu überblenden. */
    if (this.ctx && this.canvas.width > 0 && this.canvas.height > 0) {
      const snap = document.createElement("canvas");
      snap.width = this.canvas.width;
      snap.height = this.canvas.height;
      const sctx = snap.getContext("2d");
      if (sctx) {
        sctx.drawImage(this.canvas, 0, 0);
        this.fade = { img: snap, t0: performance.now() };
      }
    }
    this.theme = theme;
    this.themeRgb = { ink: hexRgb(theme.ink), pen: hexRgb(theme.pen), cu: hexRgb(theme.cu) };
    this.tileSerial += 1; /* D8: Farbcache invalidieren, Geometrie bleibt */
    this.scheduleWarmup(); /* veraltete Kacheln im Idle neu färben */
  }

  setModel(model: StageModel) {
    this.model = model;
    /* DPR-Cap: 2 normal; in LOW (D9) 1 — der Degraded-Pfad halbiert die
       Bitmap-Kantenlänge, was die Raster-/Upload-Kosten pro Frame viertelt
       (bleistiftweiche Linien sind dort ohnehin die Ästhetik). */
    this.dprCap = Math.min(model.low ? 1 : 2, model.dpr);
    /* WebKit (Safari): die Rasterung des Vollflächen-Canvas läuft auf dem
       Rendering-Thread und ist für das JS-Kostenmaß (costEma → adaptDpr)
       unsichtbar — gemessen in WebKit 26: 30–50 ms Frame-Gaps pro Scroll-
       Frame bei DPR 2, ohne dass costEma anschlägt. 1.5 spart 44 % der
       Pixel; auf weichen Papierverläufen/Konturen ohne sichtbaren Verlust. */
    if (this.dprCap > 1.5 && WEBKIT_ENGINE) this.dprCap = 1.5;
    /* Adaptives DPR startet am Cap; der Frame-Messwert darf es senken
       (adaptDpr), wenn die Engine den Vollbild-Composite nicht schafft —
       flüssiges Scrollen geht vor maximaler Schärfe, und auf schnellen
       Maschinen bleibt alles beim Cap (kein sichtbarer Unterschied). */
    this.dprRun = this.dprCap;
    this.applyBacking();
  }

  /* Backing-Größe + Transform auf dprRun bringen. Nach einem Wechsel muss
     der nächste Render das Blatt komplett neu zeichnen — der Aufrufer
     rendert bei Bedarf eh; hier reicht das Umbauen. */
  private applyBacking() {
    const m = this.model;
    if (!m) return;
    const pw = Math.round(m.width * this.dprRun);
    const ph = Math.round(m.height * this.dprRun);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    if (this.ctx) this.ctx.setTransform(this.dprRun, 0, 0, this.dprRun, 0, 0);
    /* Neue Breite → neues Feld: Kacheln verwerfen. */
    this.tileStore.clear();
    this.tileBytes = 0;
    this.scheduleWarmup();
  }

  /* Idle-Warmup: Kacheln entstehen im Voraus, damit der Scroll-Pfad nie auf
     eine Kalterzeugung wartet (Performance-Budget Abschnitt 6). Timeout-Kette
     mit Zeitbudget pro Slice — läuft auch unter Last zuverlässig; während
     aktivem Scrollen wird pausiert (kein Konkurrenz-Frame-Arbeit). */
  private scheduleWarmup() {
    const m = this.model;
    if (!m) return;
    const total = Math.min(Math.ceil(m.docHeight / TILE), 64);
    const seen = new Set(this.warmQueue);
    for (let i = 0; i < total; i += 1) {
      if (!seen.has(i)) this.warmQueue.push(i);
    }
    if (this.warmHandle === null) this.warmStep();
  }

  private warmStep = () => {
    this.warmHandle = null;
    if (!this.warmQueue.length || !this.model) return;
    /* Aktives Scrollen? Dann sofort zurückstellen — dem Input den Vortritt. */
    if (performance.now() - this.lastRenderT < 150) {
      this.warmHandle = window.setTimeout(this.warmStep, 120);
      return;
    }
    const t0 = performance.now();
    const y = this.lastY;
    this.warmQueue.sort((a, b) => Math.abs(a * TILE + TILE / 2 - y) - Math.abs(b * TILE + TILE / 2 - y));
    while (this.warmQueue.length && performance.now() - t0 < 12) {
      const idx = this.warmQueue.shift();
      if (idx === undefined) break;
      this.tileFor(idx);
    }
    if (this.warmQueue.length) {
      this.warmHandle = window.setTimeout(this.warmStep, 50);
    }
  };

  /* ---------- Kontur-Kacheln (1× gerendert, LRU) ---------- */

  /* Kachel-Budget skaliert mit der Gerätepixel-Dichte: Kacheln entstehen in
     Gerätepixeln (dprRun-fach), das Byte-Budget wächst mit (dprRun)² mit —
     der Arbeitssatz sichtbarer Kacheln bleibt damit gleich groß. */
  private get tileBudget(): number {
    return TILE_CACHE_BYTES * this.dprRun * this.dprRun;
  }

  private tileFor(index: number): TileEntry | null {
    const m = this.model;
    if (!m) return null;
    const cached = this.tileStore.get(index);
    if (cached) {
      if (cached.serial === this.tileSerial) {
        cached.used = this.tileTick;
        return cached;
      }
      this.tileStore.delete(index);
    }
    const w = m.width;
    const y0 = index * TILE;
    const y1 = Math.min(y0 + TILE, m.docHeight);
    const tileH = y1 - y0;
    if (tileH <= 1) return null;
    /* Kacheln in Gerätepixeln (Verfeinerung): bei dprRun > 1 werden die
       Konturen 1:1 in das Haupt-Backing gerastert statt weich hochskaliert;
       Geometrie und Strichstärke bleiben in CSS-px (setTransform). */
    const tileDpr = Math.min(2, this.dprRun);
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(w * tileDpr));
    cv.height = Math.max(1, Math.round(tileH * tileDpr));
    const c = cv.getContext("2d");
    if (!c) return null;
    c.setTransform(tileDpr, 0, 0, tileDpr, 0, 0);
    c.lineWidth = 1;
    c.strokeStyle = rgba(this.themeRgb.pen, 0.34);

    const cols = Math.ceil(w / GRID) + 1;
    /* Globale Zeilenverankerung: die Rasterzeilen liegen auf Vielfachen von
       GRID in DOKUMENT-Koordinaten, nicht kachellokal. Benachbarte Kacheln
       teilen damit die Zelle an der Kachelgrenze und zeichnen dieselbe
       Polyline aus denselben Samples — Konturen laufen nahtlos weiter
       (Seam-Audit: kachellokale Phasen erzeugten Versätze bis ~1px). */
    const gy0 = Math.floor(y0 / GRID);
    const gy1 = Math.ceil(y1 / GRID);
    const rows = gy1 - gy0 + 1;
    const grid = new Float32Array(cols * rows);
    for (let gy = 0; gy < rows; gy += 1) {
      const docY = (gy0 + gy) * GRID;
      for (let gx = 0; gx < cols; gx += 1) {
        grid[gy * cols + gx] = heightAt(gx * GRID, docY, w, m.docHeight);
      }
    }
    const path = new Path2D();
    const lo = 0.26;
    const step = 0.185;
    for (let li = 0; li < LEVELS; li += 1) {
      const level = lo + li * step;
      for (let gy = 0; gy < rows - 1; gy += 1) {
        for (let gx = 0; gx < cols - 1; gx += 1) {
          const tl = grid[gy * cols + gx];
          const tr = grid[gy * cols + gx + 1];
          const br = grid[(gy + 1) * cols + gx + 1];
          const bl = grid[(gy + 1) * cols + gx];
          const min = Math.min(tl, tr, br, bl);
          const max = Math.max(tl, tr, br, bl);
          if (level < min || level > max) continue;
          const caseIdx = (tl > level ? 8 : 0) | (tr > level ? 4 : 0) | (br > level ? 2 : 0) | (bl > level ? 1 : 0);
          let segs = CASE_SEGMENTS[caseIdx];
          if (caseIdx === 5 || caseIdx === 10) {
            /* Sattel: über den Zellmittelwert auflösen (deterministisch). */
            const centerAbove = (tl + tr + br + bl) / 4 > level;
            segs = caseIdx === 5
              ? (centerAbove ? [[0, 1], [2, 3]] : [[0, 3], [1, 2]])
              : (centerAbove ? [[3, 0], [1, 2]] : [[0, 1], [2, 3]]);
          }
          if (!segs.length) continue;
          const x0 = gx * GRID;
          const y0t = (gy0 + gy) * GRID - y0; /* kann negativ sein — Canvas clippt */
          const x1 = x0 + GRID;
          const y1t = y0t + GRID;
          const edgePoint = (e: number): [number, number] => {
            switch (e) {
              case 0: return [x0 + GRID * ((level - tl) / (tr - tl || 1e-6)), y0t];
              case 1: return [x1, y0t + GRID * ((level - tr) / (br - tr || 1e-6))];
              case 2: return [x0 + GRID * ((level - bl) / (br - bl || 1e-6)), y1t];
              default: return [x0, y0t + GRID * ((level - tl) / (bl - tl || 1e-6))];
            }
          };
          for (const [ea, eb] of segs) {
            const pa = edgePoint(ea);
            const pb = edgePoint(eb);
            path.moveTo(pa[0], pa[1]);
            path.lineTo(pb[0], pb[1]);
          }
        }
      }
    }
    c.stroke(path);
    const entry: TileEntry = { canvas: cv, serial: this.tileSerial, used: this.tileTick, bytes: cv.width * cv.height * 4, cssH: tileH };
    this.tileStore.set(index, entry);
    this.tileBytes += entry.bytes;
    /* LRU nach Bytes: älteste Kacheln verwerfen, bis unter Budget. */
    while (this.tileBytes > this.tileBudget && this.tileStore.size > 1) {
      let oldestKey = -1;
      let oldest = Infinity;
      for (const [key, entry] of this.tileStore) {
        if (entry.used < oldest) {
          oldest = entry.used;
          oldestKey = key;
        }
      }
      if (oldestKey < 0) break;
      const victim = this.tileStore.get(oldestKey);
      if (!victim) break;
      this.tileBytes -= victim.bytes;
      this.tileStore.delete(oldestKey);
    }
    return entry;
  }

  /* ---------- Mikro-Dither (Verfeinerung) ---------- */

  /* Breite Verläufe (Bahn-Wäsche, Kantenschatten) banden auf 8-Bit-Displays
     in sichtbare Stufen. Eine deterministische 96-px-Rauschkachel (hash2,
     neutral hell/dunkel, mittlere Alpha ~1,6 %) bricht die Banden — Farb-
     mittelwert neutral; im LOW-Pfad (flache Knicklinie) nie im Einsatz. */
  private ditherPattern: CanvasPattern | null = null;
  private ditherTried = false;

  private ditherRect(x: number, y: number, w: number, h: number) {
    const ctx = this.ctx;
    if (!ctx || w <= 0 || h <= 0) return;
    if (!this.ditherTried) {
      this.ditherTried = true;
      const cv = document.createElement("canvas");
      cv.width = 96;
      cv.height = 96;
      const c = cv.getContext("2d");
      if (c) {
        const img = c.createImageData(96, 96);
        for (let py = 0; py < 96; py += 1) {
          for (let px = 0; px < 96; px += 1) {
            const i = (py * 96 + px) * 4;
            const dark = hash2(px, py) < 0.5;
            img.data[i] = dark ? 24 : 244;
            img.data[i + 1] = dark ? 20 : 241;
            img.data[i + 2] = dark ? 12 : 234;
            img.data[i + 3] = Math.floor(hash2(px + 97, py + 31) * 9); /* 0–8 ≈ 0–3,1 % Alpha */
          }
        }
        c.putImageData(img, 0, 0);
        this.ditherPattern = ctx.createPattern(cv, "repeat");
      }
    }
    if (!this.ditherPattern) return;
    const prev = ctx.fillStyle;
    ctx.fillStyle = this.ditherPattern;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = prev;
  }

  /** Deckel-Schrift mit festem Buchstaben-Abstand. ctx.letterSpacing kennt
      erst Safari 17 — ältere Engines zeichen die Monospace-Schrift einzeln
      mit festem Zusatz-Abstand (gleiche Vorbreite je Zeichen → exakt
      gleiche Optik). align steuert die Zentrierung manuell nach. */
  private fillTracked(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    tracking: number,
    align: "left" | "center",
  ) {
    const c2 = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
    if (typeof c2.letterSpacing === "string") {
      const prevAlign = ctx.textAlign;
      c2.letterSpacing = `${tracking}px`;
      ctx.fillText(text, x, y);
      c2.letterSpacing = "0px";
      ctx.textAlign = prevAlign;
      return;
    }
    const prevAlign = ctx.textAlign;
    ctx.textAlign = "left";
    let cx = x;
    if (align === "center") {
      let total = -tracking;
      for (const ch of text) total += ctx.measureText(ch).width + tracking;
      cx = x - total / 2;
    }
    for (const ch of text) {
      ctx.fillText(ch, cx, y);
      cx += ctx.measureText(ch).width + tracking;
    }
    ctx.textAlign = prevAlign;
  }

  /* ---------- Staub (Schritt 7, D4: Canvas-2D-Pool) ---------- */

  /** Emission NUR beim Knick-Öffnen — der Besitzer ruft dies genau dann, wenn
      f_k 0.5 aufwärts kreuzt (Spec Abschnitt 4). K1: der Staub sitzt AUF der
      Kante — entlang der Falzlinie verteilt statt an einem Punkt, leichter
      Aufwärts-Drift (die Falze schlägt auf und atmet Papierstaub aus),
      ~700 ms Leben. Pool-Deckel 120. */
  emitDust(edgeY: number, count = 28) {
    const m = this.model;
    if (!m || m.low) return;
    for (let i = 0; i < count && this.dust.length < DUST_MAX; i += 1) {
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * 1.4; /* Aufwärts-Fächer */
      const sp = 8 + Math.random() * 30; /* Drift, kein Sprung */
      this.dust.push({
        x: m.width * (0.12 + Math.random() * 0.76), /* entlang der Kante */
        y: edgeY + (Math.random() - 0.5) * 12,
        vx: Math.cos(ang) * sp * (0.3 + Math.random() * 0.7),
        vy: Math.sin(ang) * sp,
        age: 0,
        life: 0.7 * (0.8 + Math.random() * 0.35),
        size: 0.6 + Math.random() * 1.2,
      });
    }
  }

  tickDust(dtSec: number): number {
    const d = this.dust;
    for (let i = d.length - 1; i >= 0; i -= 1) {
      const p = d[i];
      p.age += dtSec;
      if (p.age >= p.life) {
        d.splice(i, 1);
        continue;
      }
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      p.vy += 14 * dtSec; /* leichte Schwerkraft: der Drift bleibt aufwärts */
      p.vx *= 1 - 0.9 * dtSec;
    }
    return d.length;
  }

  get dustAlive(): boolean {
    return this.dust.length > 0;
  }

  /* ---------- Cursor-Falten (PaperDrops: creases that slowly flatten) ---------- */

  /** Ein Poke pro gerichteter Handbewegung (der Besitzer throttelt auf
      >6px). syDoc ist die dokumentverankerte Höhe DIRECT aus dem Event
      (clientY + scrollY) — nie mit dem Render-y gemischt, damit die Falte
      ohne Abweichung unter dem Cursor entsteht, auch beim Scrollen während
      der Bewegung. Ignoriert im reduced- und LOW-Modus. Pool als Ring-
      puffer: die älteste Falte weicht. */
  poke(sx: number, syDoc: number, ang: number, strength: number) {
    if (!this.model || this.model.low) return;
    if (this.creases.length >= CREASE_MAX) this.creases.shift();
    this.creases.push({
      x: sx,
      docY: syDoc,
      ang,
      r: 22 + Math.random() * 14,
      born: performance.now(),
      s: strength,
    });
  }

  get creasesAlive(): boolean {
    return this.creases.length > 0;
  }

  /* ---------- Freihand-Tinte (Einladung + Zeichnen beim Besitzer) ---------- */

  get inkAlive(): boolean {
    return this.inkFadeT0 >= 0;
  }

  /** Ein Paint fällig (neuer Punkt oder Fade-Ende braucht einen Schluss-
      Strich). Der Frame-Loop fragt das pro Tick ab und stoppt danach. */
  get inkNeedsFrame(): boolean {
    return this.inkDirty;
  }

  get inkCount(): number {
    return this.inkStrokes.length;
  }

  /** Strich beginnen, exakt an der Cursorposition (dokumentverankert).
      Während des Scroll-Fades wird nicht gezeichnet — die neue Tinte
      würde mit dem alten Alpha weggeblendet. Auch im LOW-Modus: ein
      Strich ist billig (zwei Pässe, wenige Punkte), anders als Falten
      und Staub. */
  beginInk(x: number, docY: number) {
    if (!this.model || this.inkAlive) return;
    if (this.inkStrokes.length >= INK_STROKE_MAX) this.inkStrokes.shift();
    this.inkStrokes.push({ pts: [{ x, docY }], done: false });
    this.inkDirty = true;
  }

  /** Punkt anhängen, 1:1 ohne Glättung — jede Position landet so im Strich,
      wie die Hand sie geliefert hat (nur ganzzahlfreie Rundung auf Bitmap-
      Ränder macht der Renderer). Strichpunkte-Deckel wie oben. */
  extendInk(x: number, docY: number) {
    const st = this.inkStrokes[this.inkStrokes.length - 1];
    if (!st || st.done) return;
    if (st.pts.length >= INK_POINT_MAX) {
      st.done = true;
      return;
    }
    st.pts.push({ x, docY });
    this.inkDirty = true;
  }

  endInk() {
    const st = this.inkStrokes[this.inkStrokes.length - 1];
    if (st) st.done = true;
  }

  /** Scrollen meldet sich: die Zeichnung blendet weich aus (INK_FADE_MS)
      und räumt sich danach selbst weg. Mehrfaches Melden bleibt harmlos. */
  fadeInk() {
    if (this.inkStrokes.length && this.inkFadeT0 < 0) this.inkFadeT0 = performance.now();
  }

  /** Pen-Modus-Betritt (Touch): einen laufenden Scroll-Fade sofort
      abschließen statt 850 ms warten — beginInk verweigert sonst still,
      und genau in dem Fenster tippt ein Nutzer „zeichnen" nach dem
      Anscrollen. Räumt die Ebene synchron (der Fade sah man ohnehin
      nur als Rest-Alpha). */
  resetInk() {
    if (this.inkStrokes.length || this.inkFadeT0 >= 0) {
      this.inkStrokes.length = 0;
      this.inkFadeT0 = -1;
      this.inkDirty = true;
    }
  }

  /* Adaptive Auflösung (EMA über die Renderzeit, mit Hysterese): Drop bei
     anhaltend > 9 ms (ein 60-Hz-Frame hat 16,7 — der Canvas darf keine
     halbe Frame fressen), Rückkehr erst unter 3,5 ms über 300 Frames, damit
     es nicht flattert. Stufen in 0,5er-Schritten bis auf 1. */
  private adaptDpr(cost: number) {
    this.costEma = this.costEma * 0.9 + cost * 0.1;
    this.framesAtLevel += 1;
    if (this.framesAtLevel < (this.dprRun < this.dprCap ? 300 : 60)) return;
    if (this.dprRun > 1 && this.costEma > 9) {
      this.dprRun = Math.max(1, this.dprRun - 0.5);
      this.framesAtLevel = 0;
      this.applyBacking();
    } else if (this.dprRun < this.dprCap && this.costEma < 3.5) {
      this.dprRun = Math.min(this.dprCap, this.dprRun + 0.5);
      this.framesAtLevel = 0;
      this.applyBacking();
    }
  }
  /* ---------- Frame ---------- */

  /** Ein Frame; liefert die reine Renderzeit (ms) für die Trace-Messung. */
  render(state: StageState): number {
    const t0 = performance.now();
    const ctx = this.ctx;
    const m = this.model;
    if (!ctx || !m) return 0;
    const { y, f, reduced, settle } = state;
    this.lastY = y;
    const W = m.width;
    const H = m.height;
    ctx.clearRect(0, 0, W, H);
    this.tileTick += 1;
    const ink = this.themeRgb.ink;
    const foldShadow = reduced ? 0 : 1; /* D10: entfaltet — keine Schattierungsdynamik */

    /* Bahnen: Konturen (Kacheln) + geschlossene Bahn-Wäsche.
       Bahn k (1..6) gehört zu Knick k: alpha = f_k. Deckel (Bahn 0) bleibt
       blanko (Kartendeckel). */
    const firstTile = Math.max(0, Math.floor(y / TILE));
    const lastTile = Math.min(Math.floor((y + H) / TILE), Math.floor((m.docHeight - 1) / TILE));
    for (let k = 1; k < m.lanes.length && k <= 6; k += 1) {
      const lane = m.lanes[k];
      const top = lane.top - y;
      const bottom = lane.bottom - y;
      if (bottom < 0 || top > H) continue;
      const open = reduced ? 1 : f[k - 1];
      if (bottom <= top) continue; /* degenerierte Bahn */
      /* Geschlossene Bahn: leichte Wäsche (Papier liegt gefaltet, dunkler).
         Der Fill endet verzahnt an den Falzkanten. */
      if (open < 0.999 && !reduced) {
        /* Wäsche folgt der Lichtregie: oben links liegt das Blatt heller,
           unten rechts sammelt sich der Faltschatten. Mittelwert konstant
           ((0.72 + 1.28) / 2 = 1), die Bahn-Töne verschieben sich nur. */
        const wash = 0.05 * (1 - open);
        const washGrad = ctx.createLinearGradient(0, top, W * LIGHT.dx * 2, bottom);
        washGrad.addColorStop(0, rgba(ink, wash * 0.72));
        washGrad.addColorStop(1, rgba(ink, wash * 1.28));
        ctx.fillStyle = washGrad;
        ctx.beginPath();
        laneArea(ctx, W, lane, y);
        ctx.fill();
        /* Dither im selben Bahn-Clip — der Pfad steht nach fill() noch. */
        ctx.save();
        ctx.clip();
        this.ditherRect(0, top, W, bottom - top);
        ctx.restore();
      }
      /* Konturen nur auf offener Bahn, verzahnt geclippt. */
      if (open > 0.001) {
        ctx.save();
        ctx.beginPath();
        laneArea(ctx, W, lane, y);
        ctx.clip();
        ctx.globalAlpha = 0.9 * open;
        for (let t = firstTile; t <= lastTile; t += 1) {
          const tile = this.tileFor(t);
          if (tile) ctx.drawImage(tile.canvas, 0, t * TILE - y, W, tile.cssH);
        }
        ctx.globalAlpha = 1;
        ctx.restore();
      }
    }

    /* Cursor-Falten: die Hand drückt aufs Papier, die Falte verflacht über
       CREASE_TAU und ist nach CREASE_LIFE ganz weg (Zeit nur hier — dasselbe
       Recht wie Staub und Nachfedern, D4). */
    if (this.creases.length) {
      while (this.creases.length && t0 - this.creases[0].born > CREASE_LIFE) this.creases.shift();
      if (!reduced && !m.low) {
        for (const c of this.creases) {
          const age = t0 - c.born;
          const sy = c.docY - y;
          if (sy < -60 || sy > H + 60) continue;
          const a = c.s * Math.exp(-age / CREASE_TAU);
          const ux = Math.cos(c.ang);
          const uy = Math.sin(c.ang);
          /* Eins-zu-eins-Anker: der Bogen umläuft den Punkt eine Radiuslänge
             VOR der Hand, sein Scheitel liegt dadurch exakt AUF der Cursor-
             position — die Faltenlinie berührt die Maus, statt im Umkreis um
             sie zu schweben. Flache Farben statt Gradient: ein Gradient hat
             seinen transparenten Punkt genau am Scheitel und lässt die Falte
             dort unsichtbar werden (Messbefund). Licht-Grat an der
             Druckstelle, Mikro-Schatten als Echo dahinter. */
          const cx = c.x + ux * c.r;
          const cy = sy + uy * c.r;
          const base = c.ang + Math.PI; /* vom Bogenzentrum zurück zum Cursor */
          ctx.strokeStyle = `rgba(255,255,255,${(0.055 * a).toFixed(3)})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(cx, cy, c.r, base - 0.7, base + 0.7);
          ctx.stroke();
          ctx.strokeStyle = rgba(ink, 0.04 * a);
          ctx.beginPath();
          ctx.arc(cx, cy, c.r + 7, base - 0.5, base + 0.5);
          ctx.stroke();
        }
      }
    }

    /* Freihand-Tinte: zwei flache Pässe (weiche Basis, dunkler Kern) geben
       den Bleistift-Look; dokumentverankert, alle Punkte 1:1. Der Fade
       blendet die ganze Zeichnung mit einer gemeinsamen Uhr aus (Scroll),
       danach räumt sich die Ebene selbst weg. */
    if (!reduced && (this.inkStrokes.length || this.inkDirty)) {
      this.inkDirty = false; /* dieser Frame trägt den Zustand; nur Änderung weckt neu */
      const fadeP = this.inkFadeT0 < 0 ? 0 : Math.min(1, (t0 - this.inkFadeT0) / INK_FADE_MS);
      if (fadeP >= 1) {
        this.inkStrokes.length = 0;
        this.inkFadeT0 = -1;
      } else {
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        const syI = y;
        const alpha = 1 - fadeP;
        for (const st of this.inkStrokes) {
          if (st.pts.length === 1) {
            const p0 = st.pts[0];
            /* Halt-ohne-Zug hinterlässt einen Punkt — der muss lesbar sein
               (Vollton statt geisterhaftes Stäubchen). */
            ctx.fillStyle = rgba(ink, INK_ALPHA * alpha);
            ctx.beginPath();
            ctx.arc(p0.x, p0.docY - syI, 1.5, 0, Math.PI * 2);
            ctx.fill();
            continue;
          }
          ctx.beginPath();
          ctx.moveTo(st.pts[0].x, st.pts[0].docY - syI);
          for (let i = 1; i < st.pts.length; i += 1) ctx.lineTo(st.pts[i].x, st.pts[i].docY - syI);
          ctx.strokeStyle = rgba(ink, INK_ALPHA * alpha);
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.strokeStyle = rgba(ink, INK_ALPHA * 0.8 * alpha);
          ctx.lineWidth = 0.7;
          ctx.stroke();
        }
      }
    }

    /* Deckel (Bahn 0): Doppelrule + Filing-Zeile, dokumentverankert. Die
       Rule ist typografisch und bleibt bewusst gerade — Torn Edges gelten
       nur für die echten Falzkanten. Bei Kollision mit Content (filingClear
       = false) weicht die ganze Gruppe: eine Rule mitten im Satz ist Lärm,
       die Deckelkante bleibt über die Falzlinie gezeichnet. */
    const deckel = m.lanes[0];
    if (deckel && m.filingClear) {
      const dTop = deckel.top - y;
      const dBottom = deckel.bottom - y;
      if (dBottom > 0 && dTop < H) {
        const ruleY1 = dBottom - 40;
        const ruleY2 = dBottom - 34;
        ctx.strokeStyle = rgba(ink, 0.34);
        ctx.lineWidth = 1;
        if (ruleY1 > -4 && ruleY1 < H + 4) {
          ctx.beginPath();
          ctx.moveTo(18, ruleY1);
          ctx.lineTo(W - 18, ruleY1);
          ctx.stroke();
        }
        if (ruleY2 > -4 && ruleY2 < H + 4) {
          ctx.beginPath();
          ctx.moveTo(18, ruleY2);
          ctx.lineTo(W - 18, ruleY2);
          ctx.stroke();
        }
        const textY = dBottom - FILING_LABEL_BASELINE_OFFSET;
        if (textY > 8 && textY < H) {
          ctx.fillStyle = rgba(ink, 0.46);
          ctx.font = this.monoFont();
          this.fillTracked(ctx, FILING_LABEL, FILING_LABEL_X, textY, FILING_LABEL_TRACKING, "left");
        }
      }
    }

    /* Falt-Schattierung an den Knicken (Schritt 3, A1). */
    if (!reduced) {
      for (let k = 0; k < 6; k += 1) {
        const crease = m.creases[k];
        const c = crease.at - y;
        if (c < -140 || c > H + 140) continue;
        const open = f[k];
        if (m.low) {
          /* D9: flache Karte — verzahnte Knicklinie, kein Gradient. */
          ctx.strokeStyle = rgba(ink, 0.16);
          ctx.lineWidth = 1;
          ctx.beginPath();
          edgePath(ctx, W, crease.at, y);
          ctx.stroke();
          /* K1, LOW-Pfad: der Sweep bleibt als Erzählzeichen erhalten, aber
             nur an Falz 1 und 6 (k = 0/5) und mit einem einzigen Gradient-
             Fill plus Pfad-Re-Stroke — Staub und Nachfedern bleiben aus. */
          if ((k === 0 || k === 5) && open > 0.001 && open < CREASE_SWEEP.span) {
            const sRaw = open / CREASE_SWEEP.span;
            const s = sRaw * sRaw * (3 - 2 * sRaw);
            const halfW = Math.max(150, W * 0.2);
            const cx = s * (W + halfW * 2) - halfW;
            const sweep = ctx.createLinearGradient(cx - halfW, 0, cx + halfW, 0);
            sweep.addColorStop(0, "rgba(255,255,255,0)");
            sweep.addColorStop(0.5, `rgba(255,255,255,${(CREASE_SWEEP.alpha * (1 - 0.35 * sRaw)).toFixed(3)})`);
            sweep.addColorStop(1, "rgba(255,255,255,0)");
            ctx.fillStyle = sweep;
            ctx.fillRect(0, c - 20, W, 40);
            const glow = CREASE_SWEEP.glow * 0.8 * (1 - Math.abs(sRaw - 0.5) * 2);
            if (glow > 0.004) {
              ctx.strokeStyle = `rgba(255,255,255,${glow.toFixed(3)})`;
              ctx.stroke();
            }
          }
          continue;
        }
        /* Kantenschatten unterhalb der Kante; Stauchung ≤ 6 % (0.94→1).
           Kante 0 liegt im Deckel — dort trug sie im Light-Theme ein
           Kontrastband mitten durch die zweizeilige Headline; auf ~40 %
           gedämpft bleibt der Falz über seine Knicklinie lesbar, ohne den
           Satz zu zerschneiden. F-C: Stärke und Bandbreite über die
           Konstanten oben zurückgenommen. */
        const reach = CREASE_SHADOW.reach * (0.94 + 0.06 * open);
        const strength = CREASE_SHADOW.strength * (1 - open) * foldShadow * (k === 0 ? 0.4 : 1);
        if (strength > 0.002) {
          const below = ctx.createLinearGradient(0, c, 0, c + reach);
          below.addColorStop(0, rgba(ink, strength));
          below.addColorStop(1, rgba(ink, 0));
          ctx.fillStyle = below;
          ctx.fillRect(0, c, W, reach);
          const above = ctx.createLinearGradient(0, c - CREASE_SHADOW.above, 0, c);
          above.addColorStop(0, rgba(ink, 0));
          above.addColorStop(1, rgba(ink, strength * 0.5));
          ctx.fillStyle = above;
          ctx.fillRect(0, c - CREASE_SHADOW.above, W, CREASE_SHADOW.above);
          /* Horizontaler Bias derselben Quelle: links kein Zusatzschatten,
             am rechten Rand +18% — die Bande liest sich als von links oben
             beleuchtet, nicht als symmetrische Ambient-Kante. */
          const bias = ctx.createLinearGradient(0, 0, W, 0);
          bias.addColorStop(0, rgba(ink, 0));
          bias.addColorStop(1, rgba(ink, strength * 0.18));
          ctx.fillStyle = bias;
          ctx.fillRect(0, c, W, reach);
          ctx.fillRect(0, c - CREASE_SHADOW.above, W, CREASE_SHADOW.above);
          this.ditherRect(0, c, W, reach);
          this.ditherRect(0, c - CREASE_SHADOW.above, W, CREASE_SHADOW.above);
        }
        /* Nachfedern: die Klappe hebt über die flache Lage, der Kantenschatten
           wandert über den Knick und löst sich auf, die Knicklinie verliert
           kurz an Tinte (eine glatte Lage hat keinen sichtbaren Knick). */
        const so = settle ? settle[k] : 0;
        if (so > 0.002) {
          const hover = ctx.createLinearGradient(0, c - 46, 0, c);
          hover.addColorStop(0, rgba(ink, 0));
          hover.addColorStop(1, rgba(ink, 0.08 * so));
          ctx.fillStyle = hover;
          ctx.fillRect(0, c - 46, W, 46);
          /* Derselbe Horizontal-Bias wie am Kantenschatten. */
          const hoverBias = ctx.createLinearGradient(0, 0, W, 0);
          hoverBias.addColorStop(0, rgba(ink, 0));
          hoverBias.addColorStop(1, rgba(ink, 0.08 * so * 0.18));
          ctx.fillStyle = hoverBias;
          ctx.fillRect(0, c - 46, W, 46);
          this.ditherRect(0, c - 46, W, 46);
        }
        /* K1 „Der Falz schlägt": der Lichtstreifen. Beim Öffnen (f im
           Fenster) wandert eine weiche Glanzband einmal quer über die
           Kante — Position und Stärke sind reine Funktion von open,
           damit ist der Sweep reversibel und seek-safe; glattes
           Smoothstep statt Extra-Easing. Zwei Gradient-Fills nur im
           Fenster, sonst exakt 0 Kosten. */
        const inSweep = open > 0.001 && open < CREASE_SWEEP.span;
        if (inSweep) {
          const sRaw = open / CREASE_SWEEP.span;
          const s = sRaw * sRaw * (3 - 2 * sRaw);
          const halfW = Math.max(150, W * 0.2);
          const cx = s * (W + halfW * 2) - halfW;
          const peak = CREASE_SWEEP.alpha * (1 - 0.35 * sRaw);
          const sweep = ctx.createLinearGradient(cx - halfW, 0, cx + halfW, 0);
          sweep.addColorStop(0, "rgba(255,255,255,0)");
          sweep.addColorStop(0.5, `rgba(255,255,255,${peak.toFixed(3)})`);
          sweep.addColorStop(1, "rgba(255,255,255,0)");
          ctx.fillStyle = sweep;
          ctx.fillRect(0, c - 26, W, 52);
        }
        ctx.strokeStyle = rgba(ink, Math.max(0.02, 0.1 + 0.2 * (1 - open) - 0.14 * so));
        ctx.lineWidth = 1;
        ctx.beginPath();
        edgePath(ctx, W, crease.at, y);
        ctx.stroke();
        /* K1: Kantenglanz — derselbe Pfad, zweiter Stroke; die Falzlinie
           fängt beim Durchzug des Lichts kurz selbst Licht (Peak in der
           Fenstermitte, symmetrisch abklingend). */
        if (inSweep) {
          const sRaw = open / CREASE_SWEEP.span;
          const glow = CREASE_SWEEP.glow * (1 - Math.abs(sRaw - 0.5) * 2);
          if (glow > 0.004) {
            ctx.strokeStyle = `rgba(255,255,255,${glow.toFixed(3)})`;
            ctx.stroke();
          }
        }
      }
    }

    /* Deckel (Bahn 0): Blindprägung. Passermarken oben am Blatt, der Wortmark
       vertikal am rechten Blattrand, alles unter 6 Prozent Tinte. Belohnt
       aufmerksames Hinschauen; die untere Deckelkante bleibt dem bestehenden
       FILED-2026-Block allein. Statisch, auch im reduced- und LOW-Modus. */
    {
      const deck = m.lanes[0];
      const dBot = deck.bottom - y;
      if (dBot > -20 && deck.bottom > 40) {
        /* Blindprägung im Licht: jede Marke trägt ihren winzigen Kontakt-
           Schatten nach unten rechts (shadowOffset ignoriert Transformationen,
           der Wordmark rotiert also NICHT mit seiner Schattenrichtung).
           Schatten-Alpha bleibt unter dem 6%-Budget der Prägung selbst. */
        ctx.shadowColor = "rgba(30,22,12,0.06)";
        ctx.shadowOffsetX = 0.8;
        ctx.shadowOffsetY = 0.8;
        ctx.shadowBlur = 0.7;
        const reg = (dx: number, dy: number) => {
          const sy = dy - y;
          if (sy < -20 || sy > H + 20) return;
          ctx.strokeStyle = rgba(ink, 0.06);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(dx - 7, sy);
          ctx.lineTo(dx + 7, sy);
          ctx.moveTo(dx, sy - 7);
          ctx.lineTo(dx, sy + 7);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(dx, sy, 3.5, 0, Math.PI * 2);
          ctx.stroke();
        };
        reg(28, 88);
        reg(W - 28, 88);
        const midY = (deck.top + deck.bottom) / 2 - y;
        if (midY > 40 && midY < H + 40) {
          ctx.save();
          ctx.translate(W - 28, midY);
          ctx.rotate(-Math.PI / 2);
          ctx.strokeStyle = rgba(ink, 0.055);
          ctx.fillStyle = rgba(ink, 0.055);
          ctx.lineWidth = 1;
          this.fillTracked(ctx, "EPHEMØRA", 0, 3.5, 4, "center");
          ctx.restore();
        }
        ctx.shadowColor = "transparent";
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
        ctx.shadowBlur = 0;
      }
    }

    /* Staub oben drauf (Screen-Space). */
    if (!reduced && !m.low && this.dust.length) {
      ctx.fillStyle = rgba(ink, 0.42);
      for (const d of this.dust) {
        const a = 0.42 * (1 - d.age / d.life);
        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    /* Theme-Crossfade: der alte Frame liegt über dem neuen und löst sich
       auf. Reduced Motion überspringt den Übergang (D10, hart schalten). */
    if (this.fade) {
      const a = reduced ? 0 : 1 - (performance.now() - this.fade.t0) / 260;
      if (a <= 0) {
        this.fade = null;
      } else {
        ctx.globalAlpha = a;
        ctx.drawImage(this.fade.img, 0, 0, W, H);
        ctx.globalAlpha = 1;
      }
    }

    this.lastRenderMs = performance.now() - t0;
    this.lastRenderT = t0;
    /* Adaptive Auflösung NACH dem Frame: ein DPR-Wechsel leert das Backing
       (canvas.width-Assign) — passiert er hier, zeichnet der nächste
       Scroll-Frame das Blatt sofort komplett neu, statt mitten im Frame. */
    this.adaptDpr(this.lastRenderMs);
    return this.lastRenderMs;
  }

  dispose() {
    if (this.warmHandle !== null) clearTimeout(this.warmHandle);
    this.warmHandle = null;
    this.warmQueue.length = 0;
    this.tileStore.clear();
    this.tileBytes = 0;
    this.dust.length = 0;
    this.creases.length = 0;
    this.ctx = null;
  }
}

/* ---------- Mini-Konturgausschnitt (Teil II, Schritt 13) ---------- */

export interface ContourExcerptOptions {
  /** Ausschnitt-Mitte im virtuellen Kartenfeld (1200×900, A3-Feld). */
  cx: number;
  cy: number;
  /** Feld-Einheiten pro Bildschirm-Pixel (Zoom). */
  zoom?: number;
  /** Strichfarbe (Bleistift-Pen-Token). */
  stroke: string;
  /** Strichalpha wie die Karten-Kacheln (0.34). */
  alpha?: number;
}

/** Ein flacher Kartenausschnitt in DEMSELben Höhenfeld wie die Startseiten-
    Karte (A3: fester Seed, keine Kopplung an Playground-Terrain). Rein
    deterministisch, einmalig gezeichnet — kein Frame-Loop. */
export function drawContourExcerpt(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  opts: ContourExcerptOptions,
): void {
  const FIELD_W = 1200;
  const FIELD_H = 900;
  const zoom = opts.zoom ?? 0.62;
  const alpha = opts.alpha ?? 0.34;
  ctx.save();
  ctx.clearRect(0, 0, width, height);
  ctx.lineWidth = 1;
  ctx.strokeStyle = opts.stroke;
  ctx.globalAlpha = alpha;

  const grid = 12;
  const cols = Math.ceil(width / grid) + 1;
  const rows = Math.ceil(height / grid) + 1;
  const field = new Float32Array(cols * rows);
  const ox = opts.cx - (width * zoom) / 2;
  const oy = opts.cy - (height * zoom) / 2;
  for (let gy = 0; gy < rows; gy += 1) {
    for (let gx = 0; gx < cols; gx += 1) {
      field[gy * cols + gx] = heightAt(ox + gx * grid * zoom, oy + gy * grid * zoom, FIELD_W, FIELD_H);
    }
  }
  const path = new Path2D();
  const lo = 0.26;
  const step = 0.185;
  for (let li = 0; li < LEVELS; li += 1) {
    const level = lo + li * step;
    for (let gy = 0; gy < rows - 1; gy += 1) {
      for (let gx = 0; gx < cols - 1; gx += 1) {
        const tl = field[gy * cols + gx];
        const tr = field[gy * cols + gx + 1];
        const br = field[(gy + 1) * cols + gx + 1];
        const bl = field[(gy + 1) * cols + gx];
        const min = Math.min(tl, tr, br, bl);
        const max = Math.max(tl, tr, br, bl);
        if (level < min || level > max) continue;
        const caseIdx = (tl > level ? 8 : 0) | (tr > level ? 4 : 0) | (br > level ? 2 : 0) | (bl > level ? 1 : 0);
        let segs = CASE_SEGMENTS[caseIdx];
        if (caseIdx === 5 || caseIdx === 10) {
          const centerAbove = (tl + tr + br + bl) / 4 > level;
          segs = caseIdx === 5
            ? (centerAbove ? [[0, 1], [2, 3]] : [[0, 3], [1, 2]])
            : (centerAbove ? [[3, 0], [1, 2]] : [[0, 1], [2, 3]]);
        }
        if (!segs.length) continue;
        const x0 = gx * grid;
        const y0 = gy * grid;
        const x1 = x0 + grid;
        const y1 = y0 + grid;
        const edgePoint = (e: number): [number, number] => {
          switch (e) {
            case 0: return [x0 + grid * ((level - tl) / (tr - tl || 1e-6)), y0];
            case 1: return [x1, y0 + grid * ((level - tr) / (br - tr || 1e-6))];
            case 2: return [x0 + grid * ((level - bl) / (br - bl || 1e-6)), y1];
            default: return [x0, y0 + grid * ((level - tl) / (bl - tl || 1e-6))];
          }
        };
        for (const [ea, eb] of segs) {
          const pa = edgePoint(ea);
          const pb = edgePoint(eb);
          path.moveTo(pa[0], pa[1]);
          path.lineTo(pb[0], pb[1]);
        }
      }
    }
  }
  ctx.stroke(path);
  ctx.restore();
}
