"use client";

import { useMemo } from "react";
import {
  buildProductDrawing,
  PRODUCT_DRAWING_VIEW_BOX,
  type ProductDrawingId,
} from "./productFigureDrawings";
import styles from "./product-pages.module.css";

/* "trace" läuft über die eigene Route /world/trace (nicht [id]) und nutzt
   dieselbe Helden-Platte. */
/* The same homepage figure the scroll story draws one at a time, already inked.
   The hero shows the finished plate; the story below shows how it is made. */
export default function ProductSketch({ id, label }: { id: ProductDrawingId; label: string }) {
  const strokes = useMemo(() => buildProductDrawing(id), [id]);

  return (
    <svg className={styles.plateSketch} viewBox={PRODUCT_DRAWING_VIEW_BOX} role="img" aria-label={label}>
      {strokes.map((stroke, strokeIndex) => (
        <g key={strokeIndex} data-kind={stroke.kind}>
          {stroke.passes.map((pass, passIndex) => (
            <path
              key={passIndex}
              d={pass.d}
              className={styles.plateStroke}
              style={{
                strokeWidth: pass.w * 1.65,
                opacity: stroke.kind === "construction" ? pass.o * 0.62 : pass.o,
              }}
            />
          ))}
        </g>
      ))}
    </svg>
  );
}