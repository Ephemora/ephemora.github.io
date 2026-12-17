/* Product card figures and small diagrams, drawn in the same pencil language
   as the cryostat: few, purposeful strokes, hidden edges omitted, pressure via
   the shared pass builder. Each figure shows HOW the product works — a
   boundary, an action, and a record — not just a box. */

import { buildStrokes, arc, seg, steady, handwriting, type StrokeSpec } from "./cryostatDrawing";

/* -------- shared helpers -------- */

/** Small hand-authored tick set: hatching on a wall. */
function hatch(x0: number, y0: number, count: number, step: number, dx = 4, dy = 8, o = 0.5) {
  const out: StrokeSpec[] = [];
  for (let i = 0; i < count; i += 1) {
    out.push({ pts: steady(seg([x0 + i * step, y0], [x0 + i * step + dx, y0 + dy], 2)), w: 0.42, o });
  }
  return out;
}

/** An arrow: shaft + head (two strokes). */
function arrow(x0: number, y0: number, x1: number, y1: number, o = 0.85, wd = 0.9) {
  const ang = Math.atan2(y1 - y0, x1 - x0);
  const hl = 7;
  const hx1 = x1 - Math.cos(ang - 0.45) * hl;
  const hy1 = y1 - Math.sin(ang - 0.45) * hl;
  const hx2 = x1 - Math.cos(ang + 0.45) * hl;
  const hy2 = y1 - Math.sin(ang + 0.45) * hl;
  return [
    { pts: steady(seg([x0, y0], [x1, y1], 5)), w: wd, o },
    { pts: steady([[hx1, hy1], [x1, y1], [hx2, hy2]]), w: wd, o },
  ];
}

/** A small check mark — the receipt that says "verified". */
function check(x: number, y: number, s: number, o = 0.95, wd = 1.2) {
  return [
    { pts: steady([[x - s, y + s * 0.1], [x - s * 0.2, y + s * 0.9], [x + s * 1.2, y - s * 0.8]]), w: wd, o },
  ];
}

/* -------- Product cards (200×140) -------- */

function cellSpecs(): StrokeSpec[] {
  const s: StrokeSpec[] = [];
  // Untrusted module: a folded code sheet crossing the marked boundary.
  s.push({ pts: steady([[5, 59], [21, 59], [28, 66], [28, 81], [5, 81], [5, 59]]), w: 0.9, o: 0.9 });
  s.push({ pts: steady([[21, 59], [21, 66], [28, 66]]), w: 0.6, o: 0.65 });
  s.push({ pts: steady(seg([9, 69], [18, 69], 2)), w: 0.48, o: 0.7 });
  s.push({ pts: steady(seg([9, 74], [20, 74], 2)), w: 0.48, o: 0.7 });
  s.push(...handwriting("WASM", 5, 85, 0.56, 0.5, 0));
  s.push(...arrow(31, 70, 52, 70, 0.82, 0.82));

  // The runner's limit is drawn as an open, dimensioned frame.
  s.push({ pts: steady([[56, 36], [145, 36], [145, 106], [56, 106]]), w: 0.48, o: 0.48 });
  for (const [x, y, dx, dy] of [[56, 36, 7, 0], [56, 36, 0, 7], [145, 36, -7, 0], [145, 36, 0, 7], [56, 106, 7, 0], [56, 106, 0, -7], [145, 106, -7, 0], [145, 106, 0, -7]]) {
    s.push({ pts: steady(seg([x, y], [x + dx, y + dy], 2)), w: 0.55, o: 0.58 });
  }
  s.push(...handwriting("RUNTIME", 87, 27, 0.58, 0.52, 0));

  // Isometric execution enclosure: top, service side, and front access plane.
  s.push({ pts: steady([[73, 48], [116, 48], [131, 56], [88, 56], [73, 48]]), w: 1.05, o: 0.92 });
  s.push({ pts: steady([[73, 48], [88, 56], [88, 95], [73, 87], [73, 48]]), w: 0.88, o: 0.82 });
  s.push({ pts: steady([[88, 56], [131, 56], [131, 95], [88, 95], [88, 56]]), w: 1.2, o: 0.96 });
  s.push({ pts: steady(seg([80, 54], [80, 83], 4)), w: 0.48, o: 0.52 });
  s.push({ pts: steady([[88, 95], [131, 95]]), w: 0.65, o: 0.72 });
  s.push(...hatch(75, 69, 3, 3, 3, 7, 0.4));

  // CPU package, pin field, and isolated execution indicator.
  s.push({ pts: steady([[96, 64], [112, 64], [112, 80], [96, 80], [96, 64]]), w: 0.72, o: 0.8 });
  s.push({ pts: steady([[99, 67], [109, 67], [109, 77], [99, 77], [99, 67]]), w: 0.62, o: 0.72 });
  s.push({ pts: steady(seg([101, 72], [107, 72], 2)), w: 0.48, o: 0.7 });
  for (const y of [67, 72, 77]) {
    s.push({ pts: steady(seg([93, y], [96, y], 1)), w: 0.48, o: 0.62 });
    s.push({ pts: steady(seg([112, y], [115, y], 1)), w: 0.48, o: 0.62 });
  }
  for (const x of [100, 105, 110]) {
    s.push({ pts: steady(seg([x, 61], [x, 64], 1)), w: 0.48, o: 0.62 });
    s.push({ pts: steady(seg([x, 80], [x, 83], 1)), w: 0.48, o: 0.62 });
  }
  // A small lock sits beside the processor, inside the runner boundary.
  s.push({ pts: steady(arc(122, 69, 3.2, 3.8, 190, 350, 8)), w: 0.58, o: 0.76 });
  s.push({ pts: steady([[118, 69], [118, 78], [126, 78], [126, 69], [118, 69]]), w: 0.58, o: 0.76 });
  s.push({ pts: steady(seg([122, 72], [122, 75], 1)), w: 0.45, o: 0.72 });
  // Resource meters along the lower face.
  for (let i = 0; i < 3; i += 1) {
    const x = 94 + i * 10;
    s.push({ pts: steady(seg([x, 88], [x + 7, 88], 2)), w: 0.48, o: 0.58 });
    s.push({ pts: steady(seg([x, 91], [x + (i === 2 ? 4 : 6), 91], 2)), w: 0.48, o: 0.72 });
  }
  s.push({ pts: steady(seg([94, 84], [125, 84], 4)), w: 0.45, o: 0.5 });

  // Only the signed receipt exits the boundary.
  s.push(...arrow(146, 70, 162, 70, 0.82, 0.78));
  s.push({ pts: steady([[168, 56], [186, 56], [194, 63], [194, 86], [168, 86], [168, 56]]), w: 0.78, o: 0.86 });
  s.push({ pts: steady([[186, 56], [186, 63], [194, 63]]), w: 0.5, o: 0.64 });
  s.push({ pts: steady(seg([173, 68], [184, 68], 2)), w: 0.48, o: 0.64 });
  s.push({ pts: steady(seg([173, 73], [182, 73], 2)), w: 0.48, o: 0.64 });
  s.push({ pts: steady(seg([173, 78], [179, 78], 2)), w: 0.48, o: 0.64 });
  s.push(...check(187, 79, 2.6, 0.92, 0.82));
  s.push(...handwriting("SIGNED", 168, 91, 0.52, 0.48, 0));
  return s;
}

function skylineSpecs(): StrokeSpec[] {
  const s: StrokeSpec[] = [];
  s.push({ pts: steady(seg([14, 111], [187, 111], 4)), w: 0.62, o: 0.62 });
  const buildings: Array<[number, number, number]> = [
    [23, 74, 22], [51, 52, 29], [86, 63, 24], [116, 35, 29], [151, 59, 24],
  ];
  for (const [x, y, width] of buildings) {
    s.push({ pts: steady([[x, y], [x + width, y], [x + width, 110], [x, 110], [x, y]]), w: 0.8, o: 0.8 });
    s.push({ pts: steady(seg([x + 5, y + 9], [x + width - 5, y + 9], 3)), w: 0.42, o: 0.55 });
    s.push({ pts: steady(seg([x + 5, y + 17], [x + width - 5, y + 17], 3)), w: 0.42, o: 0.55 });
    if (width > 24) s.push({ pts: steady(seg([x + 5, y + 25], [x + width - 5, y + 25], 3)), w: 0.42, o: 0.55 });
  }
  s.push(...handwriting("PROJECT CITY", 64, 128, 0.7, 0.5, 0));
  return s;
}

function computeSpecs(): StrokeSpec[] {
  const s: StrokeSpec[] = [];
  s.push({ pts: steady([[18, 30], [79, 30], [79, 83], [18, 83], [18, 30]]), w: 0.82, o: 0.8 });
  s.push(...handwriting("JOB", 33, 40, 0.62, 0.48, 0));
  for (const y of [51, 60, 69]) s.push({ pts: steady(seg([29, y], [69, y], 4)), w: 0.48, o: 0.58 });
  s.push(...arrow(83, 57, 110, 57, 0.8, 0.76));
  s.push({ pts: steady([[119, 36], [184, 36], [184, 92], [119, 92], [119, 36]]), w: 0.86, o: 0.82 });
  s.push(...handwriting("COMPUTE", 132, 47, 0.55, 0.45, 0));
  for (const y of [60, 70, 80]) {
    s.push({ pts: steady([[131, y], [171, y], [171, y + 5], [131, y], [131, y]]), w: 0.54, o: 0.65 });
  }
  s.push(...handwriting("IN DEVELOPMENT", 119, 106, 0.45, 0.4, 0));
  return s;
}

function enterpriseSpecs(): StrokeSpec[] {
  const s: StrokeSpec[] = [];
  // Two independent tenants, each shown as a small rack behind its own boundary.
  s.push(...handwriting("TENANT A", 5, 17, 0.55, 0.48, 0));
  s.push({ pts: steady([[6, 26], [39, 26], [39, 55], [6, 55], [6, 26]]), w: 0.9, o: 0.86 });
  s.push({ pts: steady([[10, 31], [35, 31], [35, 50], [10, 50], [10, 31]]), w: 0.58, o: 0.64 });
  for (const y of [35, 41, 47]) {
    s.push({ pts: steady(seg([12, y], [33, y], 3)), w: 0.48, o: 0.64 });
    s.push({ pts: steady(arc(30, y, 0.9, 0.9, 0, 360, 5)), w: 0.42, o: 0.72 });
  }
  s.push(...handwriting("TENANT B", 5, 67, 0.55, 0.48, 0));
  s.push({ pts: steady([[6, 76], [39, 76], [39, 105], [6, 105], [6, 76]]), w: 0.9, o: 0.86 });
  s.push({ pts: steady([[10, 81], [35, 81], [35, 100], [10, 100], [10, 81]]), w: 0.58, o: 0.64 });
  for (const y of [85, 91, 97]) {
    s.push({ pts: steady(seg([12, y], [33, y], 3)), w: 0.48, o: 0.64 });
    s.push({ pts: steady(arc(30, y, 0.9, 0.9, 0, 360, 5)), w: 0.42, o: 0.72 });
  }

  // Tenant traffic is multiplexed through one policy plane.
  s.push({ pts: steady(seg([40, 40], [50, 40], 2)), w: 0.62, o: 0.7 });
  s.push({ pts: steady(seg([40, 91], [50, 91], 2)), w: 0.62, o: 0.7 });
  s.push({ pts: steady(seg([50, 40], [50, 91], 4)), w: 0.52, o: 0.58 });
  s.push(...arrow(50, 65, 63, 65, 0.84, 0.76));
  s.push({ pts: steady([[66, 45], [93, 45], [101, 52], [101, 87], [66, 87], [66, 45]]), w: 0.9, o: 0.88 });
  s.push({ pts: steady([[93, 45], [93, 52], [101, 52]]), w: 0.48, o: 0.58 });
  s.push(...handwriting("POLICY", 70, 49, 0.58, 0.48, 0));
  for (let i = 0; i < 3; i += 1) {
    const y = 59 + i * 7;
    s.push({ pts: steady(arc(71, y, 1.1, 1.1, 0, 360, 6)), w: 0.44, o: 0.65 });
    s.push({ pts: steady(seg([75, y], [95 - i * 3, y], 2)), w: 0.48, o: 0.65 });
  }
  // Policy seal and rule binding.
  s.push({ pts: steady(arc(82, 80, 3, 3, 0, 360, 9)), w: 0.48, o: 0.64 });
  s.push({ pts: steady(seg([86, 80], [96, 80], 2)), w: 0.48, o: 0.64 });

  // A shared guarded fleet: separate workers, one visible access lock.
  s.push({ pts: steady([[111, 27], [169, 27], [169, 91], [111, 91]]), w: 0.52, o: 0.55 });
  s.push(...handwriting("GUARDED RUNNERS", 115, 21, 0.47, 0.42, 0));
  for (const y of [36, 49, 62]) {
    s.push({ pts: steady([[118, y], [160, y], [160, y + 9], [118, y + 9], [118, y]]), w: 0.66, o: 0.75 });
    s.push({ pts: steady(seg([123, y + 3], [151, y + 3], 3)), w: 0.44, o: 0.56 });
    s.push({ pts: steady(seg([123, y + 6], [145, y + 6], 3)), w: 0.44, o: 0.56 });
    s.push({ pts: steady(arc(156, y + 4.5, 1, 1, 0, 360, 6)), w: 0.42, o: 0.66 });
  }
  s.push({ pts: steady(arc(141, 79, 4, 4, 190, 350, 8)), w: 0.58, o: 0.72 });
  s.push({ pts: steady([[136, 79], [136, 87], [146, 87], [146, 79], [136, 79]]), w: 0.58, o: 0.72 });
  s.push({ pts: steady(seg([141, 82], [141, 85], 1)), w: 0.44, o: 0.7 });

  // The audit trail leaves the runner only as a signed record.
  s.push(...arrow(171, 82, 182, 96, 0.8, 0.72));
  s.push({ pts: steady([[170, 99], [190, 99], [196, 105], [196, 128], [170, 128], [170, 99]]), w: 0.7, o: 0.82 });
  s.push({ pts: steady([[190, 99], [190, 105], [196, 105]]), w: 0.44, o: 0.58 });
  s.push({ pts: steady(seg([174, 109], [188, 109], 2)), w: 0.44, o: 0.62 });
  s.push({ pts: steady(seg([174, 114], [185, 114], 2)), w: 0.44, o: 0.62 });
  s.push({ pts: steady(seg([174, 119], [182, 119], 2)), w: 0.44, o: 0.62 });
  s.push(...check(189, 120, 2.2, 0.9, 0.76));
  return s;
}

function quburnSpecs(): StrokeSpec[] {
  const s: StrokeSpec[] = [];
  // A ticket enters at the cold head; its signed receipt is returned at right.
  s.push({ pts: steady([[5, 8], [22, 8], [29, 14], [29, 27], [5, 27], [5, 8]]), w: 0.72, o: 0.82 });
  s.push({ pts: steady([[22, 8], [22, 14], [29, 14]]), w: 0.44, o: 0.58 });
  s.push({ pts: steady(seg([9, 18], [19, 18], 2)), w: 0.42, o: 0.58 });
  s.push({ pts: steady(seg([9, 22], [17, 22], 2)), w: 0.42, o: 0.58 });
  s.push(...arrow(32, 18, 52, 31, 0.76, 0.68));
  s.push({ pts: steady([[171, 8], [190, 8], [196, 14], [196, 28], [171, 28], [171, 8]]), w: 0.7, o: 0.82 });
  s.push({ pts: steady([[190, 8], [190, 14], [196, 14]]), w: 0.42, o: 0.58 });
  s.push({ pts: steady(seg([175, 17], [185, 17], 2)), w: 0.42, o: 0.6 });
  s.push(...check(188, 22, 2, 0.9, 0.72));
  s.push(...arrow(147, 31, 168, 19, 0.76, 0.68));

  // Vacuum vessel and top flange, shown as a cutaway engineering elevation.
  s.push({ pts: steady(arc(100, 34, 43, 8, 180, 360, 20)), w: 0.55, o: 0.55 });
  s.push({ pts: steady(arc(100, 34, 43, 8, -8, 188, 20)), w: 1.1, o: 0.92 });
  s.push({ pts: steady(seg([57, 34], [57, 116], 8)), w: 0.95, o: 0.82 });
  s.push({ pts: steady(seg([143, 34], [143, 116], 8)), w: 0.95, o: 0.82 });
  s.push({ pts: steady(arc(100, 116, 43, 8, 0, 180, 20)), w: 0.9, o: 0.8 });
  s.push({ pts: steady(arc(100, 116, 43, 8, 180, 360, 20)), w: 0.48, o: 0.46 });
  s.push({ pts: steady(seg([52, 34], [148, 34], 8)), w: 0.72, o: 0.72 });
  s.push({ pts: steady(seg([55, 38], [145, 38], 8)), w: 0.46, o: 0.5 });
  // Section marks and the staged temperature ladder.
  const temperatures = [
    ["300K", 33], ["50K", 44], ["4K", 58], ["700mK", 72], ["100mK", 86], ["10mK", 100],
  ] as const;
  for (const [label, y] of temperatures) {
    s.push(...handwriting(label, 2, y - 4, 0.49, 0.46, 0));
    s.push({ pts: steady(seg([35, y], [55, y], 3)), w: 0.42, o: 0.48 });
    s.push({ pts: steady(seg([53, y - 2], [53, y + 2], 1)), w: 0.44, o: 0.62 });
  }
  // Six nested temperature plates with rear rims, front lips and support rods.
  const stages = [
    { y: 43, rx: 34, ry: 5.5 },
    { y: 57, rx: 29, ry: 4.8 },
    { y: 71, rx: 24, ry: 4.1 },
    { y: 85, rx: 19, ry: 3.5 },
    { y: 99, rx: 14, ry: 3 },
  ];
  for (const { y, rx, ry } of stages) {
    s.push({ pts: steady(arc(100, y, rx, ry, 180, 360, 16)), w: 0.46, o: 0.48 });
    s.push({ pts: steady(arc(100, y, rx, ry, -8, 188, 18)), w: 0.92, o: 0.84 });
    s.push({ pts: steady(seg([100 - rx, y], [100 - rx, y + 2], 1)), w: 0.62, o: 0.66 });
    s.push({ pts: steady(seg([100 + rx, y], [100 + rx, y + 2], 1)), w: 0.62, o: 0.66 });
  }
  s.push({ pts: steady(seg([72, 40], [72, 101], 7)), w: 0.62, o: 0.62 });
  s.push({ pts: steady(seg([128, 40], [128, 101], 7)), w: 0.62, o: 0.62 });
  for (const y of [48, 62, 76, 90]) {
    s.push({ pts: steady(seg([69, y], [75, y], 1)), w: 0.48, o: 0.58 });
    s.push({ pts: steady(seg([125, y], [131, y], 1)), w: 0.48, o: 0.58 });
  }
  // Coax lines descend through the shields to the mixing chamber and QPU.
  for (const x of [96, 100, 104]) s.push({ pts: steady(seg([x, 39], [x, 105], 8)), w: x === 100 ? 0.72 : 0.44, o: x === 100 ? 0.78 : 0.5 });
  for (const y of [48, 62, 76, 90]) s.push({ pts: steady(seg([96, y], [104, y], 2)), w: 0.42, o: 0.55 });
  // Side-mounted pulse tube, bellows, and thermal link.
  s.push({ pts: steady([[132, 43], [139, 43], [139, 88], [132, 88], [132, 43]]), w: 0.62, o: 0.72 });
  for (const y of [48, 54, 60, 66, 72, 78]) s.push({ pts: steady(seg([132, y], [139, y], 1)), w: 0.42, o: 0.6 });
  s.push({ pts: steady(seg([132, 88], [126, 94], 2)), w: 0.55, o: 0.64 });
  // Mixing chamber and die: the coldest, smallest endpoint of the stack.
  s.push({ pts: steady([[89, 101], [111, 101], [111, 111], [89, 111], [89, 101]]), w: 0.9, o: 0.88 });
  s.push({ pts: steady(seg([93, 104], [107, 104], 3)), w: 0.45, o: 0.56 });
  s.push({ pts: steady([[95, 114], [105, 114], [108, 119], [92, 119], [95, 114]]), w: 0.78, o: 0.84 });
  s.push({ pts: steady([[92, 119], [92, 122], [108, 122], [108, 119]]), w: 0.48, o: 0.64 });
  s.push({ pts: steady(seg([96, 117], [102, 117], 2)), w: 0.42, o: 0.62 });
  for (const x of [96, 100, 104]) s.push({ pts: steady(seg([x, 111], [x, 114], 1)), w: 0.42, o: 0.62 });
  // Tiny fasteners and a cutaway hatch give the vessel a measured, built feel.
  for (const y of [44, 112]) {
    s.push({ pts: steady(arc(59, y, 1.2, 1.2, 0, 360, 6)), w: 0.42, o: 0.58 });
    s.push({ pts: steady(arc(141, y, 1.2, 1.2, 0, 360, 6)), w: 0.42, o: 0.58 });
  }
  s.push(...hatch(58, 73, 3, 3, 3, 7, 0.34));
  return s;
}

function proofgateSpecs(): StrokeSpec[] {
  const s: StrokeSpec[] = [];
  // Agent submits evidence (left).
  s.push({ pts: steady([[14, 50], [48, 50], [48, 84], [14, 84], [14, 50]]), w: 1.2, o: 0.9 });
  s.push({ pts: steady(arc(31, 62, 6, 6, 0, 360, 12)), w: 0.8, o: 0.75 });
  s.push({ pts: steady(seg([31, 68], [31, 74], 2)), w: 0.8, o: 0.75 }); // the submitter
  // Evidence sheet travelling.
  s.push({ pts: steady([[58, 58], [74, 56], [76, 66], [60, 68], [58, 64], [58, 58]]), w: 0.65, o: 0.75 });
  s.push({ pts: steady(seg([62, 62], [70, 61], 2)), w: 0.45, o: 0.55 });
  s.push(...arrow(52, 70, 84, 68, 0.85, 0.9));
  // The verifier — a magnifier over a sheet.
  s.push({ pts: steady(arc(116, 60, 14, 14, 0, 360, 18)), w: 1.25, o: 0.95 });
  s.push({ pts: steady(seg([126, 70], [142, 88], 3)), w: 1.25, o: 0.95 });
  s.push({ pts: steady(seg([110, 56], [122, 56], 2)), w: 0.5, o: 0.55 });
  s.push({ pts: steady(seg([110, 62], [122, 62], 2)), w: 0.5, o: 0.55 });
  // Verdict arrow down to escrow.
  s.push(...arrow(116, 82, 116, 104, 0.85, 0.9));
  // Escrow box with a lock + hatching.
  s.push({ pts: steady([[88, 110], [140, 110], [140, 132], [88, 132], [88, 110]]), w: 1.2, o: 0.9 });
  s.push(...hatch(92, 128, 3, 9, 5, 6, 0.4));
  s.push({ pts: steady(arc(112, 118, 4, 4, -40, 220, 10)), w: 0.75, o: 0.85 });
  s.push({ pts: steady([[107, 119], [107, 125], [117, 125], [117, 119], [107, 119]]), w: 0.75, o: 0.85 });
  // Payment leaving rightwards.
  s.push(...arrow(144, 120, 188, 120, 0.9, 0.9));
  // Handwriting: the product's unit.
  s.push(...handwriting("verify", 26, 130, 1.15, 0.65, 0));
  return s;
}

/* TRACE: die eine lokale Quelle trifft die eigenen Komponenten — die Linse
   auf der Verbindung korreliert, der Rescan-Pfad unten schließt den Kreis
   und endet im Häkchen. Dieselbe Erzählung wie die Produkttafel, auf
   Kartenmaß komprimiert. */
function traceSpecs(): StrokeSpec[] {
  const s: StrokeSpec[] = [];
  // Links das eine lokale Feed-Fenster: alle Quellen laufen hier zusammen.
  s.push({ pts: steady([[10, 18], [92, 18], [92, 92], [10, 92], [10, 18]]), w: 0.86, o: 0.84 });
  s.push({ pts: steady(seg([10, 32], [92, 32], 6)), w: 0.5, o: 0.58 });
  for (const x of [17, 24, 31]) s.push({ pts: steady(arc(x, 25, 1.5, 1.5, 0, 360, 8)), w: 0.5, o: 0.66 });
  s.push(...handwriting("ONE FEED", 42, 29, 0.42, 0.45, 0));
  // Befundzeilen: ein Schwere-Punkt, dann die Zeile des Befunds.
  for (const y of [44, 56, 68, 80]) {
    s.push({ pts: steady(arc(18, y, 2.1, 2.1, 0, 360, 8)), w: 0.55, o: 0.76 });
    s.push({ pts: steady(seg([25, y], [84, y], 4)), w: 0.44, o: 0.52 });
  }
  // Rechts die Komponenten, die wirklich ausgeliefert werden.
  s.push({ pts: steady([[132, 18], [190, 18], [190, 74], [132, 74], [132, 18]]), w: 0.86, o: 0.84 });
  s.push(...handwriting("ASSETS", 140, 28, 0.45, 0.45, 0));
  for (const y of [42, 54, 66]) s.push({ pts: steady(seg([140, y], [182, y], 4)), w: 0.46, o: 0.55 });
  // Mitte die Linse auf der Verbindung: Befund trifft eigene Komponente.
  s.push(...arrow(96, 56, 128, 56, 0.78, 0.74));
  s.push({ pts: steady(arc(112, 56, 11, 11, 0, 360, 16)), w: 0.9, o: 0.85 });
  s.push({ pts: steady(seg([120, 64], [128, 72], 3)), w: 1.0, o: 0.88 });
  // Unten schließt der Rescan den Kreis: erst das Häkchen macht den Fix zum Fix.
  s.push(...arrow(161, 78, 161, 98, 0.68, 0.64));
  s.push({ pts: steady(seg([161, 104], [40, 104], 10)), w: 0.56, o: 0.56 });
  s.push(...check(33, 104, 3.4, 0.9, 0.85));
  s.push(...handwriting("VERIFIED", 44, 122, 0.6, 0.55, 0));
  return s;
}

export function buildProductFig(kind: string) {
  const map: Record<string, () => StrokeSpec[]> = {
    cell: cellSpecs,
    city: skylineSpecs,
    compute: computeSpecs,
    ent: enterpriseSpecs,
    qb: quburnSpecs,
    pg: proofgateSpecs,
    trace: traceSpecs,
  };
  return buildStrokes((map[kind] ?? cellSpecs)(), { viewBox: [0, 0, 200, 140], defaultWidth: 1 });
}

/* -------- Philosophy diagram (wide, drawn once) -------- */
/* One shared base — "show the boundary, keep the record" — feeding four task
   fields, each labelled with its product. */
export function buildPhilosophyDiagram() {
  const s: StrokeSpec[] = [];
  const W = 1000;
  const labels = ["Run", "Scale", "Verify", "Delegate"];
  const products = ["Cell", "Enterprise", "ProofGate", "QuBurn"];
  const columns = [15, 265, 515, 765];
  const centers = columns.map((x) => x + 110);

  // Four distinct product mechanisms, drawn at one common architectural scale.
  columns.forEach((x, i) => {
    const y = 8;
    s.push({ pts: steady([[x, y + 2], [x + 218, y], [x + 218, 119], [x, 121], [x, y + 2]]), w: 0.92, o: 0.78 });
    s.push(...handwriting(labels[i], x + 13, 14, 1.52, 0.78, 0));
    s.push(...handwriting(products[i], x + 14, 37, 0.91, 0.55, 0));
    s.push({ pts: steady(seg([x + 12, 47], [x + 206, 46], 8)), w: 0.45, o: 0.48 });
    s.push({ pts: steady(seg([x + 12, 51], [x + 206, 50], 8)), w: 0.32, o: 0.32 });

    if (i === 0) { // WASM module → isolated runtime → signed report.
      s.push({ pts: steady([[x + 13, 66], [x + 27, 66], [x + 32, 71], [x + 32, 91], [x + 13, 91], [x + 13, 66]]), w: 0.65, o: 0.7 });
      s.push({ pts: steady(seg([x + 17, 76], [x + 27, 76], 2)), w: 0.4, o: 0.55 });
      s.push({ pts: steady(seg([x + 17, 81], [x + 28, 81], 2)), w: 0.4, o: 0.55 });
      s.push(...arrow(x + 35, 79, x + 49, 79, 0.72, 0.62));
      s.push({ pts: steady([[x + 52, 68], [x + 85, 68], [x + 95, 74], [x + 95, 97], [x + 62, 97], [x + 52, 91], [x + 52, 68]]), w: 0.72, o: 0.78 });
      s.push({ pts: steady([[x + 62, 76], [x + 84, 76], [x + 84, 91], [x + 62, 91], [x + 62, 76]]), w: 0.52, o: 0.58 });
      s.push({ pts: steady([[x + 68, 80], [x + 78, 80], [x + 78, 87], [x + 68, 87], [x + 68, 80]]), w: 0.44, o: 0.54 });
      s.push(...arrow(x + 99, 82, x + 132, 82, 0.72, 0.62));
      s.push({ pts: steady([[x + 137, 70], [x + 161, 70], [x + 166, 75], [x + 166, 96], [x + 137, 96], [x + 137, 70]]), w: 0.62, o: 0.66 });
      s.push({ pts: steady([[x + 161, 70], [x + 161, 75], [x + 166, 75]]), w: 0.4, o: 0.5 });
      s.push({ pts: steady(seg([x + 141, 80], [x + 156, 80], 2)), w: 0.4, o: 0.54 });
      s.push(...check(x + 157, 89, 2.1, 0.85, 0.62));
    } else if (i === 1) { // Multiple tenants → common policy → guarded fleet.
      for (const y of [67, 81, 95]) {
        s.push({ pts: steady([[x + 13, y], [x + 31, y], [x + 31, y + 10], [x + 13, y + 10], [x + 13, y]]), w: 0.54, o: 0.58 });
        s.push({ pts: steady(seg([x + 17, y + 3], [x + 27, y + 3], 2)), w: 0.38, o: 0.48 });
        s.push({ pts: steady(seg([x + 17, y + 7], [x + 27, y + 7], 2)), w: 0.38, o: 0.48 });
      }
      s.push(...arrow(x + 34, 85, x + 48, 85, 0.7, 0.58));
      s.push({ pts: steady([[x + 51, 67], [x + 75, 67], [x + 80, 72], [x + 80, 101], [x + 51, 101], [x + 51, 67]]), w: 0.58, o: 0.64 });
      for (let n = 0; n < 3; n += 1) s.push({ pts: steady(seg([x + 56, 78 + n * 6], [x + 73, 78 + n * 6], 2)), w: 0.38, o: 0.48 });
      s.push(...arrow(x + 83, 84, x + 100, 84, 0.7, 0.58));
      s.push({ pts: steady([[x + 105, 67], [x + 199, 67], [x + 199, 101], [x + 105, 101], [x + 105, 67]]), w: 0.62, o: 0.66 });
      for (const xx of [x + 111, x + 139, x + 167]) {
        s.push({ pts: steady([[xx, 72], [xx + 22, 72], [xx + 22, 95], [xx, 95], [xx, 72]]), w: 0.48, o: 0.54 });
        s.push({ pts: steady(seg([xx + 4, 78], [xx + 17, 78], 2)), w: 0.36, o: 0.46 });
        s.push({ pts: steady(seg([xx + 4, 84], [xx + 17, 84], 2)), w: 0.36, o: 0.46 });
        s.push({ pts: steady(arc(xx + 18, 90, 0.9, 0.9, 0, 360, 5)), w: 0.36, o: 0.5 });
      }
    } else if (i === 2) { // Evidence → independent verification → gated release.
      s.push({ pts: steady([[x + 15, 69], [x + 35, 69], [x + 41, 75], [x + 41, 98], [x + 15, 98], [x + 15, 69]]), w: 0.62, o: 0.66 });
      s.push({ pts: steady(seg([x + 20, 80], [x + 34, 80], 2)), w: 0.38, o: 0.5 });
      s.push({ pts: steady(seg([x + 20, 86], [x + 32, 86], 2)), w: 0.38, o: 0.5 });
      s.push(...arrow(x + 45, 84, x + 65, 84, 0.7, 0.58));
      s.push({ pts: steady(arc(x + 93, 81, 17, 17, 0, 360, 20)), w: 0.72, o: 0.76 });
      s.push({ pts: steady(seg([x + 106, 94], [x + 117, 104], 3)), w: 0.78, o: 0.8 });
      s.push(...check(x + 93, 82, 7, 0.84, 0.82));
      s.push(...arrow(x + 121, 84, x + 142, 84, 0.7, 0.58));
      s.push({ pts: steady([[x + 148, 74], [x + 193, 74], [x + 193, 101], [x + 148, 101], [x + 148, 74]]), w: 0.66, o: 0.72 });
      s.push({ pts: steady(arc(x + 170, 82, 4, 4, 190, 350, 8)), w: 0.5, o: 0.62 });
      s.push({ pts: steady([[x + 165, 82], [x + 165, 94], [x + 175, 94], [x + 175, 82], [x + 165, 82]]), w: 0.58, o: 0.66 });
      s.push({ pts: steady(seg([x + 170, 86], [x + 170, 90], 1)), w: 0.42, o: 0.56 });
    } else { // Signed delegation ticket → cryostat → signed result.
      s.push({ pts: steady([[x + 12, 72], [x + 29, 72], [x + 34, 77], [x + 34, 96], [x + 12, 96], [x + 12, 72]]), w: 0.58, o: 0.64 });
      s.push({ pts: steady(seg([x + 16, 82], [x + 27, 82], 2)), w: 0.38, o: 0.5 });
      s.push({ pts: steady(seg([x + 16, 87], [x + 25, 87], 2)), w: 0.38, o: 0.5 });
      s.push(...arrow(x + 37, 84, x + 52, 84, 0.7, 0.58));
      s.push({ pts: steady(arc(x + 99, 72, 37, 5, 180, 360, 16)), w: 0.44, o: 0.44 });
      s.push({ pts: steady(arc(x + 99, 72, 37, 5, -8, 188, 16)), w: 0.66, o: 0.7 });
      s.push({ pts: steady(seg([x + 62, 72], [x + 62, 99], 4)), w: 0.52, o: 0.58 });
      s.push({ pts: steady(seg([x + 136, 72], [x + 136, 99], 4)), w: 0.52, o: 0.58 });
      for (const [y, rx] of [[81, 27], [89, 21], [97, 15]]) {
        s.push({ pts: steady(arc(x + 99, y, rx, 3.5, 180, 360, 12)), w: 0.4, o: 0.42 });
        s.push({ pts: steady(arc(x + 99, y, rx, 3.5, -8, 188, 14)), w: 0.62, o: 0.64 });
      }
      s.push({ pts: steady(seg([x + 99, 69], [x + 99, 101], 4)), w: 0.42, o: 0.52 });
      s.push(...arrow(x + 141, 84, x + 159, 84, 0.7, 0.58));
      s.push({ pts: steady([[x + 164, 72], [x + 197, 72], [x + 197, 96], [x + 164, 96], [x + 164, 72]]), w: 0.58, o: 0.64 });
      s.push({ pts: steady(seg([x + 169, 79], [x + 187, 79], 2)), w: 0.38, o: 0.5 });
      s.push(...check(x + 187, 89, 2.6, 0.84, 0.7));
    }

    // Each product contributes to the same graphite foundation.
    s.push({ pts: steady(seg([x + 109, 121], [x + 109, 142], 3)), w: 0.7, o: 0.66 });
  });

  // Shared rule: bounded execution, followed by evidence another party can check.
  s.push({ pts: steady(seg([45, 147], [955, 147], 18)), w: 1.25, o: 0.84 });
  s.push({ pts: steady(seg([45, 153], [955, 153], 18)), w: 0.48, o: 0.48 });
  for (const x of centers) {
    s.push({ pts: steady(arc(x, 147, 2.5, 2.5, 0, 360, 8)), w: 0.62, o: 0.7 });
  }
  s.push(...handwriting("one boundary · one checkable record", 371, 160, 0.94, 0.58, 0));
  return buildStrokes(s, { viewBox: [0, 0, W, 180] });
}

/* -------- Pipeline figure (How It Works) -------- */
/* PAYLOAD → LIMITS → RUN → RECORD: the reference flow of Cell, drawn as four
   headed stages with the record kept at the end. */
export function buildPipelineFig() {
  const s: StrokeSpec[] = [];
  const W = 1000;
  const stages = [
    { label: "PAYLOAD", sub: "untrusted module" },
    { label: "LIMITS", sub: "capabilities,|memory, runtime" },
    { label: "RUN", sub: "bounded execution" },
    { label: "RECORD", sub: "signed,|checkable evidence" },
  ];
  const boxW = 196;
  const gap = (W - 60 - stages.length * boxW) / (stages.length - 1);
  stages.forEach((st, i) => {
    const x0 = 30 + i * (boxW + gap);
    const y0 = 30;
    const h = 78;
    s.push({ pts: steady([[x0, y0], [x0 + boxW, y0], [x0 + boxW, y0 + h], [x0, y0 + h], [x0, y0]]), w: 1.3, o: 0.92 });
    s.push({ pts: steady(seg([x0, y0 + 26], [x0 + boxW, y0 + 26], 6)), w: 0.6, o: 0.55 });
    s.push(...handwriting(st.label, x0 + 14, y0 + 7, 1.3, 1.0, 0));
    /* Sub lines are hand-split at word boundaries to the box measure so no
       line crosses the box edge; a heavier nib keeps them legible at page
       scale (the old 0.55 nib read as a smudge). */
    st.sub.split("|").forEach((line, li) => {
      s.push(...handwriting(line, x0 + 14, y0 + 36 + li * 14, 1.0, 0.72, 0));
    });
    // Stage number tab, flush to the top-right corner of its own box.
    s.push(...handwriting(`0${i + 1}`, x0 + boxW - 24, y0 + 6, 1.1, 0.7, 0));
    if (i < stages.length - 1) {
      s.push(...arrow(x0 + boxW + 8, y0 + h / 2, x0 + boxW + gap - 8, y0 + h / 2, 0.9, 1.1));
    }
  });
  // Ground line with the record kept — the base of the trust philosophy.
  s.push({ pts: steady(seg([30, 122], [W - 30, 122], 16)), w: 1.2, o: 0.8 });
  s.push(...handwriting("one boundary · one record", W / 2 - 118, 130, 1.05, 0.6, 0));
  return buildStrokes(s, { viewBox: [0, 0, W, 150] });
}

/* -------- Contact closing piece (square-ish, drawn once, large) -------- */
/* The mixing chamber and the QPU chip, seen closer: the place where execution
   becomes evidence. */
export function buildContactPiece() {
  const s: StrokeSpec[] = [];
  const cx = 300;
  // Chamber body, larger and rounder than the plate-set version.
  s.push({ pts: steady(arc(cx, 150, 120, 34, -10, 190, 30)), w: 1.8, o: 0.95 });
  s.push({ pts: steady(arc(cx, 150, 120, 34, 186, 356, 20)), w: 0.7, o: 0.55 });
  s.push({ pts: steady(seg([cx - 120, 150], [cx - 120, 258], 8)), w: 1.4, o: 0.95 });
  s.push({ pts: steady(seg([cx + 120, 150], [cx + 120, 258], 8)), w: 1.4, o: 0.95 });
  s.push({ pts: steady(arc(cx, 258, 120, 34, -8, 188, 30)), w: 1.6, o: 0.95 });
  // Ribs.
  s.push({ pts: steady(arc(cx, 196, 116, 32, -6, 186, 24)), w: 0.7, o: 0.6 });
  s.push({ pts: steady(arc(cx, 226, 114, 31, -6, 186, 24)), w: 0.7, o: 0.6 });
  // Hatching on the chamber's left wall.
  for (const y of [168, 192, 216]) s.push({ pts: steady(seg([cx - 112, y], [cx - 96, y + 10], 2)), w: 0.4, o: 0.42 });
  // Drop stitches down to the chip.
  s.push({ pts: steady(seg([cx - 30, 292], [cx - 30, 330], 4)), w: 1.0, o: 0.9 });
  s.push({ pts: steady(seg([cx + 30, 292], [cx + 30, 330], 4)), w: 1.0, o: 0.9 });
  // The chip: a small slab with a gold corner mark.
  s.push({ pts: steady([[cx - 52, 330], [cx + 52, 324], [cx + 66, 344], [cx - 38, 350], [cx - 52, 330]]), w: 1.3, o: 0.95 });
  s.push({ pts: steady([[cx - 38, 350], [cx - 38, 362], [cx + 66, 356], [cx + 66, 344]]), w: 0.8, o: 0.8 });
  s.push({ pts: steady(seg([cx - 30, 340], [cx + 18, 337], 3)), w: 0.6, o: 0.7 });
  // Ground symbol below the chip.
  s.push({ pts: steady(seg([cx + 8, 366], [cx + 8, 376], 2)), w: 0.55, o: 0.6 });
  s.push({ pts: steady(seg([cx + 1, 376], [cx + 15, 376], 2)), w: 0.5, o: 0.6 });
  s.push({ pts: steady(seg([cx + 3, 380], [cx + 13, 380], 2)), w: 0.45, o: 0.5 });
  // The signed receipt: a small sheet leaving top-right with a check.
  s.push({ pts: steady([[cx + 150, 96], [cx + 216, 92], [cx + 222, 128], [cx + 158, 132], [cx + 150, 96]]), w: 1.1, o: 0.9 });
  for (let i = 0; i < 3; i += 1) s.push({ pts: steady(seg([cx + 160, 104 + i * 8], [cx + 210, 102 + i * 8], 2)), w: 0.5, o: 0.55 });
  s.push(...check(cx + 196, 116, 4.4, 0.95, 1.35));
  s.push({ pts: steady(seg([cx + 120, 60], [cx + 148, 84], 3)), w: 0.6, o: 0.6 });
  return buildStrokes(s, { viewBox: [0, 0, 600, 400] });
}
