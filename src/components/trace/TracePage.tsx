import Link from "next/link";
import PortalLink from "@/components/home/PortalLink";
import ProductSketch from "@/components/home/ProductSketch";
import TraceScreens from "@/components/trace/TraceScreens";
import { productById } from "@/lib/products";
import { arrowForLink } from "@/lib/arrows";
import {
  TRACE_BETA_APP_STATUS,
  TRACE_CONTACT_STATUS,
  TRACE_NAME,
  TRACE_PRIVACY_SUMMARY,
  TRACE_PRODUCT_VERSION,
  TRACE_SOURCE_COMMIT,
  TRACE_SOURCE_URL,
  TRACE_SOURCE_ARCHIVE_URL,
  TRACE_LICENSE_URL,
  TRACE_SECURITY_URL,
  TRACE_SUPPORT_URL,
  TRACE_RELEASE_TAG,
  TRACE_RELEASE_URL,
} from "@/lib/trace";
import styles from "@/components/home/product-pages.module.css";
import touch from "@/components/product-page-touch.module.css";

/* TRACE-Eigenroute (/world/trace) — baut die Chrome (Header/Footer, Helden-
   platte) 1:1 nach dem Muster in ProductPageExperience.tsx nach, mit eigenem
   Seitenfluss (Wiz-Muster): Hero → Trust-Leiste → Features → How it works →
   Screenshots → Reports/Evidence → CTA → Footer.

   Copy-Regel: alle Produkttexte unten sind wortgleich aus dem Seiten-Brief
   übernommen; Sektionseinstiege (Index-Wörter, H2, Lead) sind eigene UI-Sätze
   in der Stimme der übrigen Produktseiten, ohne neue Produkt-Claims. */

const FEATURES: Array<{ title: string; copy: string }> = [
  {
    title: "Every source. One feed.",
    copy: "NVD, CISA KEV, EPSS, OSV and GitHub Advisories in one chronological feed — with full-text search, filters and a plain-language \"what this means for you\".",
  },
  {
    title: "Know what of yours is affected.",
    copy: "Add a folder, git repo, container image, SBOM file — or this computer. TRACE correlates every finding with the components you actually ship.",
  },
  {
    title: "Fix first what matters first.",
    copy: "Severity from CVSS, enriched with EPSS probability, KEV status and your asset context — so the top of the list is the top of your risk.",
  },
  {
    title: "A fix isn't fixed until it's verified.",
    copy: "One-click lockfile fixes with preview. TRACE records evidence before and after, and only marks a finding verified when a fresh rescan confirms it.",
  },
  {
    title: "See the blast radius.",
    copy: "An interactive dependency graph of components, vulnerabilities and their edges. One click isolates the affected part.",
  },
  {
    title: "Evidence you can hand over.",
    copy: "Self-contained HTML, print-ready PDF, JSON and CSV reports — plus SBOM exports as CycloneDX, SPDX and VEX. Generated locally.",
  },
  {
    title: "Scriptable to the core.",
    copy: "The same engine behind a CLI and a loopback HTTP API — status, scans, fixes, verification and reports, fully automatable.",
  },
];

const HOW_STEPS: Array<{ title: string; copy: string }> = [
  { title: "Add your assets", copy: "folder, repo, container image, SBOM, or this machine." },
  { title: "TRACE watches the sources", copy: "new CVEs and advisories arrive live, the tray icon shows what's unread." },
  { title: "Findings meet your inventory", copy: "correlated, prioritized, explained in plain language." },
  { title: "Fix, rescan, done", copy: "before/after evidence per finding, verifiable." },
];

export default function TracePage() {
  const product = productById.trace;

  return (
    <div className={`${styles.page} ${styles.trace}`}>
      <a className={styles.skipLink} href="#product-main">Skip to content</a>
      <header className={styles.header}>
        <Link prefetch={false} href="/" className={styles.wordmark} aria-label="EPHEMØRA home">EPHEM<span>Ø</span>RA</Link>
        <nav className={styles.navigation} aria-label="Product navigation">
          {/* TRACE liegt nicht auf der Startseiten-Karte — das Rück-Portal
              zeigt deshalb auf das Produkt-Raster (#products). */}
          <PortalLink href="/#products" world="Ephemora" className={styles.navBack} aria-label="Back to the map">
            <span aria-hidden="true" className={styles.navBackShort}>←</span>
            <span aria-hidden="true" className={styles.navBackFull}>Back to the map</span>
          </PortalLink>
          <PortalLink href="/#philosophy" world="Ephemora">What connects them</PortalLink>
          <a
            className={styles.navCta}
            href={TRACE_RELEASE_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Download ${TRACE_RELEASE_TAG} app assets on GitHub`}
          >
            <span className={styles.navCtaFull}>App assets {TRACE_RELEASE_TAG}</span>
            <span aria-hidden="true" className={styles.navCtaShort}>GitHub</span>
            <span aria-hidden="true">{arrowForLink(TRACE_RELEASE_URL)}</span>
          </a>
        </nav>
      </header>

      <main id="product-main">
        <section className={styles.hero} aria-labelledby="trace-title">
          <div className={styles.heroMeta}>
            <span>WORLD / TRACE</span>
            <span>Local-first vulnerability intelligence</span>
          </div>
          <div className={styles.heroGrid}>
            <div className={styles.heroCopy}>
              <p className={styles.status}><i aria-hidden="true" />{product.status}</p>
              <p className={styles.productName}>{product.name}</p>
              {/* Fokus-Ziel nach Welt-Übergang (focusWorldTarget): der Titel
                  statt main — wie auf allen Produktseiten. */}
              <h1 id="trace-title" tabIndex={-1} data-world-focus="">See your exposure. Fix what matters. Prove it&apos;s fixed.</h1>
              <p className={styles.lead}>
                {TRACE_NAME} {TRACE_PRODUCT_VERSION} is a local-first vulnerability intelligence desktop app for macOS, Windows and Linux.{" "}
                {TRACE_PRIVACY_SUMMARY}
              </p>
              <div className={styles.heroActions}>
                <a className={styles.primaryButton} href={TRACE_RELEASE_URL} target="_blank" rel="noopener noreferrer">Download {TRACE_RELEASE_TAG} app assets <span aria-hidden="true">{arrowForLink(TRACE_RELEASE_URL)}</span></a>
                <a className={styles.secondaryButton} href={TRACE_SOURCE_URL} target="_blank" rel="noopener noreferrer">Beta source code <span aria-hidden="true">{arrowForLink(TRACE_SOURCE_URL)}</span></a>
              </div>
              <p className={styles.releaseNote}>
                Beta source {TRACE_PRODUCT_VERSION} ({TRACE_SOURCE_COMMIT.slice(0, 7)}) is available via{" "}
                <a href={TRACE_SOURCE_ARCHIVE_URL} target="_blank" rel="noopener noreferrer">source download</a>. {TRACE_BETA_APP_STATUS}{" "}
                App assets: <a href={TRACE_RELEASE_URL} target="_blank" rel="noopener noreferrer">{TRACE_RELEASE_TAG}</a>.
              </p>
            </div>
            <figure className={styles.heroPlate}>
              <div className={styles.plateFrame}>
                <ProductSketch id="trace" label="Pencil drawing of how TRACE works" />
              </div>
              <figcaption className={styles.plateCaption}>Pencil drawing, not a product screenshot</figcaption>
            </figure>
          </div>
          <a className={`${styles.scrollCue} ${touch.cue}`} href="#overview">{product.scrollCue}</a>
        </section>

        {/* Trust-Leiste (Proof ist Transparenz, statt einer Kunden-Logo-Leiste).
            Die „|"-Trenner des Briefs sind die Gruppen-Grenzen; alle Texte
            wortgleich. */}
        <ul className={styles.trustBar} aria-label="TRACE at a glance">
          <li className={styles.trustGroup}>Local data · enabled network endpoints only</li>
          <li className={styles.trustGroup}>Feeds: NVD · CISA KEV · FIRST EPSS · OSV · GitHub Security Advisories</li>
          <li className={styles.trustGroup}>Exports: CycloneDX · SPDX · VEX · PDF · HTML</li>
          <li className={styles.trustGroup}>macOS arm64/x64 · Windows x64 · Linux x64</li>
        </ul>

        <section id="overview" className={styles.overview} aria-labelledby="trace-features-heading">
          <div className={styles.sectionIntro}>
            <p className={styles.sectionIndex}>WHAT TRACE DOES</p>
            <h2 id="trace-features-heading">From feed to verified fix.</h2>
            <p>Seven capabilities, one loop: watch the sources, correlate with your inventory, fix, verify.</p>
          </div>
          <div className={styles.benefitGrid}>
            {FEATURES.map((feature, index) => (
              <article
                key={feature.title}
                className={index === FEATURES.length - 1 ? `${styles.benefit} ${styles.benefitSpan}` : styles.benefit}
              >
                <span>{String(index + 1).padStart(2, "0")}</span>
                <h3>{feature.title}</h3>
                <p>{feature.copy}</p>
              </article>
            ))}
          </div>
        </section>

        <section className={styles.overview} aria-labelledby="trace-how-heading">
          <div className={styles.sectionIntro}>
            <p className={styles.sectionIndex}>HOW IT WORKS</p>
            <h2 id="trace-how-heading">Four steps on your machine.</h2>
            <p>From adding your assets to a verified fix — everything stays local.</p>
          </div>
          <ol className={styles.howGrid}>
            {HOW_STEPS.map((step, index) => (
              <li key={step.title} className={styles.howStep}>
                <span>{String(index + 1).padStart(2, "0")}</span>
                <h3>{step.title}</h3>
                <p>{step.copy}</p>
                {/* Der eine Sage-Moment der Seite: „verified" ist der Zustand,
                    den die zweite Tinte trägt (bestätigt/erledigt). */}
                {index === HOW_STEPS.length - 1 && (
                  <p className={styles.verifiedMark}>
                    <svg width="14" height="12" viewBox="0 0 14 12" aria-hidden="true" focusable="false">
                      <path d="M1 6.5 L5 10.5 L13 1" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    verified
                  </p>
                )}
              </li>
            ))}
          </ol>
        </section>

        {/* Mittlere CTA (zweites der drei Vorkommen). */}
        <section className={styles.midCta} aria-label="TRACE on GitHub">
          <a className={styles.primaryButton} href={TRACE_RELEASE_URL} target="_blank" rel="noopener noreferrer">Download {TRACE_RELEASE_TAG} app assets <span aria-hidden="true">{arrowForLink(TRACE_RELEASE_URL)}</span></a>
          <a className={styles.secondaryButton} href={TRACE_SOURCE_URL} target="_blank" rel="noopener noreferrer">Beta source code <span aria-hidden="true">{arrowForLink(TRACE_SOURCE_URL)}</span></a>
        </section>

        {/* Screens als Scroll-Sequenz: vier Tafeln, eine je Bildschirm — die
            Seite geht erst weiter, wenn alle vier gesehen sind (TraceScreens
            pinnt die Bühne mit JS; ohne JS/reduced motion bleibt die Abfolge
            als gestapelte, je bildschirmhohe Tafeln erhalten). */}
        <TraceScreens />

        {/* Reports/Evidence als Tafel im Stil der Status-/Record-Sektionen —
            genau die Export-Fähigkeiten des Briefs, nichts darüber hinaus. */}
        <section className={styles.statusSection} aria-labelledby="trace-evidence-heading">
          <div className={styles.statusLabel}>
            <p className={styles.sectionIndex}>REPORTS &amp; EVIDENCE</p>
            <h2 id="trace-evidence-heading">The paper trail.</h2>
            <p>Every report and export is generated locally, on the machine that ran the scan.</p>
          </div>
          <div className={styles.statusRecord}>
            <strong>{product.name}</strong>
            <p>{product.tagline}</p>
            <dl className={styles.recordField}>
              <dt>Reports</dt>
              <dd>Self-contained HTML, print-ready PDF, JSON, CSV.</dd>
              <dt>SBOM exports</dt>
              <dd>CycloneDX, SPDX, VEX.</dd>
              <dt>Generation</dt>
              <dd>Generated locally.</dd>
              <dt>License</dt>
              <dd><a href={TRACE_LICENSE_URL} target="_blank" rel="noopener noreferrer">{product.license} <span aria-hidden="true">↗</span></a></dd>
              <dt>Security / support</dt>
              <dd><a href={TRACE_SECURITY_URL} target="_blank" rel="noopener noreferrer">Security policy</a> · <a href={TRACE_SUPPORT_URL} target="_blank" rel="noopener noreferrer">Support</a> · {TRACE_CONTACT_STATUS}</dd>
            </dl>
          </div>
        </section>

        {/* Schluss-CTA (drittes Vorkommen) + Next-product-Karte nach bestehendem
            Muster (TRACE zeigt auf den Anfang des Fünfer-Rings: Skyline). */}
        <section className={styles.buildSection} aria-labelledby="trace-build-heading">
          <div className={styles.buildIntro}>
            <p className={styles.sectionIndex}>GET TRACE</p>
            <h2 id="trace-build-heading">Download TRACE</h2>
            <p>
              Beta source code for {TRACE_PRODUCT_VERSION} is available. {TRACE_BETA_APP_STATUS}{" "}
              The published {TRACE_RELEASE_TAG} release provides the app assets.
            </p>
          </div>
          <div className={styles.closingRow}>
            <a className={styles.primaryButton} href={TRACE_RELEASE_URL} target="_blank" rel="noopener noreferrer">Download {TRACE_RELEASE_TAG} app assets <span aria-hidden="true">{arrowForLink(TRACE_RELEASE_URL)}</span></a>
            <a className={styles.secondaryButton} href={TRACE_SOURCE_URL} target="_blank" rel="noopener noreferrer">Beta source code <span aria-hidden="true">{arrowForLink(TRACE_SOURCE_URL)}</span></a>
            <PortalLink className={styles.nextProduct} href="/world/skyline" world={productById.skyline.name}>
              <span>Next product</span>
              <strong>{productById.skyline.name}</strong>
              <p>{productById.skyline.tagline}</p>
              <i aria-hidden="true">→</i>
            </PortalLink>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <Link prefetch={false} href="/" className={styles.wordmark}>EPHEM<span>Ø</span>RA</Link>
        <span>Company in formation · {product.name}</span>
        <nav aria-label="Legal links"><Link prefetch={false} href="/licenses" className={touch.footLink}>Licenses</Link><Link prefetch={false} href="/privacy" className={touch.footLink}>Privacy</Link><Link prefetch={false} href="/" className={touch.footLink}>All products</Link></nav>
      </footer>
    </div>
  );
}
