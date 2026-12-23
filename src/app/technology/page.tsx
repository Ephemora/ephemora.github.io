import type { Metadata } from "next";
import Link from "next/link";
import PortalLink from "@/components/home/PortalLink";
import { RecordPage, RecordSection } from "@/components/RecordPage";
import styles from "@/components/record-page.module.css";
import { productById } from "@/lib/products";
import { siteUrl } from "@/lib/site";
import { arrowForLink } from "@/lib/arrows";

const TITLE = "EPHEMØRA · Technology";
const DESCRIPTION =
  "How EPHEMØRA structures controlled software execution: understand the code, control the execution, and verify the outcome. A hub linking to the canonical product pages.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: siteUrl("technology/") },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    type: "website",
    url: siteUrl("technology/"),
    images: [
      {
        url: siteUrl("og/opengraph-image"),
        width: 1200,
        height: 630,
        alt: "EPHEMØRA · Technology",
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
        alt: "EPHEMØRA · Technology",
      },
    ],
  },
};

const JOBS = [
  {
    num: "01 / Understand",
    strong: "Read the code first",
    copy: "Understand a project before anything runs. Skyline turns a codebase into a structure you can explore, so the work starts from what the code actually is.",
  },
  {
    num: "02 / Execute",
    strong: "Run inside chosen limits",
    copy: "Cell, Ephemora Enterprise and Compute (in development) concern how a run is bounded: what it may reach, how much it may use, and under which terms it runs.",
  },
  {
    num: "03 / Verify",
    strong: "Keep a record that can be checked",
    copy: "A run leaves a record — a Cell run report, a QuBurn ticket, a TRACE rescan — that a reviewer can check afterwards. Verify, not claim.",
  },
];

const CANONICAL_PAGES = [
  { id: "skyline", meta: "Understand" },
  { id: "cell", meta: "Execute" },
  { id: "trace", meta: "Verify" },
  { id: "quburn", meta: "Verify" },
  { id: "enterprise", meta: "Execute" },
  { id: "compute", meta: "Execute · in development" },
] as const;

export default function TechnologyPage() {
  return (
    <RecordPage
      active="technology"
      label="Technology"
      title="One architecture, three jobs."
      lead="Trust is not a feature. It is infrastructure. EPHEMØRA structures the work around three jobs — understand, control and verify — and every product page carries its own status, license and proof boundary."
      reviewed="23 December 2026"
    >
      <div className={styles.summaryGrid} aria-label="The three jobs">
        {JOBS.map((job) => (
          <div className={styles.summaryCard} key={job.num}>
            <span>{job.num}</span>
            <strong>{job.strong}</strong>
            <p>{job.copy}</p>
          </div>
        ))}
      </div>

      <RecordSection id="brand-hierarchy" index="01" title="The brand hierarchy">
        <dl className={styles.definitionList}>
          <div>
            <dt>Primary headline</dt>
            <dd>
              <strong>Trust begins at execution.</strong> The central brand statement, on the homepage.
            </dd>
          </div>
          <div>
            <dt>Supporting statement</dt>
            <dd>
              <strong>Trust is not a feature. It is infrastructure.</strong> The larger ambition, beneath the headline — not a second headline.
            </dd>
          </div>
          <div>
            <dt>Foundational principle</dt>
            <dd>
              <strong>Verify, not claim.</strong> The evidence principle for trust, documentation and philosophy contexts. It does not compete with the headline.
            </dd>
          </div>
        </dl>
        <p className={styles.note}>
          The three statements have distinct roles. Do not repeat all three as competing headlines on every page; the homepage and this hub carry the full hierarchy.
        </p>
      </RecordSection>

      <RecordSection id="canonical-pages" index="02" title="Canonical product pages">
        <div className={styles.hubList}>
          {CANONICAL_PAGES.map(({ id, meta }, index) => {
            const product = productById[id];
            return (
              <div className={styles.hubRow} key={id}>
                <span className={styles.hubIndex} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                <div className={styles.hubName}>
                  <h3><PortalLink href={`/world/${id}`} world={product.name}>{product.name}</PortalLink></h3>
                  <p className={styles.hubMeta}>{meta} · {product.status}</p>
                </div>
                <div className={styles.hubBody}>
                  <p>{product.answer}</p>
                </div>
                <PortalLink href={`/world/${id}`} world={product.name} className={styles.hubLink}>
                  Product page <span aria-hidden="true">{arrowForLink(`/world/${id}`)}</span>
                </PortalLink>
              </div>
            );
          })}
        </div>
        <p className={styles.note}>
          This hub does not duplicate product claims. Status, license and proof boundaries live on the canonical product pages linked above.
        </p>
      </RecordSection>

      <RecordSection id="see-it" index="03" title="See the structure">
        <div className={styles.textLinks}>
          <Link prefetch={false} href="/playground">
            <span>180 Days</span>
            <span aria-hidden="true">{arrowForLink("/playground")}</span>
          </Link>
          <Link prefetch={false} href="/products">
            <span>Product index</span>
            <span aria-hidden="true">{arrowForLink("/products")}</span>
          </Link>
          <Link prefetch={false} href="/research">
            <span>Research</span>
            <span aria-hidden="true">{arrowForLink("/research")}</span>
          </Link>
        </div>
      </RecordSection>
    </RecordPage>
  );
}
