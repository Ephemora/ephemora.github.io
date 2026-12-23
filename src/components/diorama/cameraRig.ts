/* The professional interactive camera (spec section 5/6).

   - Full 360° orbit, damped; zoom (wheel/pinch), pan (right-drag/two-finger)
   - Double-click / double-tap: smooth focus on the picked object
   - Four cinematic presets — OVERVIEW, AI WORLD, QUANTUM WORLD, CENTER —
     always interruptible by manual input
   - No automatic motion: the camera never orbits, drifts or swings on its
     own (the build must play from one fixed, framed viewpoint); only the
     viewer's hand moves it
   - Framing guard: target clamped to the platform, distance clamped so the
     camera cannot clip through the diorama */

import {
  Mesh,
  PerspectiveCamera,
  Raycaster,
  Spherical,
  Vector2,
  Vector3,
  type Camera,
  type Object3D,
  type WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { clamp01, easeInOut } from "./theme";

export interface Preset {
  id: "overview" | "datacenter" | "neural" | "qlab";
  label: string;
  pos: [number, number, number];
  target: [number, number, number];
  /* Half-extents the preset must keep in frame: `fit` against the narrower
     horizontal axis, `fitV` against the vertical axis. The rig pulls the
     camera back along the view direction when the current FOV/aspect is too
     tight (portrait phones); wide desktops keep the authored distance. */
  fit: number;
  fitV: number;
}

export const PRESETS: Preset[] = [
  /* Overview frames BOTH dioramas. The far Q-LAB corner sits ~32° off the
     view axis when the camera looks down, so the authored distance is
     generous and the target is shifted east of the scene middle. Framing
     tuned per audit v9-overview: the authored distance comes in ~14% so
     both platforms read larger, and the target sits on the near slab zone
     (lower y, +z) so the diorama band centers vertically in frame instead
     of hugging the footer. */
  { id: "overview", label: "Overview", pos: [58, 68, 228], target: [58, 4, 8], fit: 118, fitV: 40 },
  { id: "datacenter", label: "Data Center", pos: [-34, 22, 58], target: [-34, 7, 0], fit: 26, fitV: 15 },
  { id: "neural", label: "Neural Network", pos: [-28, 40, 46], target: [-30, 21, 0], fit: 20, fitV: 16 },
  { id: "qlab", label: "Q-Lab", pos: [62, 42, 78], target: [109, 4, 0], fit: 50, fitV: 22 },
];

const BOUNDS = {
  /* Diorama volume: main platform plus the full-size Q-LAB slab east of it. */
  min: new Vector3(-58, 0, -34),
  max: new Vector3(160, 34, 34),
};

const FOCUSABLE_RADIUS = 1.0;

export class CameraRig {
  controls: OrbitControls;
  camera: Camera;
  private tween: {
    fromPos: Vector3; toPos: Vector3;
    fromTgt: Vector3; toTgt: Vector3;
    start: number; dur: number;
  } | null = null;
  private clockNow = 0;
  private raycaster = new Raycaster();
  private downXY: Vector2 = new Vector2(-1, -1);
  private moved = 0;
  private lastTapT = 0;
  private didFit = false;
  private reducedMotion = false;
  private lastFocusAt = 0;
  onPick: ((obj: Object3D | null) => void) | null = null;
  /* Fired on manual camera moves (drag/wheel/touch/keys/buttons) so the UI
     can clear preset marking — a preset only stays "active" while the
     camera is actually on it. Programmatic goTo() does not fire it. */
  onManual: (() => void) | null = null;
  private pickRoot: Object3D | null = null;

  setPickRoot(root: Object3D): void {
    this.pickRoot = root;
  }

  constructor(
    camera: Camera,
    dom: HTMLElement,
    private renderer: WebGLRenderer,
  ) {
    this.camera = camera;
    /* Layer 1 carries the Q-LAB miniature — picks must reach it. */
    this.raycaster.layers.enable(1);
    this.controls = new OrbitControls(camera, dom);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 10;
    /* Wide enough that a portrait phone can pull the full two-slab overview
       into frame (fittedPos clamps against this). */
    this.controls.maxDistance = 520;
    this.controls.maxPolarAngle = 1.46; /* just above the horizon */
    this.controls.minPolarAngle = 0.12;
    /* No auto-orbit, ever: the camera holds the authored viewpoint until the
       viewer moves it (the previous 5 s idle orbit made the build drift). */
    /* Boot framing = the overview preset (same target, so the first resize
       only has to fit the distance). */
    this.controls.target.set(...PRESETS[0].target);
    camera.position.set(...PRESETS[0].pos);

    dom.addEventListener("pointerdown", this.onDown);
    dom.addEventListener("pointerup", this.onUp);
    dom.addEventListener("dblclick", this.onDbl);
    /* Any interaction kills the tween so the viewer has the camera. */
    for (const ev of ["pointerdown", "wheel", "touchstart"] as const) {
      dom.addEventListener(ev, this.onInteract, { passive: true });
    }
  }

  /* ---------- public API ---------- */

  /* Live reduced-motion flag (OS preference or in-page toggle, observed by
     the engine). Damping off; presets/focus jump instead of tweening. */
  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    this.controls.enableDamping = !reduced;
    if (reduced) this.tween = null;
  }

  isTweening(): boolean {
    return this.tween !== null;
  }

  update(dtMs: number, tNow: number): void {
    this.clockNow = tNow;
    /* Tween: cinematic preset/focus flight. tNow is seconds, dur is ms. */
    if (this.tween) {
      const u = clamp01(((tNow - this.tween.start) * 1000) / this.tween.dur);
      const e = easeInOut(u);
      this.camera.position.lerpVectors(this.tween.fromPos, this.tween.toPos, e);
      this.controls.target.lerpVectors(this.tween.fromTgt, this.tween.toTgt, e);
      if (u >= 1) this.tween = null;
    }
    /* Framing guard: keep the target inside the diorama's volume. */
    this.controls.target.clamp(BOUNDS.min, BOUNDS.max);
    this.controls.update();
    void dtMs;
  }

  goTo(preset: Preset): void {
    this.startTween(this.fittedPos(preset), new Vector3(...preset.target), 1700);
  }

  /* Button zoom (mobile has no wheel): dolly along the view direction,
     clamped to the same distance bounds as the wheel. Kills any tween. */
  zoomBy(factor: number): void {
    this.onManual?.();
    this.tween = null;
    const dir = this.camera.position.clone().sub(this.controls.target);
    const len = Math.min(
      Math.max(dir.length() * factor, this.controls.minDistance),
      this.controls.maxDistance,
    );
    this.camera.position.copy(this.controls.target).add(dir.normalize().multiplyScalar(len));
  }

  /* Keyboard orbit (arrow keys on the focused stage): same convention as a
     drag — ArrowRight rotates the view right (theta decreases), ArrowUp
     raises the camera (phi decreases). Clamped to the drag's polar bounds;
     distance and target stay put, exactly like OrbitControls' rotate. */
  orbitBy(dAzimuth: number, dPolar: number): void {
    this.onManual?.();
    this.tween = null;
    const offset = this.camera.position.clone().sub(this.controls.target);
    const sph = new Spherical().setFromVector3(offset);
    sph.theta -= dAzimuth;
    sph.phi = Math.min(
      Math.max(sph.phi - dPolar, this.controls.minPolarAngle),
      this.controls.maxPolarAngle,
    );
    sph.makeSafe();
    offset.setFromSpherical(sph);
    this.camera.position.copy(this.controls.target).add(offset);
    this.camera.lookAt(this.controls.target);
  }

  /* Pan (WASD on the focused stage): shift the target in the camera's
     ground-plane right/up directions; update() clamps it to the diorama. */
  panBy(dx: number, dy: number): void {
    this.onManual?.();
    this.tween = null;
    const forward = new Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    const right = new Vector3().crossVectors(forward, new Vector3(0, 1, 0));
    this.controls.target.add(right.multiplyScalar(dx));
    this.controls.target.y += dy;
    this.camera.position.add(right.multiplyScalar(dx));
    this.camera.position.y += dy;
    this.camera.lookAt(this.controls.target);
  }

  /* One-shot boot framing: the engine calls this from its first resize, when
     the real viewport (and thus aspect/fov) is known. */
  refitInitial(preset: Preset): void {
    if (this.didFit || this.tween) return;
    this.didFit = true;
    this.camera.position.copy(this.fittedPos(preset));
  }

  /* Preset position, pulled back along the view direction when the narrower
     screen axis cannot hold the preset's half-extents. */
  private fittedPos(preset: Preset): Vector3 {
    const tgt = new Vector3(...preset.target);
    const pos = new Vector3(...preset.pos);
    const dir = pos.clone().sub(tgt);
    const base = dir.length();
    const cam = this.camera as PerspectiveCamera;
    const fovV = cam.fov * (Math.PI / 180);
    const aspect = cam.aspect || 1;
    const fovH = 2 * Math.atan(Math.tan(fovV / 2) * aspect);
    const needed = Math.max(
      preset.fit / Math.tan(fovH / 2),
      preset.fitV / Math.tan(fovV / 2),
    ) * 1.06;
    const dist = Math.min(Math.max(base, needed), this.controls.maxDistance);
    return tgt.clone().add(dir.normalize().multiplyScalar(dist));
  }

  focusOn(obj: Object3D): void {
    /* Double-click fires both the pointerup double-tap path and dblclick;
       dedupe within 120ms so the flight starts once, not twice. */
    const now = performance.now();
    if (now - this.lastFocusAt < 120) return;
    this.lastFocusAt = now;
    this.onManual?.();
    const target = new Vector3();
    const bs = sphereOf(obj);
    obj.getWorldPosition(target);
    const dir = new Vector3().subVectors(this.camera.position, target).normalize();
    /* Portrait screens need more room for the same content. */
    const aspect = (this.camera as PerspectiveCamera).aspect || 1;
    const comp = aspect >= 1 ? 1 : Math.min(2, Math.sqrt(1 / aspect));
    const dist = Math.max(12, bs * 3.2 * comp);
    const pos = target.clone().add(dir.multiplyScalar(dist));
    pos.y = Math.max(pos.y, 3);
    this.startTween(pos, target, 1200);
  }

  dispose(dom: HTMLElement): void {
    dom.removeEventListener("pointerdown", this.onDown);
    dom.removeEventListener("pointerup", this.onUp);
    dom.removeEventListener("dblclick", this.onDbl);
    for (const ev of ["pointerdown", "wheel", "touchstart"] as const) {
      dom.removeEventListener(ev, this.onInteract);
    }
    this.controls.dispose();
  }

  /* ---------- internals ---------- */

  private startTween(toPos: Vector3, toTgt: Vector3, dur: number): void {
    /* Reduced motion: jump, no flight. */
    if (this.reducedMotion) {
      this.camera.position.copy(toPos);
      this.controls.target.copy(toTgt);
      this.camera.lookAt(toTgt);
      this.tween = null;
      return;
    }
    this.tween = {
      fromPos: this.camera.position.clone(),
      toPos,
      fromTgt: this.controls.target.clone(),
      toTgt,
      start: this.clockNow,
      dur,
    };
  }

  private onInteract = (): void => {
    this.onManual?.();
    this.tween = null;
  };

  private onDown = (e: PointerEvent): void => {
    this.downXY.set(e.clientX, e.clientY);
    this.moved = 0;
  };

  private onUp = (e: PointerEvent): void => {
    const dx = e.clientX - this.downXY.x;
    const dy = e.clientY - this.downXY.y;
    if (Math.hypot(dx, dy) > 7) return; /* was a drag, not a pick */
    /* Double-tap detection for touch (no dblclick on all mobile browsers). */
    const now = performance.now();
    const isDoubleTap = now - this.lastTapT < 320;
    this.lastTapT = now;
    const hit = this.pick(e);
    if (isDoubleTap && hit) {
      this.focusOn(hit);
      return;
    }
    this.onPick?.(hit);
  };

  private onDbl = (e: MouseEvent): void => {
    const hit = this.pick(e as unknown as PointerEvent);
    if (hit) this.focusOn(hit);
  };

  private pick(e: { clientX: number; clientY: number }): Object3D | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    this.raycaster.params.Points = { threshold: FOCUSABLE_RADIUS };
    if (!this.pickRoot) return null;
    const hits = this.raycaster.intersectObjects(this.pickRoot.children, true);
    for (const h of hits) {
      let o: Object3D | null = h.object;
      while (o && !o.userData.info) o = o.parent;
      if (o?.userData.info) return o;
    }
    return null;
  }
}

/* Bounding-sphere radius of a world subtree (cached per object). */
function sphereOf(obj: Object3D): number {
  const cached = obj.userData.__bs as number | undefined;
  if (cached) return cached;
  let r = 4;
  obj.traverse((o) => {
    const mesh = o as Mesh;
    if (mesh.geometry) {
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
      const s = mesh.geometry.boundingSphere?.radius ?? 0;
      r = Math.max(r, s * Math.max(Math.abs(o.scale.x), Math.abs(o.scale.y), Math.abs(o.scale.z)));
    }
  });
  /* Walk up: parent scales multiply. */
  let p = obj.parent;
  while (p) {
    r *= Math.max(Math.abs(p.scale.x), Math.abs(p.scale.y), Math.abs(p.scale.z), 0.001);
    p = p.parent;
  }
  obj.userData.__bs = r;
  return r;
}
