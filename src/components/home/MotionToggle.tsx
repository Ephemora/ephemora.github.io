"use client";

/* Der Motion-Schalter, den der Code bisher nur versprach (UX-Review):
   "ephemora-motion" wurde an drei Stellen gelesen (Intro-Gate, Home-Scripts,
   Intro-Kommentar) — nichts im UI schrieb ihn. Dieser Toggle schreibt die
   Präferenz (localStorage + html[data-motion]) und hält damit das Versprechen
   der Seite ein. Regeln:

   - Die OS-Einstellung (prefers-reduced-motion) bleibt Obergrenze: meldet
     das System "reduce", gehört die Entscheidung dem System — der Schalter
     zeigt den Zustand an und ist inaktiv (disabled).
   - Das Schreiben passiert auf <html data-motion>, das die Motion-Systeme
     der Seite bereits lesen; ProductScrollStory beobachtet das Attribut
     und schaltet live um, die übrigen Systeme lesen es bei ihrem Start.
   - Ohne localStorage (private mode) wirkt der Schalter nur für die
     aktuelle Seite — bewusst, kein Fallback-Bau für einen Speicher, den
     es nicht gibt. */

import { useEffect, useState } from "react";
import styles from "@/app/home-trust.module.css";

const MOTION_KEY = "ephemora-motion";

export default function MotionToggle() {
  const [reduced, setReduced] = useState(false);
  const [osLocked, setOsLocked] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      let stored: string | null = null;
      try {
        stored = window.localStorage.getItem(MOTION_KEY);
      } catch {
        /* private mode */
      }
      setOsLocked(mq.matches);
      setReduced(mq.matches || stored === "reduce" || document.documentElement.dataset.motion === "reduce");
    };
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const toggle = () => {
    const next = !reduced;
    try {
      if (next) window.localStorage.setItem(MOTION_KEY, "reduce");
      else window.localStorage.removeItem(MOTION_KEY);
    } catch {
      /* private mode: nur das Attribut setzen/entfernen */
    }
    if (next) document.documentElement.dataset.motion = "reduce";
    else delete document.documentElement.dataset.motion;
    setReduced(next);
  };

  const label = osLocked
    ? "Governed by your system's reduced-motion setting."
    : reduced
      ? "Restore full motion."
      : "Reduce page motion.";

  return (
    <button
      type="button"
      className={styles.motionBtn}
      onClick={toggle}
      disabled={osLocked}
      aria-pressed={reduced}
      aria-label={label}
      title={label}
    >
      Motion<span className={styles.motionSuffix}>{reduced ? ": reduced" : ": full"}</span>
    </button>
  );
}
