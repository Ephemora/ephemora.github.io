/* JSON-LD is a projection of approved product truth, never a second source of
   claims. Status and proof boundaries remain explicit for concepts; receipt
   envelopes and signing internals never enter these blocks. */
import { productTruth, type ProductTruth } from "@/lib/products";
import { productUrl, siteUrl } from "@/lib/site";

const SPDX_URL = {
  "BUSL-1.1": "https://spdx.org/licenses/BUSL-1.1.html",
  "Apache-2.0": "https://spdx.org/licenses/Apache-2.0.html",
} as const;

function contactEmail(): string | undefined {
  for (const product of productTruth) {
    for (const href of [product.primarySource.href, product.cta.href]) {
      if (href.startsWith("mailto:")) return new URL(href).pathname;
    }
  }
  return undefined;
}

export function organizationJsonLd() {
  const email = contactEmail();
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "EPHEMØRA",
    /** Spelling variants the brand is actually searched and hosted under
        (footer wordmark "Ephemora", GitHub org "Ephem0ra" with a zero). */
    alternateName: ["ephemora", "Ephem0ra"],
    url: siteUrl(),
    description:
      "Company in formation building tools that help teams understand, shape and run software and computing work.",
    /** GitHub identities the site itself links to or is hosted under. */
    sameAs: ["https://github.com/ephemora", "https://github.com/MichaelS1011"],
    ...(email ? { email } : {}),
  };
}

/** Home-page WebSite node; a projection of the canonical site identity. */
export function websiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "EPHEMØRA",
    alternateName: ["ephemora", "Ephem0ra"],
    url: siteUrl(),
    inLanguage: "en",
    publisher: { "@type": "Organization", name: "EPHEMØRA", url: siteUrl() },
  };
}

/** Breadcrumb trail; names and URLs are the page's own navigation labels. */
export function breadcrumbJsonLd(items: Array<{ name: string; url: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

/** Serialize approved JSON-LD for an HTML script without allowing tag breakout. */
export function serializeJsonLd(block: object): string {
  const serialized = JSON.stringify(block);
  if (/dsse/i.test(serialized)) {
    throw new Error("forbidden receipt-signing token found in JSON-LD source data");
  }
  return serialized.replace(/</g, "\\u003c");
}

export function productFaqJsonLd(product: ProductTruth, faqs: Array<{ q: string; a: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    url: productUrl(product.id),
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.a,
      },
    })),
  };
}

export function productJsonLd(product: ProductTruth) {
  const source = product.primarySource.href;
  const isSoftware = product.schemaType === "SoftwareApplication";
  const isGithub = source.startsWith("https://github.com/");
  const organization = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "EPHEMØRA",
    url: siteUrl(),
  };

  return {
    "@context": "https://schema.org",
    "@type": product.schemaType,
    name: product.name,
    description: product.answer,
    url: productUrl(product.id),
    creativeWorkStatus: product.status,
    audience: {
      "@type": "Audience",
      audienceType: product.audience,
    },
    ...(isSoftware
      ? {
          applicationCategory: product.applicationCategory,
          provider: organization,
        }
      : { publisher: organization }),
    ...(product.licenseId
      ? { license: SPDX_URL[product.licenseId] }
      : product.licenseUrl
        ? { license: product.licenseUrl }
        : {}),
    ...(product.softwareVersion ? { softwareVersion: product.softwareVersion } : {}),
    ...(product.softwareRequirements ? { softwareRequirements: product.softwareRequirements } : {}),
    ...(product.featureList ? { featureList: product.featureList } : {}),
    ...(product.downloadUrl ? { downloadUrl: product.downloadUrl } : {}),
    ...(isGithub
      ? {
          ...(isSoftware ? { codeRepository: source } : {}),
          sameAs: [source],
        }
      : {}),
  };
}
