import type { ReactNode } from "react";
import Link from "next/link";
import styles from "@/components/record-page.module.css";

type RecordPageProps = {
  active:
    | "technology"
    | "products"
    | "research"
    | "documentation"
    | "contact"
    | "licenses"
    | "privacy";
  label: string;
  title: string;
  lead: string;
  reviewed: string;
  children: ReactNode;
};

export function RecordPage({ active, label, title, lead, reviewed, children }: RecordPageProps) {
  return (
    <div className={styles.page}>
      <a className={styles.skipLink} href="#record-main">Skip to content</a>
      <header className={styles.header}>
        <Link prefetch={false} href="/" className={styles.brand} aria-label="EPHEMØRA home">
          EPHEM<span>Ø</span>RA
        </Link>
        <nav className={styles.headerNav} aria-label="Record navigation">
          <Link prefetch={false} href="/">Home</Link>
          <Link prefetch={false} href="/technology" aria-current={active === "technology" ? "page" : undefined}>Technology</Link>
          <Link prefetch={false} href="/products" aria-current={active === "products" ? "page" : undefined}>Products</Link>
          <Link prefetch={false} href="/research" aria-current={active === "research" ? "page" : undefined}>Research</Link>
          <Link prefetch={false} href="/documentation" aria-current={active === "documentation" ? "page" : undefined}>Documentation</Link>
          <Link prefetch={false} href="/contact" aria-current={active === "contact" ? "page" : undefined}>Contact</Link>
          <Link prefetch={false} href="/licenses" aria-current={active === "licenses" ? "page" : undefined}>Licenses</Link>
          <Link prefetch={false} href="/privacy" aria-current={active === "privacy" ? "page" : undefined}>Privacy</Link>
        </nav>
      </header>

      <main id="record-main" className={styles.main} tabIndex={-1}>
        <div className={styles.masthead}>
          <div>
            <p className={styles.kicker}><span aria-hidden="true" />Public record / {label}</p>
            <h1>{title}</h1>
          </div>
          <div className={styles.mastheadMeta}>
            <p className={styles.lead}>{lead}</p>
            <p className={styles.reviewed}>Reviewed {reviewed}</p>
          </div>
        </div>
        {children}
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerBrand}>
          <span className={styles.footerWordmark}>EPHEMØRA</span>
          <p>Company in formation</p>
        </div>
        <nav aria-label="Site and contact">
          <Link prefetch={false} href="/technology">Technology</Link>
          <Link prefetch={false} href="/products">Products</Link>
          <Link prefetch={false} href="/research">Research</Link>
          <Link prefetch={false} href="/documentation">Documentation</Link>
          <Link prefetch={false} href="/contact">Contact</Link>
          <Link prefetch={false} href="/licenses">License record</Link>
          <Link prefetch={false} href="/privacy">Privacy</Link>
          <a href="mailto:ephem0ra@proton.me">ephem0ra@proton.me</a>
        </nav>
      </footer>
    </div>
  );
}

type RecordSectionProps = {
  id: string;
  index: string;
  title: string;
  children: ReactNode;
};

export function RecordSection({ id, index, title, children }: RecordSectionProps) {
  return (
    <section id={id} className={styles.section} aria-labelledby={`${id}-title`}>
      <div className={styles.sectionHeading}>
        <span aria-hidden="true">{index}</span>
        <h2 id={`${id}-title`}>{title}</h2>
      </div>
      <div className={styles.sectionBody}>{children}</div>
    </section>
  );
}
