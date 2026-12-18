/* The home drawing — a carefully constructed pencil template, not procedural
   scribble. Design decisions encoded here:

   - Dreiviertelansicht: the cryostat is built from stacked plates seen from
     ~17° above; side features (pulse tube, legs, wiring) sit asymmetrically so
     the view reads as rotated, and stroke weight is depth-graded (front edges
     heavy, far edges light).
   - Verdeckung: back rims of lower plates are OMITTED (hidden under the plate
     above), the rear support rod is omitted entirely, and lines that would
     cross a plate are cropped — a draftsman removes hidden lines.
   - Strichdruck: every stroke carries a pressure profile. The renderer inks a
     light full-length pass while "drawing", then sets darker, shorter passes
     over the middle after the stroke completes — like graphite polished by
     a firm hand.
   - Skizzen-Logik: construction strokes (axis, datums) are drawn light and
     faded back at the end of their phase; two deliberate correction strokes
     stay visible.
   - Beschriftungen: temperatures and the figure caption are real handwriting
     drawn as stroke paths from a small hand-authored glyph set — not a font.

   All randomness is seeded, so the drawing is identical on every load. */

export interface StrokeSpec {
  pts: number[][];
  /** Base width in viewBox units. */
  w: number;
  /** Ink opacity for the base pass. */
  o?: number;
  kind?: "main" | "construction" | "correction";
  /** 0-based phase: 0 construction, 1 structure, 2 components, 3 annotation, 4 evidence. Defaults to 0 for standalone figures. */
  phase?: number;
}

export interface BuiltPass {
  d: string;
  w: number;
  o: number;
  /** Reveal window inside the stroke, 0..1. */
  win: [number, number];
  /** True when the pass fades in only after the stroke completes. */
  late?: boolean;
}

export interface BuiltStroke {
  passes: BuiltPass[];
  len: number;
  kind: "main" | "construction" | "correction";
  phase: number;
  /** Phase this stroke belongs to when fading construction work back. */
  fadeAtPhase?: number;
}

const TAU = Math.PI * 2;

/* Deterministic noise */
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Reset the seeded drafting variation before building a distinct scene. */
export function resetDrawingSeed(value = 7) {
  seed = Math.max(1, Math.floor(value)) % 2147483647;
}

const D2R = Math.PI / 180;

/** Ellipse arc, degrees, 90° points DOWN (the near edge on a plate seen from above). */
export function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 26): number[][] {
  const out: number[][] = [];
  for (let i = 0; i <= n; i += 1) {
    const t = ((a0 + ((a1 - a0) * i) / n) * D2R);
    out.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]);
  }
  return out;
}

export function seg(a: number[], b: number[], n = 8): number[][] {
  const out: number[][] = [];
  for (let i = 0; i <= n; i += 1) out.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
  return out;
}

/** A draftsman's line: gentle long waviness, almost no tremor, tiny drift. */
export function steady(pts: number[][], wave = 1.1, jitter = 0.35): number[][] {
  if (pts.length < 2) return pts;
  const out: number[][] = [];
  const phase = rnd() * TAU;
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i];
    const q = pts[Math.min(i + 1, pts.length - 1)];
    const r = pts[Math.max(i - 1, 0)];
    const dx = q[0] - r[0];
    const dy = q[1] - r[1];
    const dl = Math.hypot(dx, dy) || 1;
    const t = i / (pts.length - 1);
    const drift = (rnd() - 0.5) * jitter * 2;
    const w = Math.sin(t * pts.length * 0.9 + phase) * wave + drift;
    out.push([p[0] + (-dy / dl) * w, p[1] + (dx / dl) * w]);
  }
  return out;
}

/** Smooth path string through points (quadratic mid-point smoothing).
 *  Genuine corners stay sharp: where the turn exceeds CORNER_ANGLE the path
 *  runs straight to the corner (L) instead of rounding it. Without this, a
 *  five-point rectangle — as drawn for the skyline buildings — collapses into
 *  a capsule, because the quadratic control points pull the curve across the
 *  whole edge. Dense draftsman curves (arcs, segmented streets) turn only a
 *  few degrees per point and keep the smoothing. */
const CORNER_ANGLE = 0.6; // radians (~34°); real corners are ~90°, draftsman waviness stays below
function toD(pts: number[][]): string {
  if (pts.length < 2) return "";
  let d = `M${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`;
  for (let i = 1; i < pts.length - 1; i += 1) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    const ax = curr[0] - prev[0];
    const ay = curr[1] - prev[1];
    const bx = next[0] - curr[0];
    const by = next[1] - curr[1];
    const la = Math.hypot(ax, ay);
    const lb = Math.hypot(bx, by);
    const cos = la < 1e-6 || lb < 1e-6 ? 1 : (ax * bx + ay * by) / (la * lb);
    const turn = Math.acos(Math.min(1, Math.max(-1, cos)));
    if (turn > CORNER_ANGLE) {
      d += `L${curr[0].toFixed(2)} ${curr[1].toFixed(2)}`;
      continue;
    }
    const mx = (curr[0] + next[0]) / 2;
    const my = (curr[1] + next[1]) / 2;
    d += `Q${curr[0].toFixed(2)} ${curr[1].toFixed(2)} ${mx.toFixed(2)} ${my.toFixed(2)}`;
  }
  const l = pts[pts.length - 1];
  return `${d}L${l[0].toFixed(2)} ${l[1].toFixed(2)}`;
}

/* ---------------- pressure profile ----------------
   A firm HB stroke: light full pass while drawing; after the stroke lands,
   the middle "sets" darker (two shorter, heavier passes fade in). */
function passes(pts: number[][], w: number, o: number): BuiltPass[] {
  const d = toD(pts);
  return [
    { d, w: w * 0.52, o: o * 0.85, win: [0, 1] },
    { d, w: w * 0.48, o: o * 0.5, win: [0.16, 0.86], late: true },
    { d, w: w * 0.95, o: o * 0.32, win: [0.36, 0.66], late: true },
  ];
}

/* ---------------- handwriting ---------------- */
/* Hand-authored single-stroke glyphs, box 0..7 × 0..11, baseline y=10.
   e/f neu gezeichnet: das alte e las sich als „2" (Querstrich fehlte als Start),
   das alte f hing mit dem Schaft unter die Grundlinie und las sich als „t". */
const G: Record<string, number[][][]> = {
  "0": [[[3, 0], [5, 1], [6, 4], [6, 6], [5, 9], [3, 10], [1, 9], [0, 6], [0, 4], [1, 1], [3, 0]]],
  "1": [[[2, 3], [4, 0], [4, 10]], [[2, 10], [5, 10]]],
  "2": [[[1, 3], [3, 0], [5, 1], [6, 4], [3, 7], [1, 10], [6, 10]]],
  "3": [[[1, 1], [3, 0], [5, 2], [3, 4], [2, 5], [4, 6], [6, 8], [4, 10], [1, 9]]],
  "4": [[[5, 0], [1, 7], [6, 7]], [[4, 2], [4, 10]]],
  "5": [[[5, 0], [2, 0], [2, 4], [4, 5], [6, 6], [5, 9], [2, 10], [1, 8]]],
  "6": [[[5, 1], [3, 0], [1, 2], [1, 8], [3, 10], [5, 9], [6, 6], [5, 4], [3, 4], [1, 6]]],
  "7": [[[1, 0], [6, 0], [3, 10]]],
  "8": [[[4, 0], [2, 0], [1, 2], [3, 5], [5, 7], [4, 10], [2, 10], [1, 8], [3, 5], [5, 3], [4, 0]]],
  "J": [[[1, 0], [4, 0]], [[3, 0], [3, 7], [2, 10], [0, 8]]],
  "X": [[[0, 0], [6, 10]], [[6, 0], [0, 10]]],
  "Z": [[[0, 0], [6, 0], [0, 10], [6, 10]]],
  "9": [[[5, 10], [2, 10], [1, 7], [1, 3], [3, 0], [5, 1], [5, 4], [3, 5], [1, 5]]],
  A: [[[0, 10], [3, 0], [6, 10]], [[1.5, 6], [4.5, 6]]],
  B: [[[1, 0], [1, 10]], [[1, 0], [4, 0], [6, 2], [6, 4], [4, 5], [1, 5]], [[1, 5], [4, 5], [6, 7], [6, 9], [4, 10], [1, 10]]],
  C: [[[6, 2], [4, 0], [2, 1], [1, 4], [1, 6], [2, 9], [4, 10], [6, 8]]],
  D: [[[1, 0], [1, 10]], [[1, 0], [5, 0], [6, 2], [6, 8], [5, 10], [1, 10]]],
  E: [[[6, 0], [1, 0], [1, 10], [6, 10]], [[1, 5], [4, 5]]],
  F: [[[1, 10], [1, 0], [5, 0]], [[1, 5], [4, 5]]],
  G: [[[6, 2], [4, 0], [2, 1], [1, 4], [1, 7], [3, 9], [5, 9], [6, 7], [6, 5], [4, 5]]],
  H: [[[1, 0], [1, 10]], [[5, 0], [5, 10]], [[1, 5], [5, 5]]],
  I: [[[3, 0], [3, 10]], [[1, 0], [5, 0]], [[1, 10], [5, 10]]],
  K: [[[1, 0], [1, 10]], [[6, 1], [1, 6], [6, 10]]],
  L: [[[1, 0], [1, 10], [6, 10]]],
  M: [[[0, 10], [0, 0], [3, 7], [6, 0], [6, 10]]],
  N: [[[1, 10], [1, 0], [5, 10], [5, 0]]],
  O: [[[3, 0], [5, 1], [6, 4], [6, 7], [4, 10], [2, 10], [1, 7], [1, 3], [2, 1], [3, 0]]],
  P: [[[1, 10], [1, 0], [4, 0], [6, 1], [5, 3], [3, 4], [1, 4]]],
  Q: [[[4, 0], [6, 1], [7, 4], [7, 6], [6, 9], [4, 10], [2, 9], [1, 6], [1, 4], [2, 1], [4, 0]], [[5, 7], [7, 11]]],
  R: [[[1, 10], [1, 0], [4, 0], [5, 2], [4, 4], [1, 4]], [[3, 4], [6, 10]]],
  S: [[[6, 2], [4, 0], [2, 1], [2, 4], [4, 5], [6, 6], [5, 9], [3, 10], [1, 8]]],
  T: [[[0, 0], [6, 0]], [[3, 0], [3, 10]]],
  U: [[[0, 0], [0, 6], [1, 9], [3, 10], [5, 9], [6, 6], [6, 0]]],
  V: [[[0, 0], [3, 10], [6, 0]]],
  W: [[[0, 0], [1, 10], [3, 5], [5, 10], [6, 0]]],
  Y: [[[0, 0], [3, 6], [6, 0]], [[3, 6], [3, 10]]],
  a: [[[6, 4], [4, 4], [2, 6], [2, 8], [4, 10], [6, 9], [6, 4], [6, 10]]],
  b: [[[1, 0], [1, 10]], [[1, 3], [3, 1], [5, 2], [5, 5], [3, 6], [1, 6]]],
  c: [[[5, 2], [3, 0], [1, 2], [1, 7], [3, 9], [5, 7]]],
  d: [[[5, 0], [5, 10]], [[5, 3], [3, 1], [1, 3], [1, 7], [3, 9], [5, 7]]],
  e: [[[1, 5], [5, 5], [5.5, 3], [4, 1], [2, 0.5], [0.5, 3], [0.5, 6], [2, 9], [4, 10], [5.5, 8.5]]],
  f: [[[2, 10], [2, 2], [3, 0], [4.5, 0.5], [5, 2.5]], [[0.5, 4], [5.5, 4]]],
  g: [[[6, 4], [5, 3], [3, 3], [2, 5], [3, 7], [5, 7], [6, 6], [6, 4]], [[4, 7], [4, 9], [5, 11], [3, 11], [2, 10]]],
  h: [[[1, 0], [1, 10]], [[1, 6], [2, 3], [4, 3], [5, 5], [5, 10]]],
  i: [[[3, 4], [3, 10]], [[3, 0.8], [3.2, 1.2]]],
  j: [[[3, 0], [3, 9], [2, 10], [0, 9]], [[3, 0], [3.2, 0.8]]],
  k: [[[1, 4], [1, 10]], [[5, 4], [1, 8], [5, 10]]],
  l: [[[3, 0], [3, 10]]],
  m: [[[0, 10], [0, 5], [1, 4], [2, 4], [3, 5], [3, 10], [3, 5], [4, 4], [5, 4], [6, 5], [6, 10]]],
  n: [[[1, 4], [1, 10]], [[1, 5], [2, 3], [4, 3], [5, 5], [5, 10]]],
  o: [[[3, 3], [5, 4], [6, 6], [5, 9], [3, 10], [1, 8], [1, 5], [2, 3], [3, 3]]],
  p: [[[1, 0], [1, 10]], [[1, 5], [2, 3], [4, 3], [5, 5], [5, 7], [3, 8], [1, 7]]],
  q: [[[5, 0], [5, 10]], [[5, 2], [3, 0], [1, 2], [1, 6], [2, 8], [4, 8], [5, 7]]],
  r: [[[1, 4], [1, 10]], [[1, 6], [2, 4], [4, 4]]],
  s: [[[5, 2], [3, 1], [1, 3], [3, 5], [5, 6], [3, 8], [1, 9], [3, 10], [5, 9]]],
  t: [[[2, 0], [2, 8], [3, 10], [5, 9]], [[0, 5], [4, 5]]],
  u: [[[1, 4], [1, 8], [2, 9], [4, 9], [5, 8], [5, 4]]],
  v: [[[1, 4], [3, 10], [5, 4]]],
  w: [[[0, 4], [1, 10], [3, 7], [5, 10], [6, 4]]],
  x: [[[1, 4], [5, 10]], [[5, 4], [1, 10]]],
  y: [[[1, 4], [1, 8], [3, 10], [5, 8], [6, 4], [6, 8], [5, 11], [3, 11]]],
  z: [[[1, 1], [5, 1], [1, 9], [5, 9]]],
  ".": [[[3, 9.6], [3.1, 10]]],
  "·": [[[3, 4.5], [3.2, 4.8]]],
  "—": [[[0, 5], [9, 5]]],
  "/": [[[5, 0], [2, 10]]],
};

const GW: Record<string, number> = {
  "1": 6, "7": 6, "J": 5, "X": 7, "Z": 7, "I": 4, "i": 4, "l": 4, "t": 4, "f": 5, "j": 5, "·": 3, ".": 3, "—": 10, "/": 5, "m": 8, "w": 9,
};

/** Lay out a handwriting string as strokes. x,y = top-left of the text. */
export function handwriting(text: string, x: number, y: number, scale: number, w: number, phase: number): StrokeSpec[] {
  const out: StrokeSpec[] = [];
  let cx = x;
  for (const ch of text) {
    if (ch === " ") {
      cx += 5 * scale;
      continue;
    }
    const glyph = G[ch] ?? G[ch.toUpperCase()];
    if (!glyph) {
      cx += 6 * scale;
      continue;
    }
    for (const st of glyph) {
      out.push({
        pts: st.map(([gx, gy]) => [cx + gx * scale, y + gy * scale]),
        w,
        phase,
      });
    }
    cx += (GW[ch] ?? 7) * scale + 0.6 * scale;
  }
  return out;
}

/* ---------------- the cryostat ---------------- */
const CX = 288;
const RY = 0.3;

export function buildCryostat(): BuiltStroke[] {
  seed = 7;
  const specs: StrokeSpec[] = [];
  const add = (pts: number[][], w: number, phase: number, kind?: StrokeSpec["kind"], o?: number) => {
    let len = 0;
    for (let i = 1; i < pts.length; i += 1) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const wave = kind === "construction" ? 0.55 : Math.min(1.0, Math.max(0.28, len * 0.07));
    const jitter = kind === "construction" ? 0.22 : Math.min(0.38, Math.max(0.1, len * 0.018));
    specs.push({ pts: steady(pts, wave, jitter), w, phase, kind, o });
    return specs.length - 1;
  };

  /* ---- Phase I · Construction (light, fades back when the drawing passes) ---- */
  add([[CX, 26], [CX, 872]], 0.55, 0, "construction", 0.5);
  for (const y of [95, 248, 372, 486, 596, 706]) add([[36, y], [552, y]], 0.45, 0, "construction", 0.42);
  add([[40, 30], [552, 30], [552, 880], [40, 880], [40, 30]], 0.45, 0, "construction", 0.36);
  add(arc(CX, 828, 186, 186 * RY, -10, 190, 30), 0.45, 0, "construction", 0.36);
  // Plate centre marks (+), construction only.
  const plates: { y: number; rx: number; th: number }[] = [
    { y: 95, rx: 148, th: 13 },
    { y: 248, rx: 122, th: 10 },
    { y: 372, rx: 100, th: 10 },
    { y: 486, rx: 82, th: 9 },
    { y: 596, rx: 62, th: 9 },
  ];
  for (const p of plates) {
    add(seg([CX - 9, p.y], [CX + 9, p.y], 2), 0.4, 0, "construction", 0.4);
    add(seg([CX, p.y - 9], [CX, p.y + 9], 2), 0.4, 0, "construction", 0.4);
  }

  /* ---- Phase II · Structure ---- */
  // Flange rings: a thin outer rim slightly wider than the plate, drawn
  // light — the flange a draftsman adds at each plate.
  for (const p of plates) {
    add(arc(CX, p.y, p.rx + 8, (p.rx + 8) * RY, 0, 360, 30), 0.5, 1, "main", 0.38);
  }
  // Top plate: the only one whose far rim stays visible (nothing above it).
  const p0 = plates[0];
  add(arc(CX, p0.y, p0.rx, p0.rx * RY, 0, 360, 40), 1.5, 1, "main", 0.9); // near half reads heavy
  add(arc(CX, p0.y, p0.rx, p0.rx * RY, 186, 354, 22), 0.6, 1, "main", 0.55); // far rim, light
  add(arc(CX, p0.y + p0.th, p0.rx * 0.99, p0.rx * 0.99 * RY, -8, 188, 30), 1.2, 1);
  add(seg([CX - p0.rx, p0.y], [CX - p0.rx * 0.99, p0.y + p0.th], 4), 1.1, 1);
  add(seg([CX + p0.rx, p0.y], [CX + p0.rx * 0.99, p0.y + p0.th], 4), 1.1, 1);

  // Lower plates: near rims only — the far rims are hidden under the plate above.
  for (let i = 1; i < plates.length; i += 1) {
    const p = plates[i];
    const depth = 1 - i * 0.06; // depth grading: lower plates read slightly lighter
    add(arc(CX, p.y, p.rx, p.rx * RY, -10, 190, 28), 1.4 * depth, 1, "main", 0.9);
    add(arc(CX, p.y + p.th, p.rx * 0.99, p.rx * 0.99 * RY, -8, 188, 24), 1.0 * depth, 1, "main", 0.8);
    add(seg([CX - p.rx, p.y], [CX - p.rx * 0.99, p.y + p.th], 3), 0.9 * depth, 1, "main", 0.8);
    add(seg([CX + p.rx, p.y], [CX + p.rx * 0.99, p.y + p.th], 3), 0.9 * depth, 1, "main", 0.8);
  }

  // Schraffur: fine diagonal ticks on each plate's thickness band (front half).
  for (const p of plates) {
    for (const a of [18, 52, 88, 126, 158]) {
      const t = a * D2R;
      const x = CX + p.rx * Math.cos(t) * 0.97;
      const y = p.y + p.rx * RY * Math.sin(t) * 0.97;
      add(seg([x, y + 1.5], [x + 3.5, y + p.th - 1], 2), 0.42, 1, "main", 0.5);
    }
  }

  // Frame: two front legs heavy, two back legs light (depth), feet pads, base ring.
  add(seg([CX - 172, 108], [CX - 168, 822], 12), 1.3, 1, "main", 0.85);
  add(seg([CX + 172, 108], [CX + 168, 822], 12), 1.3, 1, "main", 0.85);
  add(seg([CX - 132, 118], [CX - 130, 700], 8), 0.6, 1, "main", 0.5);
  add(seg([CX + 132, 118], [CX + 130, 700], 8), 0.6, 1, "main", 0.5);
  add(seg([CX - 180, 824], [CX - 156, 824], 2), 1.0, 1, "main", 0.75); // feet pads
  add(seg([CX + 156, 824], [CX + 180, 824], 2), 1.0, 1, "main", 0.75);
  add(arc(CX, 828, 176, 176 * RY, -14, 194, 30), 1.3, 1, "main", 0.85);
  add(seg([CX - 172, 470], [CX - 96, 470], 6), 0.7, 1, "main", 0.6); // braces
  add(seg([CX + 96, 470], [CX + 172, 470], 6), 0.7, 1, "main", 0.6);
  // Base hatching: short ticks along the near base arc.
  for (const a of [20, 52, 84, 116, 148]) {
    const t = a * D2R;
    const x = CX + 176 * Math.cos(t) * 0.97;
    const y = 828 + 176 * RY * Math.sin(t) * 0.97;
    add(seg([x, y + 1.5], [x + 3, y + 8], 2), 0.4, 1, "main", 0.42);
  }

  /* ---- Phase III · Components ---- */
  // Hanging rods (front pair visible; the rear rod is omitted — hidden).
  const rodTops: [number, number][] = [];
  for (let i = 0; i < plates.length - 1; i += 1) {
    const a = plates[i];
    const b = plates[i + 1];
    const rx = (a.rx + b.rx) / 2;
    for (const side of [-1, 1]) {
      const x = CX + side * rx * 0.74;
      rodTops.push([x, a.y + a.th]);
      add(seg([x, a.y + a.th], [x, b.y - 2], 8), 1.0, 2, "main", 0.85);
    }
  }
  // Cold plate → mixing chamber: one centred rod.
  add(seg([CX, plates[4].y + plates[4].th], [CX, 690], 6), 1.0, 2, "main", 0.85);

  // Mixing chamber: small block with a neck collar, two ribs, side hatching.
  add(arc(CX, 692, 34, 34 * RY, -14, 194, 18), 1.2, 2, "main", 0.9);
  add(arc(CX, 684, 40, 40 * RY, -12, 192, 16), 0.6, 2, "main", 0.6); // neck collar
  add(seg([CX - 34, 692], [CX - 34, 748], 4), 1.1, 2, "main", 0.9);
  add(seg([CX + 34, 692], [CX + 34, 748], 4), 1.1, 2, "main", 0.9);
  add(arc(CX, 750, 34, 34 * RY, -10, 190, 18), 1.2, 2, "main", 0.9);
  add(seg([CX - 30, 712], [CX + 30, 712], 5), 0.6, 2, "main", 0.6);
  add(seg([CX - 28, 730], [CX + 28, 730], 5), 0.6, 2, "main", 0.6);
  for (const x of [-24, -12, 0, 12, 24]) {
    add(seg([CX + x - 2, 700], [CX + x + 2, 742], 2), 0.34, 2, "main", 0.38); // side hatching
  }

  // QPU chip under the chamber, drawn in the same axonometry, + ground symbol.
  add([[CX - 22, 774], [CX + 22, 768], [CX + 30, 782], [CX - 14, 788], [CX - 22, 774]], 1.0, 2, "main", 0.9);
  add(seg([CX - 14, 788], [CX - 14, 800], 3), 0.7, 2, "main", 0.7);
  add(seg([CX + 30, 782], [CX + 30, 794], 3), 0.7, 2, "main", 0.7);
  add(seg([CX - 14, 800], [CX + 30, 794], 3), 0.7, 2, "main", 0.7);
  add(seg([CX + 8, 802], [CX + 8, 812], 2), 0.55, 2, "main", 0.6); // ground lead
  add(seg([CX + 1, 812], [CX + 15, 812], 2), 0.5, 2, "main", 0.6);
  add(seg([CX + 3, 816], [CX + 13, 816], 2), 0.45, 2, "main", 0.5);
  add(seg([CX + 5, 820], [CX + 11, 820], 2), 0.4, 2, "main", 0.45);

  // Pulse tube on the right, outside the plate radii (fully visible).
  add(arc(474, 66, 26, 26 * RY, 0, 360, 20), 1.0, 2, "main", 0.8);
  add(seg([448, 66], [448, 250], 10), 1.0, 2, "main", 0.8);
  add(seg([500, 66], [500, 250], 10), 1.0, 2, "main", 0.8);
  add(arc(474, 250, 26, 26 * RY, -10, 190, 18), 1.0, 2, "main", 0.8);
  add(arc(474, 250, 32, 32 * RY, -10, 190, 18), 0.5, 2, "main", 0.5); // flange
  add(arc(474, 120, 26, 26 * RY, -8, 188, 20), 0.45, 2, "main", 0.4); // rib
  add(arc(474, 176, 26, 26 * RY, -8, 188, 20), 0.45, 2, "main", 0.4); // rib
  for (const y of [96, 150, 205]) add(seg([452, y], [458, y + 8], 2), 0.4, 2, "main", 0.45); // side ticks
  add(seg([438, 92], [448, 92], 3), 0.7, 2, "main", 0.7); // neck to the top plate
  add(seg([436, 100], [448, 100], 3), 0.7, 2, "main", 0.7);

  // Screws along the top plate's near rim: circle + slot (front half only).
  for (const a of [24, 62, 100, 138, 164]) {
    const t = a * D2R;
    const x = CX + p0.rx * Math.cos(t) * 0.96;
    const y = p0.y + p0.rx * RY * Math.sin(t) * 0.96 + 4;
    add(arc(x, y, 2.4, 2.4, 0, 360, 10), 0.5, 2, "main", 0.7);
    add(seg([x - 1.6, y], [x + 1.6, y], 2), 0.4, 2, "main", 0.65);
  }

  // Bolt circles on plates 2–4 (near rim, three per plate).
  for (const p of plates.slice(1, 4)) {
    for (const a of [32, 80, 128]) {
      const t = a * D2R;
      const x = CX + p.rx * Math.cos(t) * 0.97;
      const y = p.y + p.rx * RY * Math.sin(t) * 0.97 + 3;
      add(arc(x, y, 2.2, 2.2, 0, 360, 9), 0.45, 2, "main", 0.55);
    }
  }

  // Wiring loom on the left, outside the plates — three relaxed strands with
  // end caps (connectors) at the bottom.
  const loom = (dx: number, drop: number, w: number, o: number) => {
    const pts: number[][] = [];
    for (let i = 0; i <= 22; i += 1) {
      const t = i / 22;
      pts.push([
        118 + dx + Math.sin(t * 5.2 + dx) * (10 - t * 4),
        108 + t * drop + Math.sin(t * 3.1) * 6,
      ]);
    }
    add(pts, w, 2, "main", o);
    const end = pts[pts.length - 1];
    add(arc(end[0], end[1] + 4, 4, 4, 0, 180, 6), 0.7, 2, "main", o * 0.9); // connector cap
  };
  loom(0, 560, 0.8, 0.7);
  loom(7, 566, 0.6, 0.55);
  loom(-7, 552, 0.5, 0.45);

  // Three deliberate correction strokes — a re-inked rod, a re-inked rim, a re-inked hatch tick.
  add(seg([rodTops[2][0], rodTops[2][1] + 4], [rodTops[2][0], plates[2].y - 6], 8), 0.9, 2, "correction", 0.8);
  add(arc(CX, plates[3].y, plates[3].rx, plates[3].rx * RY, 30, 120, 12), 1.1, 2, "correction", 0.7);
  add(seg([CX - 52, 386], [CX - 48, 398], 2), 0.55, 2, "correction", 0.75);

  /* ---- Phase IV · Annotation ---- */
  const temps: [string, number, number][] = [
    ["300 K", 95, 148], ["50 K", 248, 122], ["4 K", 372, 100], ["1 K", 486, 82], ["100 mK", 596, 62],
  ];
  for (const [label, y, rx] of temps) {
    add(seg([88, y + 4], [CX - rx - 10, y + 4], 6), 0.45, 3, "main", 0.5);
    specs.push(...handwriting(label, 42, y - 10, 1.55, 0.75, 3));
  }
  // The 10 mK callout points at the mixing chamber.
  add(seg([88, 710], [CX - 34 - 10, 710], 6), 0.45, 3, "main", 0.5);
  specs.push(...handwriting("10 mK", 42, 700, 1.55, 0.75, 3));
  specs.push(...handwriting("QPU", CX - 26, 812, 1.5, 0.75, 3));
  specs.push(...handwriting("Pulse tube", 440, 268, 1.25, 0.7, 3)); // under the pulse tube
  specs.push(...handwriting("Fig. 1 — Cryostat", 44, 844, 1.6, 0.8, 3));

  /* ---- Phase V · Evidence ---- */
  // Evidence ruler under the base: three nodes on one line with tick marks.
  add(seg([90, 878], [510, 878], 8), 0.6, 4, "main", 0.7);
  for (let x = 118; x <= 482; x += 36) add(seg([x, 874], [x, 882], 2), 0.35, 4, "main", 0.5);
  for (const x of [128, 300, 472]) add(arc(x, 878, 6, 6, 0, 360, 14), 0.9, 4, "main", 0.85);
  add(seg([300, 842], [214, 862], 4), 0.7, 4, "main", 0.7);
  add(seg([214, 862], [128, 872], 4), 0.7, 4, "main", 0.7);
  add(seg([300, 842], [300, 872], 4), 0.7, 4, "main", 0.7);
  add(seg([300, 842], [386, 862], 4), 0.7, 4, "main", 0.7);
  add(seg([386, 862], [472, 872], 4), 0.7, 4, "main", 0.7);
  // A checked node — the receipt.
  add(seg([466, 878], [471, 883], 2), 1.1, 4, "main", 0.95);
  add(seg([471, 883], [480, 870], 2), 1.1, 4, "main", 0.95);

  /* ---- build ---- */
  return buildStrokes(specs, { viewBox: [0, 0, 600, 900], defaultWidth: 1 });
}

/** Convert authored stroke specs into renderable multi-pass strokes. */
export function buildStrokes(
  specs: StrokeSpec[],
  opts?: { viewBox?: [number, number, number, number]; defaultWidth?: number },
): BuiltStroke[] {
  const built: BuiltStroke[] = [];
  for (const s of specs) {
    const o = s.o ?? 0.85;
    const w = s.w || opts?.defaultWidth || 1;
    const p = passes(s.pts, w, o);
    const len = s.pts.reduce((acc, pt, i) => (i ? acc + Math.hypot(pt[0] - s.pts[i - 1][0], pt[1] - s.pts[i - 1][1]) : 0), 0);
    built.push({
      passes: p,
      len: Math.max(len, 1),
      kind: s.kind ?? "main",
      phase: s.phase ?? 0,
      fadeAtPhase: s.kind === "construction" ? 1 : undefined,
    });
  }
  return built;
}
