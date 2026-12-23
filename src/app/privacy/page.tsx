import type { Metadata } from "next";
import { RecordPage, RecordSection } from "@/components/RecordPage";
import styles from "@/components/record-page.module.css";
import { siteUrl } from "@/lib/site";

const TITLE = "EPHEMØRA · Privacy";
const DESCRIPTION =
  "What the EPHEMØRA website stores locally, what it does not send, and how email links, 180 Days and external sources work.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: siteUrl("privacy/") },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    type: "website",
    url: siteUrl("privacy/"),
    images: [
      {
        url: siteUrl("og/opengraph-image"),
        width: 1200,
        height: 630,
        alt: "EPHEMØRA · Privacy",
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
        alt: "EPHEMØRA · Privacy",
      },
    ],
  },
};

const PRIVACY_EMAIL = "mailto:ephem0ra@proton.me?subject=Privacy%20question";

export default function PrivacyPage() {
  return (
    <RecordPage
      active="privacy"
      label="Privacy"
      title="What this site keeps. What it does not."
      lead="This static website has no account system, analytics or advertising trackers, and no server-side inquiry submission. Build with EPHEMØRA opens a pre-filled email draft in your email app; the website does not send or store it."
      reviewed="9 December 2026"
    >
      <div className={styles.summaryGrid} aria-label="Privacy summary">
        <div className={styles.summaryCard}>
          <span>01 / Account</span>
          <strong>No sign-in</strong>
          <p>There is no profile or login. The inquiry form creates no server-side submission or visitor record. If you send the draft, your email provider handles it.</p>
        </div>
        <div className={styles.summaryCard}>
          <span>02 / Local preference</span>
          <strong>Sound on / off</strong>
          <p>One setting is stored in your browser under <code>ephemora:sound</code>. It stays on this device.</p>
        </div>
        <div className={styles.summaryCard}>
          <span>03 / 180 Days</span>
          <strong>Local simulation</strong>
          <p>The 3D world and generated sound run in your browser. Driving data is not uploaded to a game server.</p>
        </div>
      </div>

      <RecordSection id="site-visit" index="01" title="When you visit the site">
        <div className={styles.privacyList}>
          <div className={styles.privacyItem}>
            <h3>Static delivery</h3>
            <p>The pages and assets are static files served by GitHub Pages. As with any web host, GitHub can process technical connection data such as IP address, browser information and request time to deliver and protect the service.</p>
          </div>
          <div className={styles.privacyItem}>
            <h3>No site tracking</h3>
            <p>The website code does not load analytics, advertising pixels, session replay, third-party scripts or tracking cookies. It does not send browsing activity, scroll positions, clicks or product-page visits to EPHEMØRA.</p>
          </div>
          <div className={styles.privacyItem}>
            <h3>Local assets</h3>
            <p>Fonts are served as local site assets. The 3D scene is generated in your browser. No external image, audio or embedded third-party media is required to use the site.</p>
          </div>
        </div>
      </RecordSection>

      <RecordSection id="sound-preference" index="02" title="The one local setting">
        <div className={styles.privacyList}>
          <div className={styles.privacyItem}>
            <h3>What is stored</h3>
            <p>The sound control stores only <code>&quot;on&quot;</code> or <code>&quot;off&quot;</code> in your browser&apos;s local storage under <code>ephemora:sound</code>. This remembers your sound preference between visits.</p>
          </div>
          <div className={styles.privacyItem}>
            <h3>What is not stored</h3>
            <p>The site does not store a visitor ID, name, email address, driving history or receipt history in local storage. It does not use cookies for this preference.</p>
          </div>
          <div className={styles.privacyItem}>
            <h3>Sound generation</h3>
            <p>Sound is generated procedurally with the browser&apos;s Web Audio API after interaction. The site does not access your microphone, record audio or upload sound.</p>
          </div>
        </div>
      </RecordSection>

      <RecordSection id="playground" index="03" title="180 Days">
        <div className={styles.privacyList}>
          <div className={styles.privacyItem}>
            <h3>Runs in your browser</h3>
            <p>180 Days is a 3D diorama rendered by your browser&apos;s WebGL. Camera movement, object selection with its info panels, and the 180-day construction timeline run entirely on your device. The optional 180 Days experience has no account, no multiplayer session and no server-side state.</p>
          </div>
          <div className={styles.privacyItem}>
            <h3>Nothing is uploaded</h3>
            <p>The website does not upload camera positions, timeline positions, selections, screenshots or any other interaction data to EPHEMØRA. 180 Days makes no network requests while it runs and stores nothing on your device; refreshing or leaving the page discards everything you moved or set.</p>
          </div>
        </div>
      </RecordSection>

      <RecordSection id="external-actions" index="04" title="Email, clipboard and external links">
        <div className={styles.privacyList}>
          <div className={styles.privacyItem}>
            <h3>Inquiry email drafts</h3>
            <p>The Build with EPHEMØRA form runs in your browser and opens a pre-filled draft in your chosen email application. The website does not send or store the message. If you choose to send it, your email provider handles it under its own privacy terms.</p>
          </div>
          <div className={styles.privacyItem}>
            <h3>Copying a verify command</h3>
            <p>The Evidence Inspector copies a verification command to your clipboard only after you click its copy control. The command is not sent to a server by this website.</p>
          </div>
          <div className={styles.privacyItem}>
            <h3>External sources</h3>
            <p>Links to GitHub, PyPI, SPDX and other sources open external services. Those services have their own privacy policies and may receive technical request data when you visit them. This site does not embed their pages or control their processing.</p>
          </div>
        </div>
      </RecordSection>

      <RecordSection id="choices" index="05" title="Your choices and contact">
        <div className={styles.privacyList}>
          <div className={styles.privacyItem}>
            <h3>Control local storage</h3>
            <p>Turn sound off in the site control, or clear this site&apos;s data in your browser settings to remove the saved preference. You can also use your browser&apos;s private or tracking-protection features.</p>
          </div>
          <div className={styles.privacyItem}>
            <h3>Ask a privacy question</h3>
            <p>
              <a className={styles.contactLink} href={PRIVACY_EMAIL}>ephem0ra@proton.me</a>
            </p>
            <p>The link opens your email application with a privacy-question subject line.</p>
          </div>
        </div>
      </RecordSection>

      <p className={styles.finePrint}>
        This page describes the current website implementation and was reviewed on 9 December 2026. It is not a claim about the independent practices of GitHub, PyPI, Proton, an email provider or any other external service. It is not legal advice.
      </p>
    </RecordPage>
  );
}
