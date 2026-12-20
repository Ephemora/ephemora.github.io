"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type MouseEvent,
  type MouseEventHandler,
  type ReactNode,
} from "react";
import Link from "next/link";
import { flushSync } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import gsap from "gsap";

type WorldTransitionContextValue = {
  goToWorld: (
    href: string,
    world: string,
    opts?: { portal?: boolean; origin?: { x: number; y: number } },
  ) => void;
};

/* Exported for PortalLink (homepage/product pages). The provider itself is
   mounted at template level, so product routes can use the same portal. */
export const WorldTransitionContext = createContext<WorldTransitionContextValue | null>(null);

/* The provider remounts with the app template whenever the first route segment
   changes (/, /world/*, /playground). Carry the hand-off in module state so the
   new instance can open the portal it just covered, including its product and
   click origin. */
type PendingReveal = {
  from: string;
  world: string;
  mode: "portal";
  product: string;
  origin: { x: number; y: number };
};
let pendingReveal: PendingReveal | null = null;

/* Anchor metrics shared with the homepage's scroll restoration. Ordinary Back
   navigation now uses the route sheet; these values remain available to the
   existing anchor journal without creating a second transition mode. */
export const FOLD_ANCHOR_OFFSET = 0.58; /* anchorAt(): sectionTop − 0.58·innerHeight */
/* Der Knick ruht knapp unter der Oberkante (~8 % der Viewport-Höhe). Damit ist
   die Bahn beim Ankommen praktisch ganz geöffnet (f ≈ 0.9, Region-Drucke über
   der printReveal-Schwelle) und die Ankunft zeigt die Produktregion statt einer
   leeren Papierbahn — bei 0.3 landete der Blick am Deckel-Ende und die Karte
   blieb unsichtbar. */
export const FOLD_ANCHOR_LIFT = 0.08;
export const FOLD_ANCHOR_MAX_AGE_MS = 4000;

function foldAnchorScrollY(sectionId: string): number | null {
  const el = document.getElementById(sectionId);
  if (!el) return null;
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  const at = el.getBoundingClientRect().top + window.scrollY - window.innerHeight * FOLD_ANCHOR_OFFSET;
  return Math.max(0, Math.min(maxScroll, Math.round(at - window.innerHeight * FOLD_ANCHOR_LIFT)));
}

export function consumeFoldAnchor(): { id: string; y: number } | null {
  const w = window as unknown as { __ephemoraFoldAnchor?: { id: string; at: number } };
  const pending = w.__ephemoraFoldAnchor;
  if (!pending) return null;
  const y = foldAnchorScrollY(pending.id);
  if (y === null) return null;
  return { id: pending.id, y };
}

/* Ring geometry helpers: the portal circle must cover the whole viewport from
   its origin before navigation commits (spec P1: "voll deckende Ebene"). */
function coverRadius(x: number, y: number): number {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const far = Math.hypot(Math.max(x, w - x), Math.max(y, h - y));
  return Math.ceil(far + 2);
}

/* Shared arbitration flag. The route sheet in template.tsx reads this so a
   freshly mounted provider (which starts idle) cannot trigger a second reveal
   on top of the one it is already playing. */
const STAMP_KEY = "__ephemoraWorldTransitionAt";

function stampWorldNavigation() {
  (window as unknown as Record<string, number>)[STAMP_KEY] = Date.now();
}

/* Fokussiert ein Ziel auch dann, wenn es nicht von Natur aus fokussierbar ist
   (main ohne tabindex): tabindex="-1" nachrüsten, beim Verlassen wieder
   entfernen — gleiche Vereinbarung wie focusRouteTarget im Template. */
function focusWithFallback(target: HTMLElement | null): void {
  if (!target) return;
  const added = !target.hasAttribute("tabindex");
  if (added) {
    target.setAttribute("tabindex", "-1");
    target.addEventListener("blur", () => target.removeAttribute("tabindex"), { once: true });
  }
  target.focus({ preventScroll: true });
}

function focusWorldTarget() {
  const dialog = document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
  const target = dialog
    ? dialog.querySelector<HTMLElement>(
        'button:not([disabled]):not([aria-hidden="true"]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]',
      ) ?? dialog
    : document.querySelector<HTMLElement>("[data-world-focus]") ?? document.querySelector<HTMLElement>("main");
  focusWithFallback(target);
}

export function worldTransitionRecent(): boolean {
  const at = (window as unknown as Record<string, number | undefined>)[STAMP_KEY];
  return typeof at === "number" && Date.now() - at < 1600;
}

/* An ordinary navigation takes over the arbitration from a previous portal.
   Without clearing this stamp, a quick Back click could skip its sheet reveal. */
export function clearWorldTransitionRecent(): void {
  delete (window as unknown as Record<string, number | undefined>)[STAMP_KEY];
}

/* Ankunfts-Choreografie (Lehre „ankommen statt Vorhang“): der Schalter
   html[data-arrive] lässt die Helden-Elemente der Zielseite sich DABEI
   drucken, während das Blatt hebt (Produktseiten: product-pages.module.css).
   Wird in Layout-Effekten gesetzt — also vor dem ersten Paint der
   Zielseite — und nach ~1,6 s wieder entfernt. Der harte Seitenaufruf setzt
   den Schalter nicht: kein Doppel-Intro, kein Flash unformatierter Helden.
   Reduced Motion: das CSS gated selbst; wir setzen trotzdem nur hier, wo
   Bewegung ohnehin spielt. */
let arriveTimer: ReturnType<typeof setTimeout> | null = null;
export function markArrivalChoreo(): void {
  const html = document.documentElement;
  html.setAttribute("data-arrive", "");
  if (arriveTimer !== null) clearTimeout(arriveTimer);
  arriveTimer = setTimeout(() => {
    arriveTimer = null;
    html.removeAttribute("data-arrive");
  }, 1600);
}

/* Navigations-Spur für die Pop-Richtung (Browser zurück/vor). Jeder SPA-Push
   trägt sein Ziel ein; ein Pop, dessen Ziel der linke oder rechte Nachbar des
   Zeigers ist, ist zurück bzw. vorwärts. Reine Heuristik — sie entscheidet
   nur die Falz-Richtung des Reveals, nie ob ein Reveal spielt. */
const navTrail: string[] = [];
let navTrailIdx = 0;

/* Scroll-Vertrag der Ankunft (Jury-Anforderung: „keine Ankunft in der Mitte"):
   - Push ohne Anker-Hash → Zielseite beginnt oben.
   - Push mit Anker (Rückportal, Falz-Verankerung) → Anker-Position.
   - History-Pop → die mit dem Eintrag journaled Position (template.tsx).
   Die Flags setzen die Navigationsquellen (template-Klick, Portal), gelesen
   wird beim Commit im Reveal-Effekt des Templates. */
let pushScrollPending = false;

export function markPushScrollPending(top: boolean): void {
  pushScrollPending = top;
}

export function consumePushScrollPending(): boolean {
  const was = pushScrollPending;
  pushScrollPending = false;
  return was;
}

function tidyNavPath(path: string): string {
  return path.length > 1 ? path.replace(/\/+$/, "") : path;
}

/* Journal der Scrollposition je Spur-Eintrag. history.state eignet sich
   nicht: Next ersetzt den State beim Navigieren mit dem eigenen Objekt und
   wirft fremde Schlüssel weg (Audit Szenario D: Pop landete auf der Position
   der VERLASSENEN Seite). Das Modul-Journal lebt im SPA-Dokument. */
const navTrailScroll: number[] = [];

/* Position des aktuellen Eintrags journalen (throttled vom Template gerufen;
   recordNavPush ruft sie selbst als Sicherheitsnetz beim Verlassen). */
export function journalScrollNow(): void {
  if (navTrailIdx < 0 || navTrailIdx >= navTrailScroll.length) return;
  navTrailScroll[navTrailIdx] = Math.round(window.scrollY);
}

/* Zielposition eines Pops: der Slot, auf den der Spur-Zeiger zeigt (nach
   resolvePopLanding bzw. hashPopScrollTarget). Unbekannt → 0 (oben). */
export function popScrollTarget(): number {
  const y = navTrailScroll[navTrailIdx];
  return typeof y === "number" && Number.isFinite(y) ? Math.max(0, y) : 0;
}

export function recordNavPush(href: string): void {
  let p = href;
  try {
    p = new URL(href, window.location.href).pathname;
  } catch {
    /* relativer Pfad ohne Basis — Rohwert übernehmen */
  }
  const t = tidyNavPath(p);
  /* Idempotenz: Der Template-Seed ruft bei jedem Remount auf — ein Pfad, der
     bereits Spur-Kopf ist (Push schon registriert, Pop-Ziel schon aufgelöst),
     darf die Spur nicht duplizieren und das Journal nicht mit der leftover-
     Position der Vorseite überschreiben. */
  if (navTrail[navTrailIdx] === t) return;
  /* Position des verlassenen Eintrags sichern, bevor der Zeiger wandert. */
  journalScrollNow();
  navTrail.splice(navTrailIdx + 1);
  navTrailScroll.splice(navTrailIdx + 1);
  navTrail.push(t);
  navTrailScroll.push(0); /* neuer Eintrag beginnt oben */
  if (navTrail.length > 32) {
    navTrail.shift();
    navTrailScroll.shift();
  }
  navTrailIdx = navTrail.length - 1;
}

/* Pop-Landung am Commit auflösen — NICHT im popstate-Listener: Next rendert
   die Zielseite in dieser Version, bevor Anwendungspopstates feuern (gemessen),
   der Reveal-Effekt braucht Richtung und Zielposition also vorher.
   null = kein Pop (Push-Landing, bereits als Spur-Kopf registriert). */
export function resolvePopLanding(
  rawPathname: string,
): { direction: "forward" | "back"; scrollY: number } | null {
  let clean = tidyNavPath(rawPathname);
  const hit = (p: string | undefined) => p === clean;
  if (hit(navTrail[navTrailIdx])) return null;
  if (!hit(navTrail[navTrailIdx - 1]) && !hit(navTrail[navTrailIdx + 1])) {
    /* Prod-Pfade tragen den basePath (SITE_BASE-Pfadname); die Spur führt App-Pfade. */
    const stripped = tidyNavPath(clean.replace(/^\/[^/]+/, ""));
    if (hit(navTrail[navTrailIdx - 1]) || hit(navTrail[navTrailIdx + 1])) clean = stripped;
  }
  if (hit(navTrail[navTrailIdx - 1])) {
    navTrailIdx -= 1;
    return { direction: "back", scrollY: popScrollTarget() };
  }
  if (hit(navTrail[navTrailIdx + 1])) {
    navTrailIdx += 1;
    return { direction: "forward", scrollY: popScrollTarget() };
  }
  /* Unbekanntes Ziel (erster Pop ohne Seed, externer Eintrag): als Zurück
     registrieren, damit der darauffolgende Forward-Pop seinen Nachbarn
     findet; Position oben (das Journal kennt den Eintrag nicht). */
  navTrail.splice(navTrailIdx + 1);
  navTrailScroll.splice(navTrailIdx + 1);
  navTrail.push(clean);
  navTrailScroll.push(0);
  if (navTrail.length > 32) {
    navTrail.shift();
    navTrailScroll.shift();
  }
  navTrailIdx = navTrail.length - 1;
  return { direction: "back", scrollY: 0 };
}

/* Reiner Hash-Pop (gleicher Pfad): der Zeiger steht auf dem Hash-Eintrag,
   das Ziel ist der Slot davor. null = kein Hash-Pop. */
export function hashPopScrollTarget(rawPathname: string): number | null {
  const clean = tidyNavPath(rawPathname);
  if (navTrail[navTrailIdx] !== clean || navTrail[navTrailIdx - 1] !== clean) return null;
  navTrailIdx -= 1;
  return popScrollTarget();
}

/* The homepage stylesheet pins `html { scroll-behavior: smooth }`, and CSS
   loaded by a client-navigated route keeps applying afterwards — so that rule
   is live on the product pages too. The browser re-applies its restored
   scroll position several times while an arriving route hydrates and its
   layout settles; with smooth scrolling each of those corrections becomes a
   slow, page-wide animated glide that is fully exposed the moment the route
   sheet lifts (measured: ~14 s of drift on back navigation). During the
   transition hand-off the document is therefore pinned to instant scrolling;
   control is handed back afterwards so in-page anchor links keep their
   smooth feel. */
let scrollCalmTimer: number | null = null;

export function beginScrollCalmWindow(durationMs = 1600): void {
  const html = document.documentElement;
  if (getComputedStyle(html).scrollBehavior !== "smooth") return;
  const previous = html.style.scrollBehavior;
  html.style.scrollBehavior = "auto";
  /* Flush style + layout so the very next programmatic or restored scroll is
     already instant (mirrors Next's own disableSmoothScrollDuringRouteTransition). */
  void html.getClientRects();
  if (scrollCalmTimer !== null) window.clearTimeout(scrollCalmTimer);
  scrollCalmTimer = window.setTimeout(() => {
    scrollCalmTimer = null;
    html.style.scrollBehavior = previous;
  }, durationMs);
}

/* Destination label derived from the route itself. Click navigations set the
   label from the link's `world` prop before the cover plays, but a history
   pop (browser back/forward) reaches the reveal without ever setting one, so
   the sheet would flash the previous route's label. Deriving from the arrived
   pathname covers both paths with one source of truth. */
export function labelForPath(path: string): string {
  const clean = path.length > 1 ? path.replace(/\/+$/, "") : path;
  const slug = clean === "/"
    ? "Ephemora"
    : clean.startsWith("/playground")
      ? "Playground"
      : (clean.split("/").filter(Boolean).pop() ?? "World");
  return slug.charAt(0).toUpperCase() + slug.slice(1);
}

/* Product-world entries are the only navigations that use the ring portal.
   Keep this as a pure href check: PortalLink also renders on the server, where
   window.location is not available. BasePath prefixes and query/hash suffixes
   are deliberately ignored. */
export const PRODUCT_WORLD_IDS = ["skyline", "cell", "quburn", "enterprise", "compute", "trace"] as const;
export type ProductWorldId = (typeof PRODUCT_WORLD_IDS)[number];

export function productWorldIdFromHref(href: string): ProductWorldId | null {
  const path = href.split(/[?#]/, 1)[0];
  const match = path.match(/(?:^|\/)world\/(skyline|cell|quburn|enterprise|compute|trace)\/?$/);
  return match && PRODUCT_WORLD_IDS.includes(match[1] as ProductWorldId)
    ? (match[1] as ProductWorldId)
    : null;
}

export function useWorldTransition() {
  const transition = useContext(WorldTransitionContext);
  if (!transition) throw new Error("useWorldTransition must be used inside WorldTransitionProvider");
  return transition;
}

export function WorldTransitionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [phase, setPhase] = useState<"idle" | "cover" | "reveal">("idle");
  const [world, setWorld] = useState("");
  const origin = useRef<string | null>(null);
  const navigationRequested = useRef(false);
  const focusPending = useRef(false);
  const overlayRef = useRef<HTMLDivElement>(null);
  const closeTimeline = useRef<gsap.core.Timeline | null>(null);
  const revealTimeline = useRef<gsap.core.Timeline | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const portalCtx = useRef<{ origin: { x: number; y: number } } | null>(null);
  const washRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const discRef = useRef<HTMLDivElement>(null);
  const foldTrRef = useRef<HTMLSpanElement>(null);
  const foldBlRef = useRef<HTMLSpanElement>(null);
  const slipRef = useRef<HTMLDivElement>(null);
  const flatRef = useRef<HTMLDivElement>(null);

  const clearTimers = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    closeTimeline.current?.kill();
    revealTimeline.current?.kill();
    closeTimeline.current = null;
    revealTimeline.current = null;
  }, []);

  const setPortalClips = (x: number, y: number, r: number) => {
    ringRef.current?.style.setProperty("clip-path", `circle(${(r + 2.5).toFixed(1)}px at ${x.toFixed(1)}px ${y.toFixed(1)}px)`);
    discRef.current?.style.setProperty("clip-path", `circle(${r.toFixed(1)}px at ${x.toFixed(1)}px ${y.toFixed(1)}px)`);
  };

  const pinFoldStates = (foldTr: SVGElement | HTMLElement | null, foldBl: SVGElement | HTMLElement | null, hidden: boolean) => {
    if (foldTr) gsap.set(foldTr, hidden ? { opacity: 0, x: 34, y: -34 } : { opacity: 1, x: 0, y: 0 });
    if (foldBl) gsap.set(foldBl, hidden ? { opacity: 0, x: -34, y: 34 } : { opacity: 1, x: 0, y: 0 });
  };

  /* The portal owns the stage. Every non-product navigation is handled by the
     route sheet in template; there is no second full-screen stage. */
  const beginPortal = (product: string, nextPhase: "cover" | "reveal") => {
    const overlay = overlayRef.current;
    if (!overlay) return;
    overlay.dataset.portal = "on";
    overlay.dataset.product = product;
    overlay.dataset.phase = nextPhase;
  };

  const endPortal = () => {
    const overlay = overlayRef.current;
    if (!overlay) return;
    /* Hide synchronously before React commits idle; otherwise the dark stage
       can paint for one frame after the portal layers have faded out. */
    overlay.dataset.phase = "idle";
    delete overlay.dataset.portal;
    delete overlay.dataset.product;
  };

  const portalCoverForward = useCallback((origin: { x: number; y: number }, onComplete: () => void) => {
    const R = coverRadius(origin.x, origin.y);
    const proxy = { r: 0 };
    setPortalClips(origin.x, origin.y, 0);
    gsap.set(washRef.current, { opacity: 0 });
    gsap.set(ringRef.current, { opacity: 1 });
    gsap.set(discRef.current, { opacity: 1 });
    gsap.set(slipRef.current, { opacity: 0, y: 12 });
    pinFoldStates(foldTrRef.current, foldBlRef.current, true);
    const tl = gsap.timeline({ onComplete });
    tl.to(proxy, { r: R, duration: 0.30, ease: "power2.in", onUpdate: () => setPortalClips(origin.x, origin.y, proxy.r) }, 0)
      .to(washRef.current, { opacity: 1, duration: 0.12, ease: "power1.out" }, 0)
      .to(foldTrRef.current, { opacity: 1, x: 0, y: 0, duration: 0.18, ease: "power2.out" }, 0.06)
      .to(foldBlRef.current, { opacity: 1, x: 0, y: 0, duration: 0.18, ease: "power2.out" }, 0.10)
      .to(slipRef.current, { opacity: 1, y: 0, duration: 0.16, ease: "power2.out" }, 0.10);
    return tl;
  }, []);

  const portalReveal = useCallback((origin: { x: number; y: number }, onComplete: () => void) => {
    const R = coverRadius(origin.x, origin.y);
    const proxy = { r: R };
    setPortalClips(origin.x, origin.y, R);
    gsap.set(washRef.current, { opacity: 1 });
    gsap.set(slipRef.current, { opacity: 1, y: 0 });
    pinFoldStates(foldTrRef.current, foldBlRef.current, false);
    const tl = gsap.timeline({ onComplete });
    tl.to(slipRef.current, { opacity: 0, duration: 0.10, ease: "power1.out" }, 0)
      .to(foldTrRef.current, { opacity: 0, x: 34, y: -34, duration: 0.14, ease: "power2.in" }, 0)
      .to(foldBlRef.current, { opacity: 0, x: -34, y: 34, duration: 0.14, ease: "power2.in" }, 0.02)
      .to(proxy, { r: R * 1.45 + 80, duration: 0.40, ease: "power2.out", onUpdate: () => setPortalClips(origin.x, origin.y, proxy.r) }, 0)
      .to(ringRef.current, { opacity: 0, duration: 0.12, ease: "power1.in" }, 0.02)
      .to(washRef.current, { opacity: 0, duration: 0.20, ease: "power1.in" }, 0.10)
      .to(discRef.current, { opacity: 0, duration: 0.24, ease: "power1.out" }, 0.14);
    return tl;
  }, []);

  /* Reduced Motion keeps only a short opacity crossfade: no ring, fold or
     title-card motion. */
  const portalCrossfade = useCallback((onComplete: () => void) => {
    const tl = gsap.timeline({ onComplete });
    gsap.set(flatRef.current, { opacity: 0 });
    tl.to(flatRef.current, { opacity: 1, duration: 0.15, ease: "linear" });
    return tl;
  }, []);

  const finalize = useCallback(() => {
    closeTimeline.current = null;
    revealTimeline.current = null;
    timers.current = [];
    portalCtx.current = null;
    endPortal();
    setPhase("idle");
    origin.current = null;
    setWorld("");
  }, []);

  const reveal = useCallback(() => {
    pendingReveal = null;
    clearTimers();
    focusPending.current = true;
    const portal = portalCtx.current;
    if (!portal) {
      finalize();
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce") {
      finalize();
      return;
    }
    setPhase("reveal");
    if (overlayRef.current) overlayRef.current.dataset.phase = "reveal";
    revealTimeline.current = portalReveal(portal.origin, finalize);
  }, [clearTimers, finalize, portalReveal]);

  useEffect(() => () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);

  /* A root-template remount carries the covered portal across the route
     boundary. Open it before paint with the same product and origin. */
  useLayoutEffect(() => {
    const pending = pendingReveal;
    if (!pending || pending.from === pathname || phase !== "idle") return;
    pendingReveal = null;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce") {
      requestAnimationFrame(focusWorldTarget);
      window.dispatchEvent(new CustomEvent("ephemora:world-transition", { detail: { active: false } }));
      return;
    }
    portalCtx.current = { origin: pending.origin };
    beginPortal(pending.product, "reveal");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setWorld(pending.world);
    markArrivalChoreo();
    setPhase("reveal");
    revealTimeline.current = portalReveal(pending.origin, () => {
      focusPending.current = true;
      finalize();
    });
  }, [pathname, phase, finalize, portalReveal]);

  useLayoutEffect(() => {
    if (phase === "cover" && origin.current !== null && pathname !== origin.current) {
      markArrivalChoreo();
      reveal();
    }
  }, [pathname, phase, reveal]);

  useEffect(() => {
    if (phase !== "idle" || !focusPending.current) return;
    focusPending.current = false;
    const frame = requestAnimationFrame(() => {
      const dialog = document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
      if (dialog) {
        const target = dialog.querySelector<HTMLElement>(
          'button:not([disabled]):not([aria-hidden="true"]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]',
        ) ?? dialog;
        focusWithFallback(target);
      } else {
        const main = document.querySelector<HTMLElement>("main");
        const target = main && !main.hasAttribute("inert")
          ? document.querySelector<HTMLElement>("[data-world-focus]") ?? main
          : document.querySelector<HTMLElement>("[data-cover-enter]");
        focusWithFallback(target);
      }
      navigationRequested.current = false;
      window.dispatchEvent(new CustomEvent("ephemora:world-transition", { detail: { active: false } }));
    });
    return () => cancelAnimationFrame(frame);
  }, [phase, pathname]);

  const goToWorld = useCallback((href: string, nextWorld: string, opts?: { portal?: boolean; origin?: { x: number; y: number } }) => {
    if (phase !== "idle" || navigationRequested.current) return;
    const product = productWorldIdFromHref(href);
    const portalOrigin = opts?.origin;

    /* Ordinary internal links belong to the route sheet in template.tsx.
       This fallback is only for a direct programmatic caller. */
    if (!opts?.portal || !portalOrigin || !product) {
      beginScrollCalmWindow();
      router.push(href);
      return;
    }

    clearTimers();
    navigationRequested.current = true;
    stampWorldNavigation();
    recordNavPush(href);
    beginScrollCalmWindow();
    pushScrollPending = true;
    origin.current = pathname;
    pendingReveal = { from: pathname, world: nextWorld, mode: "portal", product, origin: portalOrigin };
    portalCtx.current = { origin: portalOrigin };
    focusPending.current = true;
    window.dispatchEvent(new CustomEvent("ephemora:world-transition", { detail: { active: true } }));
    beginPortal(product, "cover");

    const reduced =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.dataset.motion === "reduce";
    flushSync(() => {
      setWorld(nextWorld);
      setPhase("cover");
    });
    closeTimeline.current = reduced
      ? portalCrossfade(() => {
          requestAnimationFrame(() => requestAnimationFrame(() => router.push(href)));
        })
      : portalCoverForward(portalOrigin, () => {
          requestAnimationFrame(() => requestAnimationFrame(() => router.push(href)));
        });

    /* Never trap the visitor behind an inert overlay if routing fails. */
    timers.current.push(setTimeout(() => {
      if (overlayRef.current?.dataset.phase === "cover") reveal();
    }, 2200));
  }, [clearTimers, pathname, phase, portalCoverForward, portalCrossfade, reveal, router]);

  return (
    <WorldTransitionContext.Provider value={{ goToWorld }}>
      <div className="contents" data-world-phase={phase} inert={phase !== "idle"}>
        {children}
      </div>
      <div ref={overlayRef} className="world-transition" data-phase={phase} aria-hidden="true">
        <div className="world-transition__portal">
          <div ref={washRef} className="world-transition__wash" />
          <div ref={ringRef} className="world-transition__ring" />
          <div ref={discRef} className="world-transition__disc">
            <span ref={foldTrRef} className="world-transition__foldC world-transition__foldC--tr" />
            <span ref={foldBlRef} className="world-transition__foldC world-transition__foldC--bl" />
            <div ref={slipRef} className="world-transition__slip">
              <span className="world-transition__slipName">{world}</span>
              <span className="world-transition__slipRule" />
              <span className="world-transition__slipMeta">Record · Filed 2026</span>
            </div>
          </div>
          <div ref={flatRef} className="world-transition__flat" />
        </div>
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {phase === "cover" ? `Opening ${world}` : phase === "reveal" ? `${world || "World"} ready` : ""}
      </p>
    </WorldTransitionContext.Provider>
  );
}

type WorldLinkProps = Omit<ComponentProps<typeof Link>, "href" | "onClick"> & {
  href: string;
  world: string;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
};

export function WorldLink({ href, world, onClick, ...props }: WorldLinkProps) {
  const transition = useContext(WorldTransitionContext);
  const product = productWorldIdFromHref(href);
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (
      !transition ||
      !product ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      (props.target && props.target !== "_self") ||
      props.download ||
      props["aria-current"] === "page"
    ) return;

    /* Non-product links intentionally fall through to the document-level
       route-sheet handler. Only product entries claim the click here. */
    event.preventDefault();
    let origin: { x: number; y: number };
    if (event.detail === 0 || (event.clientX === 0 && event.clientY === 0)) {
      const rect = event.currentTarget.getBoundingClientRect();
      origin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    } else {
      origin = { x: event.clientX, y: event.clientY };
    }
    transition.goToWorld(href, world, { portal: true, origin });
  };

  return <Link {...props} href={href} onClick={handleClick} data-portal-link={product ? "" : undefined} prefetch={false} />;
}
