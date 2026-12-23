/* The floating cutaway platform — the museum base of the whole diorama.

   A rectangular slab, 120 × 70 units, floating in the void. The cutaway
   reveals three strata: dressed stone surface, a technical soil layer with
   visible conduit runs, and a dark polished base. Foundations reach into
   the technical layer under every heavy structure. Everything appears in
   PHASE 1 (t 0…8) as a pure function of t: the platform surfaces from the
   dark. */

import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
} from "three";
import {
  PALETTE,
  ramp,
  popEase,
  type InfoEntry,
  type SunState,
  type World,
} from "./theme";

export const PLATFORM = { w: 120, d: 70, top: 0, bottom: -5.2 };

export function buildPlatform(): World {
  const group = new Group();
  group.name = "platform";
  const pickables: Object3D[] = [];
  const { w, d, bottom } = PLATFORM;

  /* --- Strata (top→down): dressed stone, technical soil, polished base --- */
  const surfaceH = 1.0;
  const soilH = 2.8;
  const baseH = 1.4;
  const surfaceMat = new MeshStandardMaterial({
    color: PALETTE.stoneDark,
    roughness: 0.82,
    metalness: 0.08,
  });
  const soilMat = new MeshStandardMaterial({
    color: PALETTE.soil,
    roughness: 0.95,
    metalness: 0.02,
  });
  const baseMat = new MeshStandardMaterial({
    color: 0x111318,
    roughness: 0.5,
    metalness: 0.4,
  });

  const surface = new Mesh(new BoxGeometry(w, surfaceH, d), surfaceMat);
  surface.position.y = -surfaceH / 2;
  const soil = new Mesh(new BoxGeometry(w, soilH, d), soilMat);
  soil.position.y = -surfaceH - soilH / 2;
  const base = new Mesh(new BoxGeometry(w, baseH, d), baseMat);
  base.position.y = bottom + baseH / 2;
  group.add(surface, soil, base);

  /* Brushed-aluminum trim frame along the top edge. The finish is kept
     matte enough that grazing camera angles cannot turn the rim into a
     mirror-hot line: a tighter spec lobe here was the main source of the
     edge bloom bleed at flat views (audit v9 niedrig-nah / sued / west). */
  const trimMat = new MeshStandardMaterial({
    color: PALETTE.titanium,
    roughness: 0.62,
    metalness: 0.68,
  });
  const trimH = 0.22;
  const trimT = 0.5;
  const trims: Array<[number, number, number, number]> = [
    [w + trimT * 2, trimT, 0, -d / 2 - trimT / 2],
    [w + trimT * 2, trimT, 0, d / 2 + trimT / 2],
    [trimT, d, -w / 2 - trimT / 2, 0],
    [trimT, d, w / 2 + trimT / 2, 0],
  ];
  for (const [sx, sz, x, z] of trims) {
    const m = new Mesh(new BoxGeometry(sx, trimH, sz), trimMat);
    m.position.set(x, -trimH / 2 + 0.02, z);
    group.add(m);
  }

  /* Underground conduit runs, visible on the two long cut sides. */
  const conduitMat = new MeshStandardMaterial({
    color: PALETTE.bridgeCyan,
    emissive: PALETTE.bridgeCyan,
    emissiveIntensity: 0,
    roughness: 0.4,
    metalness: 0.2,
  });
  const conduitGeo = new BoxGeometry(w * 0.94, 0.09, 0.09);
  const conduits: Mesh[] = [];
  for (let i = 0; i < 6; i += 1) {
    /* Proud of the soil face (half-thickness 0.045), like the trim —
       previously inset 0.35, i.e. buried inside the floor box. */
    const zSide = i < 3 ? -(d / 2 + 0.045) : d / 2 + 0.045;
    const y = -surfaceH - 0.45 - (i % 3) * 0.8;
    const c = new Mesh(conduitGeo, conduitMat);
    c.position.set(0, y, zSide);
    group.add(c);
    conduits.push(c);
  }

  /* Foundation pilings under the heavy structures (instanced). Their caps
     sit 6 cm below the surface slab to avoid z-fighting specks. */
  const pilingGeo = new CylinderGeometry(0.55, 0.7, soilH + surfaceH - 0.12, 10);
  const pilingMat = new MeshStandardMaterial({
    color: PALETTE.concrete,
    roughness: 0.9,
    metalness: 0.05,
  });
  const pilingSpots: Array<[number, number]> = [
    [-44, -16], [-44, 0], [-44, 16], [-22, -16], [-22, 0], [-22, 16],
    [0, -10], [0, 10],
    [24, -14], [24, 0], [24, 14], [42, -14], [42, 0], [42, 14],
  ];
  const pilings = new InstancedMesh(pilingGeo, pilingMat, pilingSpots.length);
  const dummy = new Object3D();
  pilingSpots.forEach(([x, z], i) => {
    dummy.position.set(x, -(surfaceH + soilH) / 2 - 0.06, z);
    dummy.updateMatrix();
    pilings.setMatrixAt(i, dummy.matrix);
  });
  pilings.instanceMatrix.needsUpdate = true;
  group.add(pilings);

  /* --- PHASE 1 emergence: the whole platform surfaces from the void --- */
  const apply = (t: number, sun: SunState) => {
    const p = popEase(ramp(t, 0.2, 2.5));
    const lift = (1 - p) * 9;
    group.position.y = lift;
    group.visible = p > 0.001;
    const s = 0.985 + 0.015 * p;
    group.scale.set(s, 1, s);
    /* Conduits energize with the infrastructure phase, glow harder at night. */
    const energize = ramp(t, 5, 11);
    conduitMat.emissiveIntensity = energize * (0.5 + 0.9 * sun.night);
  };
  const tick = () => {};

  const info: InfoEntry = {
    id: "platform",
    title: "The Cutaway Platform",
    body: "A floating museum base in three strata: dressed working surface, a technical underground layer with power and fiber conduits, and a polished foundation slab.",
    task: "Carries every building, road and cable of the AI campus — the stage the whole time-lapse plays on.",
    relates: "Everything stands on it: data center, cooling, power, the fiber spine and the edge terminals.",
  };
  base.userData.info = info;
  pickables.push(base);

  return {
    group,
    apply,
    tick,
    pickables,
    dispose() {
      pilings.dispose();
      [surface, soil, base, ...conduits].forEach((m) => {
        m.geometry.dispose();
        (m.material as MeshStandardMaterial).dispose();
      });
      pilingGeo.dispose();
      pilingMat.dispose();
      trimMat.dispose();
      conduitMat.dispose();
    },
  };
}
