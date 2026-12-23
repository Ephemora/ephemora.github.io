import type { Metadata } from "next";
import Link from "next/link";
import PortalLink from "@/components/home/PortalLink";
import { RecordPage, RecordSection } from "@/components/RecordPage";
import styles from "@/components/record-page.module.css";
import { productById } from "@/lib/products";
import { siteUrl } from "@/lib/site";
import { arrowForLink } from "@/lib/arrows";

const TITLE = "EPHEMØRA · Research";
const DESCRIPTION =
  "Compute and QuBurn, stated as they are: in development and private prototype. A hub linking to the canonical pages that carry the current status and proof boundaries.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: siteUrl("research/") },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    type: "website",
    url: siteUrl("research/"),
    images: [
      {
        url: siteUrl("og/opengraph-image"),
        width: 1200,
        height: 630,
        alt: "EPHEMØRA · Research",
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
        alt: "EPHEMØRA · Research",
      },
    ],
  },
};

const ENTRIES = [
  {
    id: "compute" as const,
    index: "01",
    heading: "Compute — in development",
  },
  {
    id: "quburn" as const,
    index: "02",
    heading: "QuBurn — private prototype",
  },
];

export default function ResearchPage() {
  return (
    <RecordPage
      active="research"
      label="Research"
      title="Compute and QuBurn, still being shaped."
      lead="Research work in progress, stated as such. Both entries are in development or private prototype; their canonical pages carry the current status and proof boundaries. This hub only points at them."
      reviewed="23 December 2026"
    >
      <RecordSection id="entries" index="01" title="Research entries">
        <div className={styles.privacyList}>
          {ENTRIES.map(({ id, heading }) => {
            const product = productById[id];
            return (
              <div className={styles.privacyItem} key={id}>
                <h3>{heading}</h3>
                <div>
                  <p>{product.answer}</p>
                  <p>
                    <PortalLink href={`/world/${id}`} world={product.name} className={styles.hubLink}>
                      {product.name} product page <span aria-hidden="true">{arrowForLink(`/world/${id}`)}</span>
                    </PortalLink>
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </RecordSection>

      <RecordSection id="boundaries" index="02" title="What is not claimed here">
        <p className={styles.note}>
          Compute is not available for productive remote workloads yet. QuBurn remains local and unpublished, with no public benchmark or audit. Both statements come from the product records linked above; this hub makes no additional research, hardware or performance claim.
        </p>
        <p className={styles.note}>
          Verify, not claim: a research entry earns a stronger statement only when a checkable record supports it. Until then, the status above is the whole claim.
        </p>
      </RecordSection>

      <RecordSection id="next" index="03" title="Next step">
        <div className={styles.textLinks}>
          <Link prefetch={false} href="/products">
            <span>Product index</span>
            <span aria-hidden="true">{arrowForLink("/products")}</span>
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
