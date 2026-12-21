"use client";

/* THE FUTURE OF TECHNOLOGY — AI & QUANTUM COMPUTING
   React shell: mounts the three.js engine into a full-bleed container and
   renders the premium minimal interface (spec section 8):
   - project title (top left), camera presets (top right) + preset caption
     (what this view shows — especially: Q-LAB is its own exhibit)
   - phase card (bottom center): the current phase name + a plain-language
     sentence about what the visitor is looking at right now
   - timeline: play/pause, restart, zoom buttons, scrubber with clickable
     phase milestones (jump without gestures), day counter, current phase
   - info panel for picked objects: what it is / what it does / how it
     connects (readable for non-experts)
   - on touch devices: a short touch-hint line and a bottom-sheet info panel

   The engine is created in an effect (client-only), torn down cleanly on
   unmount (StrictMode-safe). UI panels use solid translucent darks — no
   backdrop blur, so the overlay never taxes the compositor (house lesson
   from the Safari scroll audit). */

import { useEffect, useRef, useState } from "react";
import {
  createEngine,
  type Engine,
  type EngineState,
  type PickInfo,
} from "./engine";
import { BUILD_SECONDS, PHASES } from "./timeline";
import styles from "./diorama.module.css";

const PRESET_BUTTONS: Array<{ id: "overview" | "datacenter" | "neural" | "qlab"; label: string; caption: string }> = [
  {
    id: "overview",
    label: "Overview",
    caption: "Two independent exhibits: the AI campus grows over 180 days on the main platform — Q-LAB, the quantum lab, is a separate exhibit beside it, not a stage of the AI.",
  },
  {
    id: "datacenter",
    label: "Data Center",
    caption: "The AI campus up close: server halls, cooling plant and substation — the machines that make an AI possible.",
  },
  {
    id: "neural",
    label: "Neural Network",
    caption: "The AI's brain: a floating network above the halls that connects, trains and finally deploys.",
  },
  {
    id: "qlab",
    label: "Q-Lab",
    caption: "Q-LAB is its own technological area: a quantum laboratory built in its own eleven phases — chip fabrication, cooling to millikelvin, control, first readouts. It grows in parallel, never as a stage of the AI.",
  },
];

export default function Diorama() {
  const holder = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const slider = useRef<HTMLInputElement>(null);
  const captionTimer = useRef<number | null>(null);
  const [state, setState] = useState<EngineState>({
    t: 0, day: 0, phaseId: 1, mode: "build", playing: true, ready: false,
  });
  const [fatal, setFatal] = useState<string | null>(null);
  const [info, setInfo] = useState<PickInfo | null>(null);
  const [preset, setPreset] = useState<string>("overview");
  /* Opening caption carries the two-exhibit framing; auto-hides (below). */
  const [caption, setCaption] = useState<string | null>(PRESET_BUTTONS[0].caption);

  const showCaption = (text: string | null) => {
    setCaption(text);
    if (captionTimer.current) window.clearTimeout(captionTimer.current);
    /* Captions explain the view, then get out of the way. */
    if (text) captionTimer.current = window.setTimeout(() => setCaption(null), 11000);
  };

  useEffect(() => {
    /* Auto-hide for the opening caption (setState inside the callback). */
    captionTimer.current = window.setTimeout(() => setCaption(null), 11000);
    return () => {
      if (captionTimer.current) window.clearTimeout(captionTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!holder.current) return;
    /* Reduced motion: OS-Flag oder In-Page-Präferenz (Motion-Toggle schreibt
       html[data-motion]) — der Schalter gilt auch auf dieser Seite. */
    const reduced =
      (typeof matchMedia === "function" &&
        matchMedia("(prefers-reduced-motion: reduce)").matches) ||
      document.documentElement.dataset.motion === "reduce";
    let e: Engine | null = null;
    try {
      e = createEngine(holder.current, { reduced });
    } catch (err) {
      /* WebGL unavailable: leave a clean note instead of a blank page. */
      const msg = String(err).slice(0, 200);
      queueMicrotask(() => setFatal(msg));
      return;
    }
    engine.current = e;
    /* QA probe (Playwright): live renderer stats + presets, auch für
       Live-Checks auf Produktion. Hält nur die Engine-Referenz — kein
       State, keine Requests. */
    (window as unknown as { __diorama?: Engine }).__diorama = e;
    e.onState((s) => {
      setState({ ...s, ready: true });
      if (slider.current) slider.current.value = String(s.t);
    });
    e.onPick((p) => setInfo(p));
    return () => {
      e?.dispose();
      engine.current = null;
    };
  }, []);

  const ready = state.ready;
  const phase = PHASES.find((p) => p.id === state.phaseId) ?? PHASES[0];

  /* Tastatur-Orbit: die Bühne ist fokussierbar (tabIndex={0}); die Pfeil-
     tasten umkreisen die Kamera wie ein Drag, +/− zoomt. preventDefault,
     damit Pfeile nicht die Seite scrollen. Andere Tasten (Tab, Enter, …)
     bleiben unangetastet. */
  const onStageKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!engine.current) return;
    const step = 0.16; /* rad pro Tastendruck — ein ruhiger Orbit-Schritt */
    switch (e.key) {
      case "ArrowLeft": engine.current.orbitBy(-step, 0); break;
      case "ArrowRight": engine.current.orbitBy(step, 0); break;
      case "ArrowUp": engine.current.orbitBy(0, step); break;
      case "ArrowDown": engine.current.orbitBy(0, -step); break;
      case "+": case "=": engine.current.zoomBy(0.78); break;
      case "-": case "_": engine.current.zoomBy(1.28); break;
      default: return;
    }
    e.preventDefault();
  };

  return (
    <div className={styles.root}>
      <div
        ref={holder}
        className={styles.stage3d}
        tabIndex={0}
        onKeyDown={onStageKeyDown}
        aria-label="Interactive 3D diorama: the evolution of an artificial intelligence on the main platform, with the Q-LAB quantum computing miniature floating beside it. When focused, the arrow keys orbit the camera and plus and minus zoom."
      />
      {fatal ? (
        <div className={styles.fatal}>
          This experience needs WebGL. {fatal}
        </div>
      ) : null}

      {/* Project title */}
      <header className={styles.titleBox}>
        <p className={styles.kicker}>EPHEMØRA · Interactive Diorama</p>
        <h1 className={styles.title}>The Evolution of Artificial Intelligence</h1>
        <p className={styles.subtitle}>From an empty site to a working AI in 180 days — while Q-LAB, a separate exhibit, builds a quantum computer in parallel</p>
      </header>

      {/* Phase card: what the visitor is looking at RIGHT NOW */}
      {ready ? (
        <div className={styles.phaseCard} aria-live="polite">
          <p className={styles.phaseKicker}>PHASE {phase.id}/10</p>
          <p className={styles.phaseTitle}>{phase.name}</p>
          <p className={styles.phaseDesc}>{phase.desc}</p>
        </div>
      ) : null}

      {/* Camera presets */}
      <nav className={styles.presets} aria-label="Camera positions">
        {PRESET_BUTTONS.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`${styles.presetBtn} ${preset === p.id ? styles.presetOn : ""}`}
            disabled={!ready}
            onClick={() => {
              setPreset(p.id);
              showCaption(p.caption);
              engine.current?.setPreset(p.id);
            }}
          >
            {p.label}
          </button>
        ))}
      </nav>

      {/* Preset caption: what this view shows (auto-hides) */}
      {caption ? (
        <p className={styles.caption} role="note">{caption}</p>
      ) : null}

      {/* Center play cue: at the start, over the still-empty site. After the
           build finished the world must stay unobstructed — the replay
           invitation becomes a compact pill above the phase card instead of
           a full-center panel. Pausing mid-way is inspecting, not an
           invitation; the footer button keeps working. */}
      {!state.playing && ready && (state.t < 0.5 || state.t >= BUILD_SECONDS - 0.5) ? (
        <button
          type="button"
          className={`${styles.playCue} ${state.t >= BUILD_SECONDS - 0.5 ? styles.playCueEnd : ""}`}
          onClick={() => engine.current?.setPlaying(true)}
        >
          <b aria-hidden="true">▶</b>
          <span>{state.t >= BUILD_SECONDS - 0.5 ? "Replay the time-lapse" : "Play the time-lapse"}</span>
        </button>
      ) : null}

      {/* Info panel: what it is / what it does / how it connects */}
      {info ? (
        <aside className={`${styles.infoPanel} ${caption ? styles.infoPanelLow : ""}`}>
          <button
            type="button"
            className={styles.infoClose}
            aria-label="Close info panel"
            onClick={() => setInfo(null)}
          >
            ×
          </button>
          <p className={styles.infoKicker}>What you&apos;re seeing</p>
          <h2>{info.title}</h2>
          <p className={styles.infoBody}>{info.body}</p>
          {info.task ? (
            <>
              <p className={styles.infoLabel}>What it does</p>
              <p className={styles.infoBody}>{info.task}</p>
            </>
          ) : null}
          {info.relates ? (
            <>
              <p className={styles.infoLabel}>How it connects</p>
              <p className={styles.infoBody}>{info.relates}</p>
            </>
          ) : null}
        </aside>
      ) : null}

      {/* Timeline + controls */}
      <footer className={styles.controls}>
        <div className={styles.btnRow}>
          <button
            type="button"
            className={styles.ctl}
            disabled={!ready}
            aria-label={state.playing ? "Pause the construction time-lapse" : "Play the construction time-lapse"}
            onClick={() => engine.current?.setPlaying(!state.playing)}
          >
            {state.playing ? "❙❙" : "▶"}
          </button>
          <button
            type="button"
            className={styles.ctl}
            disabled={!ready}
            aria-label="Restart the construction time-lapse"
            onClick={() => {
              setPreset("overview");
              engine.current?.restart();
            }}
          >
            ⟲
          </button>
          {/* Zoom buttons: full control without wheel or pinch gestures. */}
          <button
            type="button"
            className={`${styles.ctl} ${styles.ctlZoom}`}
            disabled={!ready}
            aria-label="Zoom in"
            onClick={() => engine.current?.zoomBy(0.78)}
          >
            +
          </button>
          <button
            type="button"
            className={`${styles.ctl} ${styles.ctlZoom}`}
            disabled={!ready}
            aria-label="Zoom out"
            onClick={() => engine.current?.zoomBy(1.28)}
          >
            −
          </button>
          <div className={styles.track}>
            <input
              ref={slider}
              className={styles.slider}
              type="range"
              min={0}
              max={60}
              step={0.1}
              defaultValue={0}
              disabled={!ready}
              aria-label="Scrub the construction timeline"
              onChange={(ev) => {
                const v = Number(ev.target.value);
                setState((s) => ({ ...s, t: v }));
                engine.current?.seek(v);
              }}
            />
            <div className={styles.ticks}>
              {PHASES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={styles.tick}
                  style={{ left: `${(p.start / 60) * 100}%` }}
                  title={`Phase ${p.id}: ${p.name}`}
                  aria-label={`Jump to phase ${p.id}: ${p.name}`}
                  disabled={!ready}
                  onClick={() => engine.current?.seek(p.start + 0.02)}
                />
              ))}
            </div>
          </div>
          <div className={styles.readout}>
            <span className={styles.day}>DAY {String(state.day).padStart(3, "0")}<em>/180</em></span>
            <span className={styles.phaseName}>
              {state.mode === "rewind" ? "⟲ rewinding" : `PHASE ${phase.id} · ${phase.name}`}
            </span>
          </div>
        </div>
        <p className={styles.hint}>
          Drag to orbit · scroll to zoom · right-drag or two fingers to pan · double-click an object to focus · arrow keys orbit and + / − zoom when the scene is focused · the time-lapse only moves when you play or scrub
        </p>
        <p className={styles.hintTouch}>
          1 finger: orbit · 2 fingers: pan &amp; zoom · tap an object for info · double-tap to focus · buttons work without gestures
        </p>
      </footer>
    </div>
  );
}
