import Link from "next/link";
import type { Metadata } from "next";
import { siteDisplay } from "@/lib/site";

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
    <main className="relative flex min-h-svh items-center justify-center overflow-hidden bg-paper-warm px-6 py-16 text-carbon">
      <div
        aria-hidden
        className="absolute inset-y-0 left-[8%] w-px bg-red-ink/30"
      />
      <section className="relative w-full max-w-3xl border border-rule bg-paper px-6 py-10 shadow-[0_24px_70px_-45px_rgba(10,12,15,0.55)] md:px-12 md:py-14">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-red-ink">
          EPHEMØRA / 404
        </p>
        <h1 className="mt-7 max-w-2xl [font-family:var(--font-caveat),cursive] text-[clamp(2.75rem,8vw,5.5rem)] font-semibold leading-[0.98] tracking-normal">
          There is no page at this address.
        </h1>
        <p className="mt-7 max-w-xl text-base leading-relaxed text-ink-soft">
          Check the address for a typo, or return to the homepage to browse the five products. Each product page explains what it does and where it stands.
        </p>
        <div className="mt-10 flex flex-col gap-5 border-t border-rule pt-7 sm:flex-row sm:items-center sm:justify-between">
          <Link
            href="/"
            className="tap-ok link-ink w-fit font-mono text-xs uppercase tracking-[0.16em] text-red-ink"
          >
            Return to the homepage <span aria-hidden>→</span>
          </Link>
          <p className="font-mono text-[11px] tracking-[0.07em] text-ink-soft">
            {siteDisplay()}
          </p>
        </div>
      </section>
    </main>
  );
}
