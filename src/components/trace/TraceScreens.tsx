"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import { publicAssetPath } from "@/lib/site";
import styles from "@/components/home/product-pages.module.css";

/* Screens-Sequenz: acht Tafeln, eine je Bildschirm — der User scrollt durch
   alle acht, bevor die Seite weiterläuft. Erster Akt die helle App, zweiter
   Akt dieselbe App im dunklen Thema (Overview → Feed → Reports → System),
   endend mit „Everything runs locally" kurz vor dem CTA.

   Drei Zustände, bewusst einfach gehalten:
   · Ohne JavaScript und mit prefers-reduced-motion liegen die Tafeln gestapelt
     untereinander, je eine hohe Bildschirmhöhe — die Abfolge bleibt erzählt,
     ohne Pinning. (Server rendert genau diesen Zustand: data-screens="stack".)
   · Mit JS und erlaubter Motion schaltet das Skript auf "pinned" um: die Bühne
     steht (sticky), und die Tafeln legen sich wie ein Stapel Drucke aufeinander
     — der Nachfolger fährt hinter der Unterkante der Bühne hoch und überdeckt
     den Vorgänger, der dabei leicht zurücksinkt und abdunkelt. Gescrubbst, nicht
     geschaltet: Das Skript schreibt pro Tafel zwei Stellschrauben (0..1) als
     CSS-Variablen —
       --cover  Fahrt der eigenen Tafel (0 = hinter der Bühne, 1 = gelegen),
       --under  wie weit der Nachfolger einen schon überdeckt —
     die Mechanik selbst liegt in CSS (translate/scale/filter + Flug-Schatten).
     dirty-checked, rAF-getaktet, reine Funktion von scrollY — wie
     ProductScrollStory. Erst nach der achten Tafel gibt der Track die Seite
     wieder frei. */

/* Quellen: erster Akt aus dem App-Repo (TRACE by Ephemora, docs/images/, Stand
   17.12.), zweiter Akt die dunklen Aufnahmen vom selben Tag — beide Sätze 1:1
   unter public/product/trace/, gleiche Namen wie dort, damit ein späteres
   Nachziehen neuer Shots diff-stabil bleibt. */
const SCREENS: Array<{ caption: string; file: string; alt: string; w: number; h: number }> = [
  {
    caption: "My Exposure — what of yours is affected, ranked",
    file: "product/trace/exposure.jpg",
    w: 1600,
    h: 1066,
    alt: "My Exposure view: 47 open findings across two projects, ranked by severity, with critical, high and known-exploited counters.",
  },
  {
    caption: "Feed — every source, one chronological list",
    file: "product/trace/feed.jpg",
    w: 1600,
    h: 1066,
    alt: "Live CVE Feed view: new vulnerabilities from NVD, CISA KEV, EPSS, OSV and GitHub Advisories in one chronological list with filters.",
  },
  {
    caption: "Blast radius — the dependency graph around one finding",
    file: "product/trace/graph-risky.jpg",
    w: 1600,
    h: 1066,
    alt: "Dependency graph with the affected-only filter: the exposed components of a project and the CVEs connected to them.",
  },
  {
    caption: "Verification — evidence before and after, per finding",
    file: "product/trace/finding-verified.jpg",
    w: 1600,
    h: 1066,
    alt: "Finding detail marked verified resolved: evidence before and after the fix — one matching record before, none after the rescan.",
  },
  {
    caption: "Overview — the whole situation, live: findings, exposure, intelligence.",
    file: "product/trace/overview-dark.jpg",
    w: 2184,
    h: 1322,
    alt: "Overview in the dark theme: the watching banner reports a critical vulnerability, with counters for open findings, critical exposure, known-exploited components and verified resolutions.",
  },
  {
    caption: "Feed — severity, CVSS and EPSS on every advisory, sources named.",
    file: "product/trace/feed-dark.jpg",
    w: 2184,
    h: 1188,
    alt: "Live CVE Feed in the dark theme: fresh vendor advisories for Google Chrome, Cisco Secure Firewall and Microsoft Windows, each with severity, CVSS score and EPSS probability.",
  },
  {
    caption: "Reports — HTML, PDF, JSON, CSV: generated on this machine, nothing leaves it.",
    file: "product/trace/reports-dark.jpg",
    w: 2184,
    h: 1238,
    alt: "Reports screen in the dark theme: the quick export table lists HTML, PDF, JSON and CSV for exposure, findings, intelligence, remediation and feed exports.",
  },
  {
    caption: "System — the engine, its timers, its resource use. Everything runs locally.",
    file: "product/trace/system-dark.jpg",
    w: 2184,
    h: 1426,
    alt: "System screen in the dark theme: the engine is running with memory and CPU charts, background timers and the local SQLite database location.",
  },
];

export default function TraceScreens() {
  const trackRef = useRef<HTMLDivElement>(null);
  const counterRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const track = trackRef.current;
    const counter = counterRef.current;
    if (!track) return;

    const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const motionOff =
      reduceQuery.matches || document.documentElement.dataset.motion === "reduce";
    const stage = track.querySelector<HTMLElement>("[data-screen-stage]");
    const plates = Array.from(track.querySelectorAll<HTMLElement>("[data-screen-plate]"));
    if (motionOff || !stage || plates.length === 0) return; // gestapelt bleibt

    const header = document.getElementsByTagName("header")[0];
    track.dataset.screens = "pinned";
    /* Sticky-Offset = tatsächliche Header-Höhe (der Seitenkopf klebt selbst
       an top: 0 und liegt mit backdrop-blur über der Bühne). */
    if (header) stage.style.setProperty("--screen-header-h", `${header.offsetHeight}px`);

    /* Deck-Fahrt: eine Tafel übernimmt in den ersten 62 % ihrer Zone, dann
       ruht sie zum Lesen; easeInOutCubic gibt weichen Anfang und weiches
       Ankommen, ohne dass der Scroll selbst geglättet werden muss. */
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

    /* Schreibt eine Stellschraube nur bei echter Änderung — Style-Churn auf
       Mikro-Scrolls bleibt aus, die Mostly-idle-Plates kosten nichts. */
    const write = (plate: HTMLElement, name: "cover" | "under", value: number) => {
      const previous = Number(plate.dataset[name] ?? "NaN");
      if (Number.isFinite(previous) && Math.abs(previous - value) < 0.0015) return;
      plate.dataset[name] = value.toFixed(4);
      plate.style.setProperty(`--${name}`, value.toFixed(4));
    };

    const update = () => {
      raf = 0;
      /* Erst messen, dann schreiben: Layout über der Strecke kann sich nach
         dem ersten Measure verschieben (Fonts, Hero-Zeichnung) — der Top-Bezug
         wird pro Frame frisch gelesen, die Zonengrenzen bleiben exakt. */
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
        /* Voll überdeckte Tafel ausblenden: skaliert auf 0.96 rückt ihre
           Caption über die Unterkante der deckenden Tafel hinaus. Sobald der
           Nachfolger gelandet ist (under = 1), liegt eh nichts mehr frei —
           visibility flippt nahtlos, im Flug bleibt die Tiefe sichtbar. */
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

  return (
    <section className={styles.screenStory} aria-labelledby="trace-screens-heading">
      <div className={styles.sectionIntro}>
        <p className={styles.sectionIndex}>SCREENS</p>
        <h2 id="trace-screens-heading">The interface, one plate at a time.</h2>
        <p>Eight views, one screen each — keep scrolling until you have seen them all.</p>
      </div>
      <div
        className={styles.screenTrack}
        data-screens="stack"
        ref={trackRef}
        style={{ "--screen-count": SCREENS.length } as CSSProperties}
      >
        <div className={styles.screenStage} data-screen-stage="">
          <p className={styles.screenCounter} ref={counterRef} aria-hidden="true">
            01 / {String(SCREENS.length).padStart(2, "0")}
          </p>
          {SCREENS.map((screen, index) => (
            <figure
              key={screen.caption}
              className={styles.screenPlate}
              data-screen-plate=""
              data-active={index === 0 ? "true" : "false"}
              style={{ zIndex: index + 1 } as CSSProperties}
            >
              <div className={styles.plateFrame}>
                <div className={styles.plateClip}>
                  <Image
                    className={styles.plateShot}
                    src={publicAssetPath(screen.file)}
                    alt={screen.alt}
                    width={screen.w}
                    height={screen.h}
                    sizes="(max-width: 760px) 100vw, 980px"
                    unoptimized
                    loading={index === 0 ? "eager" : "lazy"}
                  />
                </div>
              </div>
              <figcaption className={styles.plateCaption}>{screen.caption}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
