"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import gsap from "gsap";
import { WorldTransitionProvider, worldTransitionRecent, clearWorldTransitionRecent, beginScrollCalmWindow, labelForPath, recordNavPush, markPushScrollPending, consumePushScrollPending, journalScrollNow, resolvePopLanding, hashPopScrollTarget, markArrivalChoreo } from "@/components/WorldTransition";

/* Module state survives template remounts (client navigation re-instantiates
   the template but keeps this module alive). It carries the cover→reveal
   hand-off across the route boundary. */
let direction: "forward" | "back" = "forward";
let destinationLabel = "";
let covering = false;
let routeFocusPending = false;
let sheetTimeline: gsap.core.Timeline | null = null;

/* A window flag (not a module flag) survives React StrictMode's double effect
   invocation in dev, so a hard load never plays a reveal on first paint. */
function isFirstBoot(): boolean {
  const w = window as unknown as Record<string, boolean | undefined>;
  if (w.__ephemoraRouteSheetBooted) return false;
  w.__ephemoraRouteSheetBooted = true;
  return true;
}

const tidy = (path: string) => (path.length > 1 ? path.replace(/\/+$/, "") : path);

/* Legal records are reference documents: their incoming hero stays quiet,
   while the shared route sheet still arbitrates every internal navigation. */
const isRecordRoute = (path: string) => {
  const clean = tidy(path);
  return clean === "/licenses" || clean === "/privacy";
};

function focusRouteTarget() {
  const dialog = document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
  const main = document.querySelector<HTMLElement>("main");
  const target = dialog
    ? dialog.querySelector<HTMLElement>('button:not([disabled]), a[href], [tabindex="0"]') ?? dialog
    : document.querySelector<HTMLElement>("[data-world-focus]") ?? main;
  if (!target || target.hasAttribute("inert")) return;
  const added = !target.hasAttribute("tabindex");
  if (added) target.setAttribute("tabindex", "-1");
  target.focus({ preventScroll: true });
  if (added) target.addEventListener("blur", () => target.removeAttribute("tabindex"), { once: true });
}

/** usePathname() is basePath-free; location.pathname is not. Their difference
 *  is the deployed basePath (the SITE_BASE pathname in production builds,
 *  "" for a domain-root site and in dev), derived rather than hardcoded. */
function basePathFor(currentPath: string): string {
  const locationPath = tidy(window.location.pathname);
  const current = tidy(currentPath);
  if (current === "/") return locationPath === "/" ? "" : locationPath;
  if (locationPath.endsWith(current)) {
    return locationPath.slice(0, locationPath.length - current.length);
  }
  return "";
}

export default function Template({ children }: { children: React.ReactNode }) {
  const sheet = useRef<HTMLDivElement>(null);
  const initialBoot = useRef<boolean | null>(null);
  const lastRevealPath = useRef<string | null>(null);
  const pathname = usePathname();
  const router = useRouter();

  /* Universal cover for ordinary <Link> navigation (home → world, home →
     playground, playground → home). Product pages own a provider overlay and
     are deliberately left to WorldTransition. */
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (
        covering ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      /* Portal links (Teil II) own their transition: WorldTransition plays
         the ring portal from the click point, this sheet stays out. */
      if (anchor.closest("[data-portal-link]")) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;
      const raw = anchor.getAttribute("href") ?? "";
      if (!raw || raw.startsWith("#") || /^(mailto:|tel:|javascript:|data:|https?:|\/\/)/i.test(raw)) return;
      /* The WorldTransition provider now lives at template level, so its
         overlay is always in the document; step aside only while it is
         actively covering (cover/reveal). Idle overlays must not silence the
         universal route sheet for ordinary links (product↔product, home↔
         playground keep today's sheet). */
      const worldOverlay = document.querySelector<HTMLElement>(".world-transition");
      if (worldOverlay?.dataset.phase && worldOverlay.dataset.phase !== "idle") return;

      let url: URL;
      try {
        url = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      const samePage = tidy(url.pathname) === tidy(window.location.pathname);
      if (samePage && !url.search) return;

      const base = basePathFor(pathname);
      let dest = url.pathname;
      if (base && (dest === base || dest.startsWith(`${base}/`))) dest = dest.slice(base.length) || "/";
      const target = `${dest}${url.search}${url.hash}`;

      /* This handler owns ordinary sheet navigations. Clear a previous
         portal stamp so a quick Back click cannot suppress the reveal. */
      clearWorldTransitionRecent();
      direction = dest === "/" ? "back" : "forward";
      destinationLabel = labelForPath(dest);
      routeFocusPending = true;
      recordNavPush(target);
      /* Ankerloses Vorwärtsziel beginnt oben; mit Hash scrollt der Commit zum
         Ankerelement (Link-Verhalten). */
      markPushScrollPending(!url.hash);

      event.preventDefault();
      covering = true;
      /* Any scroll the browser or the router applies around the upcoming
         commit must land instantly, not as a smooth glide. */
      beginScrollCalmWindow();
      window.dispatchEvent(new CustomEvent("ephemora:world-transition", { detail: { active: true } }));

      /* Reduced: OS-Flag oder In-Page-Präferenz (Motion-Toggle). */
      const reduced =
        window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
        document.documentElement.dataset.motion === "reduce";
      if (reduced || !sheet.current) {
        covering = false;
        router.push(target);
        return;
      }

      const el = sheet.current;
      const label = el.querySelector<HTMLElement>(".world-transition__route-label");
      const rule = el.querySelector<HTMLElement>(".world-transition__route-rule");
      const kicker = el.querySelector<HTMLElement>(".world-transition__route-kicker");
      const seal = el.querySelector<HTMLElement>(".world-transition__route-seal");
      if (label) label.textContent = destinationLabel;
      el.style.display = "block";
      el.style.pointerEvents = "auto";
      /* will-change nur solange das Sheet sichtbar ist (Haus-Standard:
         keine Permanent-Layer). */
      el.style.willChange = "transform, opacity";
      sheetTimeline?.kill();

      gsap.set(el, {
        scaleY: 1,
        yPercent: direction === "back" ? 101 : -101,
        rotationX: 0,
        opacity: 1,
        transformOrigin: direction === "forward" ? "top center" : "bottom center",
      });
      gsap.set(label, { opacity: 0, y: 8 });
      gsap.set(rule, { opacity: 0, scaleX: 0, transformOrigin: "left center" });
      if (kicker) gsap.set(kicker, { opacity: 0, y: 6 });
      if (seal) gsap.set(seal, { opacity: 0, scale: 0.62, rotation: -22, transformOrigin: "center center" });
      sheetTimeline = gsap.timeline({ onComplete: () => router.push(target) });
      sheetTimeline
        .to(el, { yPercent: 0, duration: 0.24, ease: "power3.inOut" }, 0)
        .to(kicker ?? [], { opacity: 1, y: 0, duration: 0.14, ease: "power2.out" }, 0.06)
        .to(label, { opacity: 1, y: 0, duration: 0.16, ease: "power2.out" }, 0.08)
        .to(rule, { opacity: 1, scaleX: 1, duration: 0.16, ease: "power2.out" }, 0.10)
        .to(seal ?? [], { opacity: 1, scale: 1, rotation: -8, duration: 0.18, ease: "back.out(1.7)" }, 0.12);

      window.setTimeout(() => { covering = false; }, 2200);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [pathname, router]);

  // Native fragment entries lose Next's history state; keep Back/Forward restorable.
  useEffect(() => {
    const onHashClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      const raw = anchor?.getAttribute("href") ?? "";
      if (!anchor || !raw.startsWith("#") || (anchor.target && anchor.target !== "_self")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname !== window.location.pathname || url.search !== window.location.search) return;
      let id = url.hash.slice(1);
      try { id = decodeURIComponent(id); } catch {}
      const target = id ? document.getElementById(id) : null;
      if (!target) return;

      event.preventDefault();
      const oldURL = window.location.href;
      if (url.hash !== window.location.hash) {
        /* Auch Hash-Einträge wandern in die Navigations-Spur — sonst läfe ihr
           Zurück ins leere Scroll-Journal. */
        recordNavPush(`${url.pathname}${url.search}`);
        window.history.pushState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
      }
      target.scrollIntoView({ block: "start", behavior: "auto" });
      const addedTabIndex = !target.hasAttribute("tabindex");
      if (addedTabIndex) target.setAttribute("tabindex", "-1");
      target.focus({ preventScroll: true });
      if (addedTabIndex) target.addEventListener("blur", () => target.removeAttribute("tabindex"), { once: true });
      window.dispatchEvent(new HashChangeEvent("hashchange", { oldURL, newURL: url.href }));
    };
    document.addEventListener("click", onHashClick, true);
    return () => document.removeEventListener("click", onHashClick, true);
  }, []);

  useEffect(() => {
    /* Scroll-Vertrag (Jury-Anforderung):
       - Neuladen beginnt immer oben — der Browser stellt sonst die alte
         Position wieder her (scrollRestoration auto), was auf der
         Startseite wie den Produktseiten mitten im Inhalt landet.
       - Vorwärts-Wechsel (Startseite → Produkt, Produkt → Produkt) beginnen
         oben (Push-Flag, angewandt im Reveal-Effekt unten).
       - Browser zurück/vor kehrt an die Position des Eintrags zurück; die
         Position journaled die Navigations-Spur in WorldTransition (das
         history.state überlebt Nexts eigene State-Pflege nicht), angewandt
         nach dem Commit im Reveal-Effekt. */
    window.history.scrollRestoration = "manual";
    let queued = false;
    const onScroll = () => {
      if (!queued) {
        queued = true;
        requestAnimationFrame(() => {
          queued = false;
          journalScrollNow();
        });
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    journalScrollNow();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onPop = () => {
      /* Routenwechselnde Pops löst der Reveal-Effekt auf (resolvePopLanding) —
         Next rendert die Zielseite in dieser Version, BEVOR Anwendungs-
         popstates feuern, dort ist der Zeitpunkt verlässlich. Übrig bleiben
         reine Hash-Pops: derselbe Pfad, kein Reveal — hier direkt anwenden. */
      const y = hashPopScrollTarget(window.location.pathname);
      if (y !== null) {
        beginScrollCalmWindow();
        window.scrollTo({ top: y, behavior: "instant" });
      }
    };
    const onRouteSheetCover = (event: Event) => {
      const detail = (event as CustomEvent<{ direction?: "forward" | "back"; label?: string }>).detail;
      direction = detail.direction ?? "back";
      destinationLabel = detail.label ?? "Ephemora";
      routeFocusPending = true;
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("ephemora:route-sheet-cover", onRouteSheetCover);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("ephemora:route-sheet-cover", onRouteSheetCover);
    };
  }, []);

  /* Reveal: the incoming sheet starts fully covering and leaves in the
     opposite direction to its arrival. Back-navigation lifts the sheet off
     the bottom edge with a slight corner tilt; forward collapses it upward. */
  useLayoutEffect(() => {
    covering = false;
    const el = sheet.current;
    if (!el) return;
    const previousPath = lastRevealPath.current;
    const recordNavigation = isRecordRoute(pathname) || (previousPath !== null && isRecordRoute(previousPath));

    /* Pop-Auflösung VOR dem Seed: bei Pops rendert Next die Zielseite, bevor
       Anwendungspopstates feuern — Richtung und Zielposition müssen hier am
       Commit gezogen werden. null = Push-Landing (Spur-Kopf stimmt schon). */
    const popLanding = resolvePopLanding(pathname);
    if (popLanding) direction = popLanding.direction;

    /* Erste Navigation INNERHALB derselben Template-Instanz (z. B. Welt → Welt:
       gleiche Root-Segment-Ebene, kein Remount) — das Boot-Gate gilt nur für
       den allerersten Paint, sonst bleibt das Sheet beim Commit hart stehen
       und die Ankunft poppt ohne Reveal herein. */
    if (lastRevealPath.current !== null && lastRevealPath.current !== pathname) {
      initialBoot.current = false;
    }
    /* Seed der Pop-Spur: der erste Pfad der Sitzung ist der linke Anker,
       damit ein späterer Forward-Pop (nach Back) seinen Nachbarn findet.
       recordNavPush ist idempotent — ein bereits registrierter Spur-Kopf
       (Push-Landing) wird nicht dupliziert. */
    if (lastRevealPath.current === null) recordNavPush(pathname);
    lastRevealPath.current = pathname;

    const overlay = document.querySelector<HTMLElement>(".world-transition");
    const providerActive = overlay?.dataset.phase === "cover" || overlay?.dataset.phase === "reveal";
    // StrictMode replays the effect; the first page must not steal keyboard focus.
    initialBoot.current ??= isFirstBoot();
    if (!initialBoot.current) {
      /* Ankunfts-Choreografie (Lehre 1): die Helden-Elemente der Zielseite
         drucken sich, WÄHREND das Blatt hebt. Vor jedem Reveal gesetzt —
         das CSS gated Reduced Motion selbst. Record-Seiten bleiben stumm. */
      if (!recordNavigation) markArrivalChoreo();
      /* Scroll-Vertrag der Ankunft — vor jedem Reveal/Skip-Zweig, damit auch
         Welt→Welt (Provider-Overlay aktiv, Sheet-Zweig darunter übersprungen)
         und Reduced-Motion-Landungen ihn bekommen:
         Pop → journales Ziel des Eintrags, ankerloser Push → Seitenanfang. */
      beginScrollCalmWindow();
      if (popLanding) {
        window.scrollTo({ top: popLanding.scrollY, behavior: "instant" });
      } else if (consumePushScrollPending()) {
        window.scrollTo({ top: 0, behavior: "instant" });
      }
    }
    if (!initialBoot.current) beginScrollCalmWindow();
    const skip =
      initialBoot.current ||
      providerActive ||
      (worldTransitionRecent() && !popLanding) ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.dataset.motion === "reduce";
    if (skip) {
      el.style.display = "none";
      el.style.pointerEvents = "none";
      el.style.willChange = "";
      if (routeFocusPending && !initialBoot.current) {
        routeFocusPending = false;
        requestAnimationFrame(() => {
          focusRouteTarget();
          window.dispatchEvent(new CustomEvent("ephemora:world-transition", { detail: { active: false } }));
        });
      }
      return;
    }

    const label = el.querySelector<HTMLElement>(".world-transition__route-label");
    const rule = el.querySelector<HTMLElement>(".world-transition__route-rule");
    const kicker = el.querySelector<HTMLElement>(".world-transition__route-kicker");
    const seal = el.querySelector<HTMLElement>(".world-transition__route-seal");
    /* History pops arrive here without a click handler having set a label,
       so always derive it from the route that actually landed. */
    destinationLabel = labelForPath(pathname);
    if (label) label.textContent = destinationLabel;
    el.style.display = "block";
    el.style.pointerEvents = "auto";
    el.style.willChange = "transform, opacity";
    sheetTimeline?.kill();
    gsap.set(el, {
      scaleY: 1,
      yPercent: 0,
      rotationX: 0,
      opacity: 1,
      transformOrigin: direction === "forward" ? "top center" : "bottom center",
    });
    gsap.set(label, { opacity: 1, y: 0 });
    gsap.set(rule, { opacity: 1, scaleX: 1 });
    if (kicker) gsap.set(kicker, { opacity: 1, y: 0 });
    if (seal) gsap.set(seal, { opacity: 1, scale: 1, rotation: -8 });

    sheetTimeline = gsap.timeline({
      onComplete: () => {
        el.style.display = "none";
        el.style.pointerEvents = "none";
        el.style.willChange = "";
        routeFocusPending = false;
        window.dispatchEvent(new CustomEvent("ephemora:world-transition", { detail: { active: false } }));
        focusRouteTarget();
      },
    });

    if (direction === "forward") {
      sheetTimeline
        .to([kicker, label, rule, seal].filter(Boolean), { opacity: 0, y: -8, duration: 0.14, ease: "power2.out" }, 0)
        .to(rule, { scaleX: 0, duration: 0.14, ease: "power2.out" }, 0)
        .to(el, { scaleY: 0, duration: 0.42, ease: "power3.inOut" }, 0.04);
    } else {
      /* Das Blatt bleibt bis zum Schluss DECKEND und gleitet nur raus —
         Papier wird nicht transparent (der halbtransparente Grau-Schleier
         beim alten Lift las die Ankunft wie ein Overlay-Fade lesen). */
      sheetTimeline
        .to([kicker, label, rule, seal].filter(Boolean), { opacity: 0, duration: 0.12, ease: "power2.out" }, 0)
        .to(el, { yPercent: 102, rotationX: -3, duration: 0.44, ease: "power3.inOut" }, 0.04);
    }
    return () => { sheetTimeline?.kill(); };
  }, [pathname]);

  return (
    <WorldTransitionProvider>
      {children}
      <div
        ref={sheet}
        aria-hidden
        data-route-sheet
        style={{ display: "none" }}
        className="world-transition__route-sheet"
      >
        <span className="world-transition__route-mark">
          <span className="world-transition__route-kicker">EPHEMØRA</span>
          <strong className="world-transition__route-label" />
          <span className="world-transition__route-rule" />
          <span className="world-transition__route-seal" aria-hidden="true">Ø</span>
        </span>
      </div>
    </WorldTransitionProvider>
  );
}
