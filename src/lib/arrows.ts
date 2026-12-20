import { SITE_BASE } from "./site";

export type LinkArrow = "↓" | "→" | "↗";

/** External services include mailto/tel and absolute off-site URLs. The
   canonical site's own absolute URLs remain internal navigation. */
export function isExternalLink(href: string): boolean {
  if (/^(mailto|tel):/i.test(href)) return true;
  try {
    return new URL(href, SITE_BASE).origin !== new URL(SITE_BASE).origin;
  } catch {
    return false;
  }
}

/** The single arrow vocabulary for link chrome. Bare hash links are
   same-page scroll anchors; other internal routes use a right arrow. */
export function arrowForLink(href: string, external = false): LinkArrow {
  if (external || isExternalLink(href)) return "↗";
  return href.startsWith("#") ? "↓" : "→";
}
