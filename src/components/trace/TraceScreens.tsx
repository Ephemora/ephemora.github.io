"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import { publicAssetPath } from "@/lib/site";
import styles from "@/components/home/product-pages.module.css";

/* Screens-Sequenz: vier Tafeln, eine je Bildschirm — der User scrollt durch
   alle vier, bevor die Seite weiterläuft.

   Drei Zustände, bewusst einfach gehalten:
   · Ohne JavaScript und mit prefers-reduced-motion liegen die Tafeln gestapelt
     untereinander, je eine hohe Bildschirmhöhe — die Abfolge bleibt, das Pinning
     nicht. (Server rendert genau diesen Zustand: data-screens="stack".)
   · Mit JS und erlaubter Motion schaltet das Skript auf "pinned" um: die Bühne
     bleibt stehen (sticky), das Weiterscrollen blendet die aktuelle Tafel aus
     und die nächste ein. Der Übergang selbst ist CSS im Papier-Tempo
     (ease-in-out, ~0.55 s); das Skript schreibt nur den aktiven Index
     (dirty-checked, rAF-getaktet, reine Funktion von scrollY — wie
     ProductScrollStory). Erst nach der vierten Tafel gibt der Track die
     Seite wieder frei. */

/* Die vier Aufnahmen stammen aus dem App-Repo (EPHEMORA TRACE, docs/images/,
   Stand 17.12.) und liegen 1:1 unter public/product/trace/ — gleiche Namen wie
   dort, damit ein späteres Nachziehen neuer Shots diff-stabil bleibt. */
const SCREENS: Array<{ caption: string; file: string; alt: string }> = [
  {
    caption: "My Exposure — what of yours is affected, ranked",
    file: "product/trace/exposure.jpg",
    alt: "My Exposure view: 47 open findings across two projects, ranked by severity, with critical, high and known-exploited counters.",
  },
  {
    caption: "Feed — every source, one chronological list",
    file: "product/trace/feed.jpg",
    alt: "Live CVE Feed view: new vulnerabilities from NVD, CISA KEV, EPSS, OSV and GitHub Advisories in one chronological list with filters.",
  },
  {
    caption: "Blast radius — the dependency graph around one finding",
    file: "product/trace/graph-risky.jpg",
    alt: "Dependency graph with the affected-only filter: the exposed components of a project and the CVEs connected to them.",
  },
  {
    caption: "Verification — evidence before and after, per finding",
    file: "product/trace/finding-verified.jpg",
    alt: "Finding detail marked verified resolved: evidence before and after the fix — one matching record before, none after the rescan.",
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

    let raf = 0;
    let top = 0;
    let range = 1;
    let last = -1;

    const measure = () => {
      const bounds = track.getBoundingClientRect();
      top = bounds.top + window.scrollY;
      range = Math.max(1, bounds.height - window.innerHeight);
    };

    const update = () => {
      raf = 0;
      const progress = Math.min(1, Math.max(0, (window.scrollY - top) / range));
      const index = Math.min(plates.length - 1, Math.floor(progress * plates.length));
      if (index === last) return;
      last = index;
      plates.forEach((plate, i) => {
        plate.dataset.active = String(i === index);
      });
      if (counter) {
        counter.textContent = `${String(index + 1).padStart(2, "0")} / ${String(plates.length).padStart(2, "0")}`;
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
        <p>Four views, one screen each — keep scrolling until you have seen them all.</p>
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
            >
              <div className={styles.plateFrame}>
                <Image
                  className={styles.plateShot}
                  src={publicAssetPath(screen.file)}
                  alt={screen.alt}
                  width={1600}
                  height={1066}
                  sizes="(max-width: 760px) 100vw, 980px"
                  unoptimized
                  loading={index === 0 ? "eager" : "lazy"}
                />
              </div>
              <figcaption className={styles.plateCaption}>{screen.caption}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
