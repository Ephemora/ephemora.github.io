import { ImageResponse } from "next/og";
import { products } from "@/lib/products";
import { siteDisplay } from "@/lib/site";
import { ogFonts, ogFontFamily } from "@/lib/og-fonts";

export const dynamic = "force-static";
export const alt = "EPHEMØRA product card with the project name, summary and release status.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export function generateStaticParams() {
  return products.map((product) => ({ id: product.id }));
}

const PAPER = "#f1ead8";
const CARBON = "#25211a";
const INK_SOFT = "#5a5245";
/* Warm ember for light OG paper, matching SIGNAL in the root OG image. */
const RED_INK = "#e8543f";
const RULE = "#cdc2a6";
const accents = {
  vault: RED_INK,
  flag: "#2F6FED",
  cards: "#B5651D",
  ticket: "#376B52",
} as const;
/* product.form ist veraltet (letzter Consumer war diese Zeile): Cell und
   Enterprise lesen beide "vault". Enterprise ist die Blueprint-Tafel
   ("PRIVATE — BY ENGAGEMENT", ProductForms.tsx §3.1) und erhält daher
   per-id den Kobalt-Ton des Rasterplans — dasselbe Blau wie COBALT im
   Root-OG (src/app/og/…:38), distinkt zu EPHEs Signalblau #2F6FED.
   Bedarf gemeldet: products.ts soll ein eigenes form/Akzent-Feld tragen. */
const ENTERPRISE_BLUEPRINT = "#315F7B";

export default async function Image({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const product = products.find((candidate) => candidate.id === id);

  if (!product) {
    return new Response("Not found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const index = products.findIndex((candidate) => candidate.id === id);
  const description = product.answer;
  const accent = product.id === "enterprise" ? ENTERPRISE_BLUEPRINT : accents[product.form];
  const blueprint = product.id === "enterprise";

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
          fontFamily: ogFontFamily.display,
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
              fontFamily: ogFontFamily.mono,
              fontSize: 24,
              letterSpacing: "0.2em",
              color: accent,
              fontWeight: 500,
            }}
          >
            EPHEMØRA / {String(index + 1).padStart(2, "0")} OF {String(products.length).padStart(2, "0")}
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
              border: `3px ${blueprint ? "dashed" : "solid"} ${accent}`,
              color: accent,
              fontSize: 74,
              fontWeight: 800,
              letterSpacing: "-0.06em",
            }}
          >
            {String(index + 1).padStart(2, "0")}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            <div
              style={{
                display: "flex",
                maxWidth: 870,
                fontSize: product.name.length > 15 ? 68 : 82,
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
              {description}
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
            fontFamily: ogFontFamily.mono,
            fontSize: 21,
            letterSpacing: "0.1em",
            color: INK_SOFT,
          }}
        >
          <div style={{ display: "flex" }}>WORLD / {product.id.toUpperCase()}</div>
          <div style={{ display: "flex" }}>{siteDisplay()}</div>
        </div>
      </div>
    ),
    { ...size, fonts: ogFonts },
  );
}
