import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Newsreader, Caveat } from "next/font/google";
import "./globals.css";
import { SITE_BASE, siteUrl } from "@/lib/site";
import { organizationJsonLd, serializeJsonLd } from "@/lib/jsonld";

/* Das Trio — die eine Schrifteinheit der Marke (DESIGN-LANGUAGE.md):
   Caveat ist die Hand, die gezeichnet hat (Display),
   Newsreader ist das, was das Blatt sagt (Prosa),
   IBM Plex Mono ist das, was es gemessen hat (Label, Instrumente).
   Alle übrigen Familien sind entfernt; der Fraunces-Ø lebt ausschließlich
   als gezogenes SVG (scripts/build-brand.py), nie als Webfont. */
const plexMono = IBM_Plex_Mono({ variable: "--font-plex-mono", weight: ["400", "500"], subsets: ["latin"], display: "swap" });
const newsreader = Newsreader({ variable: "--font-newsreader", subsets: ["latin"], style: ["normal", "italic"], display: "swap" });
const caveat = Caveat({ variable: "--font-caveat", subsets: ["latin"], display: "swap" });

/* Security policies for static hosting. GitHub Pages sends no response
   headers we control, so these travel as <meta> elements; React 19 hoists
   them into <head>. Meta-CSP limits (documented in SECURITY-AUDIT notes):
   frame-ancestors / report-uri / sandbox are ignored by browsers in meta,
   and a nonce is impossible in a static export — the production script-src
   therefore ships 'unsafe-inline' here and the postbuild step
   (scripts/harden-export.mjs, run by `npm run build`) replaces it with
   per-page SHA-256 hashes of every inline script. Dev keeps
   'unsafe-inline' + 'unsafe-eval' + HMR websockets for Turbopack. */
const isProductionBuild = process.env.NODE_ENV === "production";
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'" + (isProductionBuild ? "" : " 'unsafe-eval'"),
  "style-src 'self' 'unsafe-inline'",
  // data: — the paper-grain textures are app-authored SVG noise filters
  // (feTurbulence) inlined in the CSS files; without data: they would not
  // load. data: images cannot execute script, so this stays inert.
  // https://api.producthunt.com — the TRACE Product Hunt badge image (product
  // page + home); a plain <img>, no script can execute from it.
  "img-src 'self' data: https://api.producthunt.com",
  "font-src 'self'",
  // Keine externen Connect-Ziele: GitHub-Verweise sind normale Navigation,
  // es gibt keinen Download-Zähler oder anderen API-Abruf mehr.
  isProductionBuild ? "connect-src 'self'" : "connect-src 'self' ws://localhost:* ws://127.0.0.1:*",
  "media-src 'self'",
  "object-src 'none'",
  "frame-src 'none'",
  // Inert inside a meta CSP (browsers ignore it there); kept so the policy
  // stays correct if the site ever moves to a host that can send headers.
  "base-uri 'self'",
  "form-action 'none'",
  // Bewusst KEIN upgrade-insecure-requests: WebKit nimmt für die Direktive
  // keine Loopback-Ausnahme (Chromium schon) — auf jedem HTTP-Preview
  // (127.0.0.1) upgraded Safari damit JEDES Subresource auf https und die
  // Seite erscheint ohne CSS/JS/Schriften. Auf dem HTTPS-Deploy (GitHub
  // Pages, serverseitige http→https-Umleitung) ist die Direktive redundant:
  // alle Subressourcen sind same-origin und von den 'self'-Quellen gepinnt.
].join("; ");

export const metadata: Metadata = {
  title: "EPHEMØRA · Trust infrastructure for software that acts",
  description:
    "EPHEMØRA is a company in formation building trust infrastructure for software that acts: defined boundaries around how software runs and checkable records for what it does.",
  metadataBase: new URL(SITE_BASE), // GitHub Pages project site — sole source: src/lib/site.ts
  alternates: {
    canonical: siteUrl(),
  },
  openGraph: {
    title: "EPHEMØRA · Trust infrastructure for software that acts",
    description: "EPHEMØRA builds infrastructure for trusted software execution, with defined boundaries for every run and checkable records for every outcome.",
    siteName: "EPHEMØRA",
    type: "website",
    locale: "en_US",
    url: siteUrl(),
    // Central OG images use absolute canonical URLs. Product routes define
    // their own Open Graph objects, including colocated build-time images.
    images: [{ url: siteUrl("og/opengraph-image"), width: 1200, height: 630, alt: "EPHEMØRA · Software that knows when to leave." }],
  },
  twitter: {
    card: "summary_large_image",
    title: "EPHEMØRA · Trust infrastructure for software that acts",
    description: "EPHEMØRA builds infrastructure for trusted software execution, with defined boundaries for every run and checkable records for every outcome.",
    images: [{ url: siteUrl("og/opengraph-image"), width: 1200, height: 630, alt: "EPHEMØRA · Software that knows when to leave." }],
  },
};

export const viewport: Viewport = {
  // Dark-only site: the browser chrome (mobile address bar) sits on the paper.
  themeColor: "#1a1915",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    /* suppressHydrationWarning: the bootstrap script below sets a `js` class
       on <html> before hydration to gate scroll-reveal styles behind JS
       availability. */
    <html lang="en" suppressHydrationWarning data-scroll-behavior="smooth" className={`${plexMono.variable} ${newsreader.variable} ${caveat.variable} h-full antialiased`}>
      <body className="min-h-full">
        {/* Static-host security policies (see const above). React hoists
            both into <head>; the build verification asserts they precede
            every inline script. */}
        <meta httpEquiv="Content-Security-Policy" content={contentSecurityPolicy} />
        <meta name="referrer" content="strict-origin-when-cross-origin" />
        {/* llms.txt v2 discovery (rel=describedby, llmstxt.org): verweist jeden
            Seitenabruf auf die maschinenlesbare Übersicht. Google ignoriert
            beides; andere Agenten und Lighthouse nutzen die Signatur. */}
        <link rel="describedby" href={siteUrl("llms.txt")} />
        {/* Pre-paint bootstrap, in the document shell on purpose: layouts do
            not re-render on navigation (Next.js App Router), so these run once
            per full page load and never enter the client render tree — a bare
            <script> rendered client-side would log React's "script tag while
            rendering" error on every client navigation into the home page.
            The html.js gate: reveal styles only apply once JS is present. */}
        <script dangerouslySetInnerHTML={{ __html: 'document.documentElement.classList.add("js")' }} />
        {/* Motion preference, pre-paint: der Motion-Toggle im Home-Header
            schreibt "ephemora-motion" (localStorage + html[data-motion]).
            Diesen Stand vor dem ersten Paint zu setzen hält die In-Page-
            Systeme und die OS-Einstellung von Frame 0 an im Einklang — und
            macht aus der bisher nur gelesenen Präferenz eine echte, über
            Seiten hinweg geltende Kontrolle (UX-Review). */}
        <script
          dangerouslySetInnerHTML={{
            __html: 'try{if(localStorage.getItem("ephemora-motion")==="reduce")document.documentElement.dataset.motion="reduce"}catch(e){}',
          }}
        />
        {/* Intro gate, pre-paint: the overlay only plays for a first session
            visit that has JS, full motion and no ?intro=0 bypass (QA). The
            pathname guard keeps the gate home-only, matching its previous
            placement inside the home page tree. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              'try{if(location.pathname==="/"&&location.search.indexOf("intro=0")===-1&&!sessionStorage.getItem("ephemora-intro-seen")&&!matchMedia("(prefers-reduced-motion: reduce)").matches&&localStorage.getItem("ephemora-motion")!=="reduce")document.documentElement.classList.add("intro-live")}catch(e){}',
          }}
        />
        {children}
        {/* Product JSON-LD is emitted only by its own /world/[id] route. */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(organizationJsonLd()) }}
        />
      </body>
    </html>
  );
}
