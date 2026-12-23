/* The diorama engine: renderer, scene, cinematic lighting with rapid
   day/night cycles, the master clock and the render loop.

   Everything the worlds animate is a function of build time t; the engine
   owns only the master clock (build → end, no loop — the finished state
   holds) and derives t from it. The clock starts PAUSED — the viewer
   scrubs the timeline or presses play; the camera stays fully live and
   independent (spec section 5/7).

   Performance guards: adaptive device pixel ratio (house pattern from
   foldStage), bloom + shadows on desktop only, automatic quality fallback
   when frames get expensive. */

import {
  ACESFilmicToneMapping,
  AmbientLight,
  Color,
  DirectionalLight,
  FogExp2,
  Group,
  HemisphereLight,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  Vector2,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

import { PALETTE, type World } from "./theme";
import { buildPlatform } from "./platform";
import { buildAIWorld } from "./worldAI";
import { buildNeuralNet } from "./neuralNet";
import { buildQLab } from "./worldQLab";
import { CameraRig, PRESETS, type Preset } from "./cameraRig";
import {
  BUILD_SECONDS,
  dayAt,
  masterToBuild,
  phaseAt,
  sunCycle,
} from "./timeline";

export interface EngineState {
  t: number;
  day: number;
  phaseId: number;
  mode: "build";
  playing: boolean;
  /* True once the engine has reported its first frame (UI unlock). */
  ready?: boolean;
}

export interface EngineOpts {
  reduced: boolean;
}

export interface PickInfo {
  title: string;
  body: string;
  task?: string;
  relates?: string;
}

export interface Engine {
  setPlaying(playing: boolean): void;
  isPlaying(): boolean;
  seek(t: number): void;
  restart(): void;
  setPreset(id: Preset["id"]): void;
  /* Button zoom (no wheel needed — touch/trackpad fallback). */
  zoomBy(factor: number): void;
  /* Keyboard orbit on the focused stage (arrow keys). */
  orbitBy(dAzimuth: number, dPolar: number): void;
  /* Keyboard pan on the focused stage (WASD). */
  panBy(dx: number, dy: number): void;
  /* Live reduced-motion flag (OS preference / in-page toggle). */
  setReducedMotion(reduced: boolean): void;
  /* Manual camera move (drag/wheel/key/button) — preset marking clears. */
  onManualCamera(cb: () => void): void;
  onState(cb: (s: EngineState) => void): void;
  onPick(cb: (info: PickInfo | null) => void): void;
  stats(): { calls: number; dpr: number; fps: number; t: number; cam: number[]; tgt: number[] };
  dispose(): void;
}

export function createEngine(container: HTMLElement, opts: EngineOpts): Engine {
  /* Live flag, not a mount-time snapshot: setReducedMotion() re-evaluates
     it when the OS preference or html[data-motion] changes. */
  let reduced = opts.reduced;
  const low =
    ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 2 ||
    window.innerWidth <= 820;

  /* ---------- renderer / scene / camera ---------- */
  const renderer = new WebGLRenderer({ antialias: !low, powerPreference: "high-performance" });
  const dprCap = low ? 1.5 : Math.min(2, window.devicePixelRatio || 1);
  let dpr = dprCap;
  renderer.setPixelRatio(dpr);
  /* Composer runs several passes; we reset info once per frame ourselves. */
  renderer.info.autoReset = false;
  renderer.setSize(container.clientWidth || 1, container.clientHeight || 1);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = !low;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.domElement.style.display = "block";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  renderer.domElement.style.touchAction = "none";
  container.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color(PALETTE.void);
  scene.fog = new FogExp2(0x05070c, 0.0013);

  const camera = new PerspectiveCamera(
    42,
    (container.clientWidth || 1) / (container.clientHeight || 1),
    0.5,
    900,
  );
  /* Layer 1 holds the Q-LAB miniature with its own light rig (the engine
     sun on layer 0 must not rake into its pale cutaway surfaces). */
  camera.layers.enable(1);

  const root = new Group();
  scene.add(root);

  /* ---------- lighting rig ---------- */
  const sun = new DirectionalLight(0xfff4e0, 2.6);
  sun.castShadow = !low;
  if (sun.castShadow) {
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -75;
    sun.shadow.camera.right = 75;
    sun.shadow.camera.top = 75;
    sun.shadow.camera.bottom = -75;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 320;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.02;
    /* Without this, Three renders the shadow map with the default
       ±5-unit frustum regardless of the bounds above. */
    sun.shadow.camera.updateProjectionMatrix();
  }
  scene.add(sun);
  scene.add(sun.target);
  const hemi = new HemisphereLight(0x27313d, 0x0a0c10, 0.5);
  scene.add(hemi);
  const ambient = new AmbientLight(0x111820, 0.1);
  scene.add(ambient);

  /* ---------- worlds (AI campus + the Q-LAB quantum miniature beside it) ---------- */
  const worlds: World[] = [
    buildPlatform(),
    buildAIWorld(),
    buildNeuralNet(),
    buildQLab(),
  ];
  worlds.forEach((w) => root.add(w.group));
  /* Shadow casters: every opaque Mesh, wherever it sits in the tree
     (halls/cooling/power live in subgroups, so a depth test missed them).
     Transparent/glass materials are excluded; Points/Line are not Meshes.
     Desktop only. */
  root.traverse((o) => {
    const mesh = o as unknown as {
      isMesh?: boolean;
      castShadow?: boolean;
      receiveShadow?: boolean;
      material?: { transparent?: boolean; opacity?: number } | Array<{ transparent?: boolean; opacity?: number }>;
    };
    if (mesh.isMesh) {
      mesh.receiveShadow = !low;
      const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
      const isTransparent = mats.some(
        (m) => m.transparent === true || (typeof m.opacity === "number" && m.opacity < 1),
      );
      mesh.castShadow = !low && !isTransparent;
    }
  });

  /* ---------- image-based lighting (procedural, no assets) ---------- */
  {
    const pmrem = new PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.55;
    pmrem.dispose();
  }

  /* ---------- post-processing (desktop only) ---------- */
  let composer: EffectComposer | null = null;
  if (!low) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const size = new Vector2(container.clientWidth || 1, container.clientHeight || 1);
    composer.addPass(new UnrealBloomPass(size, 0.5, 0.55, 0.72));
    composer.addPass(new OutputPass());
    composer.setSize(container.clientWidth || 1, container.clientHeight || 1);
  }

  /* ---------- camera rig ---------- */
  const rig = new CameraRig(camera, renderer.domElement, renderer);
  rig.setPickRoot(root);
  rig.setReducedMotion(reduced);

  /* ---------- master clock ---------- */
  let masterT = 0;
  /* No autoplay: the time-lapse is user-driven (scrub or press play).
     Reduced motion still lands on the finished, paused state. */
  let playing = false;
  if (reduced) masterT = BUILD_SECONDS;
  let lastNow = -1;
  let frameMsEma = 12;
  let frameCalls = 0;
  let stateCb: ((s: EngineState) => void) | null = null;
  let pickCb: ((info: PickInfo | null) => void) | null = null;
  let manualCb: (() => void) | null = null;
  let lastAppliedT = -1;
  rig.onManual = () => manualCb?.();
  let lastStateSent = "";
  let framesAtDpr = 0;

  rig.onPick = (obj) => {
    if (!obj) { pickCb?.(null); return; }
    const info = obj.userData.info as PickInfo | undefined;
    pickCb?.(info ?? null);
  };

  function frame(nowMs: number) {
    if (lastNow < 0) lastNow = nowMs;
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastNow) / 1000));
    lastNow = nowMs;
    const tNow = nowMs / 1000;

    /* Master clock: build → stop. The finished ecosystem stays on screen —
       no hold-and-rewind tail, no loop back to the empty site. */
    if (playing) {
      masterT += dt;
      if (masterT >= BUILD_SECONDS) {
        masterT = BUILD_SECONDS;
        playing = false; /* built — holds until the viewer replays */
      }
    }
    const { t, mode } = masterToBuild(masterT);

    /* Paused with t and the camera tween unchanged: the world is a pure
       function of t, so re-applying it would redraw the same frame —
       skip the lighting/world recompute and keep only the render. */
    const worldDirty = t !== lastAppliedT || rig.isTweening();
    if (worldDirty) {
      lastAppliedT = t;
      /* Day/night lighting: the sun orbits, elevation follows the cycle. */
      const { dayT, day, night } = sunCycle(t);
      const az = dayT * Math.PI * 2 + Math.PI * 0.15;
      sun.position.set(Math.cos(az) * 120, 30 + 70 * Math.max(0.06, day), Math.sin(az) * 120);
      sun.target.position.set(0, 0, 0);
      sun.intensity = 0.08 + 2.7 * day;
      /* Dawn/dusk warmth: cools toward white at noon. */
      const warm = Math.max(0, 1 - day * 1.6);
      sun.color.setRGB(1, 0.86 + 0.13 * (1 - warm), 0.72 + 0.28 * (1 - warm));
      hemi.intensity = 0.16 + 0.5 * day;
      ambient.intensity = 0.1 + 0.14 * night;
      scene.environmentIntensity = 0.55 + 0.35 * day;

      /* Worlds: every animated quantity as f(t). */
      for (const w of worlds) {
        w.apply(t, { dayT, day, night });
        w.tick(dt, t);
      }
    }

    /* Camera: independent of the timeline. */
    rig.update(dt * 1000, tNow);

    /* Render (composer when bloom is available). */
    /* The composer resets renderer.info per pass; accumulate the whole frame
       so the QA probe reports total draw calls (see stats()). */
    renderer.info.reset();
    if (composer) composer.render();
    else renderer.render(scene, camera);
    frameCalls = renderer.info.render.calls;

    /* Adaptive DPR: down fast on expensive frames, back up slowly. */
    const frameMs = performance.now() - nowMs;
    frameMsEma = frameMsEma * 0.94 + frameMs * 0.06;
    framesAtDpr += 1;
    if (framesAtDpr > 90 && frameMsEma > 24 && dpr > 1) {
      dpr = Math.max(1, dpr - 0.25);
      renderer.setPixelRatio(dpr);
      composer?.setSize(container.clientWidth, container.clientHeight);
      framesAtDpr = 0;
    } else if (framesAtDpr > 240 && frameMsEma < 13 && dpr < dprCap) {
      dpr = Math.min(dprCap, dpr + 0.25);
      renderer.setPixelRatio(dpr);
      framesAtDpr = 0;
    }

    /* State to React only on discrete changes (day / phase / play) — the
       slider tracks t imperatively via stats(), so a 0.1s state stream
       would only spam the aria-live phase card. */
    const simDay = dayAt(t);
    const phase = phaseAt(t);
    const key = `${simDay}|${phase.id}|${mode}|${playing}`;
    if (key !== lastStateSent) {
      lastStateSent = key;
      stateCb?.({ t, day: simDay, phaseId: phase.id, mode, playing });
    }
  }
  renderer.setAnimationLoop(frame);

  /* ---------- resize ---------- */
  const ro = new ResizeObserver(() => {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    camera.aspect = w / h;
    /* Portrait phones need a wider lens to hold the diorama; the rig pulls
       preset distances back to match (see cameraRig.fittedPos). */
    camera.fov = camera.aspect >= 1 ? 42 : Math.min(58, 42 / Math.sqrt(camera.aspect));
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer?.setSize(w, h);
    rig.refitInitial(PRESETS[0]);
  });
  ro.observe(container);

  /* ---------- public API ---------- */
  return {
    setPlaying(p: boolean) {
      /* Reduced motion: Play lands on the finished state, no time-lapse. */
      if (p && reduced) {
        masterT = BUILD_SECONDS;
        playing = false;
        return;
      }
      playing = p;
      /* ▶ am Ende des Baus = neue Vorführung von vorn, kein Stillstand. */
      if (p && masterT >= BUILD_SECONDS - 1e-6) masterT = 0;
    },
    isPlaying: () => playing,
    seek(t: number) { masterT = Math.max(0, Math.min(BUILD_SECONDS, t)); },
    restart() {
      if (reduced) {
        masterT = BUILD_SECONDS;
        playing = false;
        return;
      }
      masterT = 0;
      playing = true;
    },
    setPreset(id: Preset["id"]) {
      const p = PRESETS.find((x) => x.id === id);
      if (p) rig.goTo(p);
    },
    zoomBy(factor: number) { rig.zoomBy(factor); },
    orbitBy(dAzimuth: number, dPolar: number) { rig.orbitBy(dAzimuth, dPolar); },
    panBy(dx: number, dy: number) { rig.panBy(dx, dy); },
    setReducedMotion(v: boolean) {
      reduced = v;
      rig.setReducedMotion(v);
      if (v) {
        /* Resting state for reduced motion: finished and paused. */
        masterT = BUILD_SECONDS;
        playing = false;
        lastAppliedT = -1;
      }
    },
    onManualCamera(cb: () => void) { manualCb = cb; },
    onState(cb) { stateCb = cb; },
    onPick(cb) { pickCb = cb; },
    stats() {
      return {
        calls: frameCalls,
        dpr,
        fps: frameMsEma > 0 ? Math.min(120, 1000 / Math.max(frameMsEma, 4)) : 0,
        t: masterT,
        cam: [camera.position.x, camera.position.y, camera.position.z],
        tgt: [rig.controls.target.x, rig.controls.target.y, rig.controls.target.z],
      };
    },
    dispose() {
      renderer.setAnimationLoop(null);
      ro.disconnect();
      rig.dispose(renderer.domElement);
      worlds.forEach((w) => w.dispose());
      scene.traverse((o) => {
        const mesh = o as unknown as {
          geometry?: { dispose(): void };
          material?: { dispose(): void } | Array<{ dispose(): void }>;
        };
        mesh.geometry?.dispose?.();
        if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
        else mesh.material?.dispose?.();
      });
      composer?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
