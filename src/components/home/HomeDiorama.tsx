"use client";

import { useEffect, useMemo, useRef } from "react";
import { buildHomeDiorama, HOME_DIORAMA_VIEW_BOX } from "./homeDioramaDrawing";
import styles from "./home-diorama.module.css";

function clamp(value: number, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value));
}

function smoothstep(from: number, to: number, value: number) {
  if (to <= from) return value >= to ? 1 : 0;
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
}

/* A native sticky scroll chapter: the track supplies scroll distance, the
   stage stays below the header, and scroll progress inks the drawing. At 100%
   the stage releases and the following TRACE content continues normally. */
export default function HomeDiorama() {
  const trackRef = useRef<HTMLElement>(null);
  const strokes = useMemo(() => buildHomeDiorama(), []);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const groups = Array.from(track.querySelectorAll<SVGGElement>("g[data-diorama-stroke]"));
    const runtime = groups.map((group, strokeIndex) => ({
      passes: Array.from(group.querySelectorAll<SVGPathElement>("path[data-diorama-pass]")).map(
        (el, passIndex) => ({ el, pass: strokes[strokeIndex].passes[passIndex] }),
      ),
    }));
    const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const reduce = () => reduceQuery.matches || document.documentElement.dataset.motion === "reduce";
    let raf = 0;

    const paint = (value: number) => {
      const progress = clamp(value);
      /* Fractional layout pixels can leave the final scroll position a few
         thousandths short even though the track has released. */
      const settledProgress = progress >= 0.999 ? 1 : progress;
      const count = runtime.length;
      runtime.forEach((stroke, strokeIndex) => {
        const start = count <= 1 ? 0 : (strokeIndex / (count - 1)) * 0.78;
        const end = Math.min(1, start + 0.22);
        const local = clamp((settledProgress - start) / Math.max(0.0001, end - start));
        const main = stroke.passes[0];
        if (main) {
          const dash = `${local.toFixed(4)} 1`;
          if (main.el.style.strokeDasharray !== dash) main.el.style.strokeDasharray = dash;
          /* A zero-length dash with a round linecap still paints a dot.
             Hide the whole path until its drawing window has actually started. */
          const opacity = local > 0 ? main.pass.o.toFixed(4) : "0";
          if (main.el.style.opacity !== opacity) main.el.style.opacity = opacity;
        }
        stroke.passes.slice(1).forEach(({ el, pass }) => {
          const opacity = (smoothstep(0.78, 1, local) * pass.o).toFixed(4);
          if (el.style.opacity !== opacity) el.style.opacity = opacity;
        });
      });
    };

    const update = () => {
      raf = 0;
      const mode = reduce() ? "static" : "pinned";
      const modeChanged = track.dataset.diorama !== mode;
      if (modeChanged) track.dataset.diorama = mode;
      if (mode === "static") {
        paint(1);
        return;
      }
      const header = document.querySelector<HTMLElement>("header");
      const headerHeight = header?.offsetHeight ?? 73;
      track.style.setProperty("--diorama-header-h", `${headerHeight}px`);
      const bounds = track.getBoundingClientRect();
      const stageHeight =
        track.firstElementChild?.getBoundingClientRect().height ?? window.innerHeight;
      const range = Math.max(1, bounds.height - stageHeight);
      const pinStart = bounds.top + window.scrollY - headerHeight;
      paint((window.scrollY - pinStart) / range);
      /* The fold model owns document metrics too. Refresh it once after the
         pinned height has taken effect; subsequent updates stay local. */
      if (modeChanged) {
        window.requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
      }
    };
    const schedule = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };
    const onMotionChange = () => schedule();
    const motionObserver = new MutationObserver(onMotionChange);
    motionObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-motion"],
    });

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("load", schedule, { once: true });
    reduceQuery.addEventListener("change", onMotionChange);

    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("load", schedule);
      reduceQuery.removeEventListener("change", onMotionChange);
      motionObserver.disconnect();
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [strokes]);

  return (
    <section ref={trackRef} className={styles.track} data-home-diorama="" aria-label="Execution diorama">
      <div className={styles.stage}>
        <figure className={styles.figure}>
          <svg
            className={styles.svg}
            viewBox={HOME_DIORAMA_VIEW_BOX}
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-labelledby="home-diorama-title home-diorama-description"
          >
            <title id="home-diorama-title">A pencil-drawn execution diorama</title>
            <desc id="home-diorama-description">
              A code sheet enters an isometric execution boundary. A signed record leaves the boundary.
            </desc>
            {/* B9: the fold shows blank paper until the scroll inks this
                chapter. The same geometry underneath as a static pencil
                underlay (opacity scaled from the ink's own hierarchy) reads
                as a sketch waiting to be drawn; at full reveal the ink
                covers it exactly — same d, same width. */}
            <g aria-hidden="true" className={styles.ghost}>
              {strokes.map((stroke, strokeIndex) =>
                stroke.passes.map((pass, passIndex) => (
                  <path
                    key={`${strokeIndex}-${passIndex}`}
                    d={pass.d}
                    strokeWidth={pass.w * 1.35}
                    style={{ opacity: pass.o * 0.12 }}
                  />
                )),
              )}
            </g>
            {strokes.map((stroke, strokeIndex) => (
              <g key={strokeIndex} data-diorama-stroke="" data-kind={stroke.kind}>
                {stroke.passes.map((pass, passIndex) => (
                  <path
                    key={passIndex}
                    d={pass.d}
                    pathLength="1"
                    data-diorama-pass=""
                    className={styles.stroke}
                    style={{
                      strokeWidth: pass.w * 1.35,
                      opacity: 0,
                      strokeDasharray: passIndex === 0 ? "0 1" : `${pass.win[1] - pass.win[0]} 1`,
                      strokeDashoffset: passIndex === 0 ? 0 : -pass.win[0],
                    }}
                  />
                ))}
              </g>
            ))}
          </svg>
          <figcaption className={styles.caption}>Code in. Limits hold. Record out.</figcaption>
        </figure>
      </div>
    </section>
  );
}
