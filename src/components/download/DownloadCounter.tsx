"use client";

import { useEffect, useState } from "react";

/* Live-Download-Zähler für EPHEMORA TRACE.

   Liest die öffentlichen Asset-Zähler (download_count) des neuesten Releases
   über die GitHub-API — read-only, unauthentifiziert, ohne eigene Cookies oder
   Tracking. Die Zahl gehört GitHub, nicht uns: dieser Zähler erfindet nichts
   und glättet nichts. Existiert das Release (noch) nicht, zeigt der Slot eine
   ehrliche Hinweiszeile statt einer Zahl; bei Netz- oder Rate-Limit-Fehlern
   bleibt er komplett unsichtbar — kein Ersatzwert, kein Platzhalter-Claim. */

const RELEASES_API = "https://api.github.com/repos/Ephemora/trace/releases/latest";

/* Modulweiter Cache: ein Abruf pro Seitenlebenszeit, auch bei Client-
   Navigation zwischen den Seiten. undefined = noch nicht gelöst. */
type CounterState =
  | { status: "loading" }
  | { status: "pending" }   /* Release existiert (noch) nicht — Slot mit Hinweis. */
  | { status: "hidden" }    /* Netz-/Rate-Limit-Fehler — gar nichts zeigen. */
  | { status: "live"; count: number };

let resolved: CounterState | undefined;

export default function DownloadCounter({ className }: { className?: string }) {
  const [state, setState] = useState<CounterState>(
    resolved ?? { status: "loading" },
  );

  useEffect(() => {
    if (resolved) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(RELEASES_API, {
          headers: { Accept: "application/vnd.github+json" },
        });
        if (res.status === 404) {
          /* Release (noch) nicht öffentlich: Slot zeigen, Zahl ehrlich
             aussparen — der Zähler erscheint automatisch mit dem Release. */
          resolved = { status: "pending" };
          if (!cancelled) setState(resolved);
          return;
        }
        if (!res.ok) throw new Error(`github api responded ${res.status}`);
        const release: unknown = await res.json();
        const assets = (release as { assets?: unknown }).assets;
        if (!Array.isArray(assets)) throw new Error("release has no assets");
        const total = assets.reduce<number>((sum, asset) => {
          const value = (asset as { download_count?: unknown }).download_count;
          return typeof value === "number" ? sum + value : sum;
        }, 0);
        if (!Number.isFinite(total) || total <= 0) throw new Error("no download counts");
        resolved = { status: "live", count: total };
        if (!cancelled) setState(resolved);
      } catch {
        /* Netz-/Rate-Limit-Fehler: Zähler bleibt unsichtbar — keine
           Ersatzzahl, kein Platzhalter-Claim. */
        resolved = { status: "hidden" };
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.status === "loading" || state.status === "hidden") return null;
  if (state.status === "pending") {
    return (
      <p className={className}>
        Download counter goes live with the first public release on GitHub.
      </p>
    );
  }
  return (
    <p className={className}>
      <strong>{state.count.toLocaleString("en-US")}</strong> downloads of the current release — counted by GitHub
    </p>
  );
}
