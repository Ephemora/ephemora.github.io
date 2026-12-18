"use client";

/* Contact inquiry router: the reader picks a topic, the form adapts, and
   submitting opens a pre-addressed email in the reader's own mail client.

   The site is a static export with no backend, so the handoff is an honest
   mailto: — nothing is sent or stored by the website itself, and the
   confirmation panel keeps the same draft link as a visible fallback.

   Markup note: no <p> elements here — the homepage writing pass flattens
   those into per-character spans, which is wrong for form helper text and
   validation messages. */

import { useEffect, useRef, useState, type FormEvent } from "react";
import styles from "@/app/home-trust.module.css";

const CONTACT_EMAIL = "ephem0ra@proton.me";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface Category {
  id: string;
  label: string;
  /** Who the path is for, one sentence. */
  who: string;
  subject: string;
}

const CATEGORIES: Category[] = [
  {
    id: "design",
    label: "Become a Design Partner",
    who: "Help shape a product while it is being built. Bring a task you would like to explore together.",
    subject: "Design partner",
  },
  {
    id: "technology",
    label: "Explore a Technology Partnership",
    who: "See whether one of our products and your tools could work together.",
    subject: "Technology partnership",
  },
  {
    id: "evaluation",
    label: "Request a Technical Evaluation",
    who: "Review what a product does, what it needs and what its current evidence can show.",
    subject: "Technical evaluation",
  },
  {
    id: "introduction",
    label: "Request a Confidential Introduction",
    who: "For organizations evaluating Ephemora Enterprise. Every inquiry is handled individually.",
    subject: "Enterprise introduction",
  },
  {
    id: "pilot",
    label: "Discuss a Pilot Project",
    who: "Explore a small project with a clear goal and an agreed scope.",
    subject: "Pilot project",
  },
  {
    id: "strategic",
    label: "Investment & Strategic Opportunities",
    who: "Discuss EPHEMØRA, a product line or a possible strategic fit.",
    subject: "Investment or strategic opportunity",
  },
];

const COMMUNITY_ID = "community";
const COMMUNITY_URL = "https://github.com/MichaelS1011/Ephemora-Skyline";

const PRODUCT_OPTIONS = [
  { value: "skyline", label: "Skyline" },
  { value: "cell", label: "Cell" },
  { value: "quburn", label: "QuBurn" },
  { value: "enterprise", label: "Enterprise" },
  { value: "compute", label: "Compute" },
  { value: "multiple", label: "More than one / not sure" },
];

const INTENT_ALIASES: Record<string, string> = {
  design: "design",
  "design-partner": "design",
  "become-a-design-partner": "design",
  technology: "technology",
  "technology-partnership": "technology",
  "explore-a-technology-partnership": "technology",
  evaluation: "evaluation",
  "technical-evaluation": "evaluation",
  "request-a-technical-evaluation": "evaluation",
  introduction: "introduction",
  "enterprise-introduction": "introduction",
  "confidential-introduction": "introduction",
  "private-introduction": "introduction",
  "request-a-confidential-introduction": "introduction",
  pilot: "pilot",
  "pilot-project": "pilot",
  "discuss-a-pilot-project": "pilot",
  strategic: "strategic",
  "investment-strategic": "strategic",
  "investment-strategic-opportunities": "strategic",
  "investment-and-strategic-opportunities": "strategic",
  community: COMMUNITY_ID,
  "join-the-community": COMMUNITY_ID,
};

function normalizeParam(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function resolveIntent(value: string | null): string | null {
  if (!value) return null;
  return INTENT_ALIASES[normalizeParam(value)] ?? null;
}

function resolveProduct(value: string | null): string {
  if (!value) return "";
  const normalized = normalizeParam(value);
  const withoutPrefix = normalized.replace(/^ephemora-/, "");
  const aliases: Record<string, string> = {
    "more-than-one-unsure": "multiple",
    "more-than-one-not-sure": "multiple",
    "multiple-not-sure": "multiple",
    "multiple-or-not-sure": "multiple",
    "not-sure": "multiple",
  };
  const candidate = aliases[normalized] ?? aliases[withoutPrefix] ?? withoutPrefix;
  return PRODUCT_OPTIONS.some((option) => option.value === candidate) ? candidate : "";
}

type Values = Record<string, string>;

export default function ContactRouter() {
  const [catId, setCatId] = useState<string | null>(null);
  const [values, setValues] = useState<Values>({});
  const [errors, setErrors] = useState<Values>({});
  const [handoff, setHandoff] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const sentHeading = useRef<HTMLHeadingElement>(null);

  const cat = CATEGORIES.find((c) => c.id === catId) ?? null;
  const communitySelected = catId === COMMUNITY_ID;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const intent = resolveIntent(params.get("intent"));
    const product = resolveProduct(params.get("product"));
    /* Seed one microtask after mount: identical prefill, but no synchronous
       setState inside the effect body (cascading-render lint rule). */
    queueMicrotask(() => {
      if (intent) setCatId(intent);
      if (product) setValues((current) => ({ ...current, product }));
    });
  }, []);

  /* The confirmation panel replaces the form; move focus so keyboard and
     screen-reader readers land on the result, not back at the top. */
  useEffect(() => {
    if (handoff) sentHeading.current?.focus();
  }, [handoff]);

  const set = (id: string, value: string) => {
    setValues((prev) => ({ ...prev, [id]: value }));
    setErrors((prev) => (prev[id] ? { ...prev, [id]: "" } : prev));
  };

  const select = (id: string) => {
    setCatId(id);
    setHandoff(null);
    setErrors({});
  };

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!cat) return;
    const next: Values = {};
    if (!values.fullName?.trim()) next.fullName = "Please add your name.";
    if (!values.email?.trim()) next.email = "Please add your email address.";
    else if (!EMAIL_PATTERN.test(values.email.trim())) next.email = "This does not look like an email address.";
    if (!values.product) next.product = "Choose a product or select “More than one / not sure.”";
    if (!values.message?.trim()) next.message = "Please add a short message.";
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;

    const product = PRODUCT_OPTIONS.find((option) => option.value === values.product)?.label ?? "More than one / not sure";
    const lines = [
      "Topic: " + cat.label,
      "Product: " + product,
      "Name: " + values.fullName.trim(),
      "Email: " + values.email.trim(),
      values.organization?.trim() ? "Organization: " + values.organization.trim() : "",
      values.role?.trim() ? "Role: " + values.role.trim() : "",
      "",
      "Message:",
      values.message.trim(),
    ]
      .filter((l) => l !== "")
      .join("\n");
    const href =
      "mailto:" +
      CONTACT_EMAIL +
      "?subject=" +
      encodeURIComponent("EPHEMØRA — " + cat.subject + " — " + product) +
      "&body=" +
      encodeURIComponent(lines);
    setHandoff(href);
    window.location.assign(href);
  };

  const field = (id: string, label: string, opts?: { autoComplete?: string; type?: string; select?: { value: string; label: string }[] }) => {
    const invalid = Boolean(errors[id]);
    const describedBy = invalid ? `err-${id}` : undefined;
    return (
      <label className={styles.field}>
        <span className={styles.fieldLabel}>{label}</span>
        {opts?.select ? (
          <select
            name={id}
            className={styles.input}
            value={values[id] ?? ""}
            onChange={(e) => set(id, e.target.value)}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
          >
            <option value="">Select…</option>
            {opts.select.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        ) : (
          <input
            name={id}
            type={opts?.type ?? "text"}
            autoComplete={opts?.autoComplete}
            className={styles.input}
            value={values[id] ?? ""}
            onChange={(e) => set(id, e.target.value)}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
          />
        )}
        {invalid && (
          <small className={styles.fieldError} id={`err-${id}`}>{errors[id]}</small>
        )}
      </label>
    );
  };

  return (
    <div className={styles.inquiry}>
      <p className={styles.inquiryCtaLine}>
        <strong>Build with EPHEMØRA.</strong> Choose the conversation you want to have. Your product and topic will be included in the email draft.
      </p>
      <fieldset className={styles.inquiryFieldset}>
        <legend className={styles.inquiryLegend}>Choose an opportunity</legend>
        <div className={styles.inquiryGrid} data-reveal="">
          {CATEGORIES.map((c) => (
            <label key={c.id} className={`${styles.inquiryCard} ${catId === c.id ? styles.inquiryCardOn : ""}`}>
              <input
                type="radio"
                name="inquiry"
                value={c.id}
                checked={catId === c.id}
                onChange={() => select(c.id)}
                className={styles.inquiryRadio}
              />
              <span className={styles.inquiryLabel}>{c.label}</span>
              <span className={styles.inquiryWho}>{c.who}</span>
            </label>
          ))}
          <a
            href={COMMUNITY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={`${styles.inquiryCard} ${communitySelected ? styles.inquiryCardOn : ""} text-inherit no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--hp-cu)]`}
            aria-label="Join the Community. Open Skyline’s public GitHub project. This link does not sign you up."
          >
            <span className={styles.inquiryLabel}>Join the Community</span>
            <span className={styles.inquiryWho}>Explore Skyline’s public project on GitHub. Opening the repository does not sign you up for anything.</span>
            <span className={styles.inquiryWho}>Open Skyline on GitHub ↗</span>
          </a>
        </div>
      </fieldset>

      <div aria-live="polite" className={styles.inquiryHint}>
        {cat && !handoff ? `${cat.label} selected. Choose or change the product below.` : communitySelected ? "Skyline’s GitHub project opens directly; this option does not create a membership or email subscription." : ""}
      </div>

      {cat && !handoff && (
        <form className={styles.inquiryForm} onSubmit={onSubmit} noValidate aria-label={`${cat.label} inquiry`}>
          <h3 className={styles.subheading}>{cat.label}</h3>
          <div className={styles.fieldRow}>
            {field("fullName", "Full name *", { autoComplete: "name" })}
            {field("email", "Email address *", { autoComplete: "email", type: "email" })}
          </div>
          <div className={styles.fieldRow}>
            {field("product", "Product of interest *", { select: PRODUCT_OPTIONS })}
            {field("organization", "Organization", { autoComplete: "organization" })}
          </div>
          <div className={styles.fieldRow}>
            {field("role", "Role or position", { autoComplete: "organization-title" })}
          </div>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Message *</span>
            <small id="message-note" className={styles.formNote}>Keep it general. Do not include source code, keys, customer data or confidential workload details.</small>
            <textarea
              name="message"
              rows={5}
              className={styles.input}
              value={values.message ?? ""}
              onChange={(e) => set("message", e.target.value)}
              aria-invalid={Boolean(errors.message) || undefined}
              aria-describedby={errors.message ? "message-note err-message" : "message-note"}
            />
            {errors.message && <small className={styles.fieldError} id="err-message">{errors.message}</small>}
          </label>
          <small className={styles.formNote}>
            This form runs in your browser. Submitting opens a pre-filled draft in your email app; the website does not send or store it.
            If you send the message, your email provider handles it.
          </small>
          <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`}>Open email draft</button>
        </form>
      )}

      {cat && handoff && (
        <div className={styles.sentPanel} role="status">
          <h3 className={styles.subheading} tabIndex={-1} ref={sentHeading}>Your email draft is ready.</h3>
          <small className={styles.sentCopy}>
            Your mail client should have opened with the message pre-filled for {CONTACT_EMAIL}.
            If nothing happened, use the link below — the draft is kept exactly as you wrote it.
          </small>
          <p className={styles.sentActions}>
            <a className={`${styles.btn} ${styles.btnPrimary}`} href={handoff}>Open the draft again</a>
            <button type="button" className={styles.btn} onClick={() => setHandoff(null)}>Back to the form</button>
          </p>
        </div>
      )}

      <p className={styles.inquiryDirect}>
        Prefer email directly? <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        <button
          type="button"
          className={styles.copyBtn}
          onClick={() => {
            navigator.clipboard?.writeText(CONTACT_EMAIL).then(
              () => {
                setCopied(true);
                window.setTimeout(() => setCopied(false), 2000);
              },
              () => {
                /* clipboard unavailable (permissions): the address stays selectable */
              },
            );
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
        <span role="status" className={styles.copyStatus}>{copied ? "Address copied to the clipboard" : ""}</span>
      </p>

      <p className={styles.inquiryFounder}>
        Built together, from the first sketch — talk with us:
        <br />
        <a
          href="https://www.linkedin.com/in/michael-soppa/"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Talk with Michael Soppa, founder, on LinkedIn. This link opens LinkedIn in a new tab."
        >
          Michael Soppa · Founder ↗
        </a>
        <br />
        <a
          href="https://www.linkedin.com/in/michael-bemler-713b83348/"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Talk with Michael Bemler, co-founder, on LinkedIn. This link opens LinkedIn in a new tab."
        >
          Michael Bemler · Co-Founder ↗
        </a>
      </p>
    </div>
  );
}
