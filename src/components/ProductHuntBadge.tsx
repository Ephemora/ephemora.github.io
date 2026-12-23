import styles from "./ProductHuntBadge.module.css";

/* Product-Hunt-Badge für TRACE — Einbettung wortgleich vom PH-Dashboard
   (Embed-Code), geteilt von der TRACE-Eigenroute und der TRACE-Box auf der
   Startseite. Das Bild kommt von api.producthunt.com und ist in der CSP
   (img-src) freigegeben; es ist ein reines <img>, kein Skript. */
const BADGE_LINK =
  "https://www.producthunt.com/products/trace-39?embed=true&utm_source=badge-featured&utm_medium=badge&utm_campaign=badge-trace-445d9d14-e031-4907-965a-d13684d0c6ba";
/* theme=dark: die Seite ist dark-only; der Charcoal-Chip liegt auf dem
   Papier, der helle wäre ein weißer Aufkleber. */
const BADGE_IMAGE =
  "https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=1374924&theme=dark&t=1797937486186";

export default function ProductHuntBadge({ small = false, className }: { small?: boolean; className?: string }) {
  const classes = [styles.badge, small && styles.small, className].filter(Boolean).join(" ");
  return (
    <a href={BADGE_LINK} target="_blank" rel="noopener noreferrer" className={classes}>
      {/* Festes Drittanbieter-Badge-SVG; im statischen Export bringt next/image nur einen Optimizer-Schritt, den wir nicht wollen. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={BADGE_IMAGE}
        alt="Trace - Vulnerability intelligence with verified remediation | Product Hunt"
        width={250}
        height={54}
        loading="lazy"
      />
    </a>
  );
}