import type { Metadata } from "next";
import Link from "next/link";
import PortalLink from "@/components/home/PortalLink";
import { RecordPage, RecordSection } from "@/components/RecordPage";
import styles from "@/components/record-page.module.css";
import { productById, products } from "@/lib/products";
import { siteUrl } from "@/lib/site";
import { TRACE_SECURITY_URL, TRACE_SUPPORT_URL } from "@/lib/trace";
import { arrowForLink } from "@/lib/arrows";

const TITLE = "EPHEMØRA · Documentation";
const DESCRIPTION =
  "An index to the canonical documentation: product pages, repositories and packages, TRACE security and support records, license and privacy records. No second source of claims.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: siteUrl("documentation/") },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    type: "website",
    url: siteUrl("documentation/"),
    images: [
      {
        url: siteUrl("og/opengraph-image"),
        width: 1200,
        height: 630,
        alt: "EPHEMØRA · Documentation",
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
        alt: "EPHEMØRA · Documentation",
      },
    ],
  },
};

const DOCUMENTED_PRODUCTS = [...products, productById.trace];

export default function DocumentationPage() {
  return (
    <RecordPage
      active="documentation"
      label="Documentation"
      title="Read the record, then the product."
      lead="Documentation here is an index, not a second source. Each entry points to the canonical product page, repository, package or record that carries the claim — install commands, status and proof boundaries included."
      reviewed="23 December 2026"
    >
      <RecordSection id="products" index="01" title="Product documentation">
        <div className={styles.hubList}>
          {DOCUMENTED_PRODUCTS.map((product, index) => (
            <div className={styles.hubRow} key={product.id}>
              <span className={styles.hubIndex} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
              <div className={styles.hubName}>
                <h3><PortalLink href={`/world/${product.id}`} world={product.name}>{product.name}</PortalLink></h3>
                <p className={styles.hubMeta}>{product.status}</p>
              </div>
              <div className={styles.hubBody}>
                <p>{product.answer}</p>
                <p>
                  <a
                    className={styles.hubLink}
                    href={product.primarySource.href}
                    target={product.primarySource.href.startsWith("https://") ? "_blank" : undefined}
                    rel={product.primarySource.href.startsWith("https://") ? "noopener noreferrer" : undefined}
                  >
                    {product.primarySource.label} <span aria-hidden="true">{arrowForLink(product.primarySource.href)}</span>
                  </a>
                </p>
              </div>
              <PortalLink href={`/world/${product.id}`} world={product.name} className={styles.hubLink}>
                Product page <span aria-hidden="true">{arrowForLink(`/world/${product.id}`)}</span>
              </PortalLink>
            </div>
          ))}
        </div>
      </RecordSection>

      <RecordSection id="trace-records" index="02" title="TRACE records">
        <div className={styles.textLinks}>
          <a href={TRACE_SECURITY_URL} target="_blank" rel="noopener noreferrer">
            <span>TRACE security record</span>
            <span aria-hidden="true">{arrowForLink(TRACE_SECURITY_URL)}</span>
          </a>
          <a href={TRACE_SUPPORT_URL} target="_blank" rel="noopener noreferrer">
            <span>TRACE support record</span>
            <span aria-hidden="true">{arrowForLink(TRACE_SUPPORT_URL)}</span>
          </a>
        </div>
        <p className={styles.note}>
          TRACE remains the local-first vulnerability intelligence product described on its canonical page — CVE feeds, local correlation, and verification by rescan. No broader audit or agent-verification capability is documented here.
        </p>
      </RecordSection>

      <RecordSection id="site-records" index="03" title="Site records">
        <div className={styles.textLinks}>
          <Link prefetch={false} href="/licenses">
            <span>License record</span>
            <span aria-hidden="true">{arrowForLink("/licenses")}</span>
          </Link>
          <Link prefetch={false} href="/privacy">
            <span>Privacy</span>
            <span aria-hidden="true">{arrowForLink("/privacy")}</span>
          </Link>
          <Link prefetch={false} href="/llms.txt">
            <span>Machine-readable index</span>
            <span aria-hidden="true">{arrowForLink("/llms.txt")}</span>
          </Link>
          <Link prefetch={false} href="/">
            <span>Home</span>
            <span aria-hidden="true">{arrowForLink("/")}</span>
          </Link>
        </div>
        <p className={styles.note}>
          Verify, not claim: if a product page states a proof boundary, that boundary governs. This index adds no claim of its own.
        </p>
      </RecordSection>
    </RecordPage>
  );
}
