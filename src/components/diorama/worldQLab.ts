/* Q-LAB — "The Birth of a Quantum Computer": the ported standalone
   quantum-diorama scene, scaled to the SAME FOOTPRINT as the AI campus
   (source slab 21.5 × 13.3 units × 4.3 ≈ 92 × 57 ≈ the AI content area)
   and placed as its own floating slab east of the main platform.

   Integration contract:
   - The ported module (qlabScene.js) builds geometry only; every animated
     quantity is a pure function of the master timeline t (0…60), which
     matches this world's 11 phases 1:1 (both are 60-second builds).
   - This wrapper adds one shadow-casting key light plus a hemisphere sky
     to the group; the whole subtree sits on layer 1 with its own light
     rig (the engine sun must not rake into the pale cutaway surfaces —
     see the albedo cap below).
   - Sizing: scale 4.3 → slab ≈ 92 × 57 world units, centered at
     (109, 0, 0): the platform edge is x = 60, so the two dioramas sit
     side by side with a ~3-unit gap. */

import { DirectionalLight, HemisphereLight, type Group, type Object3D } from "three";
import { disposeTree, type InfoEntry, type SunState, type World } from "./theme";
import { buildQLabScene } from "./qlabScene";

const QPOS = { x: 109, y: 0.3, z: 0, s: 4.3 };

export function buildQLab(): World {
  const scene = buildQLabScene();
  const group = scene.root as Group;
  group.position.set(QPOS.x, QPOS.y, QPOS.z);
  group.scale.setScalar(QPOS.s);

  /* The Q-LAB miniature is lit ENTIRELY by its own rig on layer 1 (the
     engine sun stays on layer 0 and never touches it). Reason: the
     original scene was authored against a single ~2.6 key light hitting
     its pale cleanroom surfaces from behind; the master sun rakes straight
     into the open cutaway at some hours of the day cycle and the
     bloom pass blows those surfaces out. With its own rig we keep the
     authored look at every hour. The engine camera enables layer 1. */
  const key = new DirectionalLight(0xfff4e0, 2.2);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -22;
  key.shadow.camera.right = 22;
  key.shadow.camera.top = 22;
  key.shadow.camera.bottom = -22;
  /* near/far are world-space distances from the key. The key is a child
     of the 4.3x-scaled group and orbits at local radius 40 (= 172 world
     units, plus height), so far=120 sat inside the scene and clipped all
     shadows; near=40 stays well inside the ~120+ world units to the
     nearest slab point. */
  key.shadow.camera.near = 40;
  key.shadow.camera.far = 340;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.shadow.camera.updateProjectionMatrix();
  group.add(key);
  group.add(key.target);
  /* Sky/ground bounce, mirroring the engine's hemisphere light. */
  const sky = new HemisphereLight(0x27313d, 0x0a0c10, 0.5);
  group.add(sky);

  /* Everything onto layer 1 — including the rig lights, so the layer-0
     engine lights neither light nor shadow-map this subtree. */
  group.traverse((o) => o.layers.set(1));

  /* Albedo cap. three.js applies a scene's lights to every rendered object
     (light layers only gate light-vs-camera), so the engine sun — up to 2.6
     at noon — rakes straight into the pale cleanroom surfaces of the
     cutaway and the bloom pass white-outs them. Capping the linear albedo
     bounds the sun response; the local rig (below) is boosted to keep the
     authored night look. */
  group.traverse((o) => {
    const m = (o as { material?: unknown }).material as
      | { color?: { r: number; g: number; b: number }; envMapIntensity?: number }
      | undefined;
    if (m?.color) {
      const lum = m.color.r * 0.2126 + m.color.g * 0.7152 + m.color.b * 0.0722;
      if (lum > 0.3) {
        const k = 0.3 / lum;
        m.color.r *= k;
        m.color.g *= k;
        m.color.b *= k;
      }
    }
  });

  /* Grazing-angle spec cap (audit: Q-LAB clips to white at near/flat
     cameras). At flat angles the polished trims and tubes sit right in
     their Fresnel peak; roughness up + metalness down spreads that lobe,
     and a slightly lower env response keeps the sum under the bloom
     threshold without touching the authored day look at preset distance. */
  group.traverse((o) => {
    const om = (o as { material?: unknown }).material;
    const mats = Array.isArray(om) ? om : om ? [om] : [];
    for (const m of mats) {
      const mm = m as { metalness?: number; roughness?: number; envMapIntensity?: number };
      if (mm.metalness !== undefined && mm.roughness !== undefined) {
        if (mm.metalness >= 0.6 && mm.roughness <= 0.4) {
          mm.roughness = Math.max(mm.roughness, 0.52);
          mm.metalness = Math.min(mm.metalness, 0.7);
        }
      }
      if ("envMapIntensity" in mm) mm.envMapIntensity = 0.85;
      /* Emissive haircut: scene.update(t) rewrites emissiveIntensity each
         frame, but the emissive COLOR stays as authored here — scaling it
         trims every animated glow (LED pulses, readouts) by the same
         factor at the source. */
      const me = m as { emissive?: { r: number; g: number; b: number } };
      if (me.emissive) {
        me.emissive.r *= 0.85;
        me.emissive.g *= 0.85;
        me.emissive.b *= 0.85;
      }
    }
  });

  group.userData.info = {
    id: "qlab",
    title: "Q-LAB — The Birth of a Quantum Computer",
    body: "A separate exhibit beside the AI campus — its own technological area, not a stage of the AI. A complete quantum laboratory that builds its own machine in eleven phases, on its own floating island.",
    task: "Builds and runs a quantum computer: fabricate the chip, cool it to millikelvin temperatures, control the qubits, read out the first results.",
    relates: "Develops in parallel to the AI campus — never as one of its stages. The only (experimental) link is the hybrid bridge between the islands.",
  } satisfies InfoEntry;
  const parts = scene.parts as Record<string, Group | undefined>;
  const setInfo = (g: Group | undefined, info: InfoEntry) => {
    if (g) g.userData.info = info;
  };
  setInfo(parts.fridge, {
    id: "fridge",
    title: "Dilution Refrigerator",
    body: "A helium-3/helium-4 mixture cools the quantum processor stage by stage to millikelvin temperatures — colder than deep space.",
    task: "Holds the qubits at ~15 millikelvin, the only way superconducting quantum states survive.",
    relates: "The heart of Q-LAB: the chip from the fabrication bay is mounted here, driven by the control electronics racks.",
  });
  setInfo(parts.fab, {
    id: "fab",
    title: "Chip Fabrication",
    body: "A cleanroom bay where the quantum processor is patterned on site.",
    task: "Manufactures the quantum chip, then carries it across the lab to the cold stage of the refrigerator.",
    relates: "Supplies the processor for the dilution refrigerator; its pulses are tuned by the control electronics.",
  });
  setInfo(parts.quantum, {
    id: "quantum",
    title: "Quantum Processor",
    body: "Superconducting qubits addressed through microwave control lines. The probability visualizations stand for superposition and entanglement — not literal objects.",
    task: "Runs the actual quantum computation — a fundamentally different kind of computing from the AI campus next door.",
    relates: "Sits at the coldest point of the refrigerator; controlled and read out by the electronics racks and the classical hybrid link.",
  });
  setInfo(parts.racks, {
    id: "racks",
    title: "Control Electronics",
    body: "Racks of signal generators and measurement electronics — every quantum experiment leans on classical hardware.",
    task: "Generates the microwave pulses that drive the qubits and records their readout.",
    relates: "Commands the processor in the refrigerator; supervised from operations, fed by the classical compute racks.",
  });
  setInfo(parts.hpc, {
    id: "hpc",
    title: "Classical Compute & Hybrid Link",
    body: "Classical computers compile quantum programs, calibrate pulses and decode results — complement, not replacement.",
    task: "Does the classical half of every quantum run: compile, calibrate, decode.",
    relates: "Tied to the qubits through the control racks — and, experimentally, to the AI campus through the hybrid bridge.",
  });
  setInfo(parts.operations, {
    id: "operations",
    title: "Operations",
    body: "Scientists supervise calibration sweeps, gate sequences and measurement runs.",
    task: "Runs the laboratory: keeps it at temperature, sequences the experiments, watches every measurement.",
    relates: "Supervises fabrication, refrigerator and control racks — the human oversight of the whole Q-LAB flow.",
  });

  const pickables: Object3D[] = [group];

  /* Dev-only QA probe: live access to the Q-LAB subtree (light balance). */
  if (process.env.NODE_ENV !== "production") {
    (window as unknown as { __qlab?: Object3D }).__qlab = group;
  }

  return {
    group,
    apply(t: number, sun: SunState) {
      /* Geometry/animation state: the ported master-timeline update. */
      scene.update(t);
      /* Own day/night key light (same orbit math as the engine sun). The day
         coefficient is trimmed a touch vs. the ported original: at t=47 the
         wrapper key + the scene's own coolFill pushed the cutaway past the
         bloom threshold at near distances. */
      const az = sun.dayT * Math.PI * 2 + Math.PI * 0.15;
      key.position.set(Math.cos(az) * 40, 12 + 34 * Math.max(0.06, sun.day), Math.sin(az) * 40);
      key.intensity = 0.3 + 1.85 * sun.day;
      const warm = Math.max(0, 1 - sun.day * 1.6);
      key.color.setRGB(1, 0.86 + 0.13 * (1 - warm), 0.72 + 0.28 * (1 - warm));
      sky.intensity = 0.24 + 0.75 * sun.day;
    },
    tick() {
      /* The ported update is fully f(t); no per-frame state of its own. */
    },
    pickables,
    dispose() {
      disposeTree(group);
    },
  };
}
