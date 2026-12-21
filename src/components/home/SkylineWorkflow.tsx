import Image from "next/image";
import { publicAssetPath } from "@/lib/site";
import styles from "./SkylineWorkflow.module.css";

/* The developer route, compressed to five steps: the same route the story
   sections tell in prose, drawn here as a compact timeline with a related
   sample-city preview beside it. Every copy line stays inside the product
   truth (src/lib/products.ts): a finding is a lead to review, never proof of
   an exploit, and Forge is named apart from the city. Static by design — no
   pretend interactivity, no animation. */

const steps = [
  {
    title: "Open local project",
    copy: "Point Skyline at a project folder on your machine.",
  },
  {
    title: "Generate 3D city",
    copy: "Skyline turns the structure into a city — folders become districts, files become buildings.",
  },
  {
    title: "Select finding",
    copy: "A marked building is a lead to review, not proof that code can be exploited.",
  },
  {
    title: "Inspect source",
    copy: "Open the file behind the marker to see the line and the rule that matched.",
  },
  {
    title: "Review suggested fix",
    copy: "Read the suggested fix in context and decide what, if anything, to change.",
  },
] as const;

export default function SkylineWorkflow() {
  return (
    <section className={styles.workflow} aria-labelledby="skyline-workflow-heading">
      <div className={styles.layout}>
        <div className={styles.route}>
          <div className={styles.intro}>
            <p className={styles.index}>The developer route</p>
            <h2 id="skyline-workflow-heading">From folder to fix.</h2>
            <p>
              Five steps from a local folder to a reviewed finding. The city is the
              map you walk; the code stays the thing you actually read.
            </p>
          </div>
          <ol className={styles.steps}>
            {steps.map((step, index) => (
              <li className={styles.step} key={step.title}>
                <div className={styles.stepCard}>
                  <span className={styles.stepNumber}>{String(index + 1).padStart(2, "0")}</span>
                  <h3 className={styles.stepTitle}>{step.title}</h3>
                  <p className={styles.stepCopy}>{step.copy}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <aside className={styles.preview} aria-label="Example Skyline city and source review">
          <div className={styles.previewHead}>
            <span className={styles.previewTag}>Example / source review</span>
            <span className={styles.previewState}>Illustrative</span>
          </div>
          <div className={styles.previewImage}>
            <Image
              src={publicAssetPath("product/skyline/city-demo.webp")}
              alt="Skyline's sample city with districts and findings to review."
              width={1280}
              height={720}
              sizes="(max-width: 900px) 100vw, 46vw"
              unoptimized
            />
          </div>
          <div className={styles.previewBody}>
            <p className={styles.previewTitle}>From marker to source.</p>
            <p className={styles.previewCopy}>
              The city shows where to look. Open the file behind the marker to see
              the line and the rule that matched.
            </p>
            <dl className={styles.previewDetails}>
              <div>
                <dt>Map</dt>
                <dd>Folders become districts</dd>
              </div>
              <div>
                <dt>Marker</dt>
                <dd>A lead to review</dd>
              </div>
              <div>
                <dt>Source</dt>
                <dd>Line, rule and suggested fix</dd>
              </div>
            </dl>
          </div>
        </aside>
      </div>

      <aside className={styles.forge} aria-label="Forge, a separate workspace">
        <div className={styles.forgeHead}>
          <span className={styles.forgeTag}>Forge — separate workspace</span>
          <span className={styles.forgeApart}>not part of the 3D city</span>
        </div>
        <p className={styles.forgeCopy}>
          Assembling, testing and exporting a small React app is a different
          task from exploring a codebase — it happens in Forge, outside the
          route above.
        </p>
      </aside>
    </section>
  );
}
