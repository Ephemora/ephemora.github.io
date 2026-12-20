import { resetDrawingSeed, type BuiltStroke } from "./cryostatDrawing";
import { buildProductFig } from "./homePieces";

/* Product-page plates use the same homePieces figures as the homepage cards.
   Fixed seeds keep SSR and hydration stable; the homepage keeps its original
   drawing sequence and seed behavior. */
export type ProductDrawingId = "skyline" | "cell" | "quburn" | "enterprise" | "compute" | "trace";

export const PRODUCT_DRAWING_VIEW_BOX = "0 0 200 140";

const drawingKinds: Record<ProductDrawingId, string> = {
  skyline: "city",
  cell: "cell",
  quburn: "qb",
  enterprise: "ent",
  compute: "compute",
  trace: "trace",
};

const drawingSeeds: Record<string, number> = {
  city: 11,
  cell: 23,
  qb: 37,
  ent: 41,
  compute: 53,
  trace: 71,
  pg: 67,
};

export function buildHomeProductFigure(kind: string): BuiltStroke[] {
  resetDrawingSeed(drawingSeeds[kind] ?? 11);
  return buildProductFig(kind);
}

export function buildProductDrawing(id: ProductDrawingId): BuiltStroke[] {
  return buildHomeProductFigure(drawingKinds[id]);
}
