import PortalLink from "@/components/home/PortalLink";
import styles from "./enterprise-flow.module.css";

/* Enterprise-only sections on /world/enterprise, rendered by
   ProductPageExperience between the scroll story and the current-stage
   section. Two jobs, both conceptual on purpose:

   1. Enterprise applications — four settings where the engagement's one
      capability set (policy-to-proof pipeline, guarded execution, signed
      evidence records) is usually the deciding requirement. It states where
      the offering applies; it claims no product screenshot.
   2. The compact, truthful difference to Cell, the self-serve tool. Every
      line stays inside the approved product truth (src/lib/products.ts,
      ids "cell" and "enterprise"): no benchmark, audit or security
      guarantee is claimed for either side. */

const applications = [
  {
    step: "01",
    title: "Sensitive Digital Operations",
    copy: "Workloads whose terms of execution — access, resources, duration — must be fixed before the run and documented for review afterwards.",
  },
  {
    step: "02",
    title: "AI Infrastructure",
    copy: "For teams evaluating how AI-generated or third-party code can run under agreed terms, and what evidence those runs should leave. The policy-to-proof pipeline is built for exactly this kind of untrusted work.",
  },
  {
    step: "03",
    title: "Security and Governance",
    copy: "For organizations whose governance asks what may run, inside which limits, and who reviews the record afterwards. The engagement answers with written boundaries and checkable records.",
  },
  {
    step: "04",
    title: "Guarded Execution Environments",
    copy: "For organizations assessing whether untrusted work can run inside a boundary that is agreed before the run and documented after it. The boundary is explicit per engagement, and the record shows what actually ran.",
  },
];

const comparison = [
  {
    tag: "Self-serve · PyPI",
    name: "Cell",
    role: "the self-serve tool",
    points: [
      "Installable package: python -m pip install ephemora-cell",
      "Fixed limits on access and resources for every run, with an optional signed run report",
      "BUSL-1.1, source-available: the PyPI source is there to review; this is not open source",
    ],
  },
  {
    tag: "Private · by arrangement",
    name: "Enterprise",
    role: "the scoped engagement",
    points: [
      "Private product, evaluation by arrangement; no public package",
      "Policy-to-proof pipeline for untrusted work",
      "Guarded execution with explicit limits",
      "Signed, checkable evidence records",
      "Integration shaped around your workload",
    ],
  },
];

export default function EnterpriseFlow() {
  return (
    <>
      <section className={styles.flowSection} aria-labelledby="enterprise-flow-heading">
        <div className={styles.sectionHead}>
          <p className={styles.kicker}>Enterprise applications</p>
          <h2 id="enterprise-flow-heading" className={styles.sectionTitle}>Designed for demanding environments.</h2>
          <p className={styles.sectionLead}>
            One capability set carries every application: a policy-to-proof pipeline for untrusted work, guarded
            execution with explicit limits, and signed, checkable evidence records. Four settings where that is
            usually the deciding requirement.
          </p>
        </div>
        <div className={styles.appGrid}>
          {applications.map((card) => (
            <article key={card.step} className={styles.appCard}>
              <span className={styles.appStep}>{card.step}</span>
              <h3 className={styles.appTitle}>{card.title}</h3>
              <p className={styles.appCopy}>{card.copy}</p>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.compareSection} aria-labelledby="enterprise-beyond-heading">
        <div className={styles.sectionHead}>
          <p className={styles.kicker}>Beyond the self-serve tool</p>
          <h2 id="enterprise-beyond-heading" className={styles.sectionTitle}>A proprietary enterprise offering.</h2>
          <p className={styles.sectionLead}>
            Ephemora Enterprise is a privately developed commercial technology offering. It is distinct from
            Ephemora Cell and not distributed as a public self-service product: Cell installs from a package,
            Enterprise starts from an agreement. Access follows individual commercial arrangements.
          </p>
        </div>
        <div className={styles.compareGrid}>
          {comparison.map((card) => (
            <article key={card.name} className={styles.compareCard} data-card={card.name.toLowerCase()}>
              <p className={styles.cardTag}>{card.tag}</p>
              <h3 className={styles.cardName}>
                {card.name} <span className={styles.cardRole}>— {card.role}</span>
              </h3>
              <ul className={styles.cardPoints}>
                {card.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
        <p className={styles.compareNote}>
          A statement of what each offering is — not a benchmark, audit or security guarantee. Cell is
          described on <PortalLink href="/world/cell" world="Cell">its own page</PortalLink>.
        </p>
      </section>
    </>
  );
}
