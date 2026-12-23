/* The neural network — the AI world's signature structure floating above
   the data center: ~740 nodes in five layers, ~1,600 luminous connections,
   multi-hop activation pulses, and a deployment outflow toward the ops
   tower and the east-edge terminals.

   Accuracy note (spec): this is a feed-forward network diagram made
   physical — layers, directed connections, traveling activations. It is
   deliberately a *diagram*, not a biological brain.

   Story (pure functions of t, fully scrub-safe):
     P5  32…40  progressive formation: nodes pop layer by layer, edges wire
     P6  40…46  data ingestion: one wavefront sweeps input → output while
                the input horizon flickers under load
     P7  46…52  AI training: repeating forward-pass waves ride the wiring,
                layers light up in sequence, pulses run hot
     P8  52…56  evaluation: slow inference sweeps keep checking the net
     P9  56…59  deployment: the net condenses slightly while comet trails
                carry the trained model east to the ops tower / terminals

   Hierarchy: ~5 % of nodes are hubs — bigger, brighter, flickering beacons
   with sparse violet accents. Five instanced octahedron "layer cores"
   anchor each cluster horizon and glow with the passing wave.

   Render budget: 8 draw calls total (nodes, hubs, edges, merged frames,
   pulses, layer cores, deployment trails, deployment heads); edge waves
   run in a small custom shader instead of per-frame vertex rewrites.
   The network must be disposed via the returned dispose(). */

import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  OctahedronGeometry,
  Points,
  PointsMaterial,
  QuadraticBezierCurve3,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderer,
} from "three";
import {
  PALETTE,
  clamp01,
  easeInOut,
  flicker,
  glowSprite,
  hash01,
  popEase,
  ramp,
  type InfoEntry,
  type SunState,
  type World,
} from "./theme";

interface Layer {
  x: number;
  count: number;
  yMid: number;
  ySpread: number;
  zSpread: number;
}

const LAYERS: Layer[] = [
  { x: -47, count: 200, yMid: 18, ySpread: 5.5, zSpread: 18 },
  { x: -40.5, count: 170, yMid: 21, ySpread: 6, zSpread: 17 },
  { x: -34, count: 150, yMid: 24, ySpread: 6.5, zSpread: 16 },
  { x: -27.5, count: 130, yMid: 27, ySpread: 6, zSpread: 14 },
  { x: -21, count: 90, yMid: 30, ySpread: 4.5, zSpread: 11 },
];

/* Wires per node into the next layer, per layer pair. Dense west pairs
   (0→1, 1→2) wire only 2-deep: hundreds of short hairlines compress into
   the same screen pixels at preset distance and stack additively into a
   white knot — fewer wires keep the funnel structured while the violet
   east keeps its full 3-deep weave. */
const K_OUT = [2, 2, 3, 3];
const PULSE_COUNT = 150;
const HUB_THRESHOLD = 0.947; /* hash01 draw above this → hub node (~5 %) */
const TRAIL_COUNT = 18;
const TRAIL_PTS = 16;
const TRAIL_STAGGER = 0.14; /* s between deployment trail launches */
const TRAIL_DUR = 1.75; /* s per trail flight (P9 window 56…59) */

/* Fixed east-edge destinations (ops roof + deployment terminal tips,
   coordinates match ai/ops.ts). */
const TERM_TIPS: Array<[number, number, number]> = [
  [48, 4.62, -24], [51, 4.62, -14.5], [48, 4.62, -5],
  [51, 4.62, 4.5], [48, 4.62, 14], [51, 4.62, 23.5],
];

export function buildNeuralNet(): World {
  const group = new Group();
  group.name = "neuralNet";
  /* Condensation (P9) scales only the net body — the deployment trails
     must keep their fixed east-edge target coordinates. */
  const netGroup = new Group();
  const deployGroup = new Group();
  group.add(netGroup, deployGroup);
  const pickables: Object3D[] = [];

  /* --- Node positions (seeded, deterministic) --- */
  const nodePos: Array<{ x: number; y: number; z: number; layer: number }> = [];
  LAYERS.forEach((L, li) => {
    for (let i = 0; i < L.count; i += 1) {
      const h1 = hash01(li * 100000 + i * 3 + 1);
      const h2 = hash01(li * 100000 + i * 3 + 2);
      const h3 = hash01(li * 100000 + i * 3 + 3);
      /* Gaussian-ish disc via two uniforms (Irwin–Hall lite). */
      const gy = (h1 + h2 - 1) * 1.4;
      nodePos.push({
        x: L.x + (h3 - 0.5) * 2.4,
        y: L.yMid + gy * L.ySpread,
        z: (h2 - 0.5) * 2 * L.zSpread,
        layer: li,
      });
    }
  });
  const N = nodePos.length;
  const layerStart: number[] = [];
  { let acc = 0; for (const L of LAYERS) { layerStart.push(acc); acc += L.count; } }

  /* Layer color gradient: cyan → blue → violet. */
  const layerColors = [new Color(PALETTE.aiCyan), new Color(PALETTE.aiBlue),
    new Color(0x6366f1), new Color(0x7c6cf6), new Color(PALETTE.aiViolet)];

  /* Dense west layers carry less ink: ~200 node sprites plus their short
     edges stack additively and clip to pure white at preset distance
     (~50 u). The per-layer ink factor thins only the dense input side —
     the violet output layers and the hub beacons keep full brightness.
     Edges run one notch deeper (they are the dominant stacker). */
  const LAYER_INK = [0.5, 0.66, 0.82, 1, 1];
  const LAYER_INK_EDGE = [0.45, 0.62, 0.74, 1, 1];

  /* --- Edges: each node → K nearest in the next layer (K per pair) --- */
  const edgeA: number[] = [];
  const edgeB: number[] = [];
  let base = 0;
  for (let li = 0; li < LAYERS.length - 1; li += 1) {
    const K = K_OUT[li];
    const nextStart = base + LAYERS[li].count;
    const nextEnd = nextStart + LAYERS[li + 1].count;
    for (let i = 0; i < LAYERS[li].count; i += 1) {
      const a = base + i;
      const A = nodePos[a];
      /* Partial selection sort for K nearest — deterministic, no allocation. */
      const best: Array<{ j: number; d: number }> = [];
      for (let j = nextStart; j < nextEnd; j += 1) {
        const B = nodePos[j];
        const dx = A.x - B.x, dy = A.y - B.y, dz = A.z - B.z;
        const d = dx * dx + dy * dy + dz * dz;
        if (best.length < K) {
          best.push({ j, d });
          best.sort((p, q) => p.d - q.d);
        } else if (d < best[K - 1].d) {
          best[K - 1] = { j, d };
          best.sort((p, q) => p.d - q.d);
        }
      }
      for (const b of best) { edgeA.push(a); edgeB.push(b.j); }
    }
    base = nextStart;
  }
  const E = edgeA.length;

  /* Successor lists for multi-hop pulse paths (every node in layers 0…3
     has at least two outgoing edges). */
  const succ: number[][] = Array.from({ length: N }, () => [] as number[]);
  for (let e = 0; e < E; e += 1) succ[edgeA[e]].push(edgeB[e]);

  /* --- Hub nodes: ~5 % drawn bigger and brighter, sparse violet --- */
  const hubIdx: number[] = [];
  for (let i = 0; i < N; i += 1) if (hash01(i * 7 + 11) > HUB_THRESHOLD) hubIdx.push(i);
  const H = hubIdx.length;
  const hubGeo = new BufferGeometry();
  const hubXYZ = new Float32Array(H * 3);
  const hubCol = new Float32Array(H * 3);
  const hubBaseCol = new Float32Array(H * 3);
  const violetHub = new Color(0xb39dfa);
  hubIdx.forEach((ni, h) => {
    const p = nodePos[ni];
    hubXYZ[h * 3] = p.x; hubXYZ[h * 3 + 1] = p.y; hubXYZ[h * 3 + 2] = p.z;
    const c = hash01(ni * 7 + 13) > 0.78 ? violetHub : layerColors[p.layer];
    /* Whiten toward a hot core so hubs read a notch above the cloud. */
    hubBaseCol[h * 3] = c.r + (1 - c.r) * 0.32;
    hubBaseCol[h * 3 + 1] = c.g + (1 - c.g) * 0.32;
    hubBaseCol[h * 3 + 2] = c.b + (1 - c.b) * 0.32;
  });
  hubGeo.setAttribute("position", new Float32BufferAttribute(hubXYZ, 3));
  hubGeo.setAttribute("color", new Float32BufferAttribute(hubCol, 3));
  const hubSprite = glowSprite("rgba(255,255,255,1)", "rgba(150,200,255,0.5)", 64);
  const hubMat = new PointsMaterial({
    size: 2.2,
    map: hubSprite,
    vertexColors: true,
    transparent: true,
    opacity: 0,
    blending: AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const hubs = new Points(hubGeo, hubMat);
  hubs.frustumCulled = false;
  netGroup.add(hubs);

  /* Distance-aware additive fade: 740 points + hubs + edges compress into
     a few pixels at overview distance (~300 u), and additive stacking +
     bloom blow the net out into a white blob. The fade keeps the net at
     full glory at preset distance (≤120 u) and thins all additive
     brightness to ~32 % at ≥300 u, so the LATTICE reads instead of a
     nebula. Recomputed per object per frame (pure f(camera) — deterministic
     and scrub-safe); every additive object fades its own material, so
     depth-sorted render order never matters. */
  const netCenter = new Vector3(-34, 24, 0);
  const attachFade = (
    obj: Points | LineSegments | Mesh,
    isShader: boolean,
  ) => {
    obj.onBeforeRender = (
      _renderer: WebGLRenderer,
      _scene: Scene,
      camera,
    ) => {
      const d = camera.position.distanceTo(netCenter);
      const fade = 1 - 0.85 * clamp01((d - 100) / 200);
      if (fade >= 1) return;
      const mat = obj.material as PointsMaterial | ShaderMaterial;
      if (isShader) {
        const u = (mat as ShaderMaterial).uniforms;
        if (u.uOpacity && u.uOpacity.value > 0) u.uOpacity.value *= fade;
      } else if ((mat as PointsMaterial).opacity > 0) {
        (mat as PointsMaterial).opacity *= fade;
      }
    };
  };
  attachFade(hubs, false);

  /* --- GPU buffers (base node cloud) --- */
  const nodeGeo = new BufferGeometry();
  const nodeXYZ = new Float32Array(N * 3);
  const nodeCol = new Float32Array(N * 3);
  nodePos.forEach((p, i) => {
    nodeXYZ[i * 3] = p.x; nodeXYZ[i * 3 + 1] = p.y; nodeXYZ[i * 3 + 2] = p.z;
    const c = layerColors[p.layer];
    const ink = LAYER_INK[p.layer];
    nodeCol[i * 3] = c.r * ink; nodeCol[i * 3 + 1] = c.g * ink; nodeCol[i * 3 + 2] = c.b * ink;
  });
  nodeGeo.setAttribute("position", new Float32BufferAttribute(nodeXYZ, 3));
  nodeGeo.setAttribute("color", new Float32BufferAttribute(nodeCol, 3));

  const nodeSprite = glowSprite("rgba(255,255,255,1)", "rgba(140,190,255,0.55)", 64);
  const nodeMat = new PointsMaterial({
    size: 1.15,
    map: nodeSprite,
    vertexColors: true,
    transparent: true,
    opacity: 0,
    blending: AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const nodes = new Points(nodeGeo, nodeMat);
  nodes.frustumCulled = false;
  netGroup.add(nodes);
  attachFade(nodes, false);

  /* --- Edges + signal-wave shader -------------------------------------
     Each vertex carries aPhase: normalized x-position along the net plus
     a per-edge hash jitter, so wavefronts cross every connection instead
     of sweeping as a flat plane. Four f(t) channels: idle drift, ingest
     sweep (P6), training passes (P7, repeating), evaluation sweep (P8). */
  const X0 = LAYERS[0].x - 1.2;
  const X1 = LAYERS[LAYERS.length - 1].x + 1.2;
  const edgeGeo = new BufferGeometry();
  const edgeXYZ = new Float32Array(E * 6);
  const edgeCol = new Float32Array(E * 6);
  const edgePhase = new Float32Array(E * 2);
  for (let e = 0; e < E; e += 1) {
    const A = nodePos[edgeA[e]];
    const B = nodePos[edgeB[e]];
    edgeXYZ.set([A.x, A.y, A.z, B.x, B.y, B.z], e * 6);
    const cA = layerColors[A.layer];
    const cB = layerColors[B.layer];
    /* Edge brightness scales with distance (short = strong) — reads as
       a real diagram instead of a hairball. Dense-layer ends carry less
       ink, so each line fades from a dim input end to a full output end. */
    const dx = A.x - B.x, dy = A.y - B.y, dz = A.z - B.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const w = clamp01(1.15 - dist / 16) * 0.34 + 0.05;
    const wA = w * LAYER_INK_EDGE[A.layer];
    const wB = w * LAYER_INK_EDGE[B.layer];
    edgeCol.set([cA.r * wA, cA.g * wA, cA.b * wA, cB.r * wB, cB.g * wB, cB.b * wB], e * 6);
    const jit = hash01(e * 17 + 3) * 0.14;
    edgePhase[e * 2] = clamp01((A.x - X0) / (X1 - X0)) * 0.86 + jit;
    edgePhase[e * 2 + 1] = clamp01((B.x - X0) / (X1 - X0)) * 0.86 + jit;
  }
  edgeGeo.setAttribute("position", new Float32BufferAttribute(edgeXYZ, 3));
  edgeGeo.setAttribute("color", new Float32BufferAttribute(edgeCol, 3));
  edgeGeo.setAttribute("aPhase", new Float32BufferAttribute(edgePhase, 1));
  const edgeMat = new ShaderMaterial({
    uniforms: {
      uOpacity: { value: 0 },
      uWaveIdle: { value: 0 }, uPhaseIdle: { value: 0 },
      uWaveIngest: { value: 0 }, uPhaseIngest: { value: 0 },
      uWaveTrain: { value: 0 }, uPhaseTrain: { value: 0 },
      uWaveEval: { value: 0 }, uPhaseEval: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      varying vec3 vColor;
      varying float vPhase;
      void main() {
        vColor = color;
        vPhase = aPhase;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform float uWaveIdle;
      uniform float uPhaseIdle;
      uniform float uWaveIngest;
      uniform float uPhaseIngest;
      uniform float uWaveTrain;
      uniform float uPhaseTrain;
      uniform float uWaveEval;
      uniform float uPhaseEval;
      varying vec3 vColor;
      varying float vPhase;

      /* Bright band at the moving front plus a short trailing echo. */
      float band(float front, float ph) {
        float d = front - ph;
        float lead = exp(-d * d * 42.0);
        float tail = exp(-(d - 0.14) * (d - 0.14) * 30.0) * 0.45;
        return lead + tail;
      }

      void main() {
        float boost =
          uWaveIdle * band(uPhaseIdle, vPhase) +
          uWaveIngest * band(uPhaseIngest, vPhase) +
          uWaveTrain * band(uPhaseTrain, vPhase) +
          uWaveEval * band(uPhaseEval, vPhase);
        vec3 c = vColor * (1.0 + boost * 1.75) + vec3(0.62, 0.88, 1.0) * boost * 0.5;
        gl_FragColor = vec4(c, uOpacity);
      }
    `,
    vertexColors: true,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const edges = new LineSegments(edgeGeo, edgeMat);
  edges.frustumCulled = false;
  netGroup.add(edges);
  attachFade(edges, true);

  /* --- Layer frames: one merged LineSegments of five faint rectangles
         (cluster horizons); per-vertex colors carry the forward-pass wave
         so layers light up in sequence during training. --- */
  const frameGeo = new BufferGeometry();
  const framePos = new Float32Array(LAYERS.length * 8 * 3);
  const frameCol = new Float32Array(LAYERS.length * 8 * 3);
  LAYERS.forEach((L, li) => {
    const sy = L.ySpread * 1.5;
    const sz = L.zSpread * 1.05;
    const c = [
      [L.x, L.yMid - sy, -sz],
      [L.x, L.yMid + sy, -sz],
      [L.x, L.yMid + sy, sz],
      [L.x, L.yMid - sy, sz],
    ];
    const o = li * 24;
    for (let s = 0; s < 4; s += 1) {
      const a = c[s];
      const b = c[(s + 1) % 4];
      framePos.set([a[0], a[1], a[2], b[0], b[1], b[2]], o + s * 6);
    }
  });
  frameGeo.setAttribute("position", new Float32BufferAttribute(framePos, 3));
  frameGeo.setAttribute("color", new Float32BufferAttribute(frameCol, 3));
  const frameMat = new LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const frames = new LineSegments(frameGeo, frameMat);
  frames.frustumCulled = false;
  netGroup.add(frames);
  attachFade(frames, false);

  /* --- Layer cores: five instanced octahedra at the cluster centroids,
         slowly tumbling (f(t)) and glowing with the passing wave. --- */
  const coreGeo = new OctahedronGeometry(0.85, 0);
  const coreMat = new MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const coreMesh = new InstancedMesh(coreGeo, coreMat, LAYERS.length);
  coreMesh.frustumCulled = false;
  attachFade(coreMesh, false);
  netGroup.add(coreMesh);
  const dummy = new Object3D();
  const tmpColor = new Color();

  /* --- Data pulses: multi-hop activation packets. Each pulse rides a
         deterministic input→output path (hash01-chosen successor at every
         layer); positions are f(t), no allocation per frame. --- */
  const pulsePath = new Float32Array(PULSE_COUNT * 5 * 3);
  const pulseChain = new Uint16Array(PULSE_COUNT * 5);
  const pulseDur = new Float32Array(PULSE_COUNT);
  const pulseOff = new Float32Array(PULSE_COUNT);
  for (let i = 0; i < PULSE_COUNT; i += 1) {
    let n = Math.floor(hash01(i * 29 + 1) * LAYERS[0].count);
    if (n >= LAYERS[0].count) n = LAYERS[0].count - 1;
    pulseChain[i * 5] = n;
    for (let h = 1; h < 5; h += 1) {
      const list = succ[pulseChain[i * 5 + h - 1]];
      let k = Math.floor(hash01(i * 131 + h * 17 + 7) * list.length);
      if (k >= list.length) k = list.length - 1;
      pulseChain[i * 5 + h] = list[k];
    }
    for (let h = 0; h < 5; h += 1) {
      const p = nodePos[pulseChain[i * 5 + h]];
      const o = (i * 5 + h) * 3;
      pulsePath[o] = p.x; pulsePath[o + 1] = p.y; pulsePath[o + 2] = p.z;
    }
    pulseDur[i] = 3.4 + hash01(i * 13 + 6) * 2.4;
    pulseOff[i] = hash01(i * 13 + 7);
  }
  const pulseGeo = new BufferGeometry();
  const pulseXYZ = new Float32Array(PULSE_COUNT * 3);
  pulseGeo.setAttribute("position", new Float32BufferAttribute(pulseXYZ, 3));
  const pulseSprite = glowSprite("rgba(255,255,255,1)", "rgba(90,200,255,0.8)", 64);
  const pulseMat = new PointsMaterial({
    size: 0.95,
    map: pulseSprite,
    color: 0xbfe9ff,
    transparent: true,
    opacity: 0,
    blending: AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const pulses = new Points(pulseGeo, pulseMat);
  pulses.frustumCulled = false;
  attachFade(pulses, false);
  netGroup.add(pulses);

  /* --- Deployment outflow (P9): comet trails from the output layer to
         fixed east-edge targets (ops roof, terminal tips). One merged
         LineSegments — additive vertex colors do the comet + the faint
         legacy line, so the whole outflow costs a single draw call. --- */
  const SEGS_PER = TRAIL_PTS - 1;
  const trailCurves: QuadraticBezierCurve3[] = [];
  for (let i = 0; i < TRAIL_COUNT; i += 1) {
    const si = N - LAYERS[4].count
      + Math.min(LAYERS[4].count - 1, Math.floor(((i + 0.6 * hash01(i * 53 + 9)) / TRAIL_COUNT) * LAYERS[4].count));
    const src = nodePos[si];
    const ti = (i - 8) % TERM_TIPS.length;
    const tz = 1.2 * Math.floor((i - 8) / TERM_TIPS.length);
    const tgt = i < 6
      ? new Vector3(TERM_TIPS[i][0], TERM_TIPS[i][1], TERM_TIPS[i][2])
      : i < 8
        ? new Vector3(i === 6 ? 17 : 23, 6.3, i === 6 ? -11 : -5)
        : new Vector3(TERM_TIPS[ti][0], TERM_TIPS[ti][1], TERM_TIPS[ti][2] + tz);
    const mid = new Vector3(
      (src.x + tgt.x) / 2,
      (src.y + tgt.y) / 2 + 6 + hash01(i * 47 + 3) * 7,
      (src.z + tgt.z) / 2,
    );
    /* Start just off the east face so the slight P9 condensation never
       visually detaches a trail from the net. */
    trailCurves.push(new QuadraticBezierCurve3(
      new Vector3(src.x + 1.2, src.y, src.z), mid, tgt,
    ));
  }
  const trailGeo = new BufferGeometry();
  const trailXYZ = new Float32Array(TRAIL_COUNT * SEGS_PER * 2 * 3);
  const trailCol = new Float32Array(TRAIL_COUNT * SEGS_PER * 2 * 3);
  trailCurves.forEach((curve, i) => {
    const pts = curve.getPoints(SEGS_PER);
    for (let j = 0; j < SEGS_PER; j += 1) {
      const a = pts[j];
      const b = pts[j + 1];
      trailXYZ.set([a.x, a.y, a.z, b.x, b.y, b.z], (i * SEGS_PER + j) * 6);
    }
  });
  trailGeo.setAttribute("position", new Float32BufferAttribute(trailXYZ, 3));
  trailGeo.setAttribute("color", new Float32BufferAttribute(trailCol, 3));
  const trailMat = new LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 1,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const trails = new LineSegments(trailGeo, trailMat);
  trails.frustumCulled = false;
  deployGroup.add(trails);
  const trailTint: Array<[number, number, number]> = trailCurves.map((_, i) =>
    hash01(i * 97 + 3) > 0.78 ? [0.78, 0.56, 1.2] : [0.5, 1.0, 1.25]);

  /* Glowing packet heads riding the trails. */
  const headGeo = new BufferGeometry();
  const headXYZ = new Float32Array(TRAIL_COUNT * 3);
  const headCol = new Float32Array(TRAIL_COUNT * 3);
  headGeo.setAttribute("position", new Float32BufferAttribute(headXYZ, 3));
  headGeo.setAttribute("color", new Float32BufferAttribute(headCol, 3));
  const headSprite = glowSprite("rgba(255,255,255,1)", "rgba(140,220,255,0.7)", 64);
  const headMat = new PointsMaterial({
    size: 3.4,
    map: headSprite,
    vertexColors: true,
    transparent: true,
    opacity: 1,
    blending: AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const heads = new Points(headGeo, headMat);
  heads.frustumCulled = false;
  deployGroup.add(heads);
  const tmpVec = new Vector3();
  const pointB = new Float32Array(TRAIL_PTS);
  let deployIdle = true;

  const apply = (t: number, sun: SunState) => {
    const form = ramp(t, 32, 40);
    const wired = ramp(t, 34, 46);
    /* Formation drives visibility/opacity: the previous separate
       36→48 ramp hid the group for the first 4 s of phase 5 while
       `form` (32→40) was already growing nodes. */
    const ingest = ramp(t, 40, 46);
    const training = ramp(t, 46, 52);
    const evalP = ramp(t, 52, 56);
    const deploy = ramp(t, 56, 59);
    if (form <= 0) {
      group.visible = false;
      return;
    }
    group.visible = true;
    /* Outflow objects only draw inside the deployment window. */
    deployGroup.visible = deploy > 0;

    const activeNodes = Math.floor(N * form);
    const activeEdges = Math.floor(E * wired);
    const nightBoost = 0.55 + 0.45 * sun.night;

    /* Nodes appear layer by layer, input first; faint collective shimmer
       once fully trained; condensation dims the body slightly in P9. */
    nodeGeo.setDrawRange(0, activeNodes);
    const shimmer = training > 0.9 ? 0.06 * flicker(11, t) : 0;
    nodeMat.opacity = Math.min(1,
      0.68 * form * nightBoost * (1 - 0.2 * deploy) + shimmer);

    /* Hub beacons: brighter, per-node deterministic flicker, gated by
       formation so no hub shines before its node exists. */
    for (let h = 0; h < H; h += 1) {
      const ni = hubIdx[h];
      const b = (ni < activeNodes ? 1 : 0) * (0.6 + 0.35 * flicker(ni * 3 + 1, t));
      hubCol[h * 3] = hubBaseCol[h * 3] * b;
      hubCol[h * 3 + 1] = hubBaseCol[h * 3 + 1] * b;
      hubCol[h * 3 + 2] = hubBaseCol[h * 3 + 2] * b;
    }
    hubGeo.attributes.color.needsUpdate = true;
    hubMat.opacity = Math.min(1, nodeMat.opacity * 0.9);
    hubMat.size = 1.6 + 0.4 * training;

    /* Edges wire up progressively; wavefront channels are f(t). */
    edgeGeo.setDrawRange(0, activeEdges * 2);
    const u = edgeMat.uniforms;
    u.uOpacity.value = 0.9 * (1 - 0.25 * deploy);
    u.uWaveIdle.value = 0.07 * form;
    u.uPhaseIdle.value = ((t / 11) % 1) * 1.3 - 0.15;
    u.uWaveIngest.value = 0.85 * ramp(t, 40.4, 41.6) * (1 - ramp(t, 45, 46.3));
    u.uPhaseIngest.value = ((t - 40) / 6) * 1.3 - 0.15;
    u.uWaveTrain.value = training * (1 - 0.55 * evalP) * (1 - deploy);
    u.uPhaseTrain.value = ((((t - 46) / 2.6) % 1 + 1) % 1) * 1.3 - 0.15;
    u.uWaveEval.value = evalP * (1 - deploy) * 0.45;
    u.uPhaseEval.value = ((((t - 52) / 5) % 1 + 1) % 1) * 1.3 - 0.15;

    /* Forward-pass wave: how brightly each layer is lit right now.
       Training runs fast passes, evaluation slow sweeps, ingestion
       pushes into the input layer. */
    const lit = [0, 0, 0, 0, 0];
    const front = ((((t - 46) / 2.6) % 1 + 1) % 1) * 5.6;
    const frontE = ((((t - 52) / 5) % 1 + 1) % 1) * 5.6;
    const trainWave = training * (1 - 0.55 * evalP) * (1 - deploy);
    const evalWave = evalP * (1 - deploy) * 0.4;
    const ingestGlow = ingest * (0.3 + 0.4 * flicker(31, t)) * (1 - deploy);
    for (let li = 0; li < LAYERS.length; li += 1) {
      const dTr = front - li;
      const dEv = frontE - li;
      lit[li] = trainWave * Math.exp(-dTr * dTr * 1.35)
        + evalWave * Math.exp(-dEv * dEv * 1.2);
    }
    lit[0] += ingestGlow;
    lit[1] += ingestGlow * 0.35;

    /* Layer horizons: brightness = base + wave, gated by formation. */
    for (let li = 0; li < LAYERS.length; li += 1) {
      const gate = activeNodes > layerStart[li] ? 1 : 0;
      const br = gate * (0.2 + lit[li] * 1.1);
      const c = layerColors[li];
      const o = li * 24;
      for (let v = 0; v < 8; v += 1) {
        frameCol[o + v * 3] = c.r * br;
        frameCol[o + v * 3 + 1] = c.g * br;
        frameCol[o + v * 3 + 2] = c.b * br;
      }
    }
    frameGeo.attributes.color.needsUpdate = true;
    frameMat.opacity = 0.5 * form * (1 - 0.25 * deploy);

    /* Layer cores tumble slowly and glow with their wave. */
    for (let li = 0; li < LAYERS.length; li += 1) {
      const L = LAYERS[li];
      const lp = popEase(ramp(t, 32.5 + li * 1.1, 35.5 + li * 1.1))
        * (activeNodes > layerStart[li] ? 1 : 0.001);
      dummy.position.set(L.x, L.yMid, 0);
      dummy.rotation.set(0, t * 0.22 + li * 1.7, 0.18 * Math.sin(t * 0.4 + li));
      dummy.scale.setScalar(Math.max(0.001, lp * (0.75 + lit[li] * 0.5)));
      dummy.updateMatrix();
      coreMesh.setMatrixAt(li, dummy.matrix);
      /* Dense-layer cores ride the same ink rule, a touch firmer
         (0.45 + 0.55·ink): the mid cores sit exactly where the edge
         funnel converges on screen, violet cores stay full. */
      coreMesh.setColorAt(li, tmpColor.copy(layerColors[li])
        .multiplyScalar((0.45 + 0.55 * LAYER_INK[li]) * (0.55 + lit[li] * 1.15)));
    }
    coreMesh.instanceMatrix.needsUpdate = true;
    if (coreMesh.instanceColor) coreMesh.instanceColor.needsUpdate = true;
    coreMat.opacity = 0.42 * form * (1 - 0.3 * deploy);

    /* Pulses: live count grows with ingestion/training, thins out when
       the model is deployed; hidden packets park at y = -9999. */
    const live = Math.floor(PULSE_COUNT
      * clamp01(0.28 + ingest * 0.37 + training * 0.35) * (1 - 0.5 * deploy));
    for (let i = 0; i < PULSE_COUNT; i += 1) {
      let vis = i < live;
      if (vis) {
        const uu = (t / pulseDur[i] + pulseOff[i]) % 1;
        const seg = Math.min(3, Math.floor(uu * 4));
        if (pulseChain[i * 5 + seg + 1] >= activeNodes) vis = false;
        else {
          const f = uu * 4 - seg;
          const a = (i * 5 + seg) * 3;
          const b = a + 3;
          pulseXYZ[i * 3] = pulsePath[a] + (pulsePath[b] - pulsePath[a]) * f;
          pulseXYZ[i * 3 + 1] = pulsePath[a + 1] + (pulsePath[b + 1] - pulsePath[a + 1]) * f;
          pulseXYZ[i * 3 + 2] = pulsePath[a + 2] + (pulsePath[b + 2] - pulsePath[a + 2]) * f;
        }
      }
      if (!vis) pulseXYZ[i * 3 + 1] = -9999;
    }
    pulseGeo.attributes.position.needsUpdate = true;
    pulseMat.opacity = Math.min(1,
      0.72 * form * (1 + 0.35 * training) * (1 - 0.4 * deploy));

    /* Deployment outflow: staggered comet trails east; after landing a
       faint legacy line stays (additive colors, zero = invisible). */
    if (deploy <= 0) {
      if (!deployIdle) {
        trailCol.fill(0);
        headCol.fill(0);
        for (let i = 0; i < TRAIL_COUNT; i += 1) headXYZ[i * 3 + 1] = -9999;
        trailGeo.attributes.color.needsUpdate = true;
        headGeo.attributes.color.needsUpdate = true;
        headGeo.attributes.position.needsUpdate = true;
        deployIdle = true;
      }
    } else {
      deployIdle = false;
      for (let i = 0; i < TRAIL_COUNT; i += 1) {
        const startT = 56 + i * TRAIL_STAGGER;
        const w = ramp(t, startT - 0.05, startT + 0.35);
        const p = ramp(t, startT, startT + TRAIL_DUR);
        for (let j = 0; j < TRAIL_PTS; j += 1) {
          const s = j / SEGS_PER;
          const d = p - s;
          let b = d <= 0 ? 0 : Math.exp(-d * 3.0) * 2.0;
          if (p >= 0.999) b = Math.max(b, 0.3);
          pointB[j] = b * w;
        }
        const c = trailTint[i];
        for (let j = 0; j < SEGS_PER; j += 1) {
          const o = (i * SEGS_PER + j) * 6;
          trailCol[o] = c[0] * pointB[j];
          trailCol[o + 1] = c[1] * pointB[j];
          trailCol[o + 2] = c[2] * pointB[j];
          trailCol[o + 3] = c[0] * pointB[j + 1];
          trailCol[o + 4] = c[1] * pointB[j + 1];
          trailCol[o + 5] = c[2] * pointB[j + 1];
        }
        if (p <= 0.001) {
          headXYZ[i * 3 + 1] = -9999;
        } else {
          trailCurves[i].getPoint(easeInOut(p), tmpVec);
          headXYZ[i * 3] = tmpVec.x;
          headXYZ[i * 3 + 1] = tmpVec.y;
          headXYZ[i * 3 + 2] = tmpVec.z;
          const fade = (1 - ramp(p, 0.92, 1)) * w;
          headCol[i * 3] = 0.85 * fade;
          headCol[i * 3 + 1] = 0.97 * fade;
          headCol[i * 3 + 2] = 1.05 * fade;
        }
      }
      trailGeo.attributes.color.needsUpdate = true;
      headGeo.attributes.color.needsUpdate = true;
      headGeo.attributes.position.needsUpdate = true;
    }

    /* Condensation: the trained net pulls itself slightly together. */
    const s = 1 - 0.045 * deploy;
    netGroup.scale.setScalar(s);
  };
  const tick = () => {};

  const info: InfoEntry = {
    id: "neural-net",
    title: "The Neural Network",
    body: "A five-layer feed-forward network of ~740 nodes and ~1,600 connections above the data center. Hub nodes burn brighter, signal waves sweep the wiring, training lights the layers forward pass by pass.",
    task: "It IS the AI being built: the network connects, ingests data, trains, gets evaluated and finally deploys — every phase visible in the wiring.",
    relates: "Runs on the GPU racks below, drinks from the data hub; at deployment it condenses while comet trails carry the model east to the terminals.",
  };
  group.userData.info = info;
  pickables.push(group);

  return { group, apply, tick, pickables, dispose() {
    nodeGeo.dispose(); hubGeo.dispose(); edgeGeo.dispose(); frameGeo.dispose();
    pulseGeo.dispose(); coreGeo.dispose(); trailGeo.dispose(); headGeo.dispose();
    nodeMat.dispose(); hubMat.dispose(); edgeMat.dispose(); frameMat.dispose();
    pulseMat.dispose(); coreMat.dispose(); trailMat.dispose(); headMat.dispose();
    nodeSprite.dispose(); hubSprite.dispose(); pulseSprite.dispose(); headSprite.dispose();
  } };
}
