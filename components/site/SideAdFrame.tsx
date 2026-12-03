"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { AdSlot, slotState, type AdPlacement } from "./AdSlot";

/**
 * The site's one standard for side ads (owner, 3 Dec 2026): a 160×600 unit in
 * each side margin, beside the page column and sticky while the visitor
 * scrolls, on screens wide enough to hold them without covering the page.
 * Used by the passport page, tool pages, exam pages, the lists and blog posts
 * (blog posts have their own unit so their earnings show apart). The blog list
 * keeps the 300×600 unit in its own sidebar instead.
 *
 * `width` is the page column's max width. Each one has its own breakpoint:
 * the column plus two units and their gaps (2 × (160 + 24) = 368 px) must fit.
 *   2xl (672) → 1040 px, shown from 1100 px (blog posts)
 *   3xl (768) → 1136 px, shown from 1200 px (tool pages)
 *   4xl (896) → 1264 px, shown from 1280 px (exam pages)
 *   5xl (1024) → 1392 px, shown from 1440 px (passport page, lists)
 * Below that, and on any page without ads, the page renders as before.
 *
 * Our own units take the margins, so Google's Auto ads side rails must stay
 * off: Google places them in the space it thinks is free and they end up over
 * the page (seen on /passport-photo/, 3 Dec 2026).
 */
export type SideAdWidth = "2xl" | "3xl" | "4xl" | "5xl";

// Literal class strings so Tailwind generates them.
const FRAME: Record<SideAdWidth, string> = {
  "2xl": "min-[1100px]:flex min-[1100px]:justify-center min-[1100px]:gap-6 min-[1100px]:*:mx-0",
  "3xl": "min-[1200px]:flex min-[1200px]:justify-center min-[1200px]:gap-6 min-[1200px]:*:mx-0",
  "4xl": "min-[1280px]:flex min-[1280px]:justify-center min-[1280px]:gap-6 min-[1280px]:*:mx-0",
  "5xl": "min-[1440px]:flex min-[1440px]:justify-center min-[1440px]:gap-6 min-[1440px]:*:mx-0",
};
const SIDE: Record<SideAdWidth, string> = {
  "2xl": "min-[1100px]:block",
  "3xl": "min-[1200px]:block",
  "4xl": "min-[1280px]:block",
  "5xl": "min-[1440px]:block",
};

export function SideAdFrame({
  width,
  placement = "page-side",
  children,
}: {
  width: SideAdWidth;
  placement?: Extract<AdPlacement, "page-side" | "passport-side" | "article-side">;
  children: React.ReactNode;
}) {
  const pathname = usePathname() || "/";
  const { show, preview } = slotState(placement, pathname);
  // No unit on this page (ads off, no unit id, or an ad-free page): no frame,
  // so the column keeps its usual centring and nothing is reserved.
  if (!show && !preview) return <>{children}</>;

  const side = (
    <div className={`hidden w-[160px] shrink-0 ${SIDE[width]}`}>
      <div className="sticky top-24 pt-10">
        <AdSlot placement={placement} className="!my-0" />
      </div>
    </div>
  );
  return (
    <div className={FRAME[width]}>
      {side}
      {children}
      {side}
    </div>
  );
}
