import type { Metadata } from "next";
import TracePage from "@/components/trace/TracePage";
import { breadcrumbJsonLd, productJsonLd, serializeJsonLd } from "@/lib/jsonld";
import { productById } from "@/lib/products";
import { productOpenGraphImageUrl, productUrl, siteUrl } from "@/lib/site";

/* TRACE läuft bewusst NICHT über /world/[id] (dort zählt nur der öffentliche
   Fünfer), sondern als eigene statische Route mit festen SEO-Texten. */

export const dynamic = "force-static";

/* SEO-Texte exakt wie im Seiten-Brief vorgegeben — keine zweite Claim-Quelle. */
const TRACE_TITLE = "EPHEMORA TRACE — Local-First Vulnerability Intelligence for macOS, Windows & Linux";
const TRACE_DESCRIPTION = "EPHEMORA TRACE watches live CVE feeds, scans your software inventory and verifies every fix with a rescan. Local-first desktop app. No account, no cloud, no telemetry.";

const trace = productById.trace;
const canonical = productUrl("trace");
const image = productOpenGraphImageUrl("trace");
const imageAlt = `${trace.name} product page. ${trace.answer} Status: ${trace.status}.`;

export const metadata: Metadata = {
  title: TRACE_TITLE,
  description: TRACE_DESCRIPTION,
  alternates: { canonical },
  openGraph: {
    title: TRACE_TITLE,
    description: TRACE_DESCRIPTION,
    url: canonical,
    siteName: "EPHEMØRA",
    type: "article",
    // Explizite absolute URL wie auf [id]; die colocated Route rendert das PNG.
    images: [{ url: image, width: 1200, height: 630, alt: imageAlt }],
  },
  twitter: {
    card: "summary_large_image",
    title: TRACE_TITLE,
    description: TRACE_DESCRIPTION,
    images: [{ url: image, width: 1200, height: 630, alt: imageAlt }],
  },
};

/* productJsonLd wie auf [id], ergänzt um operatingSystem (Brief-Vorgabe; aus
   dem freigegebenen Status abgeleitet — jsonld.ts bleibt unangetastet). */
const traceJsonLd = { ...productJsonLd(trace), operatingSystem: "macOS, Windows, Linux" };

export default function Page() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(traceJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(
            breadcrumbJsonLd([
              { name: "EPHEMØRA", url: siteUrl() },
              { name: "Records", url: siteUrl() },
              { name: trace.name, url: productUrl("trace") },
            ]),
          ),
        }}
      />
      <TracePage />
    </>
  );
}
