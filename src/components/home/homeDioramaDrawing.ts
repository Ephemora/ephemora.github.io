import { buildProductDrawing } from "./productFigureDrawings";
import {
  buildStrokes,
  resetDrawingSeed,
  seg,
  steady,
  type BuiltStroke,
  type StrokeSpec,
} from "./cryostatDrawing";

export const HOME_DIORAMA_VIEW_BOX = "-70 20 340 120";

/* A small execution diorama: the existing Cell plate supplies the code sheet,
   bounded runtime and signed receipt; the isometric stage gives them a place
   to stand. Both are built from the same deterministic pencil primitives as
   the rest of the homepage. */
export function buildHomeDiorama(): BuiltStroke[] {
  const cell = buildProductDrawing("cell");
  resetDrawingSeed(83);

  const stage: StrokeSpec[] = [
    // Isometric top of the little stage.
    { pts: steady([[-62, 108], [182, 108], [262, 126], [18, 126], [-62, 108]]), w: 0.86, o: 0.72 },
    // Left, front and right faces make it read as an object on a base, not a
    // flat diagram floating in the page.
    { pts: steady([[-62, 108], [-62, 116], [18, 134], [18, 126], [-62, 108]]), w: 0.72, o: 0.62 },
    { pts: steady([[18, 126], [262, 126], [262, 134], [18, 134], [18, 126]]), w: 0.82, o: 0.72 },
    { pts: steady([[182, 108], [182, 116], [262, 134], [262, 126], [182, 108]]), w: 0.68, o: 0.58 },
  ];

  // A few quiet graphite marks on the front face, like a drafting plate.
  for (let x = 30; x < 250; x += 22) {
    stage.push({ pts: steady(seg([x, 128], [x + 7, 132], 2)), w: 0.35, o: 0.35 });
  }
  stage.push({ pts: steady(seg([-58, 138], [258, 138], 8)), w: 0.35, o: 0.25 });

  return [
    ...buildStrokes(stage, { viewBox: [-70, 20, 340, 120], defaultWidth: 1 }),
    ...cell,
  ];
}
