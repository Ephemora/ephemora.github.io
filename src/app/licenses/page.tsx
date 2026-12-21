import type { Metadata } from "next";
import PortalLink from "@/components/home/PortalLink";
import { RecordPage, RecordSection } from "@/components/RecordPage";
import styles from "@/components/record-page.module.css";
import { productById, products } from "@/lib/products";
import { siteUrl } from "@/lib/site";
import { TRACE_LICENSE_URL } from "@/lib/trace";
import { arrowForLink } from "@/lib/arrows";

const TITLE = "EPHEMØRA · License record";
const DESCRIPTION =
  "A plain record of the licenses and availability terms for Skyline, Cell, QuBurn, Compute, Ephemora Enterprise, and TRACE by Ephemora.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: siteUrl("licenses/") },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    type: "website",
    url: siteUrl("licenses/"),
    images: [
      {
        url: siteUrl("og/opengraph-image"),
        width: 1200,
        height: 630,
        alt: "EPHEMØRA · License record",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: [
      {
        url: siteUrl("og/opengraph-image"),
        width: 1200,
        height: 630,
        alt: "EPHEMØRA · License record",
      },
    ],
  },
};

const LICENSE_TEXTS = [
  {
    name: "Apache-2.0",
    href: "https://spdx.org/licenses/Apache-2.0.html",
    note: "Open source",
  },
  {
    name: "BUSL-1.1",
    href: "https://spdx.org/licenses/BUSL-1.1.html",
    note: "Source-available; not OSI open source",
  },
  {
    name: "FSL-1.1-ALv2",
    href: TRACE_LICENSE_URL,
    note: "TRACE by Ephemora; source-available, not OSI open source",
  },
] as const;

const licenseProducts = [...products, productById.trace];

export default function LicensesPage() {
  return (
    <RecordPage
      active="licenses"
      label="Licenses"
      title="Source availability, stated plainly."
      lead="The license shipped with a source archive or package is the authoritative text. This page is the readable index to those terms, not a replacement for them."
      reviewed="5 December 2026"
    >
      <div className={styles.summaryGrid} aria-label="License summary">
        <div className={styles.summaryCard}>
          <span>01 / Open source</span>
          <strong>Skyline</strong>
          <p>Apache-2.0. The project is available on GitHub under an open-source license.</p>
        </div>
        <div className={styles.summaryCard}>
          <span>02 / Source-available</span>
          <strong>Cell</strong>
          <p>BUSL-1.1. The source can be reviewed under its terms; it is not open source.</p>
        </div>
        <div className={styles.summaryCard}>
          <span>03 / Private or in development</span>
          <strong>Enterprise · QuBurn · Compute</strong>
          <p>Enterprise is offered by engagement. QuBurn is a private prototype with distribution terms being confirmed. Compute is in development.</p>
        </div>
      </div>

      <RecordSection id="project-licenses" index="01" title="Project license record">
        <div className={styles.licenseList}>
          {licenseProducts.map((product, index) => {
            const external = product.primarySource.href.startsWith("https://");
            const licenseLabel = product.licenseId ?? (product.access === "source-available" ? "Source-available" : "Proprietary");
            return (
              <article className={styles.licenseRow} key={product.id}>
                <span className={styles.licenseIndex} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                <div className={styles.licenseName}>
                  <h3><PortalLink href={`/world/${product.id}`} world={product.name}>{product.name}</PortalLink></h3>
                  <p>{product.status}</p>
                </div>
                <div className={styles.licenseTerms}>
                  <span className={styles.licenseBadge}>{licenseLabel}</span>
                  <p>{product.license}</p>
                  {product.licenseUrl ? (
                    <a href={product.licenseUrl} target="_blank" rel="noopener noreferrer">
                      License text <span aria-hidden="true">{arrowForLink(product.licenseUrl)}</span>
                    </a>
                  ) : null}
                </div>
                <div className={styles.licenseSource}>
                  <span>{product.primarySource.href.startsWith("mailto:") ? "Access" : "Source"}</span>
                  <a
                    href={product.primarySource.href}
                    target={external ? "_blank" : undefined}
                    rel={external ? "noopener noreferrer" : undefined}
                  >
                    {product.primarySource.label}
                    <span aria-hidden="true">{arrowForLink(product.primarySource.href)}</span>
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      </RecordSection>

      <RecordSection id="license-labels" index="02" title="What the labels mean">
        <dl className={styles.definitionList}>
          <div>
            <dt>Open source</dt>
            <dd>A license approved by the Open Source Initiative. Skyline uses Apache-2.0, an OSI-approved open-source license. Cell is source-available under BUSL-1.1.</dd>
          </div>
          <div>
            <dt>Source-available</dt>
            <dd>Source is visible or supplied under a specific license. BUSL-1.1 adds limits; it is not an OSI-approved open-source license.</dd>
          </div>
          <div>
            <dt>No public license</dt>
            <dd>No public license is claimed or granted. Reading this page does not grant permission to copy, modify or redistribute those projects.</dd>
          </div>
        </dl>
        <p className={styles.note}>
          Cell ships its license text inside the source distribution published on PyPI. Where this page and a supplied license text differ, the supplied text governs.
        </p>
      </RecordSection>

      <RecordSection id="license-texts" index="03" title="Authoritative license texts">
        <div className={styles.textLinks}>
          {LICENSE_TEXTS.map((license) => (
            <a key={license.name} href={license.href} target="_blank" rel="noopener noreferrer">
              <span>{license.name}</span>
              <span aria-hidden="true">{arrowForLink(license.href)}</span>
            </a>
          ))}
        </div>
        <p className={styles.note}>
          Use the license supplied with Cell’s package, the license in Skyline’s public repository, and the FSL-1.1-ALv2 text linked for TRACE by Ephemora. The SPDX pages above explain the standard terms.
        </p>
      </RecordSection>

      <p className={styles.finePrint}>
        This is a practical project summary, not legal advice and not an additional license grant. If a project source, package or signed agreement states different terms, that authoritative text controls.
      </p>
    </RecordPage>
  );
}
