import type { Metadata } from "next";
import TracePage from "@/components/trace/TracePage";
import { breadcrumbJsonLd, productJsonLd, serializeJsonLd } from "@/lib/jsonld";
import { productById } from "@/lib/products";
import { productUrl, siteUrl } from "@/lib/site";
import {
  TRACE_BETA_APP_STATUS,
  TRACE_NAME,
  TRACE_PRIVACY_SUMMARY,
  TRACE_PRODUCT_VERSION,
  TRACE_SOURCE_TAG,
  TRACE_RELEASE_TAG,
  TRACE_SOCIAL_PREVIEW_ALT,
  TRACE_SOCIAL_PREVIEW_URL,
} from "@/lib/trace";

/* TRACE läuft bewusst NICHT über /world/[id] (dort zählt nur der öffentliche
   Fünfer), sondern als eigene statische Route mit festen SEO-Texten. */

export const dynamic = "force-static";

/* SEO-Texte exakt wie im Seiten-Brief vorgegeben — keine zweite Claim-Quelle. */
const TRACE_TITLE = `${TRACE_NAME} ${TRACE_PRODUCT_VERSION} — Local-first vulnerability intelligence for macOS, Windows & Linux`;
const TRACE_DESCRIPTION = `${TRACE_NAME} ${TRACE_PRODUCT_VERSION} is the current public beta. It watches live CVE feeds, scans your software inventory and verifies every fix with a rescan. Beta source code for ${TRACE_SOURCE_TAG} is available. ${TRACE_BETA_APP_STATUS} The published ${TRACE_RELEASE_TAG} release provides app assets on GitHub. ${TRACE_PRIVACY_SUMMARY}`;

const trace = productById.trace;
const canonical = productUrl("trace");
const image = TRACE_SOCIAL_PREVIEW_URL;
const imageAlt = TRACE_SOCIAL_PREVIEW_ALT;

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
    // Absolute HTTPS URL of the locally hosted 1200×630 social preview.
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
