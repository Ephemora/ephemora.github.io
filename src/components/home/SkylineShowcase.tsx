"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { publicAssetPath } from "@/lib/site";
import styles from "./product-pages.module.css";
import plate from "./SkylineShowcase.module.css";

/* The gallery: five shots from the current build (0.4.13, 15 Dec 2026),
   hung as plates a visitor can open full-size in a lightbox. Captions stay
   inside the product truth and the marketing briefing's honesty rules — a
   finding is a rule that matched, never a proven exploit; Forge is named
   apart from the city; the live demo shows the sample project. Keyboard:
   ←/→ step, Esc closes; focus returns to the plate that opened the view.
   The lightbox renders through a portal so page-level reveal transforms
   can never re-anchor it. */

const shots = [
  {
    id: "city-demo",
    group: "Skyline",
    file: "product/skyline/city-demo.webp",
    title: "The demo city",
    alt: "Skyline's demo city: districts of buildings with red beacons on the roofs, severity counters and explanation panels.",
    caption:
      "Folders became districts, files became buildings. Red beacons mark findings to review — a rule that matched, not a proven exploit.",
  },
  {
    id: "landing",
    group: "Skyline",
    file: "product/skyline/landing.webp",
    title: "How it starts",
    alt: "Skyline's landing screen with a choose-project-folder button and a demo button.",
    caption:
      "Point Skyline at a local folder or open the demo. No account, no token, no upload, no telemetry.",
  },
  {
    id: "mode-select",
    group: "Skyline",
    file: "product/skyline/mode-select.webp",
    title: "Two doors",
    alt: "Skyline's entry screen offering to explore the city or to build software in Forge.",
    caption:
      "Explore the city or build software — one tool, two clearly separated workspaces.",
  },
  {
    id: "forge-build",
    group: "Forge",
    file: "product/skyline/forge-build.webp",
    title: "Forge — build",
    alt: "Forge's three-dimensional build world with placed blocks, a hotbar of catalog blocks and a test button.",
    caption:
      "163 catalog blocks placed on a 3D build world with a hotbar. Building feels like a game.",
  },
  {
    id: "forge-test",
    group: "Forge",
    file: "product/skyline/forge-test.webp",
    title: "Forge — test",
    alt: "Forge's test view running a demo shop as real components, with green readiness checks and an export button.",
    caption:
      "The preview runs the graph as real React components — desktop or mobile view. Readiness gates the test until the graph is sound.",
  },
] as const;

export default function SkylineShowcase() {
  const [open, setOpen] = useState<number | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const counterRef = useRef<HTMLParagraphElement>(null);
  const count = shots.length;

  const close = useCallback(() => {
    setOpen(null);
    openerRef.current?.focus();
    openerRef.current = null;
  }, []);

  const step = useCallback(
    (delta: number) => {
      setOpen((current) =>
        current === null ? current : (current + delta + count) % count,
      );
    },
    [count],
  );

  useEffect(() => {
    const track = trackRef.current;
    const counter = counterRef.current;
    if (!track) return;

    const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const motionOff =
      reduceQuery.matches || document.documentElement.dataset.motion === "reduce";
    const stage = track.querySelector<HTMLElement>("[data-screen-stage]");
    const plates = Array.from(track.querySelectorAll<HTMLElement>("[data-screen-plate]"));
    if (motionOff || !stage || plates.length === 0) return;

    const header = document.getElementsByTagName("header")[0];
    track.dataset.screens = "pinned";
    if (header) stage.style.setProperty("--screen-header-h", `${header.offsetHeight}px`);

    /* One plate takes over during the first 62% of its zone, then rests
       long enough to read. The next plate follows only after scrolling. */
    const ZONE_TRAVEL = 0.62;
    const ease = (t: number) =>
      t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

    let raf = 0;
    let top = 0;
    let range = 1;
    let last = -1;

    const measure = () => {
      const bounds = track.getBoundingClientRect();
      top = bounds.top + window.scrollY;
      range = Math.max(1, bounds.height - window.innerHeight);
    };

    const write = (plate: HTMLElement, name: "cover" | "under", value: number) => {
      const previous = Number(plate.dataset[name] ?? "NaN");
      if (Number.isFinite(previous) && Math.abs(previous - value) < 0.0015) return;
      plate.dataset[name] = value.toFixed(4);
      plate.style.setProperty(`--${name}`, value.toFixed(4));
    };

    const update = () => {
      raf = 0;
      measure();
      const n = plates.length;
      const p = Math.min(1, Math.max(0, (window.scrollY - top) / range));
      const covers = plates.map((_, i) =>
        i === 0 ? 1 : ease(clamp01((p * n - i) / ZONE_TRAVEL)),
      );
      for (let i = 0; i < n; i += 1) {
        write(plates[i], "cover", covers[i]);
        const under = i + 1 < n ? covers[i + 1] : 0;
        write(plates[i], "under", under);
        const covered = under >= 0.999 ? "true" : "false";
        if (plates[i].dataset.covered !== covered) plates[i].dataset.covered = covered;
      }
      const index = Math.min(n - 1, Math.floor(p * n));
      if (index !== last) {
        last = index;
        plates.forEach((plate, i) => {
          plate.dataset.active = String(i === index);
        });
        if (counter) {
          counter.textContent = `${String(index + 1).padStart(2, "0")} / ${String(n).padStart(2, "0")}`;
        }
      }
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
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", remeasure);
      reduceQuery.removeEventListener("change", schedule);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);

  useEffect(() => {
    if (open === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        step(1);
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        step(-1);
        return;
      }
      if (event.key === "Tab") {
        const focusables = dialogRef.current?.querySelectorAll<HTMLElement>(
          "button, [href]",
        );
        if (!focusables || focusables.length === 0) return;
        const list = Array.from(focusables);
        const index = list.indexOf(document.activeElement as HTMLElement);
        const next = event.shiftKey
          ? (index <= 0 ? list.length - 1 : index - 1)
          : (index === list.length - 1 ? 0 : index + 1);
        event.preventDefault();
        list[next].focus();
      }
    };
    window.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, close, step]);

  const shot = open === null ? null : shots[open];

  return (
    <div className={styles.skylineShowcase}>
      <div className={styles.showcaseTopline}>
        <p>Two workspaces, two tasks</p>
        <span>Skyline city / Forge · v0.4.13</span>
      </div>

      <div className={plate.galleryHead}>
        <p className={plate.lead}>
          Five views from the current build. Open any plate to inspect it
          full-size — the captions tell you what you are looking at.
        </p>
        <a
          className={plate.demoLink}
          href="https://michaels1011.github.io/Ephemora-Skyline/"
          target="_blank"
          rel="noopener noreferrer"
        >
          <span className={plate.demoLabel}>
            Open the live demo <span aria-hidden="true">↗</span>
          </span>
          <small>one click, no install — the sample project</small>
        </a>
      </div>

      <div
        className={styles.screenTrack}
        data-screens="stack"
        ref={trackRef}
        style={{ "--screen-count": count } as CSSProperties}
        role="region"
        aria-label="Skyline and Forge screenshots"
      >
        <div className={styles.screenStage} data-screen-stage="">
          <p className={styles.screenCounter} ref={counterRef} aria-hidden="true">
            01 / {String(count).padStart(2, "0")}
          </p>
          {shots.map((item, index) => (
            <figure
              key={item.id}
              className={styles.screenPlate}
              data-screen-plate=""
              data-active={index === 0 ? "true" : "false"}
              style={{ zIndex: index + 1 } as CSSProperties}
            >
              <div className={styles.plateFrame}>
                <div className={styles.plateClip}>
                  <button
                    type="button"
                    className={plate.open}
                    onClick={(event) => {
                      openerRef.current = event.currentTarget;
                      setOpen(index);
                    }}
                    aria-label={`Enlarge view: ${item.title}`}
                    aria-haspopup="dialog"
                  >
                    <Image
                      className={styles.plateShot}
                      src={publicAssetPath(item.file)}
                      alt={item.alt}
                      width={1280}
                      height={720}
                      sizes="(max-width: 760px) 100vw, 980px"
                      unoptimized
                      loading={index === 0 ? "eager" : "lazy"}
                    />
                    <span className={plate.zoom} aria-hidden="true">
                      Enlarge
                    </span>
                  </button>
                </div>
              </div>
              <figcaption className={`${styles.plateCaption} ${plate.plateCaption}`}>
                <p className={plate.meta}>
                  <span className={plate.index}>
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className={plate.group}>{item.group}</span>
                </p>
                <h3 className={plate.title}>{item.title}</h3>
                <p className={plate.read}>{item.caption}</p>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>

      <ul className={plate.callouts} aria-label="How to read the city">
        <li>
          <span className={plate.calloutTerm}>Folders</span>
          <span className={plate.calloutArrow} aria-hidden="true">→</span>
          <span className={plate.calloutRead}>districts</span>
        </li>
        <li>
          <span className={plate.calloutTerm}>Files</span>
          <span className={plate.calloutArrow} aria-hidden="true">→</span>
          <span className={plate.calloutRead}>buildings</span>
        </li>
        <li>
          <span className={plate.calloutTerm}>Findings</span>
          <span className={plate.calloutArrow} aria-hidden="true">→</span>
          <span className={plate.calloutRead}>red beacons to review</span>
        </li>
      </ul>

      {open !== null &&
        shot !== null &&
        createPortal(
          <div
            className={plate.lightbox}
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${shot.id}-title`}
            ref={dialogRef}
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) close();
            }}
          >
            <figure className={plate.lightboxFigure}>
              <Image
                key={shot.id}
                src={publicAssetPath(shot.file)}
                alt={shot.alt}
                width={2560}
                height={1440}
                sizes="92vw"
                priority
                unoptimized
              />
              <figcaption className={plate.lightboxBar}>
                <span className={plate.lightboxMeta}>
                  <span className={plate.index}>
                    {String((open ?? 0) + 1).padStart(2, "0")} / {String(count).padStart(2, "0")}
                  </span>
                  <span className={plate.group}>{shot.group}</span>
                </span>
                <span className={plate.lightboxText}>
                  <strong id={`${shot.id}-title`}>{shot.title}</strong>
                  <span>{shot.caption}</span>
                </span>
              </figcaption>
            </figure>
            <button
              type="button"
              ref={closeRef}
              className={`${plate.lightboxBtn} ${plate.close}`}
              onClick={close}
              aria-label="Close the enlarged view"
            >
              ×
            </button>
            <button
              type="button"
              className={`${plate.lightboxBtn} ${plate.prev}`}
              onClick={() => step(-1)}
              aria-label="Previous view"
            >
              ‹
            </button>
            <button
              type="button"
              className={`${plate.lightboxBtn} ${plate.next}`}
              onClick={() => step(1)}
              aria-label="Next view"
            >
              ›
            </button>
          </div>,
          document.body,
        )}
    </div>
  );
}
