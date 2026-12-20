import type { Metadata } from "next";
import Link from "next/link";
import { products } from "@/lib/products";
import { productUrl, siteUrl } from "@/lib/site";
import Diorama from "@/components/diorama/Diorama";
import { breadcrumbJsonLd, serializeJsonLd } from "@/lib/jsonld";
import styles from "./playground.module.css";

const TITLE = "EPHEMØRA Playground · The Evolution of Artificial Intelligence.";
const DESCRIPTION =
  "A cinematic, fully interactive 3D diorama: an artificial intelligence grows on one floating platform — from empty site and infrastructure to a glowing data center, a forming neural network, data ingestion, training, evaluation and deployment. A 60-second time-lapse you scrub and play yourself, with a full 360-degree camera. Purely procedural, built entirely in code.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  // trailingSlash: true — the canonical URL must carry the final slash.
  alternates: { canonical: siteUrl("playground/") },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    siteName: "EPHEMØRA",
    type: "website",
    locale: "en_US",
    url: siteUrl("playground/"),
    images: [
      {
        url: siteUrl("og/opengraph-image"),
        width: 1200,
        height: 630,
        alt: "EPHEMØRA Playground · The Evolution of Artificial Intelligence, an interactive 3D diorama.",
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
        alt: "EPHEMØRA Playground · The Evolution of Artificial Intelligence, an interactive 3D diorama.",
      },
    ],
  },
};

export default function PlaygroundPage() {
  return (
    <div className={styles.frame}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(
            breadcrumbJsonLd([
              { name: "EPHEMØRA", url: siteUrl() },
              { name: "Playground", url: siteUrl("playground/") },
            ]),
          ),
        }}
      />
      <div className={styles.bar}>
        <Link prefetch={false} href="/" className={styles.brand} aria-label="EPHEMØRA home">
          EPHEM<span>Ø</span>RA
        </Link>
        <span className={styles.label}>Playground</span>
        <span className={styles.grow} />
        <Link prefetch={false} href="/" className={styles.exit}>
          <span aria-hidden="true">←</span> Website
        </Link>
      </div>

      {/* <main>-Landmark: der Fokus-Fallback der Übergänge (focusWithFallback)
          sucht main — ohne sie fällt der Fokus auf BODY. */}
      <main className={styles.stage}>
        <Diorama />
        {/* Crawlers and screen readers get the route's subject in text; the
            diorama itself is a canvas and carries no readable content. */}
        <div className={styles.readable}>
          <h2>About this playground</h2>
          <p>
            The Evolution of Artificial Intelligence is a cinematic, fully interactive 3D diorama.
            On one floating cutaway platform, an AI campus comes into existence over a simulated
            180 days — infrastructure and cooling first, then the data center, hundreds of GPU
            racks installed rack by rack, a neural network forming in the air above, data pouring
            in, training waves, evaluation screens, and finally deployment to the terminals on the
            platform edge. The 60-second time-lapse never runs on its own: you scrub the timeline
            or press play. A full 360-degree camera lets you orbit, zoom and pan freely, with
            preset views for the data center, the neural network and the complete overview. The
            world is built entirely procedurally in code: no external models, textures or footage.
            It is a supplement to the website, not a product page.
          </p>
          <p>The canonical product records, with their exact status and evidence limits.</p>
          <ul>
            {products.map((product) => (
              <li key={product.id}>
                <Link prefetch={false} href={productUrl(product.id)}>{product.name}</Link> · {product.status}
              </li>
            ))}
          </ul>
        </div>
      </main>
    </div>
  );
}
