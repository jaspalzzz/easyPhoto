"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { isAdSenseExcludedPath } from "@/lib/adExclusions";
import { watchAdFill } from "@/lib/adFill";
import { requestWhenNear } from "@/lib/adRequest";
import { ADSENSE_CLIENT, adsEnabled, adsPreview } from "./AdSenseScript";

/**
 * One labelled AdSense unit. It renders nothing until ads are switched on
 * (NEXT_PUBLIC_ADSENSE_ENABLED=true) AND the owner has created that slot's ad
 * unit in AdSense and set its id in Cloudflare (see SLOTS below), so nothing
 * changes in the page until then. Auto ads (the phone anchor only: side rails
 * and desktop anchors were turned off on 3 Dec 2026) are configured in
 * AdSense and need no code here.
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
 * side: a unit in a side margin, 160 × 600 or 300 × 600
 * (SideAdFrame: every page with ads, the same on all of them; owner
 * 6 Dec 2026).
 * rectangle: a fixed 300×250 unit filling a gap in a desktop layout (under the
 * passport page's maker card, owner 3 Dec 2026).
 */
type AdShape = "banner" | "responsive" | "in-article" | "multiplex" | "side" | "rectangle";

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
  "hub-side": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_HUB_SIDE, shape: "side", unitName: "Blog-Sidebar" },
  "passport-mid": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_PASSPORT_MID, shape: "responsive", unitName: "Passport-Mid" },
  "passport-lower": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_PASSPORT_LOWER, shape: "responsive", unitName: "Passport-Lower" },
  "passport-side": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_PASSPORT_SIDE, shape: "side", unitName: "Passport-Side" },
  "passport-hero": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_PASSPORT_HERO, shape: "rectangle", unitName: "Passport-Hero (300×250)" },
  "page-side": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_PAGE_SIDE, shape: "side", unitName: "Page-Side" },
  "article-side": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_ARTICLE_SIDE, shape: "side", unitName: "Article-Side" },
  "tools-hub-mid": { id: process.env.NEXT_PUBLIC_ADSENSE_SLOT_TOOLS_HUB_MID, shape: "responsive", unitName: "Tools-Hub-Mid" },
};

/**
 * Exact sizes for the banner shape (AdSense "exact size per screen width").
 * On 1024–1209 px screens the side ad frame narrows the column below the
 * 728 px banner (components/site/SideAdFrame.tsx), so it is 468 × 60 there.
 */
const BANNER_SIZE =
  "inline-block h-[100px] w-[320px] md:h-[90px] md:w-[728px] min-[1024px]:max-[1209px]:h-[60px] min-[1024px]:max-[1209px]:w-[468px]";

/**
 * On a 320 px phone the page's own margins leave 280 px, and the banner made the
 * whole page slide sideways. There it goes edge to edge.
 */
const NARROW_BANNER = "max-[359px]:-mx-5";

/**
 * A side unit: 600 px tall and as wide as its slot in SideAdFrame, exactly
 * 160 or 300 px. The units are Responsive in AdSense, so Google fills any size
 * that fits the box.
 */
const SIDE_SIZE = "block h-[600px] w-full";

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
    case "side":
    case "rectangle":
      // Size comes from the box classes below; Google fills an ad that fits the box.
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
  const boxRef = React.useRef<HTMLSpanElement>(null);
  const insRef = React.useRef<HTMLModElement>(null);
  // The page this slot was requested on. Until then the slot holds an empty
  // box of the same size and no <ins>.
  //
  // AdSense's push({}) fills the first unfilled <ins class="adsbygoogle"> in
  // the page, not the one that called it. With every slot's <ins> in the page
  // from the start, a request went to whichever came first: on blog posts the
  // right side unit (last in the page) asked, article-mid far below took its
  // request, and the side unit stayed empty (live site, 6 Dec 2026). With an
  // <ins> only in slots that are asking, a request can only fill its own slot.
  const [requestedOn, setRequestedOn] = React.useState<string | null>(null);
  const requested = requestedOn === pathname;
  // True when Google has no ad for this slot or never answered (request
  // blocked), so the empty box and its label leave the page. The slot keeps
  // its width (zero height, not display:none) so an ad that arrives late
  // still has room to draw, and the watcher opens it again.
  const [folded, setFolded] = React.useState(false);

  React.useEffect(() => {
    const box = boxRef.current;
    if (!show || requested || !box) return;
    setFolded(false);
    // Asked for only once the slot has a width and the visitor is within two
    // screens of it (lib/adRequest.ts): slots far down the page cost a
    // low-end phone nothing until the visitor scrolls near them.
    return requestWhenNear(box, () => setRequestedOn(pathname));
  }, [show, requested, pathname]);

  React.useEffect(() => {
    const ins = insRef.current;
    if (!show || !requested || !ins) return;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch (err) {
      // An ad that fails to fill is not an error for the visitor; log it.
      console.warn(`[ads] could not request the ${placement} ad`, err);
    }
    return watchAdFill(ins, setFolded);
  }, [show, requested, pathname, placement]);

  if (!show && !preview) return null;

  const box =
    shape === "banner"
      ? BANNER_SIZE
      : shape === "side"
        ? SIDE_SIZE
        : shape === "rectangle"
          ? RECTANGLE_SIZE
          : `block w-full ${RESPONSIVE_MIN_HEIGHT}`;
  const fixedSize = shape === "banner" || shape === "rectangle";

  return (
    // Collapses (label included) when Google has no ad to show or never
    // answers (see lib/adFill.ts); the CSS rule covers the moment before the
    // effect runs. The label is a
    // span, not a p, so article prose styles (margins, size) don't apply to it.
    <aside
      aria-label="Advertisement"
      data-ad-placement={placement}
      className={`my-8 text-center ${shape === "banner" ? NARROW_BANNER : ""} has-[ins[data-ad-status=unfilled]]:hidden ${folded ? FOLDED : ""} ${className}`}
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
      ) : !requested ? (
        <span ref={boxRef} aria-hidden="true" className={box} />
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
