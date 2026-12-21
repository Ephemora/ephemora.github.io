import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { productById, products, type ProductId } from "@/lib/products";
import { arrowForLink } from "@/lib/arrows";
import { publicAssetPath } from "@/lib/site";
import SkylineShowcase from "@/components/home/SkylineShowcase";
import ProductScrollStory from "@/components/home/ProductScrollStory";
import ProductSketch from "@/components/home/ProductSketch";
import PortalLink from "@/components/home/PortalLink";
import RegionStrip from "@/components/home/RegionStrip";
import QuBurnTicketDemo from "@/components/home/QuBurnTicketDemo";
import SkylineWorkflow from "@/components/home/SkylineWorkflow";
import CellProof from "@/components/home/CellProof";
import EnterpriseFlow from "@/components/enterprise/EnterpriseFlow";
import ComputePlanningDialog from "@/components/ComputePlanningDialog";
import styles from "@/components/home/product-pages.module.css";
import touch from "@/components/product-page-touch.module.css";

type PublicProductId = "skyline" | "cell" | "quburn" | "enterprise" | "compute";
type Intent = "design" | "technology" | "evaluation" | "pilot" | "strategic" | "introduction" | "community";

const stories: Record<PublicProductId, {
  eyebrow: string;
  headline: string;
  intro: string;
  sectionTitle: string;
  sectionLead: string;
  sections: Array<{ title: string; copy: string }>;
  nextTitle: string;
  nextCopy: string;
  evidenceNote?: string;
  /* Optional index override for the current-stage section (enterprise reads
     "CURRENT AVAILABILITY" instead of the shared "CURRENT STAGE"). */
  statusIndex?: string;
  /* Optional overrides for the closing section when a product needs its own
     access framing (enterprise: "Private enterprise access"); every product
     falls back to the shared "Work with us" copy. */
  buildIndex?: string;
  buildTitle?: string;
  buildCopy?: string;
  buildCta?: string;
  /* Why-now margin note, set in the page's own hand (Caveat). Prose, not a
     citation card: it names this month's events in one breath and ties them
     to the product. Inline links point at the primary statements themselves
     (agency pages, official advisories); every href is checked live. */
  whyNow?: ReactNode;
  intent: Intent;
  primary: { label: string; href: string; external?: boolean };
  secondary?: { label: string; href: string; external?: boolean };
}> = {
  skyline: {
    eyebrow: "Explore · Learn · Build",
    headline: "See your codebase as a city.",
    intro: "Skyline turns a project folder into a 3D city you can explore. Select a marked file to see where a rule matched and read its suggested fix. Forge is a separate workspace for building and testing small apps.",
    sectionTitle: "A clearer way into a project",
    sectionLead: "Follow one route through a project: from its folder structure to a marked line of code, then to learning or building.",
    sections: [
      { title: "Start with a project", copy: "Open a codebase and Skyline gives it a city shape. Folders become districts and files become buildings, so a large project has a place you can look around in instead of another list to read." },
      { title: "Find your way around", copy: "Move from one part of the project to another to see where files sit. The city is a map for exploration; it helps you get oriented while the actual code remains the source to inspect." },
      { title: "Review a file", copy: "When a rule marks something, open the building to see the file, line, rule and suggested fix. The match is a place to investigate. It does not establish that a vulnerability can be exploited." },
      { title: "Learn by exploring", copy: "Guided classroom exercises give learners a concrete project to inspect and discuss. Instructors can use the city as a shared visual reference while students connect an idea to the files it relates to." },
      { title: "Build in Forge", copy: "Forge is a separate workspace for assembling, testing and exporting a small React app. It serves a different task from exploring a codebase: making a small idea into a working example you can take with you." },
    ],
    nextTitle: "Released and open source.",
    nextCopy: "Skyline 0.4.13 is available under Apache 2.0. The 3D city is designed for desktop browsers.",
    intent: "community",
    primary: { label: "Explore the example", href: "#showcase" },
    secondary: { label: "View Skyline on GitHub", href: "https://github.com/MichaelS1011/Ephemora-Skyline", external: true },
  },
  cell: {
    eyebrow: "Controlled software execution",
    headline: "Run WebAssembly with clear limits.",
    intro: "Cell runs small programs packaged with WebAssembly, a format that helps software work across systems. You set what a program can access, how long it can run, and how many resources it can use. Save an optional record for review.",
    sectionTitle: "Choose the limits for each run",
    sectionLead: "A run begins with choices. Decide what the program needs, set the limits, then choose what the team should keep.",
    sections: [
      { title: "Start with a packaged program", copy: "Cell runs small programs packaged with WebAssembly, a format designed to help software run across different systems. Start with a clear program to run and decide what it needs before it starts." },
      { title: "Choose its access", copy: "Decide what the program needs to reach before it runs. Setting access up front makes the boundary part of the task, rather than a question left until someone investigates what the program touched." },
      { title: "Set run limits", copy: "Choose how long the run may last and how many resources it may use. A limit gives the task a defined boundary for that run; it does not replace an independent security evaluation." },
      { title: "Run within those choices", copy: "Cell starts the program with the access, time and resource settings you chose. That makes the run easier to discuss in terms of intended scope, without calling the setup a security certification." },
      { title: "Keep a run record", copy: "Keep an optional run record for a teammate to review later. It can help people look back at the run, but it is not an independent security assessment. Cell is available on PyPI; its independent security evaluation is still pending. For the shape of such a record, see the illustrative command, report and limits below." },
    ],
    nextTitle: "Available on PyPI.",
    nextCopy: "Cell 1.1.0 is available on PyPI. An independent security evaluation is still pending.",
    whyNow: (
      <>
        In October 2026, <a href="https://github.com/bytecodealliance/wasmtime/security/advisories/GHSA-897f-g5gm-fmxm" target="_blank" rel="noopener noreferrer">Wasmtime</a>, the WebAssembly runtime many teams treat as the safe default, patched two critical sandbox escapes, each rated 9.9 out of 10. A sandbox is where execution safety starts, not where it ends. Cell keeps that boundary and adds what a runtime cannot supply on its own. It sets limits before the run and keeps a record a reviewer can read after it.
      </>
    ),
    intent: "evaluation",
    primary: { label: "View Cell on PyPI", href: "https://pypi.org/project/ephemora-cell/", external: true },
    secondary: { label: "Request a technical evaluation", href: "/?product=cell&intent=evaluation#contact" },
  },
  quburn: {
    eyebrow: "Quantum job handoff",
    headline: "Approve a quantum job before it runs.",
    intro: "QuBurn links a quantum job to an approval ticket, the run accepted under that ticket, and the result returned. It is a private prototype for teams exploring how to handle delegated quantum jobs.",
    sectionTitle: "From approval to outcome",
    sectionLead: "An approval ticket ties one handoff to the accepted run and returned result. The drawing shows what the record connects and what it cannot prove.",
    sections: [
      { title: "Define the handoff", copy: "Choose the quantum job, set its limits, and decide when the approval should expire. That gives the person accepting it a specific request instead of a broad, reusable authorization." },
      { title: "Approve the handoff", copy: "The approval creates a ticket tied to that job. QuBurn's prototype uses the ticket to connect the authorization with the handoff that follows." },
      { title: "Accept the ticket once", copy: "Once a ticket is used, the same QuBurn database will not accept it again. The replay guard is limited to that database; this page does not claim global or cross-system protection." },
      { title: "Return the result", copy: "QuBurn keeps the returned result beside the accepted job record. People can look at the request and outcome together without losing the relationship between them." },
      { title: "What the record shows", copy: "QuBurn has already produced signed receipts from real IBM Quantum hardware runs, from November to December 2026. The record reflects what QuBurn captured itself; it does not independently confirm which quantum processor executed a job, and the product remains a private prototype." },
    ],
    nextTitle: "A private prototype.",
    nextCopy: "QuBurn is not publicly available or ready for production use. The groundwork for an external pilot and an independent security and release review are still open.",
    evidenceNote: "Its result records come from QuBurn itself. They do not independently confirm which quantum processor ran a job, and a shortened receipt chain would not be detected. QuBurn's job logging is not post-quantum encryption: the record makes approval and outcome traceable, but it does not itself protect against quantum attacks — migrating signatures and other cryptography to post-quantum schemes is a separate task. Pilot partners receive the evidence bundle and an offline verifier that states what it cannot decide.",
    whyNow: (
      <>
        In December 2026, researchers at <a href="https://openai.com/index/joint-statement-recent-advances-cryptography/" target="_blank" rel="noopener noreferrer">OpenAI and Anthropic</a> disclosed weaknesses they had found in some of the cryptography protecting the internet. The <a href="https://www.cisa.gov/news-events/news/joint-statement-recent-advances-cryptographic-and-cybersecurity-capabilities" target="_blank" rel="noopener noreferrer">NSA, the White House cyber office and CISA</a> answered with a joint call to move to post-quantum encryption; <a href="https://www.ncsc.gov.uk/news/ncsc-statement-on-recent-post-quantum-cryptography-research" target="_blank" rel="noopener noreferrer">Britain’s NCSC</a> kept its 2031 target for migrating high-priority systems; <a href="https://x.com/Cloudflare/status/2128465067951665343" target="_blank" rel="noopener noreferrer">Cloudflare</a> pulled its full post-quantum deadline from 2029 to 2027; and <a href="https://www.ibm.com/think/news/ibm-advances-quantum-safe-security-nsa-post-quantum-cryptography" target="_blank" rel="noopener noreferrer">IBM</a> laid out how businesses should upgrade their cryptographic defenses as US officials called for faster action. The migration has become a schedule rather than a research agenda. QuBurn is built for the record side of that schedule. Every quantum job is tied to an approval ticket, the returned result is kept beside it, and a reviewer can check both later.
      </>
    ),
    intent: "pilot",
    primary: { label: "Discuss a potential quantum pilot", href: "/?product=quburn&intent=pilot#contact" },
  },
  enterprise: {
    /* Eyebrow beschreibt die Funktion (Muster wie cell/quburn), nicht den
       Status — die Status-Pill darüber zeigt ihn bereits wortgleich. */
    eyebrow: "Controlled execution · commercial engagement",
    headline: "Define how sensitive work runs — and what record it leaves.",
    intro: "Ephemora Enterprise is a commercial offering for organizations with sensitive workloads: untrusted code and assistant actions that must run inside defined terms. At its core is a policy-to-proof pipeline — guarded execution with explicit limits and signed evidence records your team reviews. Delivery is through individual commercial engagements, each scoped to one workload and its environment.",
    sectionTitle: "A private enterprise engagement",
    sectionLead: "Each engagement moves through four steps, from a first conversation to a decision both sides can act on. The process can end after any of them.",
    sections: [
      { title: "Initial Discussion", copy: "The first conversation establishes the organization’s requirements, objectives and areas of interest. One workload your team already runs anchors it: what the work does, what it needs and which questions a controlled run should answer. Nothing is committed at this stage." },
      { title: "Private Assessment", copy: "Both sides assess whether the offering is appropriate for the intended environment: where the work runs today, what it depends on and which integration questions a controlled run would raise. If the fit is not there, this is the step where the process ends." },
      { title: "Defined Engagement", copy: "If the assessment is positive, the engagement is written down: commercial scope, applicable conditions and the evaluation framework. Permissions, limits and the records your team will review are agreed before any run takes place." },
      { title: "Confidential Review", copy: "After an evaluation, both sides discuss the outcome and possible next steps under confidentiality. The next step — a broader engagement, a further evaluation or none at all — is decided on what the records support." },
    ],
    nextTitle: "Private evaluation by arrangement.",
    nextCopy: "Ephemora Enterprise is currently available for individually arranged, non-production evaluations. There is no public package, no self-service access and no public benchmark release. Technical information, product access and commercial deployment sit under the confidentiality and licensing arrangements of each engagement, and review by the organization’s own evaluators is arranged within the engagement. Production use requires a separate commercial agreement and a technical review.",
    statusIndex: "CURRENT AVAILABILITY",
    whyNow: (
      <>
        Since September 2026, the <a href="https://digital-strategy.ec.europa.eu/en/policies/cyber-resilience-act" target="_blank" rel="noopener noreferrer">Cyber Resilience Act</a> requires manufacturers to report an actively exploited vulnerability within 24 hours, and its main obligations apply from December 2027. The teams that will meet that date calmly are the ones that can already show what their software did, under which code, within which limits. Enterprise is built to make that demonstration the default. It runs untrusted code under controlled limits and keeps a record a reviewer or a regulator can read.
      </>
    ),
    intent: "introduction",
    primary: { label: "Request a Confidential Introduction", href: "/?product=enterprise&intent=introduction#contact" },
    buildIndex: "PRIVATE ENTERPRISE ACCESS",
    buildTitle: "Start a confidential conversation.",
    buildCopy: "Organizations interested in evaluating Ephemora Enterprise can request a private introduction. Every inquiry is handled individually, starting with a conversation about the workload in question.",
    buildCta: "Request a Confidential Introduction",
  },
  compute: {
    eyebrow: "Describe a job · plan the run",
    headline: "Describe the work, not the machine.",
    intro: "Compute is being developed around a simple idea: describe a job and what it needs, then plan how it should run. We are looking for design partners with concrete workloads to help shape those early decisions.",
    sectionTitle: "What we want to make easier",
    sectionLead: "This product is still being shaped. The story is the design work itself: describe a job, compare constraints, then decide what a useful plan should show. Below, a sketch of the conversation we want to have with design partners.",
    sections: [
      { title: "Bring a real job", copy: "A design conversation starts with one workload your team understands. It can be a new task or an example of a job you already run, explained at a level appropriate for an early product discussion." },
      { title: "Name the constraints", copy: "List what might shape a plan: time, resources, cost, or other requirements that matter for this work. The aim is to learn which inputs are useful, not to promise a lower bill." },
      { title: "Compare the trade-offs", copy: "Together we can decide which constraints should be considered first and what a useful planning result would help a team decide. The first model is still being shaped." },
      { title: "Choose what to see", copy: "Talk through which details matter after a job is planned or run, such as what was asked for and what result came back. That helps shape future visibility without implying an existing tracking feature." },
      { title: "Shape the first useful model", copy: "Design partners bring practical examples and feedback while product fit and the first workloads are still being defined. Compute is not available for productive remote use today." },
    ],
    nextTitle: "Still in development.",
    nextCopy: "Productive remote use is not available. The first useful workloads and product fit are still being defined with design partners.",
    intent: "design",
    primary: { label: "Become a Compute design partner", href: "/?product=compute&intent=design#contact" },
  },
};

/* Closing section of every product page: exactly two ways onward — one
   conversation (the inquiry carries the product) and the next product. The
   full contact menu stays on the homepage contact section. */
const nextProductId: Record<PublicProductId, PublicProductId> = {
  skyline: "cell",
  cell: "quburn",
  quburn: "enterprise",
  enterprise: "compute",
  compute: "skyline",
};

function contactHref(product: PublicProductId, intent: Intent) {
  return `/?product=${product}&intent=${intent}#contact`;
}

/* Rückportal (Teil II, P3-14): jede Region liegt auf der Startseiten-Karte in
   einer Bahn — der Knick, an dem diese Bahn öffnet, gehört zu dieser Sektion
   (foldMap: Knick k = section.top − 0.58·innerHeight). „Back to the map"
   landet genau dort. */
const foldSection: Record<PublicProductId, string> = {
  skyline: "products",
  cell: "products",
  quburn: "why",
  enterprise: "markets",
  compute: "markets",
};

export function ProductPageExperience({ id }: { id: PublicProductId }) {
  const product = productById[id];
  const story = stories[id];
  const index = products.findIndex((item) => item.id === id) + 1;

  return (
    <div className={`${styles.page} ${styles[id]}`}>
      <a className={styles.skipLink} href="#product-main">Skip to content</a>
      <header className={styles.header}>
        <Link prefetch={false} href="/" className={styles.wordmark} aria-label="EPHEMØRA home">EPHEM<span>Ø</span>RA</Link>
        <nav className={styles.navigation} aria-label="Product navigation">
          <PortalLink href={`/#${foldSection[id]}`} world="Ephemora" className={styles.navBack} aria-label="Back to the map">
            <span aria-hidden="true" className={styles.navBackShort}>←</span>
            <span aria-hidden="true" className={styles.navBackFull}>Back to the map</span>
          </PortalLink>
          <PortalLink href="/#philosophy" world="Ephemora">What connects them</PortalLink>
          <Link prefetch={false} className={styles.navCta} href={`/?product=${id}&intent=${story.intent}#contact`}>Build with EPHEMØRA <span aria-hidden="true">{arrowForLink(contactHref(id, story.intent))}</span></Link>
        </nav>
      </header>

      <main id="product-main">
        <RegionStrip id={id} />
        <section className={styles.hero} aria-labelledby="product-title">
          <div className={styles.heroMeta}>
            <span>{String(index).padStart(2, "0")} / 05</span>
            <span>{story.eyebrow}</span>
          </div>
          <div className={styles.heroGrid}>
            <div className={styles.heroCopy}>
              <p className={styles.status}><i aria-hidden="true" />{product.status}</p>
              <p className={styles.productName}>{product.name}</p>
              {/* Fokus-Ziel nach Welt-Übergang (focusWorldTarget): der Titel
                  statt main — Screenreader kündigt den Produktnamen. */}
              <h1 id="product-title" tabIndex={-1} data-world-focus="">{story.headline}</h1>
              <p className={styles.lead}>{story.intro}</p>
              <div className={styles.heroActions}>
                <a className={styles.primaryButton} href={story.primary.href} target={story.primary.external ? "_blank" : undefined} rel={story.primary.external ? "noopener noreferrer" : undefined}>
                  {story.primary.label}<span aria-hidden="true">{arrowForLink(story.primary.href, story.primary.external)}</span>
                </a>
                {story.secondary && <a className={styles.secondaryButton} href={story.secondary.href} target={story.secondary.external ? "_blank" : undefined} rel={story.secondary.external ? "noopener noreferrer" : undefined}>{story.secondary.label}<span aria-hidden="true">{arrowForLink(story.secondary.href, story.secondary.external)}</span></a>}
              </div>
            </div>
            <figure className={styles.heroPlate}>
              <div className={styles.plateFrame}>
                <ProductSketch id={id} label={`Pencil drawing of how ${product.name} works`} />
              </div>
              <figcaption className={styles.plateCaption}>Pencil drawing, not a product screenshot</figcaption>
            </figure>
          </div>
          <a className={`${styles.scrollCue} ${touch.cue}`} href="#overview">{product.scrollCue}</a>
        </section>

        <ProductScrollStory id={id} title={story.sectionTitle} lead={story.sectionLead} beats={story.sections} />

        {id === "skyline" && <SkylineWorkflow />}

        {id === "skyline" && (
          <section id="showcase" className={styles.showcaseSection} aria-labelledby="showcase-heading">
            <div className={styles.sectionIntro}>
              <p className={styles.sectionIndex}>A project you can walk through</p>
              <h2 id="showcase-heading">See the city and Forge in context.</h2>
              <p>Switch between a sample Skyline city and Forge to see how exploring and building are different parts of the product.</p>
            </div>
            <SkylineShowcase />
            <a className={styles.textLink} href="https://github.com/MichaelS1011/Ephemora-Skyline" target="_blank" rel="noopener noreferrer">Explore the open-source project <span aria-hidden="true">↗</span></a>
          </section>
        )}

        {id === "quburn" && <QuBurnTicketDemo />}

        {id === "cell" && <CellProof />}

        {id === "enterprise" && <EnterpriseFlow />}

        {id === "compute" && <ComputePlanningDialog />}

        <section className={styles.statusSection} aria-labelledby="status-heading">
          <div className={styles.statusLabel}>
            <p className={styles.sectionIndex}>{story.statusIndex ?? "CURRENT STAGE"}</p>
            <h2 id="status-heading">{story.nextTitle}</h2>
            <p>{story.nextCopy}</p>
            {story.whyNow && <p className={styles.whyNow}>{story.whyNow}</p>}
            {story.evidenceNote && <p className={styles.evidenceNote}>{story.evidenceNote}</p>}
          </div>
        {id === "skyline" ? (
          <div className={styles.statusCard}>
            <Image src={publicAssetPath("product/skyline/city-demo.webp")} width={1280} height={720} sizes="(max-width: 760px) 100vw, 40vw" unoptimized alt="Skyline's demo city with districts, red beacons and severity counters." />
            <div className={styles.statusCardCopy}>
              <strong>{product.name}</strong>
              <p>{product.tagline}</p>
              <a className={styles.textLink} href="https://github.com/MichaelS1011/Ephemora-Skyline/releases/latest" target="_blank" rel="noopener noreferrer">View the latest release <span aria-hidden="true">↗</span></a>
            </div>
          </div>
        ) : (
          <div className={styles.statusRecord}>
            <strong>{product.name}</strong>
            <p>{product.tagline}</p>
            <dl className={styles.recordField}>
              <dt>License</dt>
              <dd>{product.license}</dd>
            </dl>
          </div>
        )}
        </section>

        <section id="build" className={styles.buildSection} aria-labelledby="build-heading">
          <div className={styles.buildIntro}>
            <p className={styles.sectionIndex}>{story.buildIndex ?? "WORK WITH US"}</p>
            <h2 id="build-heading">{story.buildTitle ?? "Build with EPHEMØRA."}</h2>
            <p>{story.buildCopy ?? `One conversation is enough. We’ll include ${product.name} in the inquiry so you don’t have to start from scratch.`}</p>
          </div>
          <div className={styles.closingRow}>
            <Link prefetch={false} className={styles.primaryButton} href={contactHref(id, story.intent)}>
              {story.buildCta ?? "Start the conversation"} <span aria-hidden="true">{arrowForLink(contactHref(id, story.intent))}</span>
            </Link>
            <PortalLink className={styles.nextProduct} href={`/world/${nextProductId[id]}`} world={productById[nextProductId[id]].name}>
              <span>Next product</span>
              <strong>{productById[nextProductId[id]].name}</strong>
              <p>{productById[nextProductId[id]].tagline}</p>
              <i aria-hidden="true">→</i>
            </PortalLink>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <Link prefetch={false} href="/" className={styles.wordmark}>EPHEM<span>Ø</span>RA</Link>
        <span>Company in formation · {product.name}</span>
        <nav aria-label="Legal links"><Link prefetch={false} href="/licenses" className={touch.footLink}>Licenses</Link><Link prefetch={false} href="/privacy" className={touch.footLink}>Privacy</Link><Link prefetch={false} href="/" className={touch.footLink}>All products</Link></nav>
      </footer>
    </div>
  );
}

export function isPublicProductId(id: ProductId): id is PublicProductId {
  return id === "skyline" || id === "cell" || id === "quburn" || id === "enterprise" || id === "compute";
}
