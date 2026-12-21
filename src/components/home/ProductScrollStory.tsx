"use client";

import { useEffect, useMemo, useRef } from "react";
import {
  buildProductDrawing,
  PRODUCT_DRAWING_VIEW_BOX,
  type ProductDrawingId,
} from "./productFigureDrawings";
import { PENCIL_PATHS, PENCIL_ROTATION, PENCIL_SCREEN_SCALE } from "./pencil";
import styles from "./product-pages.module.css";

type ProductId = Exclude<ProductDrawingId, "trace">;
type Beat = { title: string; copy: string };

/* Match the effective graphite weight of the 244px homepage card and keep
   the shared pencil at its homepage screen size inside the larger plate. */
const HOME_FIGURE_STROKE_SCALE = 244 / 200;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function smoothstep(from: number, to: number, value: number) {
  if (to <= from) return value >= to ? 1 : 0;
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}

/* Ein Pass im Scroll-Story-SVG mit Schreib-Cache: Stil-Properties werden nur
   noch bei geänderten (gerundeten) Werten in das DOM geschrieben — vorher
   bekam jeder Pass bei jedem Frame alle Writes neu (19k–62k Attribut-
   Mutationen pro Scrollpass, Long Task 84 ms + rAF-Gap 83 ms auf quburn). */
interface PassRuntime {
  el: SVGPathElement;
  late: boolean;
  base: number;
  winStart: number;
  winEnd: number;
  lastDash: string;
  lastOpacity: string;
}

interface SegmentRuntime {
  group: SVGGElement;
  passes: PassRuntime[];
  main: SVGPathElement;
  /* Geometrische Länge des Hauptpfads, einmal beim Mount gemessen — der
     Stift-Block brauchte sie vorher pro Frame via getTotalLength(). */
  geoLen: number;
  kind: string;
  phase: number;
  weight: number;
  start: number;
  end: number;
  lastK: number;
  lastInk: number;
  lastState: string;
}

export default function ProductScrollStory({
  id,
  title,
  lead,
  beats,
}: {
  id: ProductId;
  title: string;
  lead: string;
  beats: Beat[];
}) {
  const gridRef = useRef<HTMLDivElement>(null);
  const figureRef = useRef<HTMLElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const penRef = useRef<SVGGElement>(null);
  const strokes = useMemo(() => buildProductDrawing(id), [id]);

  useEffect(() => {
    const grid = gridRef.current;
    const figure = figureRef.current;
    const svg = svgRef.current;
    const pen = penRef.current;
    if (!grid || !figure || !svg || !pen) return;

    /* LOW-Modus wie auf der Startseite (TrustHomeScripts): auf schmalen oder
       speicherarmen Geräten nur der Hauptstrich je Gruppe — die späten
       Druck-Pässe sind die teuerste Masse (quburn: 894 → 298 Pässe) und bei
       390 px kaum sichtbar. Die Konstruktionslinien bleiben hier bewusst
       erhalten (eine Figur je Seite, anders als die sechs Karten-Drucke der
       Startseite). ?fullpencil erzwingt Volllauf fürs Review. */
    const FORCE_FULL = window.location.search.includes("fullpencil");
    const LOW =
      !FORCE_FULL &&
      (window.matchMedia("(max-width: 820px)").matches ||
        ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 2);
    if (LOW) {
      svg.querySelectorAll('[data-draw-pass][data-late="true"]').forEach((el) => el.remove());
    }

    const strokeGroups = Array.from(svg.querySelectorAll<SVGGElement>("[data-draw-stroke]"));
    const beatsEls = Array.from(grid.querySelectorAll<HTMLElement>("[data-story-beat]"));
    const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;

    const lift = 24;
    const phasePause = 115;
    const weighted = strokeGroups.map((group) => {
      const passes = Array.from(group.querySelectorAll<SVGPathElement>("[data-draw-pass]"));
      return {
        group,
        passes,
        kind: group.dataset.kind ?? "main",
        phase: Number(group.dataset.phase ?? 0),
        len: Number(group.dataset.length ?? 1),
        weight:
          Math.max(Number(group.dataset.length ?? 1), 22) *
            (group.dataset.kind === "construction" ? 0.4 : group.dataset.kind === "correction" ? 0.85 : 1) +
          (group.dataset.kind === "construction" ? 0 : lift),
      };
    });
    /* Timeline-Fix: Pausen je TATSÄCHEM Phasenwechsel zählen. Die Builder
       senden Phasen nicht monoton (…4→1→4); vorher ging total von
       unique-Phasen−1 aus, die Timeline lief über 1 hinaus und die letzten
       Striche (start > 1) wurden nie gezeichnet — mit und ohne Reduced
       Motion (skyline 4, cell 5 Striche dauerhaft „future“/0.008). */
    let transitions = 0;
    for (let i = 1; i < weighted.length; i += 1) {
      if (weighted[i].phase !== weighted[i - 1].phase) transitions += 1;
    }
    const total = weighted.reduce((sum, path) => sum + path.weight, 0) + transitions * phasePause;
    let cursor = 0;
    let previousPhase: number | null = null;
    const segments: SegmentRuntime[] = weighted.map((path) => {
      if (previousPhase !== null && path.phase !== previousPhase) cursor += phasePause;
      const start = cursor / total;
      cursor += path.weight;
      const end = cursor / total;
      previousPhase = path.phase;
      const main = path.passes[0];
      return {
        group: path.group,
        passes: path.passes.map((el) => ({
          el,
          late: el.dataset.late === "true",
          base: Number(el.dataset.baseOpacity ?? 0.4),
          winStart: Number(el.dataset.windowStart ?? 0),
          winEnd: Number(el.dataset.windowEnd ?? 1),
          lastDash: "",
          lastOpacity: "",
        })),
        main,
        geoLen: main ? main.getTotalLength() : 1,
        kind: path.kind,
        phase: path.phase,
        weight: path.weight,
        start,
        end,
        lastK: -1,
        lastInk: -1,
        lastState: "",
      };
    });
    /* Statische Pass-Geometrie einmalig setzen (vorher pro Frame neu):
       späte Pässe tragen ihr festes Druckfenster als Dash, Hauptpässe
       zeichnen von 0. */
    for (const segment of segments) {
      for (const pass of segment.passes) {
        if (pass.late) {
          pass.lastDash = `${Math.max(0.001, pass.winEnd - pass.winStart)} 1`;
          pass.el.style.strokeDasharray = pass.lastDash;
          pass.el.style.strokeDashoffset = String(-pass.winStart);
          pass.lastOpacity = "0";
          pass.el.style.opacity = "0";
        } else {
          pass.lastDash = "0 1";
          pass.el.style.strokeDashoffset = "0";
        }
      }
    }
    const constructionEnd = Math.max(0, ...segments.filter((path) => path.kind === "construction").map((path) => path.end));
    const firstInkStart = Math.min(Infinity, ...segments.filter((path) => path.phase > 0).map((path) => path.start));

    const applySegment = (segment: SegmentRuntime, k: number) => {
      const kRounded = Math.round(k * 10000) / 10000;
      if (kRounded !== segment.lastK) {
        segment.lastK = kRounded;
        for (const pass of segment.passes) {
          if (pass.late) {
            /* Druck-Pässe erscheinen erst am Ende des Strichs. */
            const opacity = (smoothstep(0.94, 1, k) * pass.base).toFixed(4);
            if (opacity !== pass.lastOpacity) {
              pass.lastOpacity = opacity;
              pass.el.style.opacity = opacity;
            }
          } else {
            const dash = `${kRounded} 1`;
            if (dash !== pass.lastDash) {
              pass.lastDash = dash;
              pass.el.style.strokeDasharray = dash;
            }
          }
        }
        const state = k >= 0.999 ? "complete" : k > 0.001 ? "active" : "future";
        if (state !== segment.lastState) {
          segment.lastState = state;
          segment.group.dataset.state = state;
        }
      }
      /* Konstruktions-Tinte folgt dem Phasen-Fade, nicht dem Strich-Fortschritt. */
      if (segment.kind === "construction") {
        const ink = Math.round((1 - Math.round(currentFade * 1000) / 1000 * 0.76) * 1000) / 1000;
        if (ink !== segment.lastInk) {
          segment.lastInk = ink;
          for (const pass of segment.passes) {
            if (pass.late) continue;
            const opacity = String(pass.base * ink);
            if (opacity !== pass.lastOpacity) {
              pass.lastOpacity = opacity;
              pass.el.style.opacity = opacity;
            }
          }
        }
      }
    };

    /* Konstruktions-Fade hängt am Scroll-Fortschritt, nicht an k — pro Frame
       einmal gerechnet und von applySegment gelesen. */
    let currentFade = 0;

    let lastActiveIndex = -2;
    let lastPenTransform = "";
    let lastPenOpacity = "";
    let penScale = 1;

    const paint = (scrollProgress: number, motion = true) => {
      currentFade = scrollProgress > constructionEnd
        ? smoothstep(constructionEnd, Number.isFinite(firstInkStart) ? firstInkStart : constructionEnd + 0.03, scrollProgress)
        : 0;
      let activeSegment: SegmentRuntime | null = null;

      /* Volle Schleife in beiden Richtungen: Scrubbing rückwärts muss Tinte
         wieder entfernen können. Die Dirty-Checks in applySegment machen das
         billig — ohne Änderung fließt hier kein Write ins DOM. */
      for (const segment of segments) {
        if (segment.end <= scrollProgress) {
          applySegment(segment, 1);
          continue;
        }
        if (segment.start > scrollProgress) {
          applySegment(segment, 0);
          continue;
        }
        applySegment(segment, (scrollProgress - segment.start) / Math.max(0.000001, segment.end - segment.start));
        activeSegment = segment;
      }

      /* Beat-Hervorhebung nur bei Indexwechsel schreiben. */
      const activeIndex =
        motion && scrollProgress > 0 && scrollProgress < 1
          ? Math.min(beatsEls.length - 1, Math.floor(scrollProgress * beatsEls.length))
          : -1;
      if (activeIndex !== lastActiveIndex) {
        lastActiveIndex = activeIndex;
        beatsEls.forEach((article, index) => {
          const active = index === activeIndex;
          article.dataset.active = String(active);
          if (active) article.setAttribute("aria-current", "step");
          else article.removeAttribute("aria-current");
        });
      }

      if (!motion || scrollProgress <= 0.001 || scrollProgress >= 0.999 || !activeSegment) {
        if (lastPenOpacity !== "0") {
          lastPenOpacity = "0";
          pen.style.opacity = "0";
        }
        return;
      }

      const pathLength = activeSegment.geoLen;
      const local = clamp((scrollProgress - activeSegment.start) / (activeSegment.end - activeSegment.start), 0, 1);
      const point = activeSegment.main.getPointAtLength(pathLength * local);
      const transform = `translate(${point.x.toFixed(2)} ${point.y.toFixed(2)}) rotate(${PENCIL_ROTATION}) scale(${penScale.toFixed(4)})`;
      if (transform !== lastPenTransform) {
        lastPenTransform = transform;
        pen.setAttribute("transform", transform);
      }
      if (lastPenOpacity !== "1") {
        lastPenOpacity = "1";
        pen.style.opacity = "1";
      }
    };

    /* Layout-Konstanten nur bei Relayout lesen (Mount/Resize/Fonts/Load/
     Größenänderung) — der Scroll-Frame bleibt eine reine Funktion von
     scrollY, wie auf der Startseite (keine Layout-Lese im Scroll-Betrieb). */
    let viewStart = 0;
    let gridTopDoc = 0;
    let range = 1;
    const measure = () => {
      const gridBounds = grid.getBoundingClientRect();
      const viewBoxScale = svg.getBoundingClientRect().width / (svg.viewBox.baseVal.width || 200) || 1;
      penScale = PENCIL_SCREEN_SCALE / viewBoxScale;
      const top = Number.parseFloat(window.getComputedStyle(figure).top) || 92;
      const available = Math.max(1, gridBounds.height - figure.offsetHeight);
      viewStart = window.innerHeight * 0.72;
      gridTopDoc = gridBounds.top + window.scrollY;
      range = Math.max(1, available + viewStart - top);
    };

    const update = () => {
      raf = 0;
      if (reduceQuery.matches || document.documentElement.dataset.motion === "reduce") {
        paint(1, false);
        return;
      }
      const progress = clamp((viewStart - (gridTopDoc - window.scrollY)) / range, 0, 1);
      paint(progress);
    };
    const schedule = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };
    const remeasure = () => {
      measure();
      schedule();
    };

    measure();
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", remeasure);
    reduceQuery.addEventListener("change", schedule);
    const motionObserver = new MutationObserver(schedule);
    motionObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
    /* Größenänderungen im Story-Grid (Fonts, späte Inhalte) ohne Layout-Lese
       im Frame: der Observer misst nur bei tatsächlicher Änderung. */
    const sizeObserver = new ResizeObserver(remeasure);
    sizeObserver.observe(grid);
    sizeObserver.observe(figure);
    let disposed = false;
    document.fonts?.ready.then(() => {
      if (!disposed) remeasure();
    });
    const onLoad = () => remeasure();
    window.addEventListener("load", onLoad, { once: true });

    return () => {
      disposed = true;
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", remeasure);
      reduceQuery.removeEventListener("change", schedule);
      motionObserver.disconnect();
      sizeObserver.disconnect();
      window.removeEventListener("load", onLoad);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [strokes, beats.length]);

  return (
    <section id="overview" className={`${styles.storySection} ${styles[`story_${id}`]}`} aria-labelledby={`${id}-story-heading`}>
      <div className={styles.storyIntro}>
        <p className={styles.storyIndex}>A closer look</p>
        <h2 id={`${id}-story-heading`}>{title}</h2>
        <p>{lead}</p>
      </div>
      <div className={styles.storyGrid} ref={gridRef}>
        <ol className={styles.storyBeats}>
          {beats.map((beat, index) => (
            <li className={styles.storyBeat} data-story-beat key={beat.title}>
              <span>{String(index + 1).padStart(2, "0")}</span>
              <h3>{beat.title}</h3>
              <p>{beat.copy}</p>
            </li>
          ))}
        </ol>
        <figure className={styles.storyFigure} ref={figureRef} aria-label={`${id} pencil sketch explaining the product`}>
          <svg className={styles.storySketch} viewBox={PRODUCT_DRAWING_VIEW_BOX} role="img" aria-labelledby={`${id}-sketch-title`} ref={svgRef}>
            <title id={`${id}-sketch-title`}>{title}</title>
            <desc>{lead}</desc>
            {strokes.map((stroke, strokeIndex) => (
              <g
                key={`${strokeIndex}-${stroke.phase}`}
                data-draw-stroke
                data-kind={stroke.kind}
                data-phase={stroke.phase}
                data-length={stroke.len.toFixed(2)}
                data-state="future"
              >
                {stroke.passes.map((pass, passIndex) => (
                  <path
                    key={passIndex}
                    d={pass.d}
                    pathLength="1"
                    data-draw-pass
                    data-late={pass.late ? "true" : "false"}
                    data-window-start={pass.win[0]}
                    data-window-end={pass.win[1]}
                    data-base-opacity={pass.o}
                    style={{
                      strokeWidth: pass.w * HOME_FIGURE_STROKE_SCALE,
                      opacity: pass.late ? 0 : pass.o,
                      strokeDasharray: "0 1",
                    }}
                    className={styles.storyStroke}
                  />
                ))}
              </g>
            ))}
            <g
              ref={penRef}
              className={styles.storyPen}
              aria-hidden="true"
              stroke="#3B352B"
              strokeWidth={0.55}
            >
              {PENCIL_PATHS.map((path) => (
                <path key={path.d} d={path.d} fill={path.fill} />
              ))}
            </g>
          </svg>
          <figcaption className={styles.storyCaption}>The pencil follows each part of the explanation.</figcaption>
        </figure>
      </div>
    </section>
  );
}
