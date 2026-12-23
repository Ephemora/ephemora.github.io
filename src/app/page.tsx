import type { Metadata } from "next";
import Link from "next/link";
import { Fragment, type CSSProperties } from "react";
import IntroBurn from "@/components/home/IntroBurn";
import TrustHomeScripts from "@/components/home/TrustHomeScripts";
import ContactRouter from "@/components/home/ContactRouter";
import MotionToggle from "@/components/home/MotionToggle";
import HomeDiorama from "@/components/home/HomeDiorama";
import PortalLink from "@/components/home/PortalLink";
import ProductHuntBadge from "@/components/ProductHuntBadge";
import { productById } from "@/lib/products";
import {
  TRACE_RELEASE_URL,
  TRACE_SOURCE_URL,
} from "@/lib/trace";
import { serializeJsonLd, websiteJsonLd } from "@/lib/jsonld";
import { siteUrl } from "@/lib/site";
import { arrowForLink } from "@/lib/arrows";
import styles from "./home-trust.module.css";

/* Home — "Trust Begins at Execution", second generation after review.
   The drawing is a constructed pencil template (see cryostatDrawing.ts);
   copy and links come from the approved truth record in src/lib/products.ts. */

export const metadata: Metadata = {
  title: "EPHEMØRA · Trust infrastructure for software that acts",
  description:
    "EPHEMØRA builds tools that run software inside defined limits and keep a checkable record of what it did. TRACE by Ephemora (desktop), Cell (PyPI) and Skyline (open source) are available today.",
  alternates: { canonical: siteUrl() },
  openGraph: {
    title: "EPHEMØRA · Trust infrastructure for software that acts",
    description:
      "EPHEMØRA builds tools that run software inside defined limits and keep a checkable record of what it did. TRACE by Ephemora (desktop), Cell (PyPI) and Skyline (open source) are available today.",
    siteName: "EPHEMØRA",
    type: "website",
    locale: "en_US",
    url: siteUrl(),
    images: [{ url: siteUrl("og/opengraph-image"), width: 1200, height: 630, alt: "EPHEMØRA · Trust Begins at Execution" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "EPHEMØRA · Trust infrastructure for software that acts",
    description:
      "EPHEMØRA builds tools that run software inside defined limits and keep a checkable record of what it did. TRACE by Ephemora (desktop), Cell (PyPI) and Skyline (open source) are available today.",
    images: [{ url: siteUrl("og/opengraph-image"), width: 1200, height: 630, alt: "EPHEMØRA · Trust Begins at Execution" }],
  },
};

const heroTitle = "Trust begins at execution.";
const homeProductIds = ["skyline", "trace", "cell", "quburn", "enterprise", "compute"] as const;
const homeProducts = homeProductIds.map((id) => ({ id, product: productById[id] }));

/* Die drei Phasen der Architektur und der Lauf: welche Produkte an welchem
   Teil arbeiten. Zuordnungen sind Kompressionen der productTruth-Felder
   (status/featureList/proofBoundary) — nichts Neues, nichts early als
   released dargestellt. */
const philosophyPhases = [
  {
    num: "01",
    word: "Understand",
    text: "Read the code and its structure before anything runs.",
    products: "Skyline",
  },
  {
    num: "02",
    word: "Execute",
    text: "Run inside limits you set for the program.",
    products: "Cell · Enterprise · Compute (in development)",
  },
  {
    num: "03",
    word: "Verify",
    text: "Keep the record of what happened and check it.",
    products: "Cell run reports · QuBurn tickets",
  },
];

/* Die fünf Karten darunter sind eine reine Link-Reihe (UX-Review): die
   Zuordnung Phase→Produkt trägt das Rail allein. Das Grid zitiert sie nur
   noch als Nummer (Farbe/Position tun den Rest) — der wiederholte
   Phasentext ist raus. Der in-development-Vorbehalt von Compute bleibt
   als ehrliche Notiz an der Produktzeile, nicht als Text im Phasen-Tag. */
const philosophyItems: Array<{
  num: string;
  heading: string;
  sub: string;
  product: string;
  href: string;
  dev?: boolean;
}> = [
  { num: "01", heading: "Explore", sub: "See software as a city and learn by building", product: "Skyline", href: "/world/skyline" },
  { num: "02", heading: "Run", sub: "Set clear limits around a program", product: "Cell", href: "/world/cell" },
  { num: "03", heading: "Scope", sub: "Shape an engagement around real work", product: "Ephemora Enterprise", href: "/world/enterprise" },
  { num: "04", heading: "Plan", sub: "Help shape compute around a job", product: "Compute", href: "/world/compute", dev: true },
  { num: "05", heading: "Track", sub: "Connect a quantum job to its result", product: "QuBurn", href: "/world/quburn" },
];

/* Claim-first (UX-Review): scanning eyes read the bold first line — so each
   column leads with the one-sentence claim and the source prose serves as
   the proof line below. The claims compress what the cited documents
   actually say; nothing beyond their scope. Each column is also an archival
   record: the mono index and institution sit above the rule, while the
   publication date and external-source hint form a separate footer. */
const whyColumns = [
  {
    record: "RECORD 01",
    date: "MAY 2026",
    dateTime: "2026-05",
    institution: "CISA + partners",
    heading: "AI & Software Execution",
    claim: "Agents that act need narrow privileges and records that can be checked.",
    copy: "A 2026 CISA-led guide flags privilege creep, misaligned behavior and opaque event records as risks of agentic AI and recommends avoiding broad, unrestricted access.",
    source: "Agentic AI guidance",
    href: "https://www.cisa.gov/news-events/news/cisa-us-and-international-partners-release-guide-secure-adoption-agentic-ai",
  },
  {
    record: "RECORD 02",
    date: "MAR 2026",
    dateTime: "2026-03",
    institution: "U.S. GAO",
    heading: "Quantum Computing",
    claim: "Big commitments need measurable progress, planned resources and clear owners.",
    copy: "A 2026 GAO review found the U.S. quantum strategy still lacks progress measures, future resource planning and clear agency roles, which makes accountable milestones essential.",
    source: "Quantum strategy review",
    href: "https://files.gao.gov/reports/GAO-26-107759/index.html",
  },
  {
    record: "RECORD 03",
    date: "SEP 2026",
    dateTime: "2026-09",
    institution: "NIST",
    heading: "Digital Trust & Verification",
    claim: "Verification is a lifecycle duty: strong keys, checked tokens, controlled lifetimes.",
    copy: "NIST's 2026 guidance for agencies and cloud providers calls for stronger key management, token verification and lifecycle controls against forgery, theft and misuse.",
    source: "IR 8587 · Token & assertion security",
    href: "https://csrc.nist.gov/pubs/ir/8587/final",
  },
];

const marketItems = [
  { heading: "Software teams", copy: "Understand a large project or set clearer limits around code that runs." },
  { heading: "Schools & universities", copy: "See how a project is put together, then learn by working through practical exercises." },
  { heading: "Platform teams", copy: "Bring workload needs into conversations about execution and compute." },
  { heading: "Quantum research", copy: "Follow how delegated quantum jobs are approved, accepted and checked." },
];

/* Product-card copy: plain summaries of the different work each product does. */
const cardCopy: Record<(typeof homeProductIds)[number], { tag: string; text: string; fig: string }> = {
  skyline: {
    tag: "Visual learning and building",
    text: "Explore software as a city, follow marked findings, or build small apps with Forge.",
    fig: "city",
  },
  trace: {
    tag: "Local-first vulnerability intelligence",
    text: "Watch live CVE sources in one feed, see what of yours is affected, and verify each fix with a rescan.",
    fig: "trace",
  },
  cell: {
    tag: "Controlled software execution",
    text: "Run WebAssembly code with clear access and resource limits, then keep an optional run report.",
    fig: "cell",
  },
  quburn: {
    tag: "Quantum job records",
    text: "Give quantum jobs an approval ticket and a record of the accepted run.",
    fig: "qb",
  },
  enterprise: {
    tag: "Private evaluation by arrangement",
    text: "Agree how sensitive work runs, what access it gets, and what record it leaves.",
    fig: "ent",
  },
  compute: {
    tag: "Design partners wanted",
    text: "Describe a job and help shape how compute resources are chosen for it.",
    fig: "compute",
  },
};

function Arrow() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" width="14" height="14" style={{ display: "inline", verticalAlign: "middle" }}>
      <path d="M3 12h17M14 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export default function HomePage() {
  return (
    <div className={styles.site} data-home="">
      {/* Pre-paint bootstrap gates (html.js, intro-live) live in the root
          layout so they stay out of the client render tree. */}
      <IntroBurn />
      <TrustHomeScripts />
      <a href="#main" className={styles.skipLink}>Skip to content</a>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(websiteJsonLd()) }}
      />

      {/* Das gefaltete Protokoll: Canvas-Bühne (Papier, Konturen, Faltung,
          Route, Staub) hinter dem Inhalt; SVG-Tinte und Stempel darüber. */}
      <canvas id="foldStage" className={styles.foldStage} aria-hidden="true" />

      <svg id="bg" className={styles.drawStroke} width="0" height="0" viewBox="0 0 600 900" aria-hidden="true">
        <g id="qc" />
      </svg>
      <div id="mapInk" className={styles.mapInkLayer} aria-hidden="true" />
      <div id="foldStamps" aria-hidden="true" />
      <p className={styles.srOnly}>
        Background figure. The homepage is drawn as a folded field map. A canvas layer renders the paper, its creases and its shading at every fold, City, Cell, QuBurn, Enterprise and Compute, each revealed as its fold opens, with graphite dust at every crease. The pencil schematic of a dilution cryostat is drawn in five phases, from construction through structure, components and annotation to evidence.
      </p>
      <p id="ph" className={styles.phaseNote} aria-hidden="true" />

      <header className={styles.header}>
        <div className={`${styles.wrap} ${styles.headerRow}`}>
          <a className={styles.wordmark} href="#top">EPHEM<span className={styles.wordmarkMark}>Ø</span>RA</a>
          <nav className={styles.nav} id="siteNav" aria-label="Main">
            <a className="nav-link" href="#products">Products</a>
            <Link prefetch={false} className="nav-link" href="/technology">Technology <span aria-hidden="true">{arrowForLink("/technology")}</span></Link>
            <a className="nav-link" href="#philosophy">Platform</a>
            <a className="nav-link" href="#how">How It Works</a>
            <a className="nav-link" href="#why">Evidence</a>
            <a className="nav-link" href="#markets">Markets</a>
            <Link prefetch={false} className="nav-link" href="/research">Research <span aria-hidden="true">{arrowForLink("/research")}</span></Link>
            <span className={styles.navDivider} aria-hidden="true" />
            <Link prefetch={false} className={`nav-link ${styles.navPlayground}`} href="/playground">
              180 Days <span aria-hidden="true">{arrowForLink("/playground")}</span>
            </Link>
            <Link prefetch={false} className={`nav-link ${styles.navContact}`} href="/contact">Contact</Link>
          </nav>
          <div className={styles.headerTools}>
            {/* Motion-Schalter (UX-Review): der Code las "ephemora-motion"
                an drei Stellen, nichts schrieb ihn. Der Toggle steht dauerhaft
                im Sticky-Header und schreibt die Präferenz. */}
            <MotionToggle />
            <button className={styles.menuBtn} id="menuBtn" type="button" aria-expanded="false" aria-controls="siteNav" aria-label="Menu">
              <span aria-hidden="true" />
            </button>
          </div>
        </div>
        <i id="pg" className={styles.progress} aria-hidden="true" />
      </header>

      <main id="main" className={styles.main} tabIndex={-1}>
        <section id="top" className={styles.hero}>
          <div className={styles.wrap}>
            <div className={styles.heroBox}>
              <p className={styles.kicker}>Trust infrastructure for software that acts</p>
              <h1 className={styles.title} aria-label={heroTitle}>
                {heroTitle.split(" ").map((word, wordIndex, words) => (
                  <Fragment key={`${word}-${wordIndex}`}>
                    <span className={styles.titleWord} aria-hidden="true">
                      {Array.from(word).map((letter, letterIndex) => (
                        <span
                          key={`${wordIndex}-${letterIndex}`}
                          className={styles.titleLetter}
                          style={{
                            "--letter-delay": `${180 + (wordIndex * 5 + letterIndex) * 34}ms`,
                          } as CSSProperties}
                        >
                          {letter}
                        </span>
                      ))}
                    </span>
                    {wordIndex < words.length - 1 ? " " : null}
                  </Fragment>
                ))}
              </h1>
              {/* Supporting statement (CEO decision 01): the positioning
                  sits beneath the primary headline, in the existing lead
                  voice — the H1 itself is unchanged. */}
              <p className={styles.lead}>Trust is not a feature. It is infrastructure.</p>
              <p className={styles.lead}>EPHEMØRA develops infrastructure for organizations that require control, accountability and verifiable evidence across autonomous software execution.</p>
              <Link prefetch={false} className={styles.btn} href="/technology">
                Explore our technology
                <span aria-hidden="true">{arrowForLink("/technology")}</span>
              </Link>
              <Link prefetch={false} className={styles.btn} href="/?product=enterprise&intent=introduction#contact">
                Discuss an enterprise deployment
                <span aria-hidden="true">{arrowForLink("/?product=enterprise&intent=introduction#contact")}</span>
              </Link>
            </div>
          </div>
        </section>

        <HomeDiorama />

        <section className={styles.heroDetails} aria-label="TRACE by Ephemora">
          <div className={styles.wrap}>
            <div className={styles.heroBox}>
              <p className={styles.heroProduct}>{productById.trace.name}, your local vulnerability intelligence</p>
              <p className={styles.lead}>See which vulnerabilities affect your code and verify fixes with a rescan.</p>
              {/* Both links resolve to the same tag but stay separate: one opens
                  the commit tree, the other the release with the app bundles. */}
              <p className={styles.heroLinkRow}>
                <a
                  className={styles.heroGithubLink}
                  href={TRACE_SOURCE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Beta source code <span aria-hidden="true">{arrowForLink(TRACE_SOURCE_URL)}</span>
                </a>
                <a
                  className={styles.heroGithubLink}
                  href={TRACE_RELEASE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Download TRACE <span aria-hidden="true">{arrowForLink(TRACE_RELEASE_URL)}</span>
                </a>
                <a className={styles.btn} href="#products">Explore the products</a>
              </p>
              <p className={styles.heroPlatform}>Desktop app for macOS, Windows and Linux.</p>
              <ProductHuntBadge small className={styles.heroPh} />
              {/* Wer es braucht: eine Zeile, komprimiert aus den
                  audience-Feldern der productTruth (Cell, Skyline). */}
              <p className={styles.heroAudience}>Built for teams that run third-party and generated code they need to trust.</p>
              <p className={styles.heroPlain}>Six products share one architecture, built to understand the code, control the execution and verify the outcome.</p>
              {/* Konkret vor abstrakt: die erste Bildschirmsekunde nennt, was
                  heute nutzbar ist. Jede Zeile ist eine Kompression der
                  freigegebenen productTruth-Texte (keine neuen Claims).
                  Verfügbares steht als Karte mit gefülltem Badge, das Frühe
                  als gestrichelte, dezente Randzeile. */}
              <ul className={styles.heroStatus}>
                <li data-available="">
                  <span className={styles.heroState} data-available="">Public beta</span>
                  <span>
                    <PortalLink href="/world/trace" world={productById.trace.name}>{productById.trace.name}</PortalLink> — local-first vulnerability intelligence. Desktop app for macOS, Windows and Linux. Source code and app bundles are published on GitHub.
                  </span>
                </li>
                <li data-available="">
                  <span className={styles.heroState} data-available="">Available today</span>
                  <span>
                    <PortalLink href="/world/cell" world={productById.cell.name}>Cell</PortalLink> — run WebAssembly with clear limits and an optional run report. On PyPI.
                  </span>
                </li>
                <li data-available="">
                  <span className={styles.heroState} data-available="">Available today</span>
                  <span>
                    <PortalLink href="/world/skyline" world={productById.skyline.name}>Skyline</PortalLink> — your software project as an explorable 3D city. Open source, Apache-2.0.
                  </span>
                </li>
                <li data-early="">
                  <span className={styles.heroState} data-early="">Early &amp; private</span>
                  <span>
                    Quantum job records, scoped enterprise runs, compute requests — built with partners.
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </section>

        <section id="problem" className={`${styles.section} ${styles.sectionMedium}`}>
          <div className={styles.wrap}>
            <p className={styles.kicker}>The Problem</p>
            <h2 className={styles.heading}>Autonomous software needs boundaries.</h2>
            <p className={styles.lead}>Software that acts on its own increasingly reaches into code, tools, data and company systems. Without defined limits, a run can do more than intended — and afterwards there is often no record of what it did.</p>
            <div className={styles.grid3}>
              <div className={styles.marketItem} data-reveal="">
                <h3 className={styles.subheading}>Defined permissions</h3>
                <p>What a program may reach is decided before it runs, not discovered afterwards.</p>
              </div>
              <div className={styles.marketItem} data-reveal="">
                <h3 className={styles.subheading}>Controlled execution</h3>
                <p>Access, time and resources are set for each run, so the boundary is part of the task.</p>
              </div>
              <div className={styles.marketItem} data-reveal="">
                <h3 className={styles.subheading}>Traceable activity</h3>
                <p>When a run leaves a record, that record stays checkable: what ran, within which limits, with what outcome.</p>
              </div>
            </div>
          </div>
        </section>

        <section id="philosophy" className={`${styles.section} ${styles.sectionMedium}`}>
          <div className={styles.wrap}>
            {/* Nav-Label „Platform" hier verankert (UX-Review, Information
                Scent): der Kicker trägt das Wort, das die Nav verspricht —
                „One architecture" lebt wortgleich im Hero weiter. */}
            <p className={styles.kicker}>Our Architecture</p>
            <h2 className={styles.heading}>Understand. Execute. Verify.</h2>
            <p className={styles.lead}>Every product serves one of the three jobs. When code runs, it runs within chosen limits; when a run leaves a record, that record stays traceable. Verify, not claim.</p>
            {/* Die drei Phasen als Schiene mit Verbindungslinie: der Besucher
                sieht sofort, wer was beiträgt und wie der Lauf fließt — vom
                Lesen des Codes über den begrenzten Lauf zum geprüften Record.
                Diese Schiene ist die maßgebliche Zuordnungskarte (UX-Review);
                die fünf Karten darunter sind reine Links mit Phasen-Nummer. */}
            <div className={styles.archRail} data-reveal="">
              {philosophyPhases.map((phase, index) => (
                <Fragment key={phase.word}>
                  {index > 0 && (
                    <svg className={styles.archArrow} viewBox="0 0 48 24" aria-hidden="true" focusable="false">
                      <path d="M2 12h40M35 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                  <div className={styles.archPhase}>
                    <p className={styles.archPhaseNum} data-no-write="">{phase.num}</p>
                    <h3 className={styles.archPhaseWord}>{phase.word}</h3>
                    <p className={styles.archPhaseText}>{phase.text}</p>
                    <p className={styles.archPhaseProducts} data-no-write="">{phase.products}</p>
                  </div>
                </Fragment>
              ))}
            </div>
            <div className={styles.archGrid}>
              {philosophyItems.map((item) => (
                <PortalLink key={item.product} href={item.href} world={item.product} className={styles.archItem} data-reveal="">
                  <p className={styles.archPhaseTag} data-no-write="">{item.num}</p>
                  <h3>{item.heading}</h3>
                  <p>{item.sub}</p>
                  <p className={styles.archProduct}>
                    {item.product}
                    {item.dev ? <span className={styles.archDev}> · in development</span> : null}
                  </p>
                </PortalLink>
              ))}
            </div>
          </div>
        </section>

        <section id="how" className={`${styles.section} ${styles.sectionTight}`}>
          <div className={styles.wrap}>
            {/* Nav-Label „How It Works" mit Scope (UX-Review): die Sektion ist
                ein Cell-Beispiel — der Kicker sagt es, bevor die Frage „habe
                ich etwas verpasst?" entsteht. */}
            <p className={styles.kicker}>How It Works · Cell</p>
            <h2 className={styles.heading}>How Cell handles a run.</h2>
            <p className={styles.lead}>Cell gives each WebAssembly program a set of access and resource limits, then can leave an optional report for later review.</p>
            <div className={styles.diagramScroll}>
              <svg id="pipelineDiagram" className={styles.diagram} viewBox="0 0 1000 150" aria-hidden="true" />
            </div>
            <p className={styles.diagramHint} data-no-write="" aria-hidden="true">Scroll the diagram sideways</p>
            <div className={styles.pipelineSteps}>
              {[
                { n: "01", t: "Choose access", d: "Decide what the program needs to reach." },
                { n: "02", t: "Set limits", d: "Choose how much resource the run can use." },
                { n: "03", t: "Run", d: "Cell runs the WebAssembly program within those limits." },
                { n: "04", t: "Keep a record", d: "Create an optional report that can be checked later." },
              ].map((s) => (
                <div key={s.n} className={styles.pipelineStep} data-reveal="">
                  <p className={styles.pipelineStepNum}>{s.n}</p>
                  <h3>{s.t}</h3>
                  <p>{s.d}</p>
                </div>
              ))}
            </div>
            <p className={styles.marginNote} style={{ marginTop: 26 }}>Cell is available on PyPI. The product page links to the current release.</p>
          </div>
        </section>

        <section id="products" className={`${styles.section} ${styles.sectionCompact}`}>
          <div className={styles.wrap}>
            <p className={styles.kicker}>Portfolio</p>
            <h2 className={styles.heading}>Six products for software that acts.</h2>
            <p className={styles.lead}>Each product takes on one layer of the run, from reading the code to verifying what it did. Status and license are stated on each product page.</p>
            <div className={styles.grid2}>
              {homeProducts.map(({ id, product }, index) => (
                <article
                  key={id}
                  className={styles.card}
                  data-reveal=""
                  data-fig-host=""
                  data-dev={id === "compute" ? "" : undefined}
                >
                  {/* Compute (in development) tritt visuell zurück: keine
                      Figurentafel, kompaktere Karte, letzte Position. */}
                  {id !== "compute" && (
                    <svg className={styles.fig} data-fig={cardCopy[id].fig} viewBox="0 0 200 140" aria-hidden="true" />
                  )}
                  <p className={styles.kicker}>{String(index + 1).padStart(2, "0")}</p>
                  <h3 className={styles.subheading}>{product.name}</h3>
                  <p className={styles.cardStatus}>{product.status}</p>
                  <p className={styles.cardTag}>{cardCopy[id].tag}</p>
                  <p>{cardCopy[id].text}</p>
                  <PortalLink href={`/world/${id}`} world={product.name}>Visit product page <Arrow /></PortalLink>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="explore" className={`${styles.section} ${styles.sectionOpen}`}>
          <div className={styles.wrap}>
            <p className={styles.kicker}>180 Days</p>
            <h2 className={styles.heading}>Explore the systems of tomorrow.</h2>
            <p className={styles.lead}>180 Days is a cinematic, interactive 3D diorama: an AI campus grows on one floating platform over a simulated 180 days, and you scrub the 60-second time-lapse yourself. It is built entirely in code, runs in the browser, and is a supplement to the website — not a product page.</p>
            <p className={styles.heroLinkRow}>
              <Link prefetch={false} className={styles.btn} href="/playground">
                Enter 180 Days
                <span aria-hidden="true">{arrowForLink("/playground")}</span>
              </Link>
              <Link prefetch={false} className={styles.btn} href="/research">
                Research
                <span aria-hidden="true">{arrowForLink("/research")}</span>
              </Link>
            </p>
          </div>
        </section>

        <section id="why" className={`${styles.section} ${styles.sectionPause}`}>
          <div className={styles.wrap}>
            <p className={styles.kicker} data-no-write="">Technical Evidence</p>
            <h2 className={styles.heading} data-no-write="">Proof over promises.</h2>
            <p className={styles.lead} data-no-write="">Verify, not claim. Regulators and audit offices are converging on the same requirement: software that runs on its own must leave evidence. The three records below are this year&apos;s paper trail; product pages state their own status, license and proof boundaries.</p>
            <div className={styles.grid3}>
              {whyColumns.map((col) => (
                <article key={col.heading} className={styles.whyItem}>
                  <p className={styles.whyRecord} data-no-write="">
                    <span className={styles.whyRecordIndex}>{col.record} · {col.date}</span>{" "}
                    <span className={styles.whyInstitution}>{col.institution}</span>
                  </p>
                  <div className={styles.whyBody}>
                    <h3 className={styles.subheading} data-no-write="">{col.heading}</h3>
                    <p className={styles.whyClaim} data-no-write="">{col.claim}</p>
                    <p className={styles.whyCopy} data-no-write="">{col.copy}</p>
                  </div>
                  <div className={styles.whySource}>
                    <p className={styles.whyDate} data-no-write="">
                      <time dateTime={col.dateTime}>{col.date}</time>
                    </p>
                    <p className={styles.whySourceLink} data-no-write="">
                      <a className={styles.sourceLink} href={col.href} target="_blank" rel="noopener noreferrer" data-no-write="">
                        Source: {col.source} <span aria-hidden="true">{arrowForLink(col.href)}</span>
                      </a>
                    </p>
                  </div>
                </article>
              ))}
            </div>
            <p className={styles.heroLinkRow}>
              <Link prefetch={false} className={styles.heroGithubLink} href="/documentation">
                Documentation <span aria-hidden="true">{arrowForLink("/documentation")}</span>
              </Link>
              <Link prefetch={false} className={styles.heroGithubLink} href="/licenses">
                License record <span aria-hidden="true">{arrowForLink("/licenses")}</span>
              </Link>
              <Link prefetch={false} className={styles.heroGithubLink} href="/products">
                Product index <span aria-hidden="true">{arrowForLink("/products")}</span>
              </Link>
            </p>
          </div>
        </section>

        <section id="markets" className={`${styles.section} ${styles.sectionOpen}`}>
          <div className={styles.wrap}>
            <p className={styles.kicker}>Markets</p>
            <h2 className={styles.heading}>Designed for environments where trust matters.</h2>
            <div className={styles.grid4}>
              {marketItems.map((item) => (
                <div key={item.heading} className={styles.marketItem} data-reveal="">
                  <h3 className={styles.subheading}>{item.heading}</h3>
                  <p>{item.copy}</p>
                </div>
              ))}
            </div>
            <p className={styles.marginNote} style={{ marginTop: 28 }}>Possible areas of application. No customer references are claimed.</p>
          </div>
        </section>

        <section id="contact" className={`${styles.section} ${styles.contact} ${styles.sectionPause}`}>
          <div className={styles.wrap}>
            <div className={styles.contactHero}>
              <div className={styles.contactIntro}>
                <p className={styles.kicker}>EPHEMØRA</p>
                <h2 className={styles.heading}>Build trust into the execution layer.</h2>
                <p className={styles.lead}>Controlled software execution with optional signed run reports. Traceable approval and outcome records for delegated quantum jobs. Choose whether you want to evaluate a product or start a partnership.</p>
                <p className={styles.contactNote}>For community, direct email, or another request, use the secondary contact options below.</p>
              </div>
              {/* The main drawing, re-featured prominently as the closing piece. */}
              <svg className={styles.contactFigure} viewBox="0 0 600 900" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
                <use href="#qc" />
              </svg>
            </div>
            <ContactRouter />
            <footer className={styles.footer}>
              <div className={styles.footerGrid}>
                <div className={styles.footerBrand}>
                  <span className={styles.footerWordmark}>EPHEM<span className={styles.wordmarkMark}>Ø</span>RA</span>
                  <small className={styles.footerStatement}>Trust Begins at Execution.</small>
                  <small className={styles.footerFiled}>Every claim on this page points to a record you can check.</small>
                </div>
                <nav className={styles.footerNav} aria-label="Index">
                  <h2 className={styles.footerHeading}>INDEX</h2>
                  <a href="#products">Products</a>
                  <Link prefetch={false} href="/technology">Technology</Link>
                  <Link prefetch={false} href="/products">Product index</Link>
                  <a href="#philosophy">Platform</a>
                  <a href="#how">How It Works</a>
                  <a href="#why">Evidence</a>
                  <a href="#markets">Markets</a>
                  <Link prefetch={false} href="/research">Research</Link>
                  <Link prefetch={false} href="/documentation">Documentation</Link>
                </nav>
                <div className={styles.footerCol}>
                  <h2 className={styles.footerHeading}>CONTACT</h2>
                  <a href="mailto:ephem0ra@proton.me">ephem0ra@proton.me</a>
                  <a href="https://github.com/MichaelS1011" target="_blank" rel="noopener noreferrer">GitHub</a>
                </div>
                <div className={styles.footerCol}>
                  <h2 className={styles.footerHeading}>RECORDS</h2>
                  <Link prefetch={false} href="/playground">180 Days</Link>
                  <Link prefetch={false} href="/licenses">Licenses</Link>
                  <Link prefetch={false} href="/privacy">Privacy</Link>
                </div>
              </div>
              <small className={styles.footerColophon}>© 2026 EPHEMØRA · Filed 2026 · In formation</small>
            </footer>
          </div>
        </section>
      </main>
    </div>
  );
}
