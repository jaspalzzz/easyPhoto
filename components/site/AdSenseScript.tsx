"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { isAdSenseExcludedPath, isPrivateAdFreePath } from "@/lib/adExclusions";
import { ADSENSE_CLIENT } from "@/lib/site";

export { ADSENSE_CLIENT };
const CMP_PUBLISHER = "pub-8825078307302402";

export function adsEnabled(): boolean {
  return process.env.NEXT_PUBLIC_ADSENSE_ENABLED === "true";
}

/**
 * Local layout review (NEXT_PUBLIC_ADSENSE_PREVIEW=true): every slot draws a
 * labelled box and Google's scripts are never loaded. Never set it in
 * Cloudflare; test/adsenseExport.test.ts checks production builds.
 */
export function adsPreview(): boolean {
  return process.env.NEXT_PUBLIC_ADSENSE_PREVIEW === "true";
}

/**
 * A visitor who reaches a private page (ID documents, PDFs, legal pages) by an
 * in-site link keeps the previous page's document, so an ad script loaded
 * there would still be running. A fresh load drops it, which is what the
 * privacy policy promises for these pages. Hand-offs into private tools come
 * only from other private tools, which never load the script, so no handed-over
 * file is lost to the reload.
 */
function useFreshDocumentOnPrivatePages(pathname: string) {
  React.useEffect(() => {
    if (!isPrivateAdFreePath(pathname)) return;
    if (document.querySelector('script[src*="adsbygoogle.js"]')) window.location.reload();
  }, [pathname]);
}

export function AdSenseScript() {
  const pathname = usePathname() || "/";
  useFreshDocumentOnPrivatePages(pathname);

  if (adsPreview() || !adsEnabled() || isAdSenseExcludedPath(pathname)) return null;

  return (
    <>
      {/* React 19 hoists these eligible-route-only hints into the document head. */}
      <link
        rel="preconnect"
        href="https://pagead2.googlesyndication.com"
        crossOrigin="anonymous"
      />
      <link rel="dns-prefetch" href="https://googleads.g.doubleclick.net" />

      {/* Keep the CMP first in exported source so Google's consent handshake is
          available before the asynchronous AdSense tag initializes. */}
      <script
        async
        src={`https://fundingchoicesmessages.google.com/i/${CMP_PUBLISHER}?ers=1`}
      />
      <script
        async
        src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`}
        crossOrigin="anonymous"
      />
    </>
  );
}

/** A side rail is 160 px wide; it shows only where the empty margin fits it. */
const SIDE_RAIL_WIDTH = 160;
const SIDE_RAIL_GAP = 16;

/**
 * Width of the empty margin beside the widest content block on the page.
 * Fixed-position strips (the blog's reading-progress bar) span the screen but
 * are not content, so they are skipped.
 */
function sideMargin(): number {
  const blocks = document.querySelectorAll<HTMLElement>("main .container, main > *");
  let widest = 0;
  blocks.forEach((el) => {
    if (getComputedStyle(el).position === "fixed") return;
    widest = Math.max(widest, el.getBoundingClientRect().width);
  });
  return (document.documentElement.clientWidth - widest) / 2;
}

/**
 * Local preview of the two Auto ads formats switched on in AdSense (owner, 2 Dec
 * 2026): the anchor bar on phones and the side rails on wide screens. Google
 * places the real ones itself, and shows a side rail only in an empty margin
 * wide enough for it; the preview follows the same rule, so it never covers
 * the page.
 */
export function AutoAdsPreview() {
  const pathname = usePathname() || "/";
  const active = adsPreview() && !isAdSenseExcludedPath(pathname);
  const [railsFit, setRailsFit] = React.useState(false);

  React.useEffect(() => {
    if (!active) return;
    const update = () => setRailsFit(sideMargin() >= SIDE_RAIL_WIDTH + 2 * SIDE_RAIL_GAP);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [active, pathname]);

  if (!active) return null;
  const box =
    "pointer-events-none fixed z-50 flex items-center justify-center rounded-md border-2 border-dashed border-amber-400 bg-amber-50/95 p-2 text-center text-xs font-medium text-amber-900";
  return (
    <>
      <div aria-hidden className={`${box} inset-x-0 bottom-0 h-[60px] rounded-none md:hidden`} data-anchor-status="displayed">
        Ad preview · Auto ads anchor (mobile)
      </div>
      {railsFit && (
        <>
          <div aria-hidden className={`${box} left-4 top-32 h-[600px] w-[160px]`}>
            Ad preview · Auto ads side rail
          </div>
          <div aria-hidden className={`${box} right-4 top-32 h-[600px] w-[160px]`}>
            Ad preview · Auto ads side rail
          </div>
        </>
      )}
    </>
  );
}
