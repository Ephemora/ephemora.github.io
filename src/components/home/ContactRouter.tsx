"use client";

/* Contact inquiry router: the reader picks one of two starting points, the
   form adapts, and submitting opens a pre-addressed email in the reader's own
   mail client.

   The site is a static export with no backend, so the handoff is an honest
   mailto: — nothing is sent or stored by the website itself, and the
   confirmation panel keeps the same draft link as a visible fallback.

   Markup note: keep form helper text and validation messages in their own
   live regions; the homepage text reveals must not flatten or duplicate them. */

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
    id: "evaluation",
    label: "Evaluate a product",
    who: "Review a product, its requirements, or a technical fit.",
    subject: "Technical evaluation",
  },
  {
    id: "partnership",
    label: "Start a partnership",
    who: "Explore a pilot, design collaboration, or strategic opportunity.",
    subject: "Partnership",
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

/* Old product-page links keep working, but now land on one of the two
   primary paths instead of reopening the former six-way classification. */
const INTENT_ALIASES: Record<string, string> = {
  evaluation: "evaluation",
  "technical-evaluation": "evaluation",
  "request-a-technical-evaluation": "evaluation",
  partnership: "partnership",
  design: "partnership",
  "design-partner": "partnership",
  "become-a-design-partner": "partnership",
  technology: "partnership",
  "technology-partnership": "partnership",
  "explore-a-technology-partnership": "partnership",
  introduction: "partnership",
  "enterprise-introduction": "partnership",
  "confidential-introduction": "partnership",
  "private-introduction": "partnership",
  "request-a-confidential-introduction": "partnership",
  pilot: "partnership",
  "pilot-project": "partnership",
  "discuss-a-pilot-project": "partnership",
  strategic: "partnership",
  "investment-strategic": "partnership",
  "investment-strategic-opportunities": "partnership",
  "investment-and-strategic-opportunities": "partnership",
  community: COMMUNITY_ID,
  "join-the-community": COMMUNITY_ID,
};

/* Keep the useful context of old product-page links in the email itself.
   These are not shown as additional router choices. */
const LEGACY_SUBJECTS: Record<string, string> = {
  design: "Design partner",
  "design-partner": "Design partner",
  "become-a-design-partner": "Design partner",
  technology: "Technology partnership",
  "technology-partnership": "Technology partnership",
  "explore-a-technology-partnership": "Technology partnership",
  introduction: "Enterprise introduction",
  "enterprise-introduction": "Enterprise introduction",
  "confidential-introduction": "Enterprise introduction",
  "private-introduction": "Enterprise introduction",
  "request-a-confidential-introduction": "Enterprise introduction",
  pilot: "Pilot project",
  "pilot-project": "Pilot project",
  "discuss-a-pilot-project": "Pilot project",
  strategic: "Investment or strategic opportunity",
  "investment-strategic": "Investment or strategic opportunity",
  "investment-strategic-opportunities": "Investment or strategic opportunity",
  "investment-and-strategic-opportunities": "Investment or strategic opportunity",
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
  const [requestSubject, setRequestSubject] = useState<string | null>(null);
  const [values, setValues] = useState<Values>({});
  const [errors, setErrors] = useState<Values>({});
  const [handoff, setHandoff] = useState<string | null>(null);
  const [secondaryOpen, setSecondaryOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const sentHeading = useRef<HTMLHeadingElement>(null);

  const cat = CATEGORIES.find((c) => c.id === catId) ?? null;
  const communitySelected = catId === COMMUNITY_ID;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const rawIntent = params.get("intent");
    const intent = resolveIntent(rawIntent);
    const legacySubject = rawIntent ? LEGACY_SUBJECTS[normalizeParam(rawIntent)] : null;
    const product = resolveProduct(params.get("product"));
    /* Seed one microtask after mount: identical prefill, but no synchronous
       setState inside the effect body (cascading-render lint rule). */
    queueMicrotask(() => {
      if (intent) {
        setCatId(intent);
        setRequestSubject(legacySubject ?? null);
        setSecondaryOpen(intent === COMMUNITY_ID);
      }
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
    setRequestSubject(null);
    setSecondaryOpen(false);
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
    if (!values.message?.trim()) next.message = "Please add a short message.";
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;

    const product = PRODUCT_OPTIONS.find((option) => option.value === values.product)?.label ?? "";
    const topic = requestSubject ?? cat.subject;
    const lines = [
      "Topic: " + topic,
      product ? "Product: " + product : "",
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
    const subject = ["EPHEMØRA", topic, product].filter(Boolean).join(" — ");
    const href =
      "mailto:" +
      CONTACT_EMAIL +
      "?subject=" +
      encodeURIComponent(subject) +
      "&body=" +
      encodeURIComponent(lines);
    setHandoff(href);
    window.location.assign(href);
  };

  const field = (id: string, label: string, opts?: { autoComplete?: string; type?: string; select?: { value: string; label: string }[]; selectPlaceholder?: string }) => {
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
            <option value="">{opts.selectPlaceholder ?? "Select…"}</option>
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
        <strong>Build with EPHEMØRA.</strong> Choose one starting point. You can add a product later; it is optional.
      </p>
      <fieldset className={styles.inquiryFieldset}>
        <legend className={styles.inquiryLegend}>What would you like to do?</legend>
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
        </div>
      </fieldset>

      <div aria-live="polite" className={styles.inquiryHint}>
        {cat && !handoff ? `${cat.label} selected. Add your details below; the product is optional.` : communitySelected ? "Skyline’s public project is available below under Other ways to connect." : ""}
      </div>

      {cat && !handoff && (
        <form className={styles.inquiryForm} onSubmit={onSubmit} noValidate aria-label={`${cat.label} inquiry`}>
          <h3 className={styles.subheading}>{cat.label}</h3>
          <div className={styles.fieldRow}>
            {field("fullName", "Full name *", { autoComplete: "name" })}
            {field("email", "Email address *", { autoComplete: "email", type: "email" })}
          </div>
          <div className={styles.fieldRow}>
            {field("product", "Product (optional)", { select: PRODUCT_OPTIONS, selectPlaceholder: "Not sure / prefer to discuss" })}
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

      <details
        className={styles.inquirySecondary}
        open={secondaryOpen}
        onToggle={(event) => setSecondaryOpen(event.currentTarget.open)}
      >
        <summary className={styles.inquirySecondarySummary}>Other ways to connect</summary>
        <div className={styles.inquirySecondaryGrid}>
          <div className={styles.inquirySecondaryGroup}>
            <span className={styles.inquirySecondaryLabel}>Community</span>
            <a
              href={COMMUNITY_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Explore Skyline’s public GitHub project. This link opens GitHub in a new tab."
            >
              Skyline on GitHub ↗
            </a>
            <span className={styles.inquirySecondaryNote}>Explore the public project. Opening it does not sign you up.</span>
          </div>
          <div className={styles.inquirySecondaryGroup}>
            <span className={styles.inquirySecondaryLabel}>Email directly</span>
            <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
            <button
              type="button"
              className={styles.copyBtn}
              aria-label="Copy email address"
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
          </div>
          <div className={styles.inquirySecondaryGroup}>
            <span className={styles.inquirySecondaryLabel}>Founders</span>
            <a
              href="https://www.linkedin.com/in/michael-soppa/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Talk with Michael Soppa, founder, on LinkedIn. This link opens LinkedIn in a new tab."
            >
              Michael Soppa · Founder ↗
            </a>
            <a
              href="https://www.linkedin.com/in/michael-bemler-713b83348/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Talk with Michael Bemler, co-founder, on LinkedIn. This link opens LinkedIn in a new tab."
            >
              Michael Bemler · Co-Founder ↗
            </a>
          </div>
        </div>
      </details>
    </div>
  );
}
