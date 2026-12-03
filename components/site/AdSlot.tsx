"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { isAdSenseExcludedPath } from "@/lib/adExclusions";
import { watchAdFill } from "@/lib/adFill";
import { ADSENSE_CLIENT, adsEnabled, adsPreview } from "./AdSenseScript";

/**
 * One labelled AdSense unit. It renders nothing until ads are switched on
 * (NEXT_PUBLIC_ADSENSE_ENABLED=true) AND the owner has created that slot's ad
 * unit in AdSense and set its id in Cloudflare (see SLOTS below), so nothing
 * changes in the page until then. Auto ads (anchor and side rail only, owner
 * decision 2 Dec 2026) are configured in AdSense and need no code here.
 *
 * Placement rules (AdSense policy and the privacy policy): above or below the
 * tool and its result, never inside the upload, preview or download area, and
 * never on a page in lib/adExclusions.ts. Each placement is its own ad unit so
 * AdSense reports what each position earns.
 *
 * NEXT_PUBLIC_ADSENSE_PREVIEW=true (local builds only) draws a labelled box in
 * each slot instead of requesting an ad, to review the layout on localhost,
 * where AdSense serves nothing.
 */
export type AdPlacement =
  | "tool-top"
  | "tool-result"
  | "tool-content"
  | "article-top"
  | "article-mid"
  | "article-end"
  | "exam-top"
  | "exam-mid"
  | "hub"
  | "hub-side"
  | "passport-mid"
  | "passport-lower"
  | "passport-side"
  | "passport-hero"
  | "page-side"
  | "article-side"
  | "tools-hub-mid";

/**
 * banner: a fixed 320×100 (phones) / 728×90 (wider) unit, used above a tool so
 * the tool stays on the first screen and the reserved space never jumps.
 * responsive: Google picks the size for the width available.
 * in-article: Google's native in-article format, between sections of a post
 * (owner, 2 Dec 2026); fluid height, full column width.
 * multiplex: the grid of recommended ads at the end of an article.
 * sidebar: a fixed 300×600 unit in a page's own desktop sidebar, where the
 * content is too wide for Google's side rails (the blog list).
 * skyscraper: a fixed 160×600 unit in the side margins of a wide screen
 * (SideAdFrame: passport page, tools, exam pages, lists and blog posts; owner
 * 3 Dec 2026).
 * rectangle: a fixed 300×250 unit filling a gap in a desktop layout (under the
 * passport page's maker card, owner 3 Dec 2026).
 */
type AdShape = "banner" | "responsive" | "in-article" | "multiplex" | "sidebar" | "skyscraper" | "rectangle";

interface SlotConfig {
  /** Read with a literal process.env access so Next inlines it at build. */
  id: string | undefined;
  shape: AdShape;
  /** Name of the ad unit in AdSense, shown only in the local preview. */
  unitName: string;
}

export const SLOTS: Record<AdPlacement, SlotConfig> = {
  "tool-top": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_TOOL_TOP, shape: "banner", unitName: "Tool-Top" },
  "tool-result": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_TOOL_RESULT, shape: "responsive", unitName: "Tool-Result" },
  "tool-content": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_TOOL_CONTENT, shape: "responsive", unitName: "Tool-Content" },
  "article-top": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_ARTICLE_TOP, shape: "in-article", unitName: "Article-Top (In-article)" },
  "article-mid": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_ARTICLE_MID, shape: "in-article", unitName: "Article-Mid (In-article)" },
  "article-end": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_ARTICLE_END, shape: "multiplex", unitName: "Article-End (Multiplex)" },
  "exam-top": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_EXAM_TOP, shape: "banner", unitName: "Exam-Top" },
  "exam-mid": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_EXAM_MID, shape: "responsive", unitName: "Exam-Mid" },
  hub: { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_HUB, shape: "responsive", unitName: "Hub-Feed" },
  "hub-side": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_HUB_SIDE, shape: "sidebar", unitName: "Blog-Sidebar" },
  "passport-mid": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_PASSPORT_MID, shape: "responsive", unitName: "Passport-Mid" },
  "passport-lower": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_PASSPORT_LOWER, shape: "responsive", unitName: "Passport-Lower" },
  "passport-side": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_PASSPORT_SIDE, shape: "skyscraper", unitName: "Passport-Side (160×600)" },
  "passport-hero": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_PASSPORT_HERO, shape: "rectangle", unitName: "Passport-Hero (300×250)" },
  "page-side": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_PAGE_SIDE, shape: "skyscraper", unitName: "Page-Side (160×600)" },
  "article-side": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_ARTICLE_SIDE, shape: "skyscraper", unitName: "Article-Side (160×600)" },
  "tools-hub-mid": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_TOOLS_HUB_MID, shape: "responsive", unitName: "Tools-Hub-Mid" },
};

/** Exact sizes for the banner shape (AdSense "exact size per screen width"). */
const BANNER_SIZE = "inline-block h-[100px] w-[320px] md:h-[90px] md:w-[728px]";

/** Exact size for the sidebar shape. */
const SIDEBAR_SIZE = "inline-block h-[600px] w-[300px]";

/** Exact size for the skyscraper shape. */
const SKYSCRAPER_SIZE = "inline-block h-[600px] w-[160px]";

/** Exact size for the rectangle shape. */
const RECTANGLE_SIZE = "inline-block h-[250px] w-[300px]";

/** Space held for a responsive unit, so the text below doesn't jump when it fills. */
const RESPONSIVE_MIN_HEIGHT = "min-h-[250px] md:min-h-[90px]";

/** A folded slot: no height or margin, but its width stays for a late ad. */
const FOLDED = "!my-0 max-h-0 overflow-hidden";

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

export function shapeAttributes(shape: AdShape): Record<string, string> {
  switch (shape) {
    case "banner":
    case "sidebar":
    case "skyscraper":
    case "rectangle":
      // Size comes from the fixed box classes below; Google fills exactly that box.
      return {};
    case "in-article":
      return { "data-ad-layout": "in-article", "data-ad-format": "fluid" };
    case "multiplex":
      return { "data-ad-format": "autorelaxed" };
    case "responsive":
      return { "data-ad-format": "auto", "data-full-width-responsive": "true" };
  }
}

/**
 * Whether a placement draws anything on this path: a real unit (ads on and its
 * id set) or, in a local preview build, a labelled box. Never on an excluded
 * page. Layouts that reserve room for a unit (SideAdFrame) ask this first.
 */
export function slotState(placement: AdPlacement, pathname: string): { show: boolean; preview: boolean } {
  const excluded = isAdSenseExcludedPath(pathname);
  const preview = adsPreview() && !excluded;
  const show = !preview && adsEnabled() && !!SLOTS[placement].id && !excluded;
  return { show, preview };
}

export function AdSlot({ placement, className = "" }: { placement: AdPlacement; className?: string }) {
  const pathname = usePathname() || "/";
  const { id, shape, unitName } = SLOTS[placement];
  const { show, preview } = slotState(placement, pathname);
  const insRef = React.useRef<HTMLModElement>(null);
  // True when Google has no ad for this slot or never answered (request
  // blocked), so the empty box and its label leave the page. The slot keeps
  // its width (zero height, not display:none) so an ad that arrives late
  // still has room to draw, and the watcher opens it again.
  const [folded, setFolded] = React.useState(false);

  React.useEffect(() => {
    const ins = insRef.current;
    if (!show || !ins) return;
    setFolded(false);
    let stopWatching: (() => void) | undefined;
    const request = () => {
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch (err) {
        // An ad that fails to fill is not an error for the visitor; log it.
        console.warn(`[ads] could not request the ${placement} ad`, err);
      }
      stopWatching = watchAdFill(ins, setFolded);
    };
    // AdSense refuses a unit with no width ("No slot size for
    // availableWidth=0"), e.g. in a hidden tab or a collapsed section, so wait
    // until the slot is laid out before asking for an ad.
    if (ins.offsetWidth > 0) {
      request();
      return () => stopWatching?.();
    }
    const observer = new ResizeObserver(() => {
      if (ins.offsetWidth > 0) {
        observer.disconnect();
        request();
      }
    });
    observer.observe(ins);
    return () => {
      observer.disconnect();
      stopWatching?.();
    };
  }, [show, pathname, placement]);

  if (!show && !preview) return null;

  const box =
    shape === "banner"
      ? BANNER_SIZE
      : shape === "sidebar"
        ? SIDEBAR_SIZE
        : shape === "skyscraper"
          ? SKYSCRAPER_SIZE
          : shape === "rectangle"
            ? RECTANGLE_SIZE
            : `block w-full ${RESPONSIVE_MIN_HEIGHT}`;
  const fixedSize = shape === "banner" || shape === "sidebar" || shape === "skyscraper" || shape === "rectangle";

  return (
    // Collapses (label included) when Google has no ad to show or never
    // answers (see lib/adFill.ts); the CSS rule covers the moment before the
    // effect runs. The label is a
    // span, not a p, so article prose styles (margins, size) don't apply to it.
    <aside
      aria-label="Advertisement"
      data-ad-placement={placement}
      className={`my-8 text-center has-[ins[data-ad-status=unfilled]]:hidden ${folded ? FOLDED : ""} ${className}`}
    >
      <span className="mb-1 block text-xs uppercase tracking-wider text-muted-foreground">
        Advertisement
      </span>
      {preview ? (
        <span
          className={`${box} items-center justify-center rounded-md border-2 border-dashed border-amber-400 bg-amber-50 p-2 text-xs font-medium text-amber-900 ${fixedSize ? "!inline-flex" : "!flex"}`}
        >
          Ad preview · {unitName}
        </span>
      ) : (
        <ins
          ref={insRef}
          key={pathname}
          className={`adsbygoogle ${box}`}
          data-ad-client={ADSENSE_CLIENT}
          data-ad-slot={id}
          {...shapeAttributes(shape)}
          {...(process.env.NEXT_PUBLIC_ADSENSE_TEST === "true" ? { "data-adtest": "on" } : {})}
        />
      )}
    </aside>
  );
}
