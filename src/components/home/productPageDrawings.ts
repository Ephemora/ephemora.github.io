import {
  arc,
  buildStrokes,
  handwriting,
  resetDrawingSeed,
  seg,
  steady,
  type BuiltStroke,
  type StrokeSpec,
} from "./cryostatDrawing";

const VIEW_BOX: [number, number, number, number] = [0, 0, 900, 620];

function makeBuilder(seed: number) {
  resetDrawingSeed(seed);
  const specs: StrokeSpec[] = [];
  const add = (
    pts: number[][],
    width: number,
    phase: number,
    kind: StrokeSpec["kind"] = "main",
    opacity = kind === "construction" ? 0.4 : 0.78,
  ) => {
    const length = pts.reduce((sum, point, index) => {
      if (!index) return sum;
      const previous = pts[index - 1];
      return sum + Math.hypot(point[0] - previous[0], point[1] - previous[1]);
    }, 0);
    specs.push({
      pts: steady(pts, kind === "construction" ? 0.6 : Math.min(1.05, Math.max(0.3, length * 0.012)), 0.16),
      w: width,
      o: opacity,
      phase,
      kind,
    });
  };
  const line = (a: number[], b: number[], width: number, phase: number, kind?: StrokeSpec["kind"], opacity?: number) => {
    add(seg(a, b), width, phase, kind, opacity);
  };
  const poly = (pts: number[][], width: number, phase: number, kind?: StrokeSpec["kind"], opacity?: number) =>
    add([...pts, pts[0]], width, phase, kind, opacity);
  const note = (text: string, x: number, y: number, size: number, phase: number, width = 0.72) => {
    specs.push(...handwriting(text, x, y, size, width, phase));
  };
  return { specs, add, line, poly, note, done: () => buildStrokes(specs, { viewBox: VIEW_BOX, defaultWidth: 1 }) };
}

/** An open, three-quarter project city with one file under review and Forge nearby. */
export function buildSkylineDrawing(): BuiltStroke[] {
  const { add, line, poly, note, done } = makeBuilder(7301);
  const project = (u: number, v: number, z = 0): number[] => [440 + (u - v) * 92, 176 + (u + v) * 39 - z];

  // Phase 0: a light city datum and street perspective, deliberately left visible only briefly.
  line([440, 145], [440, 436], 0.48, 0, "construction", 0.35);
  line([165, 285], [705, 500], 0.45, 0, "construction", 0.3);
  line([715, 285], [176, 502], 0.45, 0, "construction", 0.3);
  for (const n of [0.35, 1.15, 2.05, 2.75]) {
    add([project(n, 0), project(n, 3.05)], 0.48, 0, "construction", 0.28);
    add([project(0, n), project(3.05, n)], 0.48, 0, "construction", 0.28);
  }

  // Phase 1: the streets describe the districts; the city has no enclosing panel.
  for (const n of [0.12, 1.42, 2.92]) {
    add([project(n, 0.08), project(n, 2.95)], n === 1.42 ? 1.6 : 1.1, 1, "main", n === 1.42 ? 0.58 : 0.42);
    add([project(0.08, n), project(2.95, n)], n === 1.42 ? 1.6 : 1.1, 1, "main", n === 1.42 ? 0.58 : 0.42);
  }
  // Short, broken curb strokes give the hand-drawn street grid a looser scale.
  for (const [u, v] of [[0.08, 0.2], [0.08, 2.7], [2.72, 0.08], [2.72, 2.72]]) {
    const a = project(u, v);
    const b = project(u + 0.18, v + 0.08);
    line(a, b, 0.8, 1, "main", 0.45);
  }

  // Phase 2: irregular buildings, drawn as open isometric masses rather than UI tiles.
  const building = (u: number, v: number, width: number, depth: number, height: number, selected = false) => {
    const a = project(u, v);
    const b = project(u + width, v);
    const c = project(u + width, v + depth);
    const d = project(u, v + depth);
    const roof = [a, b, c, d].map(([x, y]) => [x, y - height]);

    // Near and right faces; hidden edges are omitted as they would be in a technical pencil study.
    poly([roof[0], roof[1], roof[2], roof[3]], selected ? 1.3 : 0.9, 2, "main", selected ? 0.82 : 0.58);
    line(roof[0], a, 0.8, 2, "main", 0.56);
    line(roof[1], b, 0.95, 2, "main", 0.68);
    line(roof[2], c, 0.9, 2, "main", 0.58);
    line(roof[3], d, 0.55, 2, "main", 0.37);
    line(b, c, 1.0, 2, "main", 0.7);
    line(c, d, 0.7, 2, "main", 0.46);

    // A few uneven facade strokes help the structures read as files/buildings at different scales.
    const floors = Math.max(1, Math.floor(height / 30));
    for (let floor = 1; floor < floors; floor += 1) {
      const t = floor / floors;
      const left = [b[0] + (roof[1][0] - b[0]) * t, b[1] + (roof[1][1] - b[1]) * t];
      const right = [c[0] + (roof[2][0] - c[0]) * t, c[1] + (roof[2][1] - c[1]) * t];
      line([left[0] + 8, left[1] + 1], [right[0] - 8, right[1] - 1], 0.55, 2, "main", 0.45);
    }
    if (selected) {
      add(arc(roof[2][0] + 6, roof[2][1] + 26, 42, 28, -35, 325, 30), 1.15, 3, "correction", 0.8);
      add(arc(roof[2][0] + 8, roof[2][1] + 24, 45, 30, -18, 296, 25), 0.62, 3, "correction", 0.54);
    }
  };

  [
    [0.18, 0.19, 0.43, 0.44, 44], [0.72, 0.14, 0.52, 0.46, 83], [1.73, 0.15, 0.44, 0.42, 106],
    [2.05, 0.34, 0.49, 0.38, 58], [0.28, 1.61, 0.5, 0.45, 68], [0.82, 1.83, 0.38, 0.4, 39],
    [1.66, 1.65, 0.54, 0.43, 91], [2.24, 1.9, 0.4, 0.46, 62], [0.26, 2.28, 0.42, 0.4, 50],
    [1.02, 2.37, 0.49, 0.38, 76], [2.06, 2.3, 0.44, 0.42, 52],
  ].forEach(([u, v, w, d, h], index) => building(u, v, w, d, h, index === 2));

  note("Folders", 145, 382, 2.2, 3);
  note("Source", 363, 418, 2.2, 3);
  note("Shared", 526, 444, 2.2, 3);

  // Phase 3: a hand-drawn leader identifies a place to investigate, not a confirmed vulnerability.
  const selectedTop = project(1.73 + 0.44, 0.15 + 0.42, 106);
  add([selectedTop, [668, 218], [713, 198]], 0.88, 3, "main", 0.74);
  note("File · line · rule", 669, 174, 2.0, 3, 0.72);
  add([[711, 241], [743, 249], [781, 244], [808, 255]], 0.68, 3, "main", 0.6);
  note("Suggested fix", 715, 277, 2.0, 3, 0.7);
  note("Needs review", 715, 304, 2.0, 3, 0.66);

  // Phase 4: Forge is a separate workbench, sketched as a small app taking shape.
  add([[118, 493], [182, 486], [256, 490], [312, 483]], 0.7, 4, "construction", 0.34);
  add([[133, 485], [129, 532], [268, 540], [273, 493]], 1.1, 4, "main", 0.68);
  add([[130, 501], [270, 507]], 0.55, 4, "main", 0.42);
  add([[147, 515], [174, 516], [180, 533], [148, 531], [147, 515]], 0.8, 4, "main", 0.65);
  add([[193, 517], [250, 516], [249, 529], [194, 530]], 0.7, 4, "main", 0.55);
  add([[194, 534], [232, 534], [231, 541]], 0.6, 4, "main", 0.5);
  add([[110, 547], [164, 552], [225, 548], [283, 554]], 0.7, 4, "correction", 0.6);
  note("Forge", 302, 505, 2.3, 4, 0.8);
  note("Assemble · test · export", 302, 534, 1.9, 4, 0.68);
  note("Separate workspace", 302, 562, 1.9, 4, 0.64);
  return done();
}

/** A soft run chamber shows the access choices, limits and optional record around one run. */
export function buildCellDrawing(): BuiltStroke[] {
  const { add, line, note, done } = makeBuilder(1927);
  const cx = 496;
  const cy = 314;

  // Phase 0: ellipse, axis and registration marks set up the chamber in perspective.
  line([cx, 172], [cx, 490], 0.48, 0, "construction", 0.34);
  add(arc(cx, cy, 221, 100, -174, 174, 48), 0.48, 0, "construction", 0.34);
  for (const x of [cx - 221, cx - 180, cx, cx + 180, cx + 221]) {
    line([x, cy - 5], [x, cy + 6], 0.45, 0, "construction", 0.38);
  }

  // Phase 1: a hand-drafted oval boundary, intentionally open where the chosen program enters.
  add(arc(cx, cy, 220, 96, 201, 339, 50), 0.82, 1, "main", 0.58); // far half
  add(arc(cx, cy, 220, 96, 18, 159, 36), 1.4, 1, "main", 0.86); // near half, opening on the left
  add(arc(cx, cy + 9, 211, 91, 23, 154, 34), 0.7, 1, "main", 0.46);
  // One short entrance lip; the gap stays visible rather than becoming a closed box.
  line([280, 282], [294, 298], 0.95, 1, "main", 0.68);
  line([282, 346], [298, 334], 0.95, 1, "main", 0.68);

  // Phase 2: a folded program sheet and a single selected access route enter the run space.
  add([[66, 262], [91, 247], [208, 253], [226, 272], [219, 364], [202, 376], [78, 368], [66, 262]], 1.1, 2, "main", 0.74);
  add([[91, 247], [95, 269], [226, 272]], 0.7, 2, "main", 0.48);
  add([[103, 290], [166, 292], [186, 288]], 0.8, 2, "main", 0.59);
  add([[99, 308], [181, 309], [197, 305]], 0.65, 2, "main", 0.46);
  add([[100, 328], [146, 330], [158, 326]], 0.7, 2, "main", 0.52);
  note("Program", 86, 398, 2.0, 3, 0.75);
  // The chosen access passes through the one opening and stays inside the boundary.
  add([[218, 321], [256, 318], [286, 310], [329, 309], [365, 316], [413, 315], [462, 309]], 1.2, 2, "main", 0.82);
  add(arc(292, 316, 12, 12, 5, 355, 22), 0.95, 2, "correction", 0.7);
  // Fainter routes taper at the limit to indicate access that was not selected.
  add([[151, 407], [207, 401], [238, 389], [268, 376]], 0.55, 2, "main", 0.3);
  add([[192, 429], [231, 420], [254, 405], [269, 389]], 0.5, 2, "main", 0.23);
  line([260, 373], [269, 379], 0.68, 2, "correction", 0.55);
  note("Chosen access", 195, 459, 2.0, 3, 0.66);

  // Phase 3: time and resources sit on the chamber rim as small drawn marks, not dashboard meters.
  add(arc(662, 247, 25, 25, 0, 360, 28), 0.85, 3, "main", 0.72);
  line([662, 247], [661, 231], 0.8, 3, "main", 0.65);
  line([662, 247], [676, 252], 0.8, 3, "main", 0.65);
  for (const a of [-90, -35, 25, 90, 150, 210]) {
    const t = (a * Math.PI) / 180;
    line([662 + Math.cos(t) * 28, 247 + Math.sin(t) * 28], [662 + Math.cos(t) * 33, 247 + Math.sin(t) * 33], 0.55, 3, "main", 0.5);
  }
  note("Time", 704, 241, 2.2, 3, 0.7);
  // Graduated resource marks follow the near rim of the chamber.
  add([[406, 408], [438, 423], [474, 432], [512, 437], [548, 432], [578, 420]], 0.75, 3, "main", 0.58);
  for (let i = 0; i < 7; i += 1) {
    const x = 423 + i * 22;
    line([x, 415 + Math.sin(i / 6 * Math.PI) * 12], [x + 1, 424 + Math.sin(i / 6 * Math.PI) * 12], 0.55, 3, "main", 0.54);
  }
  note("Resources", 436, 466, 2.2, 3, 0.7);
  // A return stroke marks the run inside its chosen limits.
  add([[462, 309], [493, 300], [529, 302], [556, 313]], 1.05, 3, "correction", 0.66);
  add([[545, 304], [557, 313], [544, 320]], 0.82, 3, "correction", 0.62);
  note("Run", 570, 340, 2.1, 3, 0.7);

  // Phase 4: an optional record branches from the run as a loose ledger leaf.
  for (let i = 0; i < 8; i += 1) {
    const t = i / 7;
    const x = 559 + t * 143;
    const y = 340 + Math.sin(t * Math.PI * 0.42) * 31;
    line([x, y], [x + 7, y + 1], 0.55, 4, "main", 0.42);
  }
  // Open ledger: two page sweeps and a spine, with no rectangular frame.
  add([[694, 374], [739, 362], [785, 373], [781, 445], [738, 435], [696, 447], [694, 374]], 0.92, 4, "main", 0.62);
  add([[738, 362], [738, 435]], 0.82, 4, "main", 0.58);
  add([[705, 394], [728, 390], [730, 396], [708, 401]], 0.56, 4, "main", 0.42);
  add([[748, 391], [771, 395], [773, 401]], 0.58, 4, "main", 0.42);
  add([[704, 414], [728, 410], [730, 416]], 0.54, 4, "main", 0.39);
  add([[749, 412], [770, 416], [771, 421]], 0.54, 4, "main", 0.39);
  add([[770, 439], [781, 445], [784, 432]], 0.62, 4, "correction", 0.52);
  note("Optional record", 650, 478, 2.15, 4, 0.68);
  return done();
}

/** TRACE-Datenfluss als offene Bleistift-Szene: drei Quellenblätter (NVD, KEV,
    EPSS) münden in einen chronologischen Feed, der am Korrelations-Objektiv auf
    den Inventarstapel trifft; vom markierten Bauteil führt der Weg zum Fix-Blatt,
    der Rescan kehrt zurück und schließt mit einem geprüften Knoten ("verified").
    Gleiche Mehrfach-Passage-Grafit-Hand wie die übrigen Platten, fester Seed. */
export function buildTraceDrawing(): BuiltStroke[] {
  const { add, line, poly, note, done } = makeBuilder(4177);

  // Phase 0: helle Konstruktionsachsen des Datenflusses, keine Umrandung.
  line([64, 280], [836, 280], 0.48, 0, "construction", 0.3);
  line([248, 92], [248, 504], 0.42, 0, "construction", 0.24);
  line([566, 118], [566, 522], 0.42, 0, "construction", 0.24);
  for (const [x, y] of [[248, 280], [566, 280], [592, 280]]) {
    line([x - 6, y], [x + 6, y], 0.4, 0, "construction", 0.3);
    line([x, y - 6], [x, y + 6], 0.4, 0, "construction", 0.3);
  }

  // Phase 1: drei offene Quellenblätter, jedes mit Zeilenansatz statt UI-Kachel.
  const sourceSheet = (x: number, y: number, w: number, h: number, skew: number) => {
    poly([[x, y], [x + w, y - skew], [x + w + 8, y + h - skew], [x + 5, y + h]], 1.0, 1, "main", 0.74);
    line([x + 12, y + h * 0.32], [x + w - 4, y + h * 0.32 - skew], 0.6, 1, "main", 0.5);
    line([x + 11, y + h * 0.58], [x + w - 6, y + h * 0.58 - skew * 0.8], 0.55, 1, "main", 0.44);
    line([x + 10, y + h * 0.8], [x + w * 0.62, y + h * 0.8 - skew * 0.6], 0.5, 1, "main", 0.4);
  };
  sourceSheet(62, 100, 88, 56, 9);
  note("NVD", 74, 178, 3.0, 1, 0.9);
  sourceSheet(58, 250, 86, 54, 8);
  note("KEV", 72, 326, 3.0, 1, 0.9);
  sourceSheet(66, 402, 88, 56, 8);
  note("EPSS", 78, 482, 3.0, 1, 0.9);

  // Phase 2: die drei Quellen laufen in EINEM chronologischen Feed zusammen.
  add([[164, 124], [204, 198], [236, 262]], 1.0, 2, "main", 0.6);
  add(seg([228, 262], [240, 268], 3), 0.72, 2, "main", 0.62);
  add(seg([232, 276], [240, 268], 3), 0.72, 2, "main", 0.62);
  add([[160, 276], [198, 278], [232, 280]], 1.15, 2, "main", 0.72);
  add(seg([224, 274], [236, 280], 3), 0.72, 2, "main", 0.62);
  add(seg([224, 286], [236, 280], 3), 0.72, 2, "main", 0.62);
  add([[166, 428], [206, 354], [236, 296]], 1.0, 2, "main", 0.6);
  add(seg([228, 290], [240, 294], 3), 0.72, 2, "main", 0.62);
  add(seg([230, 302], [240, 294], 3), 0.72, 2, "main", 0.62);
  // Feed-Bahn: zwei offene Linien, Einträge als unregelmäßige Striche dazwischen.
  add([[246, 258], [322, 254], [402, 258], [472, 252], [536, 256]], 1.05, 2, "main", 0.78);
  add([[246, 302], [332, 306], [406, 302], [480, 308], [536, 304]], 0.95, 2, "main", 0.7);
  for (let i = 0; i < 7; i += 1) {
    const x = 272 + i * 40;
    const sag = Math.sin(i * 1.7) * 4;
    line([x, 266 + sag], [x + 2, 294 - sag * 0.6], 0.55, 2, "main", 0.5);
  }
  note("feed", 256, 210, 2.8, 2, 0.9);
  line([536, 280], [577, 280], 1.1, 2, "main", 0.8);

  // Phase 3: Korrelations-Objektiv, dahinter der lose Inventarstapel.
  add(arc(592, 280, 15, 15, 0, 360, 22), 1.15, 3, "main", 0.85);
  add(arc(592, 280, 9, 9, 12, 336, 16), 0.62, 3, "main", 0.55);
  add([[604, 268], [630, 236], [654, 206], [670, 192]], 1.05, 3, "main", 0.72);
  /* Der frühere Zweitgriff nach unten links (586,294 → 556,330) ist bewusst
     weg: sein Band ist jetzt das „correlated"-Label — größere Buchstaben
     brauchen das freie Feld links unter dem Objektiv, damit Wort, Prüfknoten
     und Rescan-Schleife sich nicht in die Quere kommen. */
  note("correlated", 384, 372, 2.5, 3, 0.9);
  line([585, 364], [560, 378], 0.5, 3, "main", 0.55);
  const inventoryBox = (x: number, y: number, w: number, h: number) => {
    poly([[x, y], [x + w, y - 4], [x + w + 4, y + h], [x + 2, y + h + 3]], 0.95, 3, "main", 0.66);
    line([x + 9, y + h * 0.45], [x + w - 5, y + h * 0.45 - 3], 0.5, 3, "main", 0.42);
  };
  inventoryBox(652, 150, 58, 40);
  inventoryBox(728, 132, 64, 44);
  inventoryBox(700, 212, 58, 40);
  inventoryBox(786, 204, 62, 44);
  note("inventory", 648, 86, 2.8, 3, 0.9);
  // Ein Bauteil ist herausgegriffen — Korrektur-Ellipse, offen statt ausgewählt.
  add(arc(731, 234, 46, 33, 8, 344, 30), 1.1, 3, "correction", 0.75);

  // Phase 4: Fix-Blatt, Rescan-Schleife zurück, geprüfter Knoten "verified".
  add([[726, 254], [742, 300], [748, 340]], 1.05, 4, "main", 0.72);
  poly([[706, 344], [794, 338], [804, 398], [714, 404]], 1.0, 4, "main", 0.72);
  line([718, 362], [786, 356], 0.55, 4, "main", 0.46);
  line([717, 380], [782, 376], 0.5, 4, "main", 0.42);
  note("fix", 748, 446, 3.0, 4, 0.9);
  // Rescan: der Weg kehrt vom Fix-Blatt zum Objektiv zurück.
  add([[712, 402], [676, 448], [616, 462], [596, 432], [592, 300]], 1.0, 4, "main", 0.66);
  note("rescan", 596, 504, 2.8, 4, 0.9);
  add(arc(594, 352, 10, 10, 0, 360, 18), 0.95, 4, "main", 0.85);
  line([589, 352], [593, 357], 1.1, 4, "main", 0.95);
  line([593, 357], [601, 345], 1.1, 4, "main", 0.95);
  line([598, 364], [612, 398], 0.55, 4, "main", 0.55);
  note("verified", 606, 408, 2.8, 4, 0.9);
  return done();
}
