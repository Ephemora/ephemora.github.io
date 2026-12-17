import { publicAssetPath } from "@/lib/site";

/* Shared download CTA for EPHEMORA TRACE (desktop app).

   One anchor to the OS-detecting download page plus a tiny inline script that
   rewrites the label to the visitor's platform ("Download for macOS" …).
   Without JavaScript the static fallback label stays — the download page
   performs the OS detection anyway, so no visitor hits a dead end.

   The script is idempotent and intentionally dependency-free: it is emitted
   directly after the anchor, runs synchronously while the HTML parses (no
   label flicker), and only touches [data-os-download] elements. Mobile
   user agents keep the fallback label — desktop installers do not apply. */

export const DOWNLOAD_PAGE_PATH = "download.html";

/** Latest public release of TRACE; per-OS assets are resolved by download.html. */
export const TRACE_RELEASES_URL = "https://github.com/Ephemora/Trace/releases/latest";

const OS_LABEL_SCRIPT = `(function(){try{var ua=navigator.userAgent||"";if(/iPhone|iPad|Android|Mobile/i.test(ua))return;var os=null;if(/Mac/i.test(ua))os="macOS";else if(/Win/i.test(ua))os="Windows";else if(/Linux|X11|CrOS/i.test(ua))os="Linux";if(!os)return;var n=document.querySelectorAll("[data-os-download]");for(var i=0;i<n.length;i++){n[i].textContent="Download for "+os;}}catch(e){}})();`;

export default function DownloadCta({
  className,
  fallbackLabel = "Download TRACE",
}: {
  className: string;
  /** Label for crawlers and visitors without JavaScript. */
  fallbackLabel?: string;
}) {
  return (
    <>
      {/* suppressHydrationWarning: das Inline-Script setzt das OS-Label noch
          vor dem ersten Paint — ohne die Unterdrückung meldet React #418
          (Text-Mismatch) und revertiert das Label bei der Hydration. Der
          Anchor-Text ist der eine bewusst client-bestimmte Text der Seite. */}
      <a className={className} href={publicAssetPath(DOWNLOAD_PAGE_PATH)} data-os-download="" suppressHydrationWarning>
        {fallbackLabel}
      </a>
      <script dangerouslySetInnerHTML={{ __html: OS_LABEL_SCRIPT }} />
    </>
  );
}
