import { productById, products } from "@/lib/products";
import { productUrl, siteUrl } from "@/lib/site";

export const dynamic = "force-static";

export function GET() {
  /* TRACE hat eine eigene Route und ist bewusst nicht im products-Fünfer —
     hier explizit aus productTruth ergänzt, im selben Format. */
  const productIndex = [...products, productById.trace]
    .map((product) => `## ${product.name}
- Canonical: [${productUrl(product.id)}](${productUrl(product.id)})
- What it does: ${product.answer}
- Status: ${product.status}
- License: ${product.license}${product.licenseUrl ? ` · [License text](${product.licenseUrl})` : ""}
- Audience: ${product.audience}
- Product link: [${product.primarySource.label}](${product.primarySource.href})`)
    .join("\n\n");

  /* llms.txt v2 (llmstxt.org): H1 → Blockquote-Zusammenfassung → H2-Abschnitte
     mit Markdown-Hyperlinks. Google ignoriert die Datei; sie ist für andere
     Agenten und Lighthouse relevant (WISSEN.md Q5/Q8, Befund P2-5). */
  const body = `# EPHEMØRA

> EPHEMØRA is a company in formation. It builds trust infrastructure for software that acts, with defined boundaries around how software runs and checkable records for what it does.

## Site purpose

The work follows three jobs. Understand the code, control the execution, verify the outcome.

- [Home](${siteUrl()})
- [Technology](${siteUrl("technology/")})
- [Products](${siteUrl("products/")})
- [Research](${siteUrl("research/")})
- [Documentation](${siteUrl("documentation/")})
- [Contact](${siteUrl("contact/")})
- [180 Days](${siteUrl("playground/")})
- [License record](${siteUrl("licenses/")})
- [Privacy](${siteUrl("privacy/")})
- [Machine-readable index](${siteUrl("llms.txt")})

## Shared focus

Each product works toward one of three jobs. Skyline and the learning side serve understanding the code. Cell, Ephemora Enterprise and Compute serve controlling execution. QuBurn serves recording outcomes, from approval records for quantum jobs to scoped controlled engagements. TRACE serves verifying the outcome: it watches live CVE feeds, correlates findings with the components you ship, and verifies each fix with a rescan.

## Products

${productIndex}

## Partnerships

The website can open a prefilled email draft for design partnerships, technology partnerships, technical evaluations, pilot projects, and strategic opportunities. The site does not send or store inquiries.
`;

  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
