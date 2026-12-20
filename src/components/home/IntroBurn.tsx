"use client";

/* Intro overlay "Der Brandakt": a sheet of claims the site will never make
   catches fire at a red boundary rule and burns away, revealing the homepage.
   The fire starts immediately after the fade-in (no hold — the claims stay
   readable while they burn, at the far edge of the fire), and one positive
   line survives it: "We keep the record." Plays once per browser session;
   skipped for reduced motion (OS setting or the in-page motion toggle),
   ?intro=0, and when WebGL is unavailable. The html.intro-live gate is set
   by an inline script in layout.tsx before first paint, so the overlay never
   flashes and never blocks a no-JS visit. The skip affordance is visible
   from frame 0; after ~1 s any scroll intent (wheel, touch) counts as skip. */

import { useEffect, useRef, useState } from "react";
import { createIntroBurn, type BurnHandle } from "./burnSheet";
import styles from "./intro-burn.module.css";

const SEEN_KEY = "ephemora-intro-seen";

function markSeen() {
  try {
    sessionStorage.setItem(SEEN_KEY, "1");
  } catch {
    /* private mode */
  }
}

/* Scroll intent counts as skip once the intro has had a second to land;
   before that, settling the mouse or adjusting the grip must not kill it. */
const INTENT_SKIP_MS = 1000;

/* Stand down immediately: release scroll, record the session, unmount. */
export default function IntroBurn() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handleRef = useRef<BurnHandle | null>(null);
  const [gone, setGone] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    const prevOverflow = document.body.style.overflow;
    const bootedAt = performance.now();
    /* The gate script decides pre-paint whether the intro plays at all. */
    if (!root.classList.contains("intro-live")) {
      /* One microtask later: same visible result (the overlay renders
         nothing without intro-live), no synchronous setState in effect. */
      queueMicrotask(() => setGone(true));
      return;
    }

    const reduce = () =>
      matchMedia("(prefers-reduced-motion: reduce)").matches || root.dataset.motion === "reduce";

    let finishTimer = 0;
    /* Keep the class until the fade-out is done, so the overlay stays
       visible while it dissolves. The component itself never unmounts
       (it just renders null afterwards), so the scroll lock is released
       here, not in the cleanup. */
    const finish = () => {
      if (finishTimer) return;
      markSeen();
      setLeaving(true);
      finishTimer = window.setTimeout(() => {
        document.body.style.overflow = prevOverflow;
        root.classList.remove("intro-live");
        setGone(true);
      }, 460);
    };

    /* Immediate stand-down: no sheet was ever shown, so no fade. */
    const standDown = () => {
      markSeen();
      root.classList.remove("intro-live");
      setGone(true);
    };

    if (reduce()) {
      standDown();
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) {
      standDown();
      return;
    }

    /* Palette and faces come from the page's own tokens, so the intro sits
       on exactly the paper the homepage uses — the dark sheet is the only
       variant. */
    const site = document.querySelector("main")?.parentElement;
    const siteStyle = site ? getComputedStyle(site) : null;
    const readVar = (name: string, fallback: string) =>
      (siteStyle?.getPropertyValue(name) || "").trim() || fallback;
    const rootStyle = getComputedStyle(root);
    const handFamily =
      (rootStyle.getPropertyValue("--font-caveat") || "").trim() || "Caveat, cursive";
    const bodyFamily =
      (rootStyle.getPropertyValue("--font-newsreader") || "").trim() || "Newsreader, Georgia, serif";

    const handle = createIntroBurn(canvas, {
      palette: {
        paper: readVar("--hp-paper", "#1a1915"),
        ink: readVar("--hp-ink", "#ede5d2"),
        mut: readVar("--hp-mut", "#b5ab92"),
        pen: readVar("--hp-pen", "#cfc6ae"),
        ember: "#e8543f",
      },
      handFamily,
      bodyFamily,
      onFinished: finish,
    });
    if (!handle) {
      standDown();
      return;
    }
    handleRef.current = handle;

    /* Scroll stays put while the sheet burns. */
    document.body.style.overflow = "hidden";

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") handle.skip();
    };
    document.addEventListener("keydown", onKey);
    /* Jeder Scroll-Intent ist eine Entscheidung: nach ~1 s beendet Rad-
       oder Touch-Bewegung den Akt (UX-Review). Passiv gehalten — das
       Overlay blockt das Scrollen ohnehin über den Body-Lock. */
    const onIntent = () => {
      if (performance.now() - bootedAt >= INTENT_SKIP_MS) handle.skip();
    };
    addEventListener("wheel", onIntent, { passive: true });
    addEventListener("touchmove", onIntent, { passive: true });
    handle.start();

    return () => {
      document.removeEventListener("keydown", onKey);
      removeEventListener("wheel", onIntent);
      removeEventListener("touchmove", onIntent);
      window.clearTimeout(finishTimer);
      handleRef.current = null;
      handle.dispose();
      /* Deliberately no class removal here: StrictMode remounts the effect
         and must find the gate intact. Finishing or stand-down owns the
         class; the overflow restore keeps route changes safe. */
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const skip = () => {
    handleRef.current?.skip();
    /* Das Overlay unmountet (gone → null): der Skip-Button fällt aus dem DOM
       und der Fokus würde auf <body> fallen. Fokus stattdessen auf das
       Haupt-Landmark setzen (tabIndex={-1} an <main id="main">). */
    requestAnimationFrame(() => {
      document.getElementById("main")?.focus({ preventScroll: true });
    });
  };

  if (gone) return null;

  return (
    <div className={styles.overlay} data-leaving={leaving ? "true" : undefined}>
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
      <p className={styles.srOnly}>
        Intro: a sheet of marketing claims Ephemora will never make catches fire at a red boundary
        line and burns away, revealing the homepage. One line survives the fire: &quot;We keep the
        record.&quot;
      </p>
      <button className={styles.skip} type="button" onClick={skip} aria-label="Skip the intro">
        Skip intro
      </button>
    </div>
  );
}
