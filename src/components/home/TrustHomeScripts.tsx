"use client";

/* Home runtime, second generation ("Trust Begins at Execution").
   Differences to the first port, driven by review:

   - The drawing is a CONSTRUCTED TEMPLATE (cryostatDrawing.ts), played back
     stroke by stroke in a fixed order — the pencil follows one line at a time
     instead of hopping between parallel strokes.
   - Pressure: while a stroke is drawn only its light base pass shows; when it
     lands, darker mid-passes fade in (graphite setting under pressure).
   - Construction lines fade back once the drawing moves past their phase.
   - Navigation: active section highlighting + a real mobile menu.
   - Performance: on small/low-memory devices the render drops to single-pass
     strokes and skips the grain mask (CSS side) — see LOW below.

   Everything tears down cleanly on unmount (StrictMode + route changes). */

import { useEffect } from "react";
import styles from "@/app/home-trust.module.css";
import type { BuiltStroke } from "./cryostatDrawing";
import { buildProductFig, buildPhilosophyDiagram, buildPipelineFig } from "./homePieces";
import { PENCIL_MARKUP, PENCIL_ROTATION, PENCIL_SCREEN_SCALE } from "./pencil";
import {
  FILING_LABEL,
  FILING_LABEL_BASELINE_OFFSET,
  FILING_LABEL_TRACKING,
  FILING_LABEL_X,
  FoldStage,
  measureTrackedText,
  type StageTheme,
} from "./foldStage";
import { regionPlans } from "./mapRegions";
import {
  buildFoldModel,
  buildStops,
  foldStates,
  interpLinear,
  printReveal,
  type FoldModel,
  type ScrollStop,
} from "@/lib/foldMap";
import { FOLD_ANCHOR_LIFT, FOLD_ANCHOR_MAX_AGE_MS, FOLD_ANCHOR_OFFSET } from "@/components/WorldTransition";
import { setupTextReveals } from "./textReveals";

interface Mounted {
  g: SVGGElement;
  main: SVGPathElement;
  lates: SVGPathElement[];
  L: number;
  weight: number;
  start: number;
  end: number;
  kind: "main" | "construction" | "correction";
  phase: number;
  done: boolean;
  progress: number;
  ink: number;
  /* PERF round 2: base opacities cached as numbers at mount — applyProgress
     used to re-read dataset + attribute + Number() on every ink change. */
  lateBase: number[];
  mainBase: number;
}

interface MountOpts {
  /** Skip the late (pressure) passes — used on low-power devices. */
  singlePass?: boolean;
  /** Skip construction strokes entirely. */
  skipConstruction?: boolean;
  /** Stroke colour (currentColor by default). */
  color?: string;
  /** Minimum final width in viewBox units for large, scaled-down plates. */
  minStrokeWidth?: number;
}

function mountStrokes(svg: SVGElement, strokes: BuiltStroke[], opts: MountOpts = {}): Mounted[] {
  const NS = "http://www.w3.org/2000/svg";
  const out: Mounted[] = [];
  for (const st of strokes) {
    if (opts.skipConstruction && st.kind === "construction") continue;
    const g = document.createElementNS(NS, "g") as SVGGElement;
    const passes = opts.singlePass ? st.passes.slice(0, 1) : st.passes;
    const minWidthScale = opts.minStrokeWidth && passes[0]?.w
      ? Math.max(1, opts.minStrokeWidth / passes[0].w)
      : 1;
    let main: SVGPathElement | null = null;
    const lates: SVGPathElement[] = [];
    const lateBase: number[] = [];
    passes.forEach((p, i) => {
      const e = document.createElementNS(NS, "path") as SVGPathElement;
      e.setAttribute("d", p.d);
      e.setAttribute("fill", "none");
      e.setAttribute("stroke", opts.color ?? "currentColor");
      e.setAttribute("stroke-width", String(p.w * minWidthScale));
      e.setAttribute("stroke-linecap", "round");
      e.setAttribute("opacity", String(p.o));
      e.dataset.baseOpacity = String(p.o);
      const segLen = Math.max(1, (p.win[1] - p.win[0]) * st.len);
      if (i === 0) {
        e.style.strokeDasharray = `${st.len} ${st.len + 4}`;
        e.style.strokeDashoffset = String(st.len);
        main = e;
      } else {
        e.style.strokeDasharray = `${segLen} ${st.len + segLen}`;
        e.style.strokeDashoffset = String(-p.win[0] * st.len);
        e.style.opacity = "0";
        e.dataset.targetOpacity = String(p.o);
        lates.push(e);
        lateBase.push(p.o);
      }
      g.appendChild(e);
    });
    svg.appendChild(g);
    if (!main) continue;
    out.push({
      g,
      main,
      lates,
      L: st.len,
      /* Large contours breathe (slow), small technical details snappy;
         construction lines are quick passes; corrections feel firmer.
         A fixed lift is added per stroke: the hand rests for a beat at the
         endpoint after each finished line before moving on (like a technical
         illustrator setting down one line and studying it before the next);
         construction stays quick, like light sketching. */
      weight:
        Math.max(st.len, 26) *
          (st.kind === "construction" ? 0.4 : st.kind === "correction" ? 0.85 : 1) +
        (st.kind === "construction" ? 0 : PEN_LIFT),
      start: 0,
      end: 1,
      kind: st.kind,
      phase: st.phase,
      done: false,
      progress: -1,
      ink: -1,
      lateBase,
      mainBase: passes[0]?.o ?? 1,
    });
  }
  return out;
}

interface Segment {
  start: number;
  end: number;
  m: Mounted | null;
  gap: boolean;
}

/* Phase gap: the hand pauses (and lifts) briefly between phases. */
const GAP_WEIGHT = 160;

/* Pen lift: a short dwell added after each non-construction stroke. The
   slightly longer dwell keeps the macro drawing from feeling like a flicker
   of disconnected lines when the reader scrolls at a normal pace. */
const PEN_LIFT = 48;

/* Scroll catch-up is deliberately calmer than the browser's scroll itself.
   The hand needs time to finish a stroke: a fast wheel notch must not complete
   a whole figure in a few frames. This slower catch-up keeps the drawing
   visibly behind the reader's scroll and settles gently instead of jumping. */
const INK_CATCH_UP_MS = 320;

/* Assign per-stroke windows in a shared 0..1 timeline, inserting a pause
   before each phase change. Returns the segments plus the time at which
   the construction phase is complete (used to fade construction lines back). */
function sequence(mounted: Mounted[]): {
  segments: Segment[];
  constructionEnd: number;
  constructionFadeEnd: number;
} {
  const phases = new Set(mounted.map((m) => m.phase));
  const gapCount = Math.max(0, phases.size - 1);
  const total = mounted.reduce((a, m) => a + m.weight, 0) + gapCount * GAP_WEIGHT;
  let acc = 0;
  let prevPhase: number | null = null;
  const segments: Segment[] = [];
  for (const m of mounted) {
    if (prevPhase !== null && m.phase !== prevPhase) {
      segments.push({ start: acc / total, end: (acc + GAP_WEIGHT) / total, m: null, gap: true });
      acc += GAP_WEIGHT;
    }
    segments.push({ start: acc / total, end: (acc + m.weight) / total, m, gap: false });
    m.start = acc / total;
    acc += m.weight;
    m.end = acc / total;
    prevPhase = m.phase;
  }
  const constructionStrokes = mounted.filter((m) => m.kind === "construction");
  const constructionEnd = constructionStrokes.length
    ? Math.max(...constructionStrokes.map((m) => m.end))
    : Infinity;
  const nextPhaseStart = mounted
    .filter((m) => m.phase > 0)
    .reduce((next, m) => Math.min(next, m.start), Infinity);
  /* The phase gap gives construction marks a natural, reversible settling
     window before the structure strokes begin. */
  const constructionFadeEnd = Number.isFinite(nextPhaseStart)
    ? nextPhaseStart
    : constructionEnd + 0.025;
  return { segments, constructionEnd, constructionFadeEnd };
}

function smoothstep(from: number, to: number, value: number): number {
  if (to <= from) return value >= to ? 1 : 0;
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/* Every stroke is derived from the current timeline position. Scrubbing
   backward removes ink and pressure with the same curve that laid them down. */
function applyProgress(
  segments: Segment[],
  p: number,
  constructionEnd: number = Infinity,
  constructionFadeEnd: number = Infinity,
): Mounted | null {
  let active: Mounted | null = null;
  let lastLanded: Mounted | null = null;
  let nextStroke: Mounted | null = null;
  const constructionFade = p > constructionEnd
    ? smoothstep(constructionEnd, constructionFadeEnd, p)
    : 0;
  for (const seg of segments) {
    if (seg.gap) continue;
    const m = seg.m as Mounted;
    const k = Math.max(0, Math.min(1, (p - m.start) / Math.max(1e-6, m.end - m.start)));
    const strokeProgress = Math.round(k * 10000) / 10000;
    if (strokeProgress !== m.progress) {
      m.main.style.strokeDashoffset = String(m.L * (1 - strokeProgress));
      m.progress = strokeProgress;
    }
    if (k > 0 && k < 1) active = m;

    const complete = k >= 1;
    if (complete) lastLanded = m;
    else if (k <= 0 && !nextStroke) nextStroke = m;
    if (complete !== m.done) {
      m.done = complete;
      if (complete) m.g.setAttribute("data-done", "true");
      else m.g.removeAttribute("data-done");
    }

    const pressure = smoothstep(0.78, 1, k);
    const constructionInk = m.kind === "construction"
      ? Math.round((1 - constructionFade * 0.76) * 1000) / 1000
      : 1;
    const ink = Math.round((m.progress >= 0 ? pressure : 0) * constructionInk * 1000) / 1000;
    if (ink !== m.ink) {
      for (let i = 0; i < m.lates.length; i++) {
        m.lates[i].style.opacity = String(m.lateBase[i] * ink);
      }
      if (m.kind === "construction") {
        m.main.style.opacity = String(m.mainBase * constructionInk);
      }
      m.ink = ink;
    }
  }
  /* During a pen lift or phase gap, keep the hand at the last landed point
     (or at the next stroke's start before the first line). This avoids a
     pencil blink between every pair of strokes. */
  return active ?? lastLanded ?? nextStroke;
}

/* Draw-once animation for figures (product cards, diagram, closing piece).
   A gentle ease-in-out over the whole sequence — the hand speeds up through
   the middle of a figure and settles at the end — and a duration that scales
   with how much there is to draw, so small marks stay snappy and big ones
   don't feel rushed. */
function drawOnce(mounted: Mounted[], durationMs?: number, onDone?: () => void) {
  const { segments, constructionEnd, constructionFadeEnd } = sequence(mounted);
  /* A standalone construction sketch must stay visible after it finishes.
     The fade-back is only meaningful when a later structure phase follows. */
  const fadeConstruction = mounted.some((m) => m.kind !== "construction");
  const fadeEnd = fadeConstruction ? constructionFadeEnd : Infinity;
  const dur = durationMs ?? Math.min(2400, 650 + mounted.length * 55);
  const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
  const t0 = performance.now();
  const step = (now: number) => {
    const raw = Math.min(1, (now - t0) / dur);
    applyProgress(segments, ease(raw), constructionEnd, fadeEnd);
    if (raw < 1) requestAnimationFrame(step);
    else {
      applyProgress(segments, 1, constructionEnd, fadeEnd);
      onDone?.();
    }
  };
  requestAnimationFrame(step);
}

export default function TrustHomeScripts() {
  useEffect(() => {
    const NS = "http://www.w3.org/2000/svg";
    const M = Math;
    /* QA override: ?fullpencil forces the full-quality render in narrow
       viewports so the template can be reviewed on a desktop-class budget. */
    const FORCE_FULL = location.search.includes("fullpencil");
    const LOW =
      !FORCE_FULL &&
      (matchMedia("(max-width: 820px)").matches ||
        ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 2);
    const cleanups: (() => void)[] = [];

    /* Apple-WebKit-Erkennung (Safari + alle iOS-Browser sind WebKit-pflichtig;
       Chrome/Firefox herausgefiltert). WEBKIT bleibt als Engine-Guard für
       Pointer-/Render-Entscheidungen relevant; data-webkit bleibt ein
       Engine-Marker für Styles. Der Header selbst nutzt auf allen Engines
       opakes Papier ohne Blur. */
    const WEBKIT =
      /AppleWebKit/.test(navigator.userAgent) &&
      !/Chrom(e|ium)|Edg\//.test(navigator.userAgent);
    if (WEBKIT) document.documentElement.dataset.webkit = "1";
    cleanups.push(() => {
      delete document.documentElement.dataset.webkit;
    });

    /* Motion preference: respect the OS and any preference saved earlier. */
    const motionReduce = () =>
      matchMedia("(prefers-reduced-motion:reduce)").matches ||
      document.documentElement.dataset.motion === "reduce";
    /* Load the saved preference before mounting any scroll or figure motion,
       so first paint and the in-page systems agree from the start. */
    const storedMotion = (() => {
      try {
        return window.localStorage.getItem("ephemora-motion");
      } catch {
        return null;
      }
    })();
    if (storedMotion === "reduce") document.documentElement.dataset.motion = "reduce";

    /* ---------------- the folded protocol ----------------
       Eine Taktquelle (D5): der Loop unten treibt Fortschrittsbalken, Falt-
       zustand, Tinte, Staub und Route. Zustand = reine Funktion des Scroll-
       fortschritts (Spec Abschnitt 4): Faltung = p exakt, Tinte = p mit
       ruhigem Catch-up (feste Zeitkonstante, natives Scrollen). */
    const qc = document.getElementById("qc") as SVGGElement | null;
    const bgs = document.getElementById("bg") as SVGSVGElement | null;
    const pgE = document.getElementById("pg");
    const phE = document.getElementById("ph");
    const stageCanvas = document.getElementById("foldStage") as HTMLCanvasElement | null;
    const inkLayer = document.getElementById("mapInk");
    const stampsLayer = document.getElementById("foldStamps");
    const siteEl = document.querySelector<HTMLElement>("[data-home]");
    const htmlEl = document.documentElement;
    /* Shared with the frame loop below; assigned inside the block. */
    let tgt = { p: 0 };
    let shown = 0;
    let render: (p: number, moving: boolean, t: number) => void = () => {};
    /* Scrollable range of the document, read once and kept. While the frame
       loop has dirtied layout, every scrollHeight or getBoundingClientRect read
       in a scroll or pointer handler forces a fresh layout: measured 10.2 layouts
       per wheel notch. Refreshed only where layout can actually change —
       setup, resize, load, fonts. */
    let docMaxScroll = 0;
    /* #bg's user-space to screen matrix — rebuilt analytically every frame
       in the pen block below from the riding print's cached geometry. Kept
       as a fallback for the first frame before any print is active. */
    let penCtm = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    /* The fold model, rebuilt only where layout can actually change. */
    let stops: ScrollStop[] = [{ y: 0, p: 0 }, { y: 1, p: 1 }];
    let model: FoldModel | null = null;
    let stage: FoldStage | null = null;
    let relayoutMap: () => void = () => {};
    /* Nachfedern (Vorschlag 1): Alter in ms je Knick, −1 = ruhend. Läuft
       eine Uhr, klappt die Klappe nach dem Öffnen über den Zielpunkt und
       federt zurück. Effekt-Scope, weil Trigger (render) und Uhren (tick)
       in verschiedenen Blöcken liegen. */
    let settle = [-1, -1, -1, -1, -1, -1];
    let settleActive = false; /* irgendein Knick federt gerade nach */
    let settleSettled = false; /* letzte Uhr endete in diesem Tick (ein Sauber-Paint) */
    const SETTLE_OFF = [0, 0, 0, 0, 0, 0];
    const refreshDocMetrics = () => {
      docMaxScroll = M.max(0, document.documentElement.scrollHeight - innerHeight);
      relayoutMap();
    };
    refreshDocMetrics();
    /* Resize and font relayouts are owned by setupTextReveals below. Keeping
       them here as well would run the expensive fold measurement twice. */
    addEventListener("load", refreshDocMetrics, { once: true });
    cleanups.push(() => {
      removeEventListener("load", refreshDocMetrics);
    });
    if (qc && bgs && pgE && phE) {
      /* ---------- Region-Drucke: SVG bleibt die Tinte (D3), über dem Canvas.
         A2: Drucke werden NIE mitgefoldet (kein Fold-Transform) — sie tracken
         ausschließlich die eigene Band-Öffnung (f_i) mit Fade + sanfter
         Scale 0.96→1.0 und hängen dokumentverankert in ihrer Bahn. ---------- */
      const prints: Array<{
        lane: number;
        figIndex: number;
        vb: [number, number];
        mounted: Mounted[];
        seq: ReturnType<typeof sequence>;
        active: Mounted | null;
        wrap: HTMLDivElement;
        inner: HTMLDivElement;
        svg: SVGSVGElement;
        labelEl: HTMLDivElement;
        labelH: number;
        pLo: number;
        pHi: number;
        docY: number;
        x: number;
        w: number;
        lastD: number;
        lastVis: string;
        lastTf: string;
        lastOp: string;
        lastWC: string;
        /* Analytische Stift-Geometrie (statt getScreenCTM): gezeichnete
           Kantenlängen, viewBox-Skalen und die exakt gerenderten Transform-
           Komponenten — der Pen-Block baut daraus pro Frame die CTM, ohne
           Layout zu lesen und ohne dass sie beim Scrollen stehen bleibt. */
        wDrawn: number;
        wrapH: number;
        kx: number;
        ky: number;
        tfx: number;
        tfy: number;
        tfs: number;
        visHidden: boolean;
        culled: boolean;
        noRoom: boolean;
      }> = [];
      for (const plan of regionPlans) {
        plan.figures.forEach((fig, figIndex) => {
          const wrap = document.createElement("div");
          wrap.className = styles.mapPrint;
          wrap.setAttribute("aria-hidden", "true");
          const svg = document.createElementNS(NS, "svg") as SVGSVGElement;
          svg.setAttribute("class", `${styles.drawStroke} ${styles.mapFig}`);
          svg.setAttribute("viewBox", `0 0 ${fig.vb[0]} ${fig.vb[1]}`);
          svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
          /* Bahn 4 trägt die QuBurn-Region (A5): g#qc wandert in diesen Druck,
             damit <use href="#qc"> im Kontaktabschnitt weiter funktioniert. */
          const isQc = plan.lane === 4 && figIndex === 0;
          if (isQc && qc.parentElement !== (svg as Element)) svg.appendChild(qc);
          const label = document.createElement("div");
          label.className = styles.mapLabel;
          const nameEl = document.createElement("span");
          nameEl.className = styles.mapLabelName;
          nameEl.textContent = fig.name;
          const noteEl = document.createElement("span");
          noteEl.className = styles.mapLabelNote;
          noteEl.textContent = fig.note;
          label.append(nameEl, noteEl);
          /* Inner für den Reveal-Scale: der Wrap-Transform bleibt statisch
             (dokumentverankert, nativer Kompositor-Scroll), nur die innere
             Skalierung animiert — kein Positions-Wobble beim Scrollen. */
          const inner = document.createElement("div");
          inner.className = styles.mapPrintIn;
          inner.append(svg, label);
          wrap.append(inner);
          inkLayer?.appendChild(wrap);
          const figStrokes = fig.strokes();
          const mounted = isQc
            ? mountStrokes(qc, figStrokes, { singlePass: LOW, skipConstruction: LOW, minStrokeWidth: 0.8 })
            : mountStrokes(svg, figStrokes, { singlePass: LOW, minStrokeWidth: 0.8 });
          const seq = sequence(mounted);
          prints.push({ lane: plan.lane, figIndex, vb: fig.vb, mounted, seq, active: null, wrap, inner, svg, labelEl: label, labelH: 0, pLo: 0, pHi: 1, docY: 0, x: 0, w: 0, lastD: -1, lastVis: "", lastTf: "", lastOp: "", lastWC: "auto", wDrawn: 0, wrapH: 0, kx: 1, ky: 1, tfx: 0, tfy: 0, tfs: 1, visHidden: false, culled: false, noRoom: false });
        });
      }

      const PH = ["I · Construction", "II · Structure", "III · Components", "IV · Annotation", "V · Evidence"];
      const cryoMounted = (prints.find((pr) => pr.lane === 4)?.mounted ?? []) as Mounted[];
      const phaseStarts: number[] = [];
      PH.forEach((_, phase) => {
        const first = cryoMounted.reduce(
          (start, m) => (m.phase === phase ? M.min(start, m.start) : start),
          Infinity,
        );
        phaseStarts[phase] = Number.isFinite(first) ? first : (phaseStarts[phase - 1] ?? 0);
      });
      /* Phasen-Schwellen in p — aus demselben p abgeleitet wie die Faltung
         (Spec Abschnitt 3: kein Ringkonflikt). */
      const phasePs: [number, number, number, number] = [
        phaseStarts[1] ?? 0.2,
        phaseStarts[2] ?? 0.5,
        phaseStarts[3] ?? 0.72,
        phaseStarts[4] ?? 0.9,
      ];

      /* ---------- Theme-Schnappschuss (D8): Canvas liest die Token-Farben
         beim Start; dunkel ist die einzige Variante, es gibt kein Schema-
         Umschalten mehr. Geometrie bleibt gültig. ---------- */
      const readTheme = (): StageTheme => {
        const cs = siteEl ? getComputedStyle(siteEl) : null;
        return {
          ink: cs?.getPropertyValue("--hp-ink").trim() || "#ede5d2",
          pen: cs?.getPropertyValue("--hp-pen").trim() || "#cfc6ae",
          cu: cs?.getPropertyValue("--hp-cu").trim() || "#d0936a",
        };
      };

      /* ---------- Stempel (Schritt 6, D7): Kupfer-Siegel an den Faltkanten.
         Dokumentverankert im Fluss (kein per-Frame-Sync nötig); Einmal-
         Animation beim Erreichen der Sektion, danach statisch gesetzt.
         „Filed n/6" lebt ausschließlich hier am Knick (A8). ---------- */
      const stampEls: Array<{ el: HTMLElement; kind: "cover" | "crease" | "big"; k: number; trigger: () => number; on: boolean }> = [];
      let bigStampY = 0;
      const sealSvg = (px: number, big: boolean) => {
        const svg = document.createElementNS(NS, "svg");
        svg.setAttribute("viewBox", "0 0 100 100");
        svg.setAttribute("width", String(px));
        svg.setAttribute("height", String(px));
        const ticks: string[] = [];
        for (let i = 0; i < 18; i += 1) {
          const a = (i / 18) * M.PI * 2;
          ticks.push(
            `<line x1="${(50 + M.cos(a) * 44).toFixed(1)}" y1="${(50 + M.sin(a) * 44).toFixed(1)}" x2="${(50 + M.cos(a) * 48).toFixed(1)}" y2="${(50 + M.sin(a) * 48).toFixed(1)}"/>`,
          );
        }
        const mono = 'style="font-family:var(--font-plex-mono), monospace; font-weight:500"';
        svg.innerHTML =
          `<g fill="none" stroke="currentColor" stroke-linecap="round">` +
          `<circle cx="50" cy="50" r="41" stroke-width="2.6"/>` +
          `<circle cx="50" cy="50" r="32" stroke-width="1.3"/>` +
          ticks.join("") +
          (big
            ? `<path d="M37 53 L46 62 L64 40" stroke-width="4.2"/>` +
              `<text x="50" y="31" text-anchor="middle" font-size="10" letter-spacing="2.5" fill="currentColor" stroke="none" ${mono}>FILED</text>` +
              `<text x="50" y="78" text-anchor="middle" font-size="10" letter-spacing="2.5" fill="currentColor" stroke="none" ${mono}>2026</text>`
            : `<path d="M41 51 L47 57 L60 43" stroke-width="3.2"/>`) +
          `</g>`;
        return svg;
      };
      const addStamp = (cls: string, kind: "cover" | "crease" | "big", k: number, filed: string | null, trigger: () => number) => {
        if (!stampsLayer) return;
        const el = document.createElement("div");
        el.className = cls;
        el.appendChild(sealSvg(kind === "big" ? 108 : 27, kind === "big"));
        if (filed) {
          const f = document.createElement("span");
          f.className = styles.stampFiled;
          f.textContent = filed;
          el.appendChild(f);
        }
        stampsLayer.appendChild(el);
        stampEls.push({ el, kind, k, trigger, on: false });
      };
      addStamp(styles.foldStamp, "cover", 0, null, () => 40);
      for (let k = 1; k <= 6; k += 1) {
        addStamp(styles.foldStamp, "crease", k, `Filed ${k}/6`, () =>
          model ? model.creases[k - 1].at - innerHeight * 0.72 : Number.MAX_SAFE_INTEGER,
        );
      }
      addStamp(styles.foldStampBig, "big", 0, null, () => bigStampY - innerHeight * 0.9);
      /* D9: die Stempel-Ebene ist ≤900 px per CSS ausgeblendet — der per-
         Frame Lauf entfällt dort komplett (Guard statt nur Optik). */
      const stampsHiddenMq = matchMedia("(max-width: 900px)");
      const updateStamps = () => {
        if (stampsHiddenMq.matches) return;
        for (const s of stampEls) {
          if (s.on) continue;
          if (scrollY >= s.trigger()) {
            s.on = true;
            s.el.setAttribute("data-on", "true");
          }
        }
      };

      /* ---------- Canvas-Bühne: lazy nach dem First Paint des Inhalts
         (Verifikationsplan Abschnitt 9), initialisiert im Idle. ---------- */
      let stageHandle: number | null = null;
      const initStage = () => {
        stageHandle = null;
        if (stage || !stageCanvas) return;
        stage = new FoldStage(stageCanvas);
        stage.setTheme(readTheme());
        relayoutMap();
        /* Ersten Frame sofort zeichnen — ein kickLoop würde in den Ruhe-Zweig
           laufen und ohne render() weder Canvas noch Hooks aktualisieren. */
        render(shown, false, performance.now());
      };
      if (typeof requestIdleCallback === "function") {
        /* timeout-Budget: auch unter Dauerlast (Dauer-Scrollen hält den
           Main-Thread nie leer) startet die Bühne spätestens nach 600 ms. */
        stageHandle = requestIdleCallback(() => initStage(), { timeout: 600 });
      } else {
        stageHandle = window.setTimeout(initStage, 220);
      }
      cleanups.push(() => {
        if (stageHandle !== null) {
          if (typeof cancelIdleCallback === "function") cancelIdleCallback(stageHandle);
          else clearTimeout(stageHandle);
        }
      });

      /* ---------- Layout der Karte: Anker, Stops, Modell, Plätze.
         Läuft nur bei Setup/Resize/Load/Fonts (keine Layout-Lese im Frame). ---------- */
      const sectionTops = () => {
        const ids = ["products", "philosophy", "how", "why", "markets", "contact"];
        const out: Record<string, number> = {};
        for (const id of ids) {
          const el = document.getElementById(id);
          if (el) out[id] = el.getBoundingClientRect().top + scrollY;
        }
        return out;
      };
      /* Freiband-Resolver: Karten-Drucke sind Randnotizen der Karte. Wo
         Content (Karten, Überschriften, Absätze) die Druckbreite schneidet,
         wandert der Druck in das nächstgelegene freie vertikale Band seiner
         Bahn; steht für das Label auch dort kein Platz, verblasst das Label
         (die Figur bleibt als heller Geist unter dem 0.9-Papier — gewollter
         Look). Läuft nur bei Relayout (Resize/Fonts), nie pro Frame. */
      let blockersCache: Array<{ top: number; bottom: number; x: number; w: number }> | null = null;
      /* Snapshot der Stops für den Test-Hook: publishHooks läuft pro Frame —
         ohne Snapshot würde stops.map() jede Frame neu allozieren. */
      let stopsSnapshot: Array<{ y: number; p: number }> = [];
      const measureBlockers = (): Array<{ top: number; bottom: number; x: number; w: number }> => {
        const out: Array<{ top: number; bottom: number; x: number; w: number }> = [];
        /* Kleine Textzeilen (Kicker 12px ≈ 15px hoch) sind Inhalt und müssen
           blocken; gefiltert wird nur Haarlinien-/Leerraum-Kram. */
        for (const el of document.querySelectorAll("main article, main h2, main h3, main p, main a, main li")) {
          if (el.closest("[class*='mapPrint']")) continue;
          const r = el.getBoundingClientRect();
          if (r.width < 40 || r.height < 10) continue;
          out.push({ top: r.top + scrollY, bottom: r.bottom + scrollY, x: r.x, w: r.width });
        }
        return out;
      };
      const placePrints = () => {
        /* clientWidth, nicht innerWidth: clientWidth ist der Layout-Viewport
           und bleibt auch dann ehrlich, wenn ein Shrink-to-fit das Fenster
           virtuell vergrößert (Mobil-Zoom-out). */
        const W = document.documentElement.clientWidth;
        const H = document.documentElement.clientHeight;
        const mg = M.max(14, M.min(48, W * 0.03));
        /* Bereits platzierte Drucke: der zweite weicht dem ersten aus,
           statt mit ihm in dieselbe Lücke geclampt zu werden. */
        const placed: Array<{ x: number; w: number; top: number; bottom: number }> = [];
        for (const pr of prints) {
          const portrait = pr.vb[0] / pr.vb[1] < 1;
          let w: number;
          let h: number;
          if (portrait) {
            h = M.min(LOW ? 330 : 500, H * 0.56);
            w = h * (pr.vb[0] / pr.vb[1]);
            /* Hochformat kennt bisher keine Breitengrenze — auf schmalen
               Screens konnte der Stich über den Rand wachsen. */
            const wMax = W - mg * 2;
            if (w > wMax) {
              w = wMax;
              h = w / (pr.vb[0] / pr.vb[1]);
            }
          } else {
            w = M.min(LOW ? 250 : 384, W * (LOW ? 0.62 : 0.3));
            h = w * (pr.vb[1] / pr.vb[0]);
          }
          pr.x = pr.figIndex === 0 ? W - w - mg : mg;
          const lane = model?.lanes[pr.lane];
          const span = lane ? lane.bottom - lane.top : H * 1.6;
          pr.docY = (lane ? lane.top : 0) + span * (pr.figIndex === 0 ? 0.3 : 0.58);
          pr.w = w;
          pr.svg.setAttribute("width", String(Math.round(w)));
          pr.svg.setAttribute("height", String(Math.round(h)));
          pr.wrap.style.width = `${Math.round(w)}px`;
          /* Stift-Geometrie cachen: gezeichnete Kante (die gerundeten
             Attribute sind die real gerenderte Box), Wrap-Höhe für den
             50%/50%-Transform-Origin, viewBox-Skalen. */
          pr.wDrawn = Math.round(w);
          pr.wrapH = pr.wrap.offsetHeight;
          pr.kx = pr.wDrawn / pr.vb[0];
          pr.ky = Math.round(h) / pr.vb[1];
          pr.labelH = pr.labelEl.offsetHeight;
          /* Kollisionsvermeidung: freies Vertikalband in der Bahn suchen. */
          if (blockersCache === null) blockersCache = measureBlockers();
          const lo = (lane ? lane.top : 0) + 8;
          const hi = (lane ? lane.bottom : 0) - pr.wrapH - 8;
          if (hi > lo) {
            const bl = blockersCache
              .filter((b) => b.x < pr.x + pr.w && b.x + b.w > pr.x)
              .map((b) => ({ top: M.max(b.top, lo), bottom: M.min(b.bottom, hi) }))
              .filter((b) => b.bottom > b.top)
              .sort((a, b) => a.top - b.top);
            const gaps: Array<{ a: number; b: number }> = [];
            let cur = lo;
            for (const b of bl) {
              if (b.top - cur >= pr.wrapH) gaps.push({ a: cur, b: b.top });
              cur = M.max(cur, b.bottom);
            }
            if (hi - cur >= pr.wrapH) gaps.push({ a: cur, b: hi });
            /* Label = unterer Teil des Wraps (SVG + 10px Abstand + Label). */
            const labelTop = pr.wrapH - pr.labelH;
            const labelFreeAt = (y: number) => {
              const ly0 = y + labelTop;
              const ly1 = y + pr.wrapH;
              for (const b of bl) if (ly0 < b.bottom && ly1 > b.top) return false;
              return true;
            };
            const printFreeAt = (y: number) => {
              const y1 = y + pr.wrapH;
              for (const q of placed) {
                if (pr.x < q.x + q.w && pr.x + pr.w > q.x && y < q.bottom && y1 > q.top) return false;
              }
              return true;
            };
            const figH = M.max(0, pr.wrapH - pr.labelH);
            let bestY = -1;
            let bestScore = Infinity;
            let bestFigY = -1;
            let bestFigScore = Infinity;
            for (const g of gaps) {
              for (const y of [M.min(M.max(pr.docY, g.a), g.b - pr.wrapH), g.a + 6]) {
                if (y < g.a || y > g.b - pr.wrapH) continue;
                const score = M.abs(y - pr.docY) + (labelFreeAt(y) ? 0 : 400) + (printFreeAt(y) ? 0 : 900);
                if (score < bestScore) {
                  bestScore = score;
                  bestY = y;
                }
              }
              /* Abbildung-only: der Spalt trägt die Zeichnung, aber nicht
                 Zeichnung + Label. Das Label weicht dann komplett. */
              const yFig = M.min(M.max(pr.docY, g.a), g.b - figH);
              if (yFig >= g.a && yFig > g.b - pr.wrapH) {
                const score = M.abs(yFig - pr.docY) + (printFreeAt(yFig) ? 0 : 900);
                if (score < bestFigScore) {
                  bestFigScore = score;
                  bestFigY = yFig;
                }
              }
            }
            /* Lesbarkeit geht vor — Text über Text ist nie akzeptabel: Der
               Druck weicht bereits platzierten Drucken genauso aus wie
               Content; passt nur die Zeichnung, wird das Label versteckt
               statt gedimmt; passt nichts, verschwindet der ganze Druck
               (Dekoration, aria-hidden). */
            const yFree = bestY >= 0 && printFreeAt(bestY);
            const figFree = bestFigY >= 0 && printFreeAt(bestFigY);
            const wasNoRoom = pr.noRoom;
            pr.noRoom = !yFree && !figFree;
            if (wasNoRoom !== pr.noRoom) pr.lastVis = "";
            if (pr.noRoom) {
              if (pr.labelEl) pr.labelEl.style.opacity = "0";
            } else if (yFree) {
              pr.docY = bestY;
              if (pr.labelEl) pr.labelEl.style.opacity = "";
            } else {
              pr.docY = bestFigY;
              if (pr.labelEl) pr.labelEl.style.opacity = "0";
            }
          } else {
            /* Bahn zu kurz für den Druck: derselbe Vorrang — Inhalt gewinnt. */
            const wasNoRoom = pr.noRoom;
            pr.noRoom = true;
            if (wasNoRoom !== pr.noRoom) pr.lastVis = "";
            if (pr.labelEl) pr.labelEl.style.opacity = "0";
          }
          /* Dokumentanker: der Wrap trägt seine Position statisch (Doku-
             koordinaten). placePrints läuft nur bei Relayout — während des
             Scrollens ändert sich der Transform nie, die Schicht scrollt
             nativ im Kompositor und bleibt exakt mit dem Papier synchron. */
          pr.wrap.style.transform = `translate3d(${pr.x.toFixed(1)}px,${pr.docY.toFixed(1)}px,0)`;
          placed.push({ x: pr.x, w: pr.w, top: pr.docY, bottom: pr.docY + pr.wrapH });
        }
      };
      const placeStamps = () => {
        if (!model || !stampsLayer) return;
        const contactEl = document.getElementById("contact");
        const contactTop = contactEl ? contactEl.getBoundingClientRect().top + scrollY : docMaxScroll;
        const contactH = contactEl ? contactEl.offsetHeight : innerHeight;
        bigStampY = contactTop + M.min(innerHeight * 0.5, contactH * 0.3);
        for (const s of stampEls) {
          if (s.kind === "cover") s.el.style.top = `${Math.max(120, Math.round(model.creases[0].at - 64))}px`;
          else if (s.kind === "crease") s.el.style.top = `${Math.round(model.creases[s.k - 1].at)}px`;
          else s.el.style.top = `${Math.round(bigStampY)}px`;
        }
      };
      /* Die Filing-Zeile liegt im Canvas und hat daher keine DOM-Box. Für
         die Kollisionsprüfung messen wir ihre Breite mit derselben Canvas-
         Schrift und Tracking wie der Renderer. */
      const measureFilingLabelWidth = () => {
        const ctx = document.createElement("canvas").getContext("2d");
        if (!ctx) return 160; /* konservativ: im Zweifelsfall ausblenden */
        const stack = getComputedStyle(document.documentElement)
          .getPropertyValue("--font-plex-mono")
          .trim();
        ctx.font = `500 11px ${stack || "monospace"}`;
        return measureTrackedText(ctx, FILING_LABEL, FILING_LABEL_TRACKING);
      };
      /* Element-Boxen sind zu breit für Inline-Text und zu schmal für
         überlaufende Glyphen. Range-Rechtecke beschreiben die tatsächlich
         gerenderten Textzeilen einschließlich ihrer Zeilenumbrüche. */
      const filingTextRects = () => {
        const out: Array<{ left: number; right: number; top: number; bottom: number }> = [];
        const main = document.querySelector("main");
        if (!main) return out;
        const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();
        while (node) {
          const parent = node.parentElement;
          const text = node.textContent ?? "";
          if (parent && text.trim() && !parent.closest("script, style, noscript, template")) {
            const style = getComputedStyle(parent);
            if (style.display !== "none" && style.visibility !== "hidden") {
              const range = document.createRange();
              range.selectNodeContents(node);
              for (const r of range.getClientRects()) {
                if (r.width < 1 || r.height < 1) continue;
                out.push({
                  left: r.left,
                  right: r.right,
                  top: r.top + scrollY,
                  bottom: r.bottom + scrollY,
                });
              }
            }
          }
          node = walker.nextNode();
        }
        return out;
      };
      relayoutMap = () => {
        const tops = sectionTops();
        const maxScroll = M.max(1, docMaxScroll);
        stops = buildStops(tops, phasePs, maxScroll, innerHeight);
        stopsSnapshot = stops.map((s) => ({ y: Math.round(s.y * 10) / 10, p: Math.round(s.p * 10000) / 10000 }));
        model = buildFoldModel(tops, stops, maxScroll, innerHeight);
        stage?.setTheme(readTheme());
        /* Deckel-Filing (Doppelrule + „FILED 2026", Canvas, Deckelrand
           −54/−40/−34): nur zeichnen, wenn die tatsächliche Textzeile und
           ihre Glyphen genug Abstand zum Content haben. Eine berührende
           Randlage ist keine freie Randlage: Sie liest sich sonst als ein
           zusammenhängender Satz wie „FILED 2026preserve …“. */
        const filingClear = (() => {
          const baseline = model.lanes[0].bottom - FILING_LABEL_BASELINE_OFFSET;
          const label = {
            left: FILING_LABEL_X,
            right: FILING_LABEL_X + measureFilingLabelWidth(),
            top: baseline - 12,
            bottom: baseline + 4,
          };
          const clearanceX = 16;
          const clearanceY = 4;
          return !filingTextRects().some((r) =>
            r.left < label.right + clearanceX &&
            r.right > label.left - clearanceX &&
            r.top < label.bottom + clearanceY &&
            r.bottom > label.top - clearanceY,
          );
        })();
        stage?.setModel({
          width: innerWidth,
          height: innerHeight,
          dpr: devicePixelRatio || 1,
          docHeight: maxScroll + innerHeight,
          creases: model.creases.map((c) => ({ at: c.at })),
          lanes: model.lanes,
          low: LOW,
          filingClear,
        });
        /* Falt-Fenster in p auf die Drucke übertragen. */
        for (const pr of prints) {
          const c = model.creases[pr.lane - 1];
          pr.pLo = c.pLo;
          pr.pHi = c.pHi;
        }
        blockersCache = null; /* Content-Boxen haben sich geändert (Fonts/Resize). */
        placePrints();
        placeStamps();
        /* Neues Modell, neue Knicke: laufende Nachfeder-Uhren verwerfen. */
        settle = [-1, -1, -1, -1, -1, -1];
        settleActive = false;
        settleSettled = false;
      };
      /* Sofortiger Erstaufruf: ohne ihn wäre model beim ersten render null
         und bliebe es bis zum Idle-Callback der Stage. */
      relayoutMap();
      /* D10: Reduced Motion → Stempel sofort gesetzt, keine Übergänge. */
      if (motionReduce()) {
        for (const s of stampEls) {
          s.on = true;
          s.el.setAttribute("data-on", "true");
        }
      }

      const pc = document.createElementNS(NS, "g");
      pc.setAttribute("stroke", "#3B352B");
      pc.setAttribute("stroke-width", "0.55");
      pc.setAttribute("style", "opacity:0;transition:opacity .5s");
      pc.innerHTML = PENCIL_MARKUP;
      /* Its own layer, not a child of #bg: the per-frame transform below is
         the page's dominant layout source, and a transform attribute on a <g>
         inside #bg costs one layout event per frame where the same write on a
         standalone outer <svg> costs one for the whole run. */
      const penLayer = document.createElement("div");
      penLayer.className = styles.penFigure;
      penLayer.setAttribute("aria-hidden", "true");
      const penSvg = document.createElementNS(NS, "svg") as SVGSVGElement;
      penSvg.setAttribute("width", "1");
      penSvg.setAttribute("height", "1");
      penSvg.setAttribute("class", `${styles.drawStroke} ${styles.penSvg}`);
      penSvg.appendChild(pc);
      penLayer.appendChild(penSvg);
      bgs.parentNode?.insertBefore(penLayer, bgs.nextSibling);

      /* p: piecewise-linear über die Sektionsanker — LINEAR im Segment,
         kein Smoothstep (Spec Abschnitt 4). Die Stops liegen fertig vor
         (relayoutMap); das Lesen bleibt eine reine Funktion von scrollY. */
      const targetOf = () => {
        const maxScroll = M.max(1, docMaxScroll);
        return { p: interpLinear(stops, M.max(0, M.min(maxScroll, scrollY))) };
      };
      tgt = targetOf();
      shown = tgt.p;
      let lastLabel = "";
      let lastPg = "";
      /* Pen-hand state: the tip rides the ink end exactly (snap on every
         stroke/print change — no visible sliding across the sheet); the
         only life comes from the time-based wobble below. */
      let penX = NaN;
      let penY = NaN;
      type PrintRec = (typeof prints)[number];
      /* vorherige f-Werte: Staub nur beim Aufwärts-Kreuzen von 0.5 (Spec 4). */
      let prevF = [0, 0, 0, 0, 0, 0];
      const F_ONES = [1, 1, 1, 1, 1, 1];
      const F_ZEROS = [0, 0, 0, 0, 0, 0];
      /* Dirty-Flag: Canvas repaintet nur bei Bewegung oder aktivem Staub (D5). */
      let lastCanvasY = -1;
      let lastCanvasP = -1;
      /* PERF: Drucke-Schleife nur bei Bewegung (Stillstand ⇒ keine Writes). */
      let lastPrintsY = -1;
      let lastPrintsShown = -1;
      let lastHooks = { p: -1, shown: -1 };
      const activePen: { mounted: Mounted | null; print: PrintRec | null } = { mounted: null, print: null };
      let penVisible = false;
      const setPenVisible = (visible: boolean) => {
        if (penVisible === visible) return;
        penVisible = visible;
        /* Fade in gently, but never leave a floating pencil during the
           half-second fade after its drawing has disappeared. */
        pc.style.transition = visible ? "opacity 160ms" : "none";
        pc.style.opacity = visible ? "1" : "0";
      };

      /* Test-Hooks (Verifikation): p, shown und f_1..f_6 als reine Werte. */
      const publishHooks = (p: number, shownV: number, f: number[], reduce: boolean) => {
        if (M.abs(p - lastHooks.p) > 0.0015 || M.abs(shownV - lastHooks.shown) > 0.0015) {
          lastHooks = { p, shown: shownV };
          htmlEl.dataset.foldP = p.toFixed(4);
          htmlEl.dataset.foldShown = shownV.toFixed(4);
          htmlEl.dataset.foldF = f.map((v) => v.toFixed(3)).join(",");
        }
        (window as unknown as { __fold?: unknown }).__fold = {
          p,
          shown: shownV,
          f,
          stops: stopsSnapshot,
          ready: !!stage,
          low: LOW,
          reduced: reduce,
          renderMs: M.round((stage?.lastRenderMs ?? 0) * 100) / 100,
          dust: stage?.dustAlive ? 1 : 0,
          ink: stage ? (stage.inkAlive ? 2 : stage.inkCount > 0 ? 1 : 0) : 0,
        };
      };

      const applyPrint = (pr: PrintRec, shownV: number, y: number, reduce: boolean, fLanes: number[]) => {
        /* PERF: Viewport-Culling — Drucke weit außerhalb bekommen keine
           Stil-Writes. Bei Rückkehr werden die Cache-Felder invalidiert;
           applyProgress ist eine reine Funktion von d, Nachziehen genügt. */
        const vy = pr.docY - y;
        if (!reduce && (vy < -900 || vy > innerHeight + 900)) {
          if (pr.lastVis !== "hidden") {
            pr.lastVis = "hidden";
            pr.wrap.style.visibility = "hidden";
          }
          /* Culling räumt auch die Layer-Promotion weg (kein will-change
             für unsichtbare Drucke). */
          if (pr.lastWC !== "auto") {
            pr.lastWC = "auto";
            pr.wrap.style.willChange = "auto";
            pr.inner.style.willChange = "auto";
          }
          pr.culled = true;
          return;
        }
        if (pr.culled) {
          pr.culled = false;
          pr.lastD = -1;
          pr.lastVis = "";
          pr.lastOp = "";
          pr.lastTf = "";
        }
        const d = reduce ? 1 : M.max(0, M.min(1, (shownV - pr.pLo) / M.max(1e-4, pr.pHi - pr.pLo)));
        const dRounded = M.round(d * 2000) / 2000;
        if (dRounded !== pr.lastD) {
          pr.lastD = dRounded;
          /* Keep the active stroke between dash rounding steps. Otherwise the
             pencil disappears on frames where scroll advances but dRounded
             does not, which makes the macro motion look like a flicker. */
          pr.active = applyProgress(pr.seq.segments, dRounded, pr.seq.constructionEnd, pr.seq.constructionFadeEnd);
        }
        const act = pr.active;
        const fSh = reduce ? 1 : fLanes[pr.lane - 1] ?? 0;
        const reveal = printReveal(fSh);
        /* A print without a collision-free band must not remain as a ghost
           over a card or another drawing. Hide the complete print; the pencil
           will use the next visible print instead of drawing on empty paper. */
        pr.visHidden = pr.noRoom || reveal.opacity < 0.02;
        if (act && dRounded > 0.004 && dRounded < 0.996 && !pr.visHidden) {
          const viewportY = pr.docY - y;
          const intersects = viewportY < innerHeight && viewportY + pr.wrapH > 0;
          const distance = M.abs(viewportY + pr.wrapH / 2 - innerHeight / 2);
          const current = activePen.print;
          const currentDistance = current
            ? M.abs(current.docY - y + current.wrapH / 2 - innerHeight / 2)
            : Infinity;
          /* Several lanes can scrub at once. Keep the nearest visible print
             instead of letting a later, off-screen print steal the pencil. */
          if (intersects && (!current || distance < currentDistance)) {
            activePen.mounted = act;
            activePen.print = pr;
          }
        }
        /* noRoom hides the complete print, including its drawing. A crowded
           decorative print must never overlap the content it was meant to
           annotate; content and finished card figures always win. */
        const vis = pr.visHidden ? "hidden" : "visible";
        if (vis !== pr.lastVis) {
          pr.lastVis = vis;
          pr.wrap.style.visibility = vis;
        }
        const op = reveal.opacity.toFixed(3);
        if (op !== pr.lastOp) {
          pr.lastOp = op;
          pr.wrap.style.opacity = op;
        }
        /* Reveal-Scale auf dem inneren Element — der Wrap-Transform ist
           statisch (Dokumentanker, s. placePrints). Die gerenderten
           Transform-Komponenten immer mitschreiben (reine Zahlen-Assignments,
           keine Style-Writes) — der Stift baut daraus pro Frame seine exakte
           CTM; tfy ist die Viewport-Lage des Wraps (docY − scrollY). */
        pr.tfx = Number(pr.x.toFixed(1));
        pr.tfy = Number((pr.docY - y).toFixed(1));
        pr.tfs = Number(reveal.scale.toFixed(4));
        const tf = `scale(${reveal.scale.toFixed(4)})`;
        if (tf !== pr.lastTf) {
          pr.lastTf = tf;
          pr.inner.style.transform = tf;
        }
        /* will-change nur im Aktivfenster (Verfeinerung): Reveal-Band oder
           Strich-Scrub → Layer-Promotion für Scale/Position, danach auto.
           Im Ruhezustand bleiben so keine GPU-Layer hängen (14 permanente
           Layer waren Budget ohne aktive Animation). */
        const wcActive = (dRounded > 0.004 && dRounded < 0.996) || (reveal.opacity > 0.002 && reveal.opacity < 0.998);
        const wc = wcActive ? "transform" : "auto";
        if (wc !== pr.lastWC) {
          pr.lastWC = wc;
          pr.wrap.style.willChange = wc;
          pr.inner.style.willChange = wc;
        }
      };

      /* Render one frame of the map. `moving` true while the ink is still
         catching up with the scroll — the pencil lifts off the paper
         (opacity eases out) the moment the drawing rests. */
      render = (p: number, moving: boolean, t: number) => {
        const reduce = motionReduce();
        const shownV = reduce ? 1 : shown;
        const y = scrollY;
        /* PERF: foldStates genau zweimal pro Frame — Ziel-p (Canvas, Hooks)
           und gezeigter Stand (Staub, Drucke). Vorher lief sie pro Druck
           erneut (N-fach redundant pro Frame). */
        const fTarget = !model || reduce ? F_ONES : foldStates(model, reduce ? 1 : p);
        const fShown = !model ? F_ZEROS : reduce ? F_ONES : foldStates(model, shownV);
        /* Nachfedern (Vorschlag 1): gedämpfter Sinus, ~320 ms. Ausschlag 0
           am Start, Scheitel bei ~60 ms, Ruhelage ab ~150 ms, aus bei 320. */
        let settleOff: Array<number> | null = null;
        if (!reduce && !LOW && (settleActive || settleSettled)) {
          settleOff = SETTLE_OFF;
          for (let k = 0; k < 6; k += 1) {
            const age = settle[k];
            if (age < 0) {
              settleOff[k] = 0;
              continue;
            }
            const u = M.min(1, age / 320);
            settleOff[k] = M.exp(-4.5 * u) * M.sin(2.2 * M.PI * u);
          }
        }
        /* Canvas: Papier-Wäsche, Konturen, Falt-Schattierung, Route (D2). */
        if (stage && model) {
          const pEff = reduce ? 1 : p;
          if (reduce || y !== lastCanvasY || M.abs(pEff - lastCanvasP) > 0.0004 || stage.dustAlive || stage.themeFadeAlive || stage.creasesAlive || stage.inkAlive || stage.inkNeedsFrame || settleActive || settleSettled) {
            lastCanvasY = y;
            lastCanvasP = pEff;
            stage.render({ y, p: pEff, f: fTarget, reduced: reduce, settle: settleOff });
          }
        }
        /* Staub: Emission nur beim Knick-Öffnen (f_i kreuzt 0.5 aufwärts).
           K1: auf der Kante entlang der Falzlinie (28 Partikel, ~700 ms,
           Aufwärts-Drift) statt am festen Punkt 0.6 vw. */
        if (stage && model && !reduce && !LOW) {
          for (let k = 0; k < 6; k += 1) {
            if (prevF[k] < 0.5 && fShown[k] >= 0.5) {
              const cy = model.creases[k].at - y;
              if (cy > -40 && cy < innerHeight + 40) stage.emitDust(cy, 28);
            }
            /* Nachfeder-Uhr starten, wenn die Klappe ihre offene Lage
               erreicht (0.96 aufwärts) — die Zeitanimation trägt das letzte
               Stück übers Ziel hinaus und federt zurück. */
            if (prevF[k] < 0.96 && fShown[k] >= 0.96) settle[k] = 0;
          }
          prevF = fShown;
        }
        /* SVG-Tinte über dem Canvas (A2): je Druck die eigene Band-Öffnung. */
        /* PERF: Schleife nur bei Bewegung; im Stillstand bleiben die Felder
           von activePen erhalten, damit der zeitbasierte Stift-Wobble unten
           weiterläuft, ohne die Drucke neu zu schreiben. */
        if (y !== lastPrintsY || shownV !== lastPrintsShown || reduce) {
          activePen.mounted = null;
          activePen.print = null;
          for (const pr of prints) applyPrint(pr, shownV, y, reduce, fShown);
          lastPrintsY = y;
          lastPrintsShown = shownV;
        }
        /* Stempel: Einmal-Animation, danach statisch gesetzt (D7). */
        updateStamps();
        /* The top bar tracks reading progress directly (scrollY over the
           document) — never the ink's catch-up. The phase note stays the
           drawing's own indicator. */
        const pMax = M.max(1, docMaxScroll);
        const pg = `scaleX(${M.max(0, M.min(1, scrollY / pMax))})`;
        if (pg !== lastPg) {
          lastPg = pg;
          pgE.style.transform = pg;
        }
        /* Assertion statt Annotation: TS behält die Null-Zuweisung oben als
           Narrowing bei — applyPrint setzt die Felder zur Laufzeit. */
        const act = activePen.mounted as Mounted | null;
        const prAct = activePen.print as PrintRec | null;
        /* visHidden: ein geculter Print (Visibility hidden außerhalb ±900px)
           darf den Stift nie sichtbar halten — sonst zeichnet er sichtbar
           in leeres Papier, während das Papier weitergescrollt ist. */
        if (act && prAct && !reduce && !prAct.visHidden && !prAct.culled) {
          const k = M.max(0, M.min(1, (prAct.lastD - act.start) / Math.max(1e-6, act.end - act.start)));
          const q = act.main.getPointAtLength(act.L * k);
          /* Die Spitze reitet exakt auf dem Tintenende. Früher glitt sie bei
             Strich-/Print-Wechseln mit ~60ms-Ease über das Blatt — sichtbar
             „zeichnend irgendwo". Jetzt: Snap auf den neuen Punkt bei jedem
             Wechsel; Leben kommt nur aus dem zeitbasierten Wobble. */
          penX = q.x;
          penY = q.y;
          /* Analytische Screen-CTM — pro Frame neu, null Layout-Lesezugriffe.
             Der alte getScreenCTM()-Pfad frischte die Matrix nur bei
             Print-Wechsel oder Layout auf; während des Scrollens blieb sie
             stehen und der Stift zeichnete neben die Linie. Der Wrap trägt
             translate3d(tfx,tfy)·scale(tfs) um 50%/50% (CSS-Default-Origin),
             das SVG mappt viewBox→px mit kx/ky — die Matrix ist eine reine
             Funktion gecacheter Zahlen und dadurch exakt. */
          {
            const s = prAct.tfs;
            const w2 = prAct.wDrawn / 2;
            const h2 = prAct.wrapH / 2;
            penCtm = {
              a: s * prAct.kx, b: 0, c: 0, d: s * prAct.ky,
              e: prAct.tfx + (1 - s) * w2,
              f: prAct.tfy + (1 - s) * h2,
            };
          }
          /* Slow compound drift: the hand is never perfectly still, but the
             wobble rides on time alone (with a faint progress accent) so a
             fast catch-up no longer shakes the pencil. */
          const wobble = M.sin(t * 0.0034) * 1.1 + M.sin(t * 0.0012 + p * 22) * 0.5;
          const ctm = penCtm;
          penSvg.style.transform =
            `translate(${(ctm.a * penX + ctm.c * penY + ctm.e).toFixed(1)}px,` +
            `${(ctm.b * penX + ctm.d * penY + ctm.f).toFixed(1)}px) scale(${PENCIL_SCREEN_SCALE})` +
            ` rotate(${(PENCIL_ROTATION + wobble).toFixed(1)}deg)`;
          /* Rand-Lift: Die Spitze reitet nur, solange sie im sichtbaren
             Bereich liegt. Zieht die Tinte den unsichtbaren Teil einer
             Zeichnung (der Print ist teils unter dem Screen-Rand), hängt
             sonst der Stiftkörper kopfüber am Rand herein. Die Lage der
             Spitze kommt aus derselben CTM — kein Layout-Read. */
          const sx = ctm.a * penX + ctm.c * penY + ctm.e;
          const sy = ctm.b * penX + ctm.d * penY + ctm.f;
          const onSheet = sy > -6 && sy < innerHeight - 10 && sx > -6 && sx < innerWidth + 6;
          setPenVisible(moving && onSheet);
        } else {
          setPenVisible(false);
        }
        /* #ph benennt die Phase weiter — Schwellen aus demselben p
           (Choreografie Abschnitt 5, „#ph bleibt"). */
        const th = model?.phaseThresholds;
        const ix = th ? (p >= th[0] ? 1 : 0) + (p >= th[1] ? 1 : 0) + (p >= th[2] ? 1 : 0) + (p >= th[3] ? 1 : 0) : 0;
        const label = PH[M.min(ix, 4)] ?? PH[0];
        if (label !== lastLabel) {
          lastLabel = label;
          phE.textContent = label;
          if (!reduce) {
            phE.classList.remove(styles.swap);
            void phE.offsetWidth; /* restart the fade-in */
            phE.classList.add(styles.swap);
          }
        }
        publishHooks(reduce ? 1 : p, shownV, fTarget, reduce);
      };

      /* Scroll only sets the target; the ink catches up in the frame loop
         below within the fixed budget, at the pace of a hand. */
      const onScroll = () => {
        tgt = targetOf();
        /* PERF: no synchronous render here. During native scrolling a scroll
           event fires every frame; the frame loop picks it up on its next
           rAF — a one-frame delay at the catch-up rate is invisible. */
        kickLoop();
      };
      addEventListener("scroll", onScroll, { passive: true });
      /* Cursor-Falten: bei pointer:fine gibt das Papier um die Hand minimal
         nach (PaperDrops: creases that slowly flatten out again). Ein Poke
         ab 6px Zugstrecke, Richtung = Zugrichtung, Stärke wächst mit dem
         Tempo. Der Frame-Loop wird geweckt und lebt, solange Falten
         verflachen. Touch und reduced motion poken nicht. */
      /* Freihand-Zeichnen (unten) setzt inkDrawing: während eines Strichs
         keine Falten — die Tinte bleibt sauber. */
      let inkDrawing = false;
      if (matchMedia("(pointer: fine)").matches) {
        let lastPx = NaN;
        let lastPy = NaN;
        const onPointer = (e: PointerEvent) => {
          if (!stage || LOW || motionReduce() || inkDrawing) return;
          if (Number.isNaN(lastPx)) {
            lastPx = e.clientX;
            lastPy = e.clientY;
            return;
          }
          const dx = e.clientX - lastPx;
          const dy = e.clientY - lastPy;
          const dist = M.hypot(dx, dy);
          if (dist < 6) return;
          lastPx = e.clientX;
          lastPy = e.clientY;
          /* dokumentverankerte Höhe direkt aus dem Event: die Falte hängt
             exakt unter dem Cursor, auch wenn zwischen Event und Render
             gescrollt wird (kein Mischen mit dem Render-y). */
          stage.poke(e.clientX, e.clientY + window.scrollY, Math.atan2(dy, dx), M.min(1, 0.5 + dist / 26));
          kickLoop();
        };
        addEventListener("pointermove", onPointer, { passive: true });
        cleanups.push(() => removeEventListener("pointermove", onPointer));
      }

      /* ---------------- Freihand-Zeichnen ----------------
         Nach ~2.5s Stillstand lädt eine handschriftliche Einladung (DOM,
         in Cursor-Nähe), die auch das Wie nennt.
         Maus: press and drag zeichnet 1:1 an der Cursorposition aufs
         Papier (Canvas-Ebene, dokumentverankert — der Strich bleibt am
         Blatt). Scrollen blendet die Zeichnung weich aus und die
         Einladung armiert sich nach neuerlicher Stillstandszeit neu.
         Touch: der Browser übergibt jede Wisch-Geste an das Scrollen
         (pointercancel nach wenigen Pixeln) — Freihand „neben dem
         Scrollen" ist auf echten Geräten nicht zu haben. Deshalb läuft
         Touch über den Pen-Modus: die Einladung ist ein Button
         („tap here, then draw with a finger"), ihr Tipp sperrt das
         Scrollen (html[data-pen]) und der Finger zeichnet 1:1, Strich um
         Strich, bis der „done"-Chip (oder Escape/Blur) den Modus beendet.
         Außerhalb des Modus bleibt jede Berührung natives Scrollen —
         keine Fragment-Striche mehr. Auch im LOW-Modus aktiv (Tinte ist
         billig, anders als Falten und Staub); Reduced Motion bekommt
         nichts davon (D10). Interaktive Elemente zeichnen nie; Klicks auf
         Content gehen normal durch. */
      /* Freihand ist direkte Manipulation: der Strich folgt dem Finger, es
         gibt keinen eigenständigen Bewegungsreiz — Reduce Motion sperrt sie
         nicht mehr (D10-Änderung; Falten/Staub/Intro bleiben gesperrt, und
         die Einladung erscheint unter RM ohne Übergang). Ohne diese Änderung
         bekamen Telefone mit iOS „Bewegung reduzieren“ weder Einladung noch
         Zeichnen — gar nichts. */
      const canInk = () => stage !== null;
      /* Das Intro („Der Brandakt“) liegt mit z 60 über der ganzen Seite —
         solange es lebt, geht jeder Tipp auf sein Canvas verloren (die
         Einladung unter dem Blatt ist unkapputbar). Also: Einladung erst
         armen, wenn das Intro abgebaut ist; showInvite retryt, bis der
         Gate fällt. */
      const introLive = () => document.documentElement.classList.contains("intro-live");
      const INK_IDLE_MS = 2500;
      let idleTimer = 0;
      let lastInkX = NaN;
      let lastInkY = NaN;
      const invite = document.createElement("div");
      invite.className = styles.inkInvite;
      invite.setAttribute("aria-hidden", "true");
      /* Das Wie gehört in den Satz — auf Touch auch das Womit: dort zeichnet
         der Finger, „press harder" trifft nicht (Pressure steckt nicht in
         der Tinte). Eigene, kürzere Formulierung, damit der Hinweis auf
         390 px in eine Zeile passt; einmal beim Mount gelesen, ein Gerät
         wird unterwegs kein Mausgerät. */
      const touchInk = matchMedia("(pointer: coarse)").matches;
      /* Touch drückt die Geste dem Scrollen ab: sobald der Browser eine
         Wisch-Absicht erkennt, kommt pointercancel und der Strich bricht
         nach wenigen Pixeln ab (auf echten Geräten die Regel, nicht die
         Ausnahme). Deshalb zeichnet Touch nur im Pen-Modus: die Einladung
         ist ein Button, ihr Tipp sperrt das Scrollen (data-pen) und der
         Finger zeichnet 1:1, mehrere Striche, bis „done" den Modus beendet.
         Außerhalb des Modus bleibt jede Berührung natives Scrollen. */
      invite.textContent = touchInk
        ? "hold the paper to draw"
        : "draw something, or write something? press and drag";
      if (touchInk) {
        /* Der Tipp ist der einzige Weg in den Modus — also ein echtes
           Steuerelement (Role/Fokus/Label), kein aria-versteckter Dekor. */
        invite.removeAttribute("aria-hidden");
        invite.setAttribute("role", "button");
        invite.setAttribute("tabindex", "0");
        invite.setAttribute("aria-label", "Enter drawing mode and draw with a finger; the page pauses scrolling while you draw. Holding the paper directly also starts drawing.");
      }
      document.body.appendChild(invite);
      const hideInvite = () => {
        if (invite.hasAttribute("data-on")) invite.removeAttribute("data-on");
      };
      const editableActive = () => {
        const el = document.activeElement;
        return !!el && el.matches("input, textarea, select, [contenteditable='true']");
      };
      /* F-A „Einladung in die Marginalie": die Einladung sucht sich einen
         freien Platz am Blattrand — niemals über laufendem Text. Bevorzugt
         neben der Hand (wenn der Cursor zuletzt im Papier war), sonst rechte
         Marginalspalte, sonst links; Zuflucht: untere rechte Ecke. Blocker =
         Content-Boxen (Cache der Druck-Platzierung, Dokument-Koordinaten)
         plus die h1-Felder, die measureBlockers bewusst auslässt. Einmal pro
         Einblendung — Lese- und Schreibkosten nur im Idle-Moment. */
      const placeInvite = (w: number, h: number, vw: number, vh: number, hasHand: boolean) => {
        const bl = (blockersCache ?? measureBlockers()).map((b) => ({
          top: b.top - scrollY, bottom: b.bottom - scrollY, x: b.x, w: b.w,
        }));
        for (const h1 of document.querySelectorAll("main h1")) {
          const r = h1.getBoundingClientRect();
          if (r.width >= 40 && r.height >= 10) {
            bl.push({ top: r.top, bottom: r.bottom, x: r.x, w: r.width });
          }
        }
        /* Der Sticky-Header ist tatsächliche Kopfluft UND Blocker: er liegt
           über der Einladung (z 5 > 4) und schluckt deren Tap — hinter ihm
           ist der „tap here“-Satz tot. Die alte 64px-Luft reichte nicht,
           das Band ist auf Mobil deutlich höher (dort saß die Einladung
           unkapputbar unter dem Header und jeder Tipp verschwand). */
        let topFloor = 64;
        const headerEl = document.querySelector("header");
        if (headerEl) {
          const hr = headerEl.getBoundingClientRect();
          if (hr.height >= 10) {
            topFloor = M.max(topFloor, hr.bottom + 8);
            bl.push({ top: hr.top, bottom: hr.bottom, x: hr.x, w: hr.width });
          }
        }
        /* Kollision mit 8 px Puffer. */
        const fits = (x: number, y: number) =>
          x >= 12 && y >= topFloor && x + w <= vw - 12 && y + h <= vh - 12 &&
          !bl.some((b) =>
            b.top - 8 < y + h && y - 8 < b.bottom &&
            b.x - 8 < x + w && x - 8 < b.x + b.w);
        const clampX = (x: number) => M.min(M.max(x, 12), M.max(12, vw - w - 12));
        const prefY = hasHand ? lastInkY + 28 : vh * 0.62;
        const xs = hasHand ? [lastInkX + 22, vw - w - 24, 24] : [vw - w - 24, (vw - w) / 2, 24];
        const rows: number[] = [];
        for (let y = 76; y <= vh - h - 16; y += 28) rows.push(y);
        rows.sort((a, b) => M.abs(a - prefY) - M.abs(b - prefY));
        for (const x of xs) {
          const cx = clampX(x);
          for (const y of rows) {
            if (fits(cx, y)) return { x: cx, y };
          }
        }
        return { x: clampX(vw - w - 24), y: M.max(topFloor, vh - h - 24) };
      };
      const showInvite = () => {
        idleTimer = 0;
        /* A visible invitation already owns its measured position. Scroll
           events may re-arm the timer, but must not rewrite the same styles
           and invalidate style layout again while the reader is resting. */
        if (invite.hasAttribute("data-on")) return;
        if (!canInk() || inkDrawing || editableActive() || penMode) return;
        if (introLive()) {
          /* Intro steht noch: kurz später wieder versuchen (Fade + Abbau
             dauern ~0.5s nach dem Brandakt). */
          idleTimer = window.setTimeout(showInvite, 800);
          return;
        }
        /* F-A: freien Randplatz suchen statt fester Bildmitte — die alte
           Position (vh 0.62 ohne Hand) saß mitten im Hero-Absatz. Breite
           UND Höhe messen (der Satz ist auf dem Handy zweizeilig). */
        invite.style.left = "0px";
        invite.style.top = "0px";
        const w = invite.offsetWidth;
        const h = invite.offsetHeight;
        const vw = document.documentElement.clientWidth;
        const vh = document.documentElement.clientHeight;
        const hasHand = !Number.isNaN(lastInkX);
        const spot = placeInvite(w, h, vw, vh, hasHand);
        invite.style.left = `${M.round(spot.x)}px`;
        invite.style.top = `${M.round(spot.y)}px`;
        invite.setAttribute("data-on", "true");
      };
      const armIdle = () => {
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = window.setTimeout(showInvite, INK_IDLE_MS);
      };
      const endStroke = () => {
        if (!inkDrawing) return;
        inkDrawing = false;
        document.documentElement.removeAttribute("data-inking");
        stage?.endInk();
        /* Touch kennt kein pointermove nach dem Tipp — ohne dieses Re-Arm
           würde die Einladung nach dem ersten Tipp nie wiederkommen. */
        armIdle();
      };
      /* -------- Pen-Modus (nur Touch) --------
         Ein Tipp auf die Einladung macht die Seite zur Zeichenfläche:
         data-pen sperrt das Scrollen (CSS: overflow + touch-action), der
         Finger zeichnet 1:1, Strich um Strich. Beendet wird über den
         „done"-Chip, Escape oder Fenster-Blur — danach armiert sich die
         Einladung wie gewohnt neu. Maus-Geräte sehen davon nichts. */
      let penMode = false;
      const penDone = touchInk ? document.createElement("button") : null;
      if (penDone) {
        penDone.type = "button";
        penDone.className = styles.inkDone;
        penDone.textContent = "drawing — tap to finish";
        document.body.appendChild(penDone);
      }
      const enterPen = () => {
        if (penMode || !canInk() || inkDrawing) return;
        penMode = true;
        if (idleTimer) {
          clearTimeout(idleTimer);
          idleTimer = 0;
        }
        hideInvite();
        document.documentElement.setAttribute("data-pen", "");
        /* Scroll-Fade sofort abschließen: beginInk verweigert sonst still
           für 850 ms — genau dann tippt ein Nutzer „zeichnen" nach dem
           Anscrollen, und der erste Strich wäre unsichtbar. */
        stage?.resetInk();
        penDone?.setAttribute("data-on", "true");
      };
      const exitPen = () => {
        if (!penMode) return;
        penMode = false;
        document.documentElement.removeAttribute("data-pen");
        penDone?.removeAttribute("data-on");
        endStroke();
        armIdle();
      };
      if (penDone) penDone.addEventListener("click", exitPen);
      const onInviteActivate = (e: Event) => {
        e.preventDefault();
        enterPen();
      };
      if (touchInk) {
        invite.addEventListener("click", onInviteActivate);
        invite.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") onInviteActivate(e);
        });
      }
      const inkTargetOk = (t: EventTarget | null) =>
        t instanceof Element &&
        !t.closest("a, button, input, textarea, select, label, summary, [contenteditable='true'], [role='button']");
      /* -------- Touch-Direkteinstieg: halten = zeichnen --------
         Der natürliche Instinkt ist „Finger auflegen und halten“. Ein stiller
         Halter (~400 ms, < 9 px Drift) ist vom Scrollen eindeutig trennbar
         (Scrollen braucht Bewegung) und startet Pen-Modus + Strich genau am
         Finger. Wischen bricht das Fenster ab (onInkMove), Tippen und
         Loslassen ebenso. Während des Fensters blockt data-inkarm die iOS-
         Textauswahl samt Copy-Callout — genau der „kopierte Text“, den ein
         Long-Press auf dem Papier sonst auslöst. Links/Buttons armieren nie
         (deren Zeig klappt vor der Arm-Phase). */
      const INK_HOLD_MS = 400;
      const INK_HOLD_MOVE = 9;
      let holdTimer = 0;
      let holdX = 0;
      let holdY = 0;
      const armHold = (on: boolean) => {
        if (on) document.documentElement.setAttribute("data-inkarm", "");
        else document.documentElement.removeAttribute("data-inkarm");
      };
      const cancelHold = () => {
        if (holdTimer) {
          window.clearTimeout(holdTimer);
          holdTimer = 0;
        }
        armHold(false);
      };
      const fireHold = () => {
        holdTimer = 0;
        armHold(false);
        enterPen();
        if (!penMode) return; /* Sicherheitsnetz, falls enterPen verweigert. */
        /* Haptische Quittung fürs Arming (Android; iOS ignoriert vibrate) —
           der Modus beginnt ohne sichtbares UI-Ändern, der Tick bestätigt
           den Halte-Impuls. */
        try {
          navigator.vibrate?.(8);
        } catch {
          /* Geräte ohne Vibration: still. */
        }
        inkDrawing = true;
        document.documentElement.setAttribute("data-inking", "");
        lastInkX = holdX;
        lastInkY = holdY;
        stage?.beginInk(holdX, holdY + window.scrollY);
        kickLoop();
      };
      const onInkDown = (e: PointerEvent) => {
        if (!canInk() || inkDrawing) return;
        if (e.pointerType === "mouse" && e.button !== 0) return;
        /* Jede Berührung außerhalb der Einladung verdrängt sie — sie steht
           nie zwischen Hand und UI (Menü, Links, Buttons). Nur ihr eigener
           Tipp reicht durch (click → Pen-Modus). */
        const t = e.target instanceof Element ? e.target : null;
        if (t && !invite.contains(t)) hideInvite();
        if (t && !inkTargetOk(t)) {
          armIdle();
          return;
        }
        /* Touch draußen im Pen-Modus: Halte-Fenster armieren — 400 ms still
           = zeichnen. Wischen/Tippen bleiben natives Scrollen bzw. nichts. */
        if (e.pointerType !== "mouse" && !penMode) {
          holdX = e.clientX;
          holdY = e.clientY;
          armHold(true);
          holdTimer = window.setTimeout(fireHold, INK_HOLD_MS);
          return;
        }
        inkDrawing = true;
        hideInvite();
        if (idleTimer) {
          clearTimeout(idleTimer);
          idleTimer = 0;
        }
        /* Auswahl-Segen aus, Fadenkreuz an — nur solange gezeichnet wird. */
        document.documentElement.setAttribute("data-inking", "");
        /* preventDefault: Maus (Textauswahl-Drag) und Pen-Modus (Touch —
           unterdrückt Kompatibilitäts-Maus-Events; das Scrollen selbst ist
           über data-pen CSS gesperrt). */
        if (e.pointerType === "mouse" || penMode) e.preventDefault();
        /* Auch der bloße Tipp setzt die Hand-Verankerung — sonst kehrt die
           Einladung nach einem Touch-Tipp in der Bildmitte statt neben dem
           Punkt wieder (Touch feuert kein pointermove nach). */
        lastInkX = e.clientX;
        lastInkY = e.clientY;
        stage?.beginInk(e.clientX, e.clientY + window.scrollY);
        kickLoop();
      };
      const onInkMove = (e: PointerEvent) => {
        /* Fingerbewegung im Halte-Fenster = Scroll-Intent, kein Zeichnen. */
        if (holdTimer && M.hypot(e.clientX - holdX, e.clientY - holdY) > INK_HOLD_MOVE) cancelHold();
        lastInkX = e.clientX;
        lastInkY = e.clientY;
        hideInvite();
        armIdle();
        if (!inkDrawing || !stage) return;
        /* 1:1: dokumentverankerte Höhe direkt aus dem Event, wie bei der
           Falte — kein Mischen mit dem Render-y. */
        stage.extendInk(e.clientX, e.clientY + window.scrollY);
        kickLoop();
      };
      const onInkScroll = () => {
        cancelHold();
        hideInvite();
        /* Pen-Modus scrollt nicht (data-pen); ein vereinzelt durchsackendes
           Scroll-Event (iOS Rubber-Band) darf die frische Zeichnung nicht
           ausblenden. */
        if (penMode) return;
        armIdle();
        /* Scrollen während eines Strichs beendet ihn — die Zeichnung bleibt
           als Fragment stehen und blendet aus, statt am Papier zu kleben. */
        endStroke();
        stage?.fadeInk();
      };
      const onInkKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") exitPen();
        cancelHold();
        hideInvite();
        armIdle();
      };
      const onInkBlur = () => {
        cancelHold();
        hideInvite();
        endStroke();
        exitPen();
      };
      const onInkUp = () => {
        cancelHold();
        endStroke();
      };
      addEventListener("pointerdown", onInkDown);
      addEventListener("pointermove", onInkMove, { passive: true });
      addEventListener("pointerup", onInkUp, { passive: true });
      addEventListener("pointercancel", onInkUp, { passive: true });
      addEventListener("scroll", onInkScroll, { passive: true });
      addEventListener("keydown", onInkKey, { passive: true });
      addEventListener("blur", onInkBlur);
      /* Erstes Laden: auch wer nichts tut, steht kurz Still — die Einladung
         kommt aus sich heraus, verankert in der unteren Bildmitte. */
      armIdle();
      cleanups.push(() => {
        if (idleTimer) clearTimeout(idleTimer);
        removeEventListener("pointerdown", onInkDown);
        removeEventListener("pointermove", onInkMove);
        removeEventListener("pointerup", onInkUp);
        removeEventListener("pointercancel", onInkUp);
        removeEventListener("scroll", onInkScroll);
        removeEventListener("keydown", onInkKey);
        removeEventListener("blur", onInkBlur);
        cancelHold();
        document.documentElement.removeAttribute("data-inking");
        document.documentElement.removeAttribute("data-pen");
        document.documentElement.removeAttribute("data-inkarm");
        invite.remove();
        penDone?.remove();
      });
      /* The shared resize listener above refreshes the cached range first, so
         onScroll here re-reads the target against the new document height. */
      addEventListener("resize", onScroll);
      render(shown, false, performance.now());
      cleanups.push(() => {
        removeEventListener("scroll", onScroll);
        removeEventListener("resize", onScroll);
        penLayer.remove();
        /* gefaltetes Protokoll: Drucks, Tinte, Stempel, Stage zurückbauen —
           StrictMode-Doppel-Mount darf nichts hinterlassen. */
        for (const pr of prints) pr.wrap.remove();
        if (inkLayer) inkLayer.textContent = "";
        if (stampsLayer) stampsLayer.textContent = "";
        if (stage) {
          stage.dispose();
          stage = null;
        }
        relayoutMap = () => {};
        qc.textContent = "";
        bgs.appendChild(qc); /* g#qc wandert für den Kontakt-Use zurück */
        delete (window as unknown as { __fold?: unknown }).__fold;
        delete htmlEl.dataset.foldP;
        delete htmlEl.dataset.foldShown;
        delete htmlEl.dataset.foldF;
      });
    } else {
      pgE?.style.setProperty("transform", "scaleX(0)");
    }

    /* ---------------- native scrolling ---------------- */
    /* Never cancel wheel events here. Trackpads and mouse wheels keep their
       native momentum, and nested scroll regions keep their own gesture.
       The pencil still eases toward scroll progress in the frame loop below;
       that is drawing catch-up, not a second scroll controller. */

    /* ---------------- figure engine (IO + hover replay) ---------------- */
    /* Rückportal (Teil II, Schritt 14): der Provider setzt den Knick-Anker
       bereits vor dem First Paint; sobald das Layout final ist (Fonts!),
       zieht diese Einmal-Korrektur nach und räumt das Flag weg. Der
       Faltzustand ist eine reine Funktion des Scrolls — das Ankommen am
       Knick ist damit deterministisch. */
    const settleFoldAnchor = () => {
      const w = window as unknown as { __ephemoraFoldAnchor?: { id: string; at: number } };
      const pending = w.__ephemoraFoldAnchor;
      if (!pending) return;
      if (Date.now() - pending.at > FOLD_ANCHOR_MAX_AGE_MS) {
        delete w.__ephemoraFoldAnchor;
        return;
      }
      const el = document.getElementById(pending.id);
      if (!el) return;
      const maxScroll = M.max(0, document.documentElement.scrollHeight - innerHeight);
      const target = M.max(0, M.min(maxScroll, M.round(
        el.getBoundingClientRect().top + scrollY
          - innerHeight * FOLD_ANCHOR_OFFSET
          - innerHeight * FOLD_ANCHOR_LIFT,
      )));
      if (M.abs(scrollY - target) > 1) window.scrollTo({ top: target, behavior: "auto" });
      delete w.__ephemoraFoldAnchor;
    };
    settleFoldAnchor();

    /* ---------------- readable text reveals ---------------- */
    /* Text never follows the scroll writer. The helper owns its observers and
       restores the original DOM on StrictMode cleanup; pencil drawings keep
       their own drawOnce/Stift-Scrub engine below. */
    const disposeTextReveals = setupTextReveals({
      motionReduce,
      onLayout: refreshDocMetrics,
      onFontsReady: settleFoldAnchor,
      srOnlyClass: styles.srOnly,
    });
    cleanups.push(disposeTextReveals);

    /* Figures keep their own draw-once observer. Text and content blocks are
       owned by setupTextReveals above, so no target has two reveal systems. */
    const figMounts = new Map<SVGSVGElement, Mounted[]>();
    const pendingFigures = new Set<SVGSVGElement>();

    function revealFigure(el: SVGSVGElement) {
      if (!pendingFigures.has(el)) return;
      const mounted = figMounts.get(el);
      if (!mounted) return;
      pendingFigures.delete(el);
      io.unobserve(el);
      drawOnce(mounted, motionReduce() ? 1 : undefined);
      el.setAttribute("data-on", "true");
    }

    const io = new IntersectionObserver(
      (es) => {
        const hits = es
          .filter((e) => e.isIntersecting)
          .sort(
            (a, b) =>
              a.boundingClientRect.top - b.boundingClientRect.top ||
              a.boundingClientRect.left - b.boundingClientRect.left,
          );
        hits.forEach((e) => revealFigure(e.target as SVGSVGElement));
      },
      { threshold: 0.18, rootMargin: "0px 0px -6% 0px" },
    );

    const mountFigure = (el: SVGSVGElement, strokes: BuiltStroke[]) => {
      el.textContent = "";
      const mounted = mountStrokes(el, strokes, { singlePass: LOW });
      figMounts.set(el, mounted);
      pendingFigures.add(el);
      io.observe(el);
      const replay = () => {
        if (motionReduce()) return;
        if (pendingFigures.has(el)) {
          revealFigure(el);
          return;
        }
        for (const m of mounted) {
          m.done = false;
          m.g.removeAttribute("data-done");
          for (const l of m.lates) l.style.opacity = "0";
        }
        drawOnce(mounted, motionReduce() ? 1 : 700);
      };
      /* A cursor passing through the 2×2 card grid would otherwise re-draw
         the figure on every card: a short dwell fires the replay only when
         the pointer actually rests on the host. Keyboard focus stays
         immediate — it is an explicit visit. */
      let dwell = 0;
      const onEnter = () => {
        if (motionReduce() || dwell) return;
        dwell = window.setTimeout(() => {
          dwell = 0;
          replay();
        }, 250);
      };
      const onLeave = () => {
        if (dwell) {
          clearTimeout(dwell);
          dwell = 0;
        }
      };
      const host = el.closest("[data-fig-host]") ?? el;
      host.addEventListener("pointerenter", onEnter);
      host.addEventListener("pointerleave", onLeave);
      host.addEventListener("focusin", replay);
      cleanups.push(() => {
        onLeave();
        host.removeEventListener("pointerenter", onEnter);
        host.removeEventListener("pointerleave", onLeave);
        host.removeEventListener("focusin", replay);
        io.unobserve(el);
      });
    };

    document.querySelectorAll<SVGSVGElement>("[data-fig]").forEach((el) => {
      mountFigure(el, buildProductFig(el.dataset.fig ?? "cell"));
    });

    const diag = document.getElementById("philosophyDiagram") as SVGSVGElement | null;
    if (diag) mountFigure(diag, buildPhilosophyDiagram());
    const pipeline = document.getElementById("pipelineDiagram") as SVGSVGElement | null;
    if (pipeline) mountFigure(pipeline, buildPipelineFig());

    /* IntersectionObserver can miss a figure during a fast scroll or anchor
       jump. Once its reading line has been passed, finish it as well, so a
       skipped figure is never left blank when the reader comes back. */
    let figureScrollRaf = 0;
    const revealSkippedFigures = () => {
      if (!pendingFigures.size || figureScrollRaf) return;
      figureScrollRaf = requestAnimationFrame(() => {
        figureScrollRaf = 0;
        for (const el of [...pendingFigures]) {
          if (el.getBoundingClientRect().top < innerHeight * 0.94) revealFigure(el);
        }
      });
    };
    addEventListener("scroll", revealSkippedFigures, { passive: true });
    revealSkippedFigures();
    cleanups.push(() => {
      removeEventListener("scroll", revealSkippedFigures);
      if (figureScrollRaf) cancelAnimationFrame(figureScrollRaf);
      pendingFigures.clear();
      io.disconnect();
    });

    /* Lazy frame loop: only runs while the hand is catching up with the
       scroll (or a replay is in flight). Idle pages cost no frames. */
    let loopOn = false;
    let raf = 0;
    let lastT = 0;
    const kickLoop = () => {
      if (!loopOn) {
        loopOn = true;
        raf = requestAnimationFrame(tick);
      }
    };
    const stopLoop = () => {
      loopOn = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };
    const tick = (t: number) => {
      const dt = lastT ? M.min(64, M.max(1, t - lastT)) : 16.7;
      lastT = t;
      if (motionReduce()) {
        /* D10: entfaltet, statisch — kein Catch-up, keine Staub-Physik. */
        shown = 1;
        render(1, false, t);
        stopLoop();
        return;
      }
      /* Staub-Physik tickt weiter, solange Partikel leben (D5: eine Uhr). */
      const dustOn = !!stage?.dustAlive;
      if (dustOn && stage) stage.tickDust(dt / 1000);
      /* Nachfeder-Uhren (Vorschlag 1): ~320 ms pro Knick. Endet eine Uhr in
         diesem Tick, bleibt ein Sauber-Paint übrig, das den ruhenden Zustand
         zeichnet (der letzte Ausschlag ist sonst noch sichtbar). */
      let anySettle = false;
      let settleEnded = false;
      for (let k = 0; k < 6; k += 1) {
        if (settle[k] < 0) continue;
        settle[k] += dt;
        if (settle[k] >= 320) {
          settle[k] = -1;
          settleEnded = true;
        } else {
          anySettle = true;
        }
      }
      settleActive = anySettle;
      settleSettled = settleEnded;
      /* Faltung: die Tinte folgt dem Scrollfortschritt mit einer ruhigeren
         Zeitkonstante. So bleibt die Macro-Zeichnung sichtbar, statt nach
         jedem Wheel-Notch in einem Blitz zu enden. */
      const d = tgt.p - shown;
      if (M.abs(d) > 0.001) {
        shown += d * (1 - M.exp(-dt / INK_CATCH_UP_MS));
        if (M.abs(tgt.p - shown) <= 0.0012) shown = tgt.p;
        render(shown, true, t);
      } else if (shown !== tgt.p) {
        shown = tgt.p;
        render(shown, false, t); /* rest: pencil lifts off */
      } else if (dustOn) {
        render(shown, false, t); /* lebender Staub hält die Uhr wach */
      } else if (settleActive || settleSettled || (stage !== null && stage.themeFadeAlive)) {
        render(shown, false, t); /* Nachfedern oder Theme-Fade hält die Uhr wach */
      } else if (stage !== null && stage.creasesAlive) {
        render(shown, false, t); /* verflachende Cursor-Falten halten die Uhr wach */
      } else if (stage !== null && (stage.inkAlive || stage.inkNeedsFrame)) {
        render(shown, false, t); /* Freihand-Tinte: frische Punkte, Fade-Ausklang */
      } else {
        /* Stop the loop once fold, ink and dust all reach their targets. */
        stopLoop();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    cleanups.push(() => {
      stopLoop();
    });

    /* Reduced motion (D10): komplett entfaltet, ohne Animation — der Zustand
       hängt nicht am Scroll; die Stempel setzt der Karten-Block oben sofort. */
    if (motionReduce()) {
      shown = 1;
      tgt = { p: 1 };
      render(1, false, performance.now());
    }

    /* ---------------- navigation: active section + mobile menu ---------------- */
    /* The skip link must not ride the page-wide smooth scroll: keyboard
       users get an instant jump and real focus on <main>. */
    const skipLink = document.querySelector<HTMLAnchorElement>("a[href='#main']");
    const mainEl = document.getElementById("main");
    if (skipLink && mainEl) {
      mainEl.setAttribute("tabindex", "-1");
      const onSkip = (e: MouseEvent) => {
        e.preventDefault();
        mainEl.scrollIntoView({ behavior: "instant", block: "start" });
        mainEl.focus({ preventScroll: true });
        history.replaceState(null, "", "#main");
      };
      skipLink.addEventListener("click", onSkip);
      cleanups.push(() => skipLink.removeEventListener("click", onSkip));
    }
    const header = document.querySelector("header");
    const menuBtn = document.getElementById("menuBtn");
    const onMenu = () => {
      if (!header) return;
      const open = header.getAttribute("data-menu") === "open";
      header.setAttribute("data-menu", open ? "closed" : "open");
      menuBtn?.setAttribute("aria-expanded", String(!open));
    };
    const onMenuKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && header?.getAttribute("data-menu") === "open") onMenu();
    };
    menuBtn?.addEventListener("click", onMenu);
    document.addEventListener("keydown", onMenuKey);
    header?.querySelectorAll('nav a[href^="#"]').forEach((a) =>
      a.addEventListener("click", () => {
        if (header.getAttribute("data-menu") === "open") onMenu();
      }),
    );
    cleanups.push(() => {
      menuBtn?.removeEventListener("click", onMenu);
      document.removeEventListener("keydown", onMenuKey);
    });

    const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('nav a[href^="#"]'));
    const sections = links
      .map((a) => document.getElementById((a.getAttribute("href") ?? "").slice(1)))
      .filter((el): el is HTMLElement => !!el);
    /* Highlight the section currently crossing the upper-middle band of the
       viewport; clear the highlight when nothing is in band (e.g. the hero). */
    const markNav = () => {
      const band = innerHeight * 0.42;
      let current: string | null = null;
      for (const s of sections) {
        const r = s.getBoundingClientRect();
        if (r.top <= band && r.bottom > band) {
          current = `#${s.id}`;
          break;
        }
      }
      for (const a of links) {
        const on = a.getAttribute("href") === current;
        if (on) a.setAttribute("aria-current", "true");
        else a.removeAttribute("aria-current");
      }
    };
    let navRaf = 0;
    const scheduleNav = () => {
      if (navRaf) return;
      navRaf = requestAnimationFrame(() => {
        navRaf = 0;
        markNav();
      });
    };
    addEventListener("scroll", scheduleNav, { passive: true });
    addEventListener("resize", scheduleNav);
    markNav();
    cleanups.push(() => {
      removeEventListener("scroll", scheduleNav);
      removeEventListener("resize", scheduleNav);
      if (navRaf) cancelAnimationFrame(navRaf);
    });

    return () => cleanups.forEach((fn) => fn());
  }, []);

  return null;
}
