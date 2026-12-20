import {
  TRACE_LICENSE_SUMMARY,
  TRACE_LICENSE_URL,
  TRACE_NAME,
  TRACE_PRIVACY_SUMMARY,
  TRACE_PRODUCT_STATUS,
  TRACE_PRODUCT_VERSION,
  TRACE_RELEASE_TAG,
  TRACE_RELEASE_URL,
  TRACE_REPOSITORY_URL,
} from "./trace";

/* Ephemora's approved product truth.

   Homepage aliases (plain/forWhom), detail pages, evidence records, and JSON-LD
   must derive from this one record per product. Status, license, source, and
   proof boundary are explicit so a prototype or schematic cannot accidentally
   be presented as released, benchmarked, or open source. */

/* "trace" hat eine eigene statische Route (/world/trace) und ist bewusst
   NICHT Teil von publicProductIds: Karten-Welt und nextProductId-Zyklus
   bleiben unverändert. Auf der Startseite steht TRACE im Available-today-
   Register (Hero) und im Produkt-Raster zwischen Skyline und Cell. */
export type ProductId = "skyline" | "cell" | "ephe" | "proofgate" | "quburn" | "enterprise" | "compute" | "trace";
export type ProductForm = "vault" | "flag" | "cards" | "ticket";
export type ProductSchemaType = "SoftwareApplication" | "TechArticle" | "CreativeWork";
export type ApprovedLicenseId = "BUSL-1.1" | "Apache-2.0";

export interface ProductTruth {
  id: ProductId;
  name: string;
  form: ProductForm;
  schemaType: ProductSchemaType;
  answer: string; // concise, answer-first description
  /** Search-title phrase, always a strict compression of `answer` — never a
      second source of claims. Empty/omitted falls back to `name`. */
  seoTitle?: string;
  audience: string;
  status: string; // exact approved release/evidence status
  softwareVersion?: string; // current product/source version, separate from download releases
  license: string; // reader-facing licensing statement
  licenseId?: ApprovedLicenseId;
  licenseUrl?: string; // canonical license text when no SPDX URL is available
  /** Explicit source-access class. Categories are authored here, not derived
      from the license: no public product ships under an OSI license today. */
  access: "open-source" | "source-available" | "private-commercial";
  primarySource: { label: string; href: string };
  downloadUrl?: string;
  cta: { label: string; href: string };
  proofBoundary: string;
  applicationCategory?: string;
  softwareRequirements?: string;
  featureList?: string[];
  tagline: string;
  bullets: string[];
  problem: string;
  snippet: string; // empty when there is no public install/check command
  scrollCue: string;
}

export const productTruth: ProductTruth[] = [
  {
    id: "skyline",
    name: "Skyline",
    form: "cards",
    schemaType: "SoftwareApplication",
    answer:
      "Skyline turns a software project into a 3D city you can explore, then gives learners a place to build and test small apps.",
    audience: "For software teams, educators, and people learning how projects are put together.",
    status: "Released · open source, Apache-2.0",
    license: "Apache-2.0 open-source software.",
    licenseId: "Apache-2.0",
    access: "open-source",
    primarySource: {
      label: "Skyline on GitHub",
      href: "https://github.com/MichaelS1011/Ephemora-Skyline",
    },
    downloadUrl: "https://github.com/MichaelS1011/Ephemora-Skyline/releases",
    cta: {
      label: "View the Skyline project",
      href: "https://github.com/MichaelS1011/Ephemora-Skyline",
    },
    proofBoundary:
      "The city visualizes project structure and marked findings. A marked finding is a lead to review, not proof that code can be exploited.",
    applicationCategory: "DeveloperApplication",
    featureList: [
      "Explore a software project as a walkable 3D city",
      "Follow findings to file, line, rule and suggested fix",
      "Build and test apps in Forge from 163 catalog blocks",
      "Export Forge projects as runnable Vite projects with library provenance",
      "Learning exercises for schools and universities",
    ],
    seoTitle: "Skyline — software projects as explorable 3D cities",
    tagline: "Explore software as a city. Learn by building in Forge.",
    bullets: [
      "See how a project is laid out",
      "Review marked findings in context",
      "Build and test small apps with Forge",
    ],
    problem: "Large software projects can be hard to understand at a glance. Skyline gives their structure a place you can explore.",
    snippet: "",
    scrollCue: "Explore Skyline ↓",
  },
  {
    id: "cell",
    name: "Cell",
    form: "vault",
    schemaType: "SoftwareApplication",
    answer:
      "Cell lets teams run WASM code with clear limits on what it can access and how much it can use.",
    audience: "For teams that need to run third-party or generated WASM code with defined limits.",
    status: "Available on PyPI · version 1.1.0",
    license:
      "BUSL-1.1. The PyPI source distribution contains the source and license for review; this is not an open-source license.",
    licenseId: "BUSL-1.1",
    access: "source-available",
    primarySource: { label: "PyPI package", href: "https://pypi.org/project/ephemora-cell/" },
    downloadUrl: "https://pypi.org/project/ephemora-cell/",
    cta: { label: "View Cell on PyPI", href: "https://pypi.org/project/ephemora-cell/" },
    proofBoundary:
      "The bundled receipt signature verifies under the supplied key. It does not prove containment, performance, workload identity, independent review, freshness or replay prevention.",
    applicationCategory: "DeveloperApplication",
    softwareRequirements: "Python 3.10 or later",
    featureList: [
      "WASM execution with configurable resource and capability limits",
      "Optional Ed25519-signed execution reports",
      "Built-in MCP connector",
    ],
    seoTitle: "Cell — run WASM code with clear limits",
    tagline: "Run WASM code with clear limits.",
    bullets: [
      "Choose what each run can access",
      "Set limits on the resources a run can use",
      "Keep an optional report of the run",
    ],
    problem: "Running third-party code should not mean giving it unrestricted access to your machine.",
    snippet: `python -m pip install ephemora-cell
ephemora-cell --help`,
    scrollCue: "Inspect the execution boundary ↓",
  },
  {
    id: "ephe",
    name: "EPHE",
    form: "flag",
    schemaType: "CreativeWork",
    answer:
      "EPHE is an assistant design in development. It would check proposed actions against customer-defined boundaries, record permitted actions and then let them proceed. There is no public repository, installer or run evidence yet.",
    audience: "For teams working with engineering partner Bemlerlabs to define where an assistant may act.",
    status: "In development · no public run evidence yet",
    license:
      "BUSL-1.1. Partners can read and review the source; this is not open source.",
    licenseId: "BUSL-1.1",
    access: "source-available",
    primarySource: {
      label: "Request partner source access",
      href: "mailto:ephem0ra@proton.me?subject=EPHE%20source%20access",
    },
    cta: {
      label: "Ask about partner source access",
      href: "mailto:ephem0ra@proton.me?subject=EPHE%20source%20access",
    },
    proofBoundary:
      "Design intent only: no public capability, containment or run-performance claim is made.",
    featureList: ["Proposed checks against customer-defined action rules", "Proposed records of permitted actions"],
    tagline: "An assistant design with explicit action boundaries. In development.",
    bullets: [
      "Would check proposed actions against customer-defined rules",
      "Would record permitted actions",
      "Engineering partner: Bemlerlabs",
    ],
    problem: "An assistant with access to files, tools and side effects can exceed the access you intended.",
    snippet: "",
    scrollCue: "Read the design and its limits ↓",
  },
  {
    id: "proofgate",
    name: "ProofGate",
    form: "cards",
    schemaType: "SoftwareApplication",
    answer:
      "ProofGate is a BUSL-1.1 NEAR Testnet prototype. In its flow, an external verifier checks an agent's submitted evidence before instructing escrow to release payment.",
    audience: "For teams studying how to release NEAR Testnet escrow after an external verifier checks an agent's evidence.",
    status: "Testnet prototype · no Mainnet transaction or real funds",
    license:
      "BUSL-1.1. The source is available to read and review; this is not an open-source license.",
    licenseId: "BUSL-1.1",
    access: "source-available",
    primarySource: {
      label: "Public source on GitHub",
      href: "https://github.com/MichaelS1011/Ephemora-ProofGate/tree/35e3cf9eb3b4bcd1f5a2a569eadfa3cfc0d3f440",
    },
    cta: {
      label: "Inspect the Testnet prototype",
      href: "https://github.com/MichaelS1011/Ephemora-ProofGate/tree/35e3cf9eb3b4bcd1f5a2a569eadfa3cfc0d3f440",
    },
    proofBoundary:
      "The public README and license are tied to a specific revision and document the Testnet flow. The 0.10 Testnet NEAR settlement is documented in that pinned README snapshot, which lists the Testnet explorer transactions for the job. This site does not rerun the chain. That record is not an audit and does not establish Mainnet or real-funds readiness.",
    applicationCategory: "DeveloperApplication",
    featureList: [
      "External evidence verification before payment",
      "NEAR Testnet escrow released on verifier instruction",
    ],
    tagline: "Testnet escrow waits for an external evidence check.",
    bullets: [
      "An external verifier checks evidence before payment",
      "The guest holds no payment, verifier or evidence key",
      "NEAR escrow releases once on verifier instruction",
    ],
    problem: "Paying an agent before checking the evidence leaves you trusting the claim that the work is done.",
    snippet: "python3 apps/api/tests/test_verifier_negative.py  # offline negative tests",
    scrollCue: "See what happens when verification fails ↓",
  },
  {
    id: "enterprise",
    name: "Ephemora Enterprise",
    form: "vault",
    schemaType: "CreativeWork",
    answer:
      "Ephemora Enterprise is a private commercial offering for teams that need to define how sensitive work is run and what record it leaves.",
    audience: "For organizations that want to scope a controlled execution project with EPHEMØRA.",
    status: "Private product · evaluation by arrangement",
    license: "Proprietary. Commercial license on request; no public package or public license is provided.",
    access: "private-commercial",
    primarySource: { label: "Founder contact", href: "mailto:ephem0ra@proton.me" },
    cta: { label: "Request a Confidential Introduction", href: "mailto:ephem0ra@proton.me" },
    proofBoundary:
      "Private measurements and run records are not published as public evidence. No public benchmark, audit or security guarantee is claimed.",
    featureList: [
      "Policy-to-proof pipeline for untrusted work",
      "Guarded execution with explicit limits",
      "Signed, checkable evidence records",
    ],
    seoTitle: "Ephemora Enterprise — governance for sensitive work",
    tagline: "Set the terms for sensitive work, together.",
    bullets: [
      "Start with a real workload and its needs",
      "Agree permissions and integration together",
      "Plan which records your team needs to review",
    ],
    problem: "Teams evaluating untrusted execution and assistant actions also need to decide what evidence to keep and review.",
    snippet: "",
    scrollCue: "Read the commercial boundary ↓",
  },
  {
    id: "quburn",
    name: "QuBurn",
    form: "ticket",
    schemaType: "CreativeWork",
    answer:
      "QuBurn gives a quantum-computing job a single-use approval ticket and keeps a signed record of the accepted run and the attempts it rejects.",
    audience: "For quantum-computing teams exploring how to approve and track delegated jobs.",
    status: "Private prototype · pilot conversations on request",
    license:
      "Private prototype. Distribution terms are being confirmed; access is by arrangement.",
    access: "private-commercial",
    primarySource: {
      label: "Ask about the QuBurn prototype",
      href: "mailto:ephem0ra@proton.me?subject=QuBurn%20local%20prototype",
    },
    cta: {
      label: "Discuss a QuBurn pilot",
      href: "mailto:ephem0ra@proton.me?subject=QuBurn%20local%20prototype",
    },
    proofBoundary:
      "The implementation remains local and unpublished, with no public repository, release or download. No public benchmark or audit is claimed. Replay protection stops a second accepted attempt for the same signed ticket only within one SQLite database; it is not a global exactly-once guarantee. A receipt shows that the backend signed the result and its integrity fields; it does not prove hardware execution. A shortened receipt chain would not be detected. Pilot partners receive the evidence bundle, an offline verifier and the protocol documents.",
    featureList: [
      "ML-DSA-65-signed tickets bound to a circuit and its recipient",
      "Atomic SQLite reservation blocks replay within one database",
      "Signed, hash-chained records for accepted and rejected attempts",
      "Local Qiskit Aer simulator plus an IBM Quantum adapter",
      "Command-line and HTTP access",
    ],
    seoTitle: "QuBurn — approval tickets for quantum jobs",
    tagline: "Give quantum jobs a clear approval and run record.",
    bullets: [
      "Approve a job before it is sent to run",
      "Keep the accepted run tied to its result",
      "Explore pilot use cases with the team",
    ],
    problem:
      "When a quantum job is delegated, teams need a clear way to approve the work and keep track of what ran.",
    snippet: "",
    scrollCue: "See how QuBurn fits ↓",
  },
  {
    id: "compute",
    name: "Compute",
    form: "flag",
    schemaType: "CreativeWork",
    answer:
      "Compute is being developed to help teams request computing resources for a job without planning every machine themselves.",
    audience: "For AI, data, and platform teams with real workloads to bring into early product design.",
    status: "In development · seeking design partners",
    license: "In development. Access and distribution terms have not been set.",
    access: "private-commercial",
    primarySource: {
      label: "Contact EPHEMØRA about Compute",
      href: "mailto:ephem0ra@proton.me?subject=Compute%20design%20partnership",
    },
    cta: {
      label: "Become a Compute design partner",
      href: "mailto:ephem0ra@proton.me?subject=Compute%20design%20partnership",
    },
    proofBoundary:
      "Compute is in development. It is not available for productive remote workloads yet.",
    featureList: [
      "Describe a workload and its needs",
      "Help shape how resources are selected and released",
      "Work directly with the team as a design partner",
    ],
    seoTitle: "Compute — request computing resources per job",
    tagline: "Describe the work. Help shape how it gets done.",
    bullets: [
      "Bring a real workload into the design process",
      "Help define what teams need from compute",
      "Join early while the product is in development",
    ],
    problem: "Choosing, preparing, and releasing computing resources takes time. Compute is being built around the job a team needs to run.",
    snippet: "",
    scrollCue: "Shape Compute with us ↓",
  },
  {
    /* TRACE wird ausschließlich über die eigene Route /world/trace gerendert;
       form ist für TRACE ein totes Erbfeld (letzter Consumer wäre die
       [id]-OG-Grafik, die TRACE nie sieht). "vault" (lokaler Speicher) ist
       die nächstliegende vorhandene Form — kein Wert wird davon abgeleitet. */
    id: "trace",
    name: TRACE_NAME,
    form: "vault",
    schemaType: "SoftwareApplication",
    answer:
      "A local-first vulnerability intelligence desktop app for macOS, Windows and Linux. Project data is stored locally; network access is limited to enabled sources and endpoints.",
    audience: "For developers and teams that need to know which CVEs affect the software they ship.",
    status: TRACE_PRODUCT_STATUS,
    softwareVersion: TRACE_PRODUCT_VERSION,
    license: TRACE_LICENSE_SUMMARY,
    licenseUrl: TRACE_LICENSE_URL,
    /* "source-available" ist die ehrlichste vorhandene Klasse: öffentliche
       Releases und Quelle auf GitHub, aber die Lizenz ist nicht als
       OSI-Open-Source verifiziert — "open-source" würde zu viel behaupten. */
    access: "source-available",
    primarySource: { label: `${TRACE_NAME} on GitHub`, href: TRACE_REPOSITORY_URL },
    /* The beta source tag has no app assets; this URL is the v0.1.0 app channel. */
    downloadUrl: TRACE_RELEASE_URL,
    cta: { label: `Download ${TRACE_RELEASE_TAG} app assets`, href: TRACE_RELEASE_URL },
    proofBoundary:
      "Verified means a fresh rescan confirms the fix, with evidence recorded before and after. It is not an independent security audit. Priority combines CVSS, EPSS, KEV and your asset context; it ranks findings for review and does not establish exploitability.",
    applicationCategory: "DeveloperApplication",
    featureList: [
      "Every source. One feed.",
      "Know what of yours is affected.",
      "Fix first what matters first.",
      "A fix isn't fixed until it's verified.",
      "See the blast radius.",
      "Evidence you can hand over.",
      "Scriptable to the core.",
    ],
    tagline: "Local-first vulnerability intelligence with optional network endpoints.",
    bullets: [
      "Watches NVD, CISA KEV, EPSS, OSV and GitHub Advisories in one feed",
      "Correlates findings with the components you actually ship",
      TRACE_PRIVACY_SUMMARY,
    ],
    problem: "A feed of vulnerabilities only matters when you know what of yours is affected — and a fix is only fixed once a rescan confirms it.",
    snippet: "",
    scrollCue: "Follow the feed ↓",
  },
];

export interface Product extends ProductTruth {
  /** Existing homepage/route aliases; always derived from approved fields above. */
  plain: string;
  forWhom: string;
  href: string;
}

export const publicProductIds: ProductId[] = ["skyline", "cell", "quburn", "enterprise", "compute"];

/* Source-access classes are explicit, authored per product in `access` above —
   they are no longer derived from the license, because no public product ships
   under an OSI license and a license-derived lane would be empty. EPHE is
   deliberately absent from publicProductIds and never appears in these groups. */
export type ProductCategory = "open-source" | "source-available" | "private-commercial";

export const productCategoryOrder: ProductCategory[] = [
  "open-source",
  "source-available",
  "private-commercial",
];

export const productCategoryLabels: Record<ProductCategory, string> = {
  "open-source": "Open source",
  "source-available": "Source-available (BUSL-1.1)",
  "private-commercial": "Private · engagement on request",
};

export function productCategory(product: Pick<ProductTruth, "access">): ProductCategory {
  return product.access;
}

export const products: Product[] = publicProductIds.map((id) => {
  const product = productTruth.find((item) => item.id === id)!;
  return {
    ...product,
    plain: product.answer,
    forWhom: product.audience,
    href: product.primarySource.href,
  };
});
export const productIds: ProductId[] = [...publicProductIds];

export const productById = Object.fromEntries(
  productTruth.map((product) => [product.id, product]),
) as Record<ProductId, ProductTruth>;

export const coverCopy = {
  kicker: "EPHEMØRA · IN FORMATION",
  title: "Verify, not claim.",
  value:
    "EPHEMØRA builds infrastructure for trusted software execution. Defined boundaries for every run. Checkable records for every outcome.",
  sub: "Five products at different stages, from an open-source learning environment to products in development.",
  enter: "Enter the paper world",
};
