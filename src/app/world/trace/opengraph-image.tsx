import { ImageResponse } from "next/og";
import { productById } from "@/lib/products";
import { siteDisplay } from "@/lib/site";

/* Colocated build-time OG card for TRACE (eigene Route, nicht über [id]) —
   gleiche Tafel wie src/app/world/[id]/opengraph-image.tsx, aber statisch und
   mit TRACE-Branding: statt der Fünfer-Nummer trägt das Feld das "T". */

export const dynamic = "force-static";
export const alt = "EPHEMORA TRACE product card with the summary and release status.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const PAPER = "#E9E7E2";
const CARBON = "#0A0C0F";
const INK_SOFT = "#2A2E33";
const RULE = "#5A6068";
/* Diamine Green (Wada Nr. 242, globals.css --c-sage-deep) — die zweite Tinte
   in ihrer Rolle auf hellem Papier. Dieselbe Familie, die auf der Seite selbst
   den "verified"-Akzent trägt. */
const SAGE_DEEP = "#1a7444";

export default function Image() {
  const product = productById.trace;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: PAPER,
          color: CARBON,
          padding: "58px 72px 48px",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 40,
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: 24,
              letterSpacing: "0.2em",
              color: SAGE_DEEP,
              fontWeight: 700,
            }}
          >
            EPHEMØRA / TRACE
          </div>
          <div
            style={{
              display: "flex",
              maxWidth: 610,
              fontSize: 21,
              lineHeight: 1.35,
              textAlign: "right",
              color: INK_SOFT,
            }}
          >
            {product.status}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 42 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 150,
              height: 150,
              flexShrink: 0,
              border: `3px solid ${SAGE_DEEP}`,
              color: SAGE_DEEP,
              fontSize: 74,
              fontWeight: 800,
              letterSpacing: "-0.06em",
            }}
          >
            T
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            <div
              style={{
                display: "flex",
                maxWidth: 870,
                fontSize: 82,
                lineHeight: 1.05,
                fontWeight: 800,
                letterSpacing: "-0.035em",
              }}
            >
              {product.name}
            </div>
            <div
              style={{
                display: "flex",
                maxWidth: 850,
                fontSize: 31,
                lineHeight: 1.35,
                color: INK_SOFT,
              }}
            >
              {product.answer}
            </div>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: `2px solid ${RULE}`,
            paddingTop: 24,
            fontSize: 21,
            letterSpacing: "0.1em",
            color: INK_SOFT,
          }}
        >
          <div style={{ display: "flex" }}>WORLD / TRACE</div>
          <div style={{ display: "flex" }}>{siteDisplay()}</div>
        </div>
      </div>
    ),
    { ...size },
  );
}
