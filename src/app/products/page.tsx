import type { Metadata } from "next";
import Link from "next/link";
import PortalLink from "@/components/home/PortalLink";
import { RecordPage, RecordSection } from "@/components/RecordPage";
import styles from "@/components/record-page.module.css";
import { productById, products } from "@/lib/products";
import { siteUrl } from "@/lib/site";
import { arrowForLink } from "@/lib/arrows";

const TITLE = "EPHEMØRA · Products";
const DESCRIPTION =
  "The EPHEMØRA product family at different stages — Skyline, TRACE, Cell, QuBurn, Enterprise and Compute — with status and license taken from the canonical product pages.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: siteUrl("products/") },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    type: "website",
    url: siteUrl("products/"),
    images: [
      {
        url: siteUrl("og/opengraph-image"),
        width: 1200,
        height: 630,
        alt: "EPHEMØRA · Products",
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
        alt: "EPHEMØRA · Products",
      },
    ],
  },
};

const ALL_PRODUCTS = [...products, productById.trace];

const LICENSE_LABEL: Record<string, string> = {
  "Apache-2.0": "Open source",
  "BUSL-1.1": "Source-available",
};

function licenseLabel(product: (typeof ALL_PRODUCTS)[number]): string {
  if (product.licenseId) return LICENSE_LABEL[product.licenseId] ?? product.licenseId;
  if (product.access === "source-available") return "Source-available";
  return "Private · by arrangement";
}

export default function ProductsPage() {
  return (
    <RecordPage
      active="products"
      label="Products"
      title="Six products, at different stages."
      lead="The product family, each at its own stage. Status and license below are taken from the canonical product record — the product page is the authoritative source, this index only points at it."
      reviewed="23 December 2026"
    >
      <RecordSection id="index" index="01" title="Product index">
        <div className={styles.hubList}>
          {ALL_PRODUCTS.map((product, index) => (
            <div className={styles.hubRow} key={product.id}>
              <span className={styles.hubIndex} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
              <div className={styles.hubName}>
                <h3><PortalLink href={`/world/${product.id}`} world={product.name}>{product.name}</PortalLink></h3>
                <p className={styles.hubMeta}>{licenseLabel(product)} · {product.status}</p>
              </div>
              <div className={styles.hubBody}>
                <p>{product.answer}</p>
              </div>
              <PortalLink href={`/world/${product.id}`} world={product.name} className={styles.hubLink}>
                Product page <span aria-hidden="true">{arrowForLink(`/world/${product.id}`)}</span>
              </PortalLink>
            </div>
          ))}
        </div>
      </RecordSection>

      <RecordSection id="availability" index="02" title="Availability, stated plainly">
        <dl className={styles.definitionList}>
          <div>
            <dt>Open source</dt>
            <dd>Skyline is Apache-2.0. It is the only product offered as open source today.</dd>
          </div>
          <div>
            <dt>Source-available</dt>
            <dd>Cell is BUSL-1.1 on PyPI; TRACE by Ephemora is source-available under FSL-1.1-ALv2 in public beta. Neither is OSI open source.</dd>
          </div>
          <div>
            <dt>Private or in development</dt>
            <dd>Enterprise is private, evaluation by arrangement. QuBurn is a private prototype. Compute is in development, seeking design partners.</dd>
          </div>
        </dl>
        <p className={styles.note}>
          No public price list exists. Every engagement is individually scoped around deployment requirements, integration complexity, execution volume and operational needs — see the contact hub.
        </p>
      </RecordSection>

      <RecordSection id="next" index="03" title="Next step">
        <div className={styles.textLinks}>
          <Link prefetch={false} href="/technology">
            <span>Technology</span>
            <span aria-hidden="true">{arrowForLink("/technology")}</span>
          </Link>
          <Link prefetch={false} href="/documentation">
            <span>Documentation</span>
            <span aria-hidden="true">{arrowForLink("/documentation")}</span>
          </Link>
          <Link prefetch={false} href="/contact">
            <span>Contact</span>
            <span aria-hidden="true">{arrowForLink("/contact")}</span>
          </Link>
        </div>
      </RecordSection>
    </RecordPage>
  );
}
