import type { Metadata } from "next";
import Link from "next/link";
import { RecordPage, RecordSection } from "@/components/RecordPage";
import styles from "@/components/record-page.module.css";
import { siteUrl } from "@/lib/site";
import { arrowForLink } from "@/lib/arrows";

const TITLE = "EPHEMØRA · Contact";
const DESCRIPTION =
  "Start a conversation with EPHEMØRA: discuss an enterprise deployment, request a private consultation, or explore a strategic partnership. The inquiry opens a pre-filled email draft; the website does not send or store it.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: siteUrl("contact/") },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    type: "website",
    url: siteUrl("contact/"),
    images: [
      {
        url: siteUrl("og/opengraph-image"),
        width: 1200,
        height: 630,
        alt: "EPHEMØRA · Contact",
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
        alt: "EPHEMØRA · Contact",
      },
    ],
  },
};

const ENTRY_POINTS = [
  {
    num: "01 / Enterprise",
    strong: "Discuss an Enterprise Deployment",
    copy: "For organizations scoping controlled execution for a real workload. The inquiry opens pre-filled for Ephemora Enterprise.",
    href: "/?product=enterprise&intent=introduction#contact",
  },
  {
    num: "02 / Consultation",
    strong: "Request a Private Consultation",
    copy: "For a private, technical conversation before you commit to a product or an engagement.",
    href: "/?intent=evaluation#contact",
  },
  {
    num: "03 / Partnership",
    strong: "Explore a Strategic Partnership",
    copy: "For pilots, design collaborations or strategic opportunities — including Compute design partnerships.",
    href: "/?intent=partnership#contact",
  },
];

export default function ContactPage() {
  return (
    <RecordPage
      active="contact"
      label="Contact"
      title="Start with a workload, not a form."
      lead="Choose a starting point. Each link opens the inquiry on the homepage, pre-filled for that path. The inquiry opens a pre-filled email draft in your own mail app — the website does not send or store it."
      reviewed="23 December 2026"
    >
      <RecordSection id="entry-points" index="01" title="Three entry points">
        <div className={styles.summaryGrid} aria-label="Contact entry points">
          {ENTRY_POINTS.map((entry) => (
            <div className={styles.summaryCard} key={entry.num}>
              <span>{entry.num}</span>
              <strong>{entry.strong}</strong>
              <p>{entry.copy}</p>
              <p>
                <a className={styles.hubLink} href={entry.href}>
                  Open the inquiry <span aria-hidden="true">{arrowForLink(entry.href)}</span>
                </a>
              </p>
            </div>
          ))}
        </div>
        <p className={styles.note}>
          No public price list exists. Every engagement is individually scoped around deployment requirements, integration complexity, execution volume and operational needs.
        </p>
      </RecordSection>

      <RecordSection id="direct" index="02" title="Direct contact">
        <div className={styles.privacyList}>
          <div className={styles.privacyItem}>
            <h3>Email</h3>
            <p>
              <a className={styles.contactLink} href="mailto:ephem0ra@proton.me">ephem0ra@proton.me</a>
            </p>
          </div>
          <div className={styles.privacyItem}>
            <h3>Founders</h3>
            <p>
              <a className={styles.hubLink} href="https://www.linkedin.com/in/michael-soppa/" target="_blank" rel="noopener noreferrer">
                Michael Soppa · Founder <span aria-hidden="true">{arrowForLink("https://www.linkedin.com/in/michael-soppa/")}</span>
              </a>
            </p>
            <p>
              <a className={styles.hubLink} href="https://www.linkedin.com/in/michael-bemler-713b83348/" target="_blank" rel="noopener noreferrer">
                Michael Bemler · Co-Founder <span aria-hidden="true">{arrowForLink("https://www.linkedin.com/in/michael-bemler-713b83348/")}</span>
              </a>
            </p>
          </div>
          <div className={styles.privacyItem}>
            <h3>Community</h3>
            <p>
              <a className={styles.hubLink} href="https://github.com/MichaelS1011/Ephemora-Skyline" target="_blank" rel="noopener noreferrer">
                Skyline on GitHub <span aria-hidden="true">{arrowForLink("https://github.com/MichaelS1011/Ephemora-Skyline")}</span>
              </a>
            </p>
          </div>
        </div>
      </RecordSection>

      <RecordSection id="before-you-write" index="03" title="Before you write">
        <p className={styles.note}>
          Keep the message general. Do not include source code, keys, customer data or confidential workload details — the inquiry form says the same, and the draft travels through your own email provider.
        </p>
        <div className={styles.textLinks}>
          <Link prefetch={false} href="/products">
            <span>Product index</span>
            <span aria-hidden="true">{arrowForLink("/products")}</span>
          </Link>
          <Link prefetch={false} href="/documentation">
            <span>Documentation</span>
            <span aria-hidden="true">{arrowForLink("/documentation")}</span>
          </Link>
        </div>
      </RecordSection>
    </RecordPage>
  );
}
