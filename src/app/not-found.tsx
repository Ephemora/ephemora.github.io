import Link from "next/link";
import type { Metadata } from "next";
import { siteDisplay } from "@/lib/site";
import { arrowForLink } from "@/lib/arrows";
import styles from "./not-found.module.css";

export const metadata: Metadata = {
  title: "Page not found · EPHEMØRA",
  description: "This address is not a published EPHEMØRA page or product.",
  robots: { index: false, follow: false },
  // Do not inherit the homepage canonical or social preview on an error page.
  alternates: null,
  openGraph: null,
  twitter: null,
};

export default function NotFound() {
  return (
    <div className={styles.page}>
      <div className={styles.shell}>
        <header className={styles.header}>
          <Link prefetch={false} href="/" className={styles.brand} aria-label="EPHEMØRA home">
            EPHEM<span aria-hidden="true">Ø</span>RA
          </Link>
        </header>

        <main id="missing-main" className={styles.main} tabIndex={-1}>
          <section className={styles.content} aria-labelledby="missing-title">
            <p className={styles.kicker}>RECORD MISSING · 404</p>
            <h1 id="missing-title">This plate is missing.</h1>
            <p className={styles.copy}>
              This address is not a published EPHEMØRA page. Check the address,
              or return to the map to find a product.
            </p>
            <nav className={styles.actions} aria-label="Missing page navigation">
              <Link prefetch={false} className={styles.primaryLink} href="/#products">
                Return to the map <span aria-hidden="true">{arrowForLink("/#products")}</span>
              </Link>
              <Link prefetch={false} className={styles.secondaryLink} href="/playground">
                Open the playground <span aria-hidden="true">{arrowForLink("/playground")}</span>
              </Link>
            </nav>
          </section>

          <div className={styles.sketch} aria-hidden="true">
            <svg viewBox="0 0 440 300" fill="none" focusable="false">
              <path
                d="M28 30.5 412 27.5 415 267.5 25 270.5Z"
                stroke="currentColor"
                strokeWidth="1.25"
                strokeLinejoin="round"
              />
              <path
                d="M34 36.5 405 34.5 407 260.5 33 263.5Z"
                stroke="currentColor"
                strokeOpacity="0.35"
                strokeWidth="1"
                strokeLinejoin="round"
              />
              <path
                d="M28 30.5 34 36.5M412 27.5 405 34.5M415 267.5 407 260.5M25 270.5 33 263.5"
                stroke="currentColor"
                strokeOpacity="0.55"
                strokeWidth="1"
              />
            </svg>
            <p className={styles.sketchLabel}>MISSING PLATE</p>
          </div>
        </main>

        <footer className={styles.footer}>
          <p>{siteDisplay()}</p>
          <p>Company in formation</p>
        </footer>
      </div>
    </div>
  );
}
