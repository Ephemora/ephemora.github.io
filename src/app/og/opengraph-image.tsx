/* Zentrales Root-OG-Bild 1200×630. Copy und Produktnamen kommen ausschließlich
   aus products.ts; die Statusgruppen referenzieren nur IDs. next/og rendert
   zur Build-Zeit: Flexbox, feste Register und keine externen Assets/Fonts. */
import { ImageResponse } from "next/og";
import { coverCopy, productById, products } from "@/lib/products";
import { siteDisplay } from "@/lib/site";
import { ogFonts, ogFontFamily } from "@/lib/og-fonts";

export const dynamic = "force-static";
export const alt = "EPHEMØRA — Software that knows when to leave.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const subline = `${coverCopy.value.split(". ")[0]}.`;
const titleWords = coverCopy.title.split(" ");
const titleAccent = titleWords[titleWords.length - 1];
// Die Akzentzeile traegt das letzte Wort allein; Zeile 1 darf es nicht schon enthalten.
const titleFirstLineCount = Math.min(3, titleWords.length - 1);
const titleFirstLine = titleWords.slice(0, titleFirstLineCount).join(" ");
const titleSecondLine = titleWords.slice(titleFirstLineCount, -1).join(" ");
const wordmark = coverCopy.kicker.split(" · ")[0];
const [wordmarkStart, wordmarkEnd] = wordmark.split("Ø");
const formation = coverCopy.kicker.split(" · ")[1];
const statusGroups = [
  { label: "AVAILABLE", ids: ["skyline", "cell"] },
  { label: "PRIVATE ENGAGEMENT", ids: ["quburn", "enterprise"] },
  { label: "IN DEVELOPMENT", ids: ["compute"] },
] as const;

// Warm paper tokens as literals; ImageResponse does not inherit CSS modules.
const PAPER = "#f1ead8";
const GRAPHITE = "#25211a";
const MUTED = "#5a5245";
const LINE = "#cdc2a6";
const LIGHT = "#ede5d2";
const LIGHT_MUTED = "#b5ab92";
const REGISTER_LINE = "#3e392e";
const COBALT = "#315f7b";
const AMBER = "#d0936a";
const SIGNAL = "#e8543f";
const SIGNAL_LIGHT = "#ff796f";

// The same trio as the site, embedded from local files by og-fonts.ts.
const DISPLAY_FONT = ogFontFamily.display;
const MONO_FONT = ogFontFamily.mono;

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          backgroundColor: PAPER,
          color: GRAPHITE,
          padding: "44px 56px 30px",
          fontFamily: DISPLAY_FONT,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderBottom: `1px solid ${LINE}`,
            paddingBottom: 16,
          }}
        >
          <div
            style={{
              display: "flex",
              fontFamily: ogFontFamily.hand,
              fontSize: 32,
              fontWeight: 600,
              lineHeight: 1,
              letterSpacing: 0,
              whiteSpace: "nowrap",
            }}
          >
            {wordmarkStart}
            <span style={{ display: "flex", color: SIGNAL }}>Ø</span>
            {wordmarkEnd}
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              color: SIGNAL,
              fontFamily: MONO_FONT,
              fontSize: 12,
              fontWeight: 500,
              lineHeight: 1.4,
              letterSpacing: "0.1em",
            }}
          >
            <span
              style={{
                display: "flex",
                width: 7,
                height: 7,
                backgroundColor: AMBER,
                border: `1px solid ${GRAPHITE}`,
              }}
            />
            {formation}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", marginTop: 26 }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontSize: 82,
              fontWeight: 600,
              lineHeight: 0.98,
              letterSpacing: "-0.055em",
            }}
          >
            <div style={{ display: "flex", whiteSpace: "nowrap" }}>{titleFirstLine}</div>
            <div style={{ display: "flex", whiteSpace: "nowrap" }}>
              {titleSecondLine}{" "}
              <span style={{ display: "flex", color: SIGNAL }}>{titleAccent}</span>
            </div>
          </div>
          <div
            style={{
              display: "flex",
              maxWidth: 1040,
              marginTop: 18,
              color: MUTED,
              fontSize: 24,
              lineHeight: 1.35,
              letterSpacing: "-0.01em",
            }}
          >
            {subline}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            minHeight: 158,
            marginTop: 26,
            backgroundColor: GRAPHITE,
            borderTop: `3px solid ${COBALT}`,
          }}
        >
          {statusGroups.map((group, index) => {
            return (
              <div
                key={group.label}
                style={{
                  display: "flex",
                  flex: 1,
                  minWidth: 0,
                  flexDirection: "column",
                  padding: "16px 16px 17px",
                  borderLeft: index === 0 ? "none" : `1px solid ${REGISTER_LINE}`,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    color: LIGHT_MUTED,
                    fontFamily: MONO_FONT,
                    fontSize: 12,
                    fontWeight: 500,
                    lineHeight: 1.3,
                    letterSpacing: "0.08em",
                    whiteSpace: "nowrap",
                  }}
                >
                  <span style={{ display: "flex", width: 6, height: 6, backgroundColor: SIGNAL_LIGHT }} />
                  {group.label}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 14 }}>
                  {group.ids.map((id) => (
                    <div
                      key={id}
                      style={{
                        display: "block",
                        color: LIGHT,
                        fontSize: 19,
                        fontWeight: 550,
                        lineHeight: "22px",
                        letterSpacing: "-0.02em",
                      }}
                    >
                      {productById[id].name}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginTop: "auto",
            borderTop: `1px solid ${LINE}`,
            paddingTop: 12,
            color: MUTED,
            fontFamily: MONO_FONT,
            fontSize: 12,
            lineHeight: 1.4,
            letterSpacing: "0.06em",
          }}
        >
          <span style={{ display: "flex" }}>{siteDisplay()}</span>
          <span style={{ display: "flex" }}>
            {String(products.length).padStart(2, "0")} / PRODUCT STATUS REGISTER
          </span>
        </div>
      </div>
    ),
    { ...size, fonts: ogFonts },
  );
}
