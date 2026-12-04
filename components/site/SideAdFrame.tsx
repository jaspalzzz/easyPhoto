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
 *   2xl (672) → 1040 px, both units from 1100 px (blog posts)
 *   3xl (768) → 1136 px, both units from 1200 px (tool pages)
 *   4xl (896) → 1264 px, both units from 1280 px (exam pages)
 *   5xl (1024) → 1392 px, both units from 1280 px (passport page, lists):
 *     between 1280 and 1440 px the column narrows to 896 px so both fit.
 * A 1920×1080 laptop at Windows' 150% scaling is 1280 px wide, and the
 * owner's HP EliteBook showed no side ads there (3 Dec 2026). From 1280 to
 * 1440 px the gaps are 16 px, not 24: Windows' 17 px scrollbar leaves 1263 px,
 * and 896 + 2 × (160 + 16) = 1248 keeps the units off the screen edge.
 *
 * Narrower laptops (1100–1279 px: 1440×900 or 1280×720 at 125%) have room for
 * one unit only, so 3xl, 4xl and 5xl pages show the right-hand unit there,
 * beside a column of at most 896 px (896 + 16 + 160 = 1072 fits in 1083).
 * Below 1100 px, and on any page without ads, the page renders as before.
 *
 * Our own units take the margins, so Google's Auto ads side rails must stay
 * off: Google places them in the space it thinks is free and they end up over
 * the page (seen on /passport-photo/, 3 Dec 2026).
 */
export type SideAdWidth = "2xl" | "3xl" | "4xl" | "5xl";

// Literal class strings so Tailwind generates them.
const FRAME: Record<SideAdWidth, string> = {
  "2xl": "min-[1100px]:flex min-[1100px]:justify-center min-[1100px]:gap-6 min-[1100px]:*:mx-0",
  "3xl": "min-[1100px]:flex min-[1100px]:justify-center min-[1100px]:gap-6 min-[1100px]:*:mx-0",
  "4xl":
    "min-[1100px]:flex min-[1100px]:justify-center min-[1100px]:gap-4 min-[1100px]:*:mx-0 min-[1440px]:gap-6",
  "5xl":
    "min-[1100px]:flex min-[1100px]:justify-center min-[1100px]:gap-4 min-[1100px]:*:mx-0 min-[1100px]:*:max-w-4xl min-[1440px]:gap-6 min-[1440px]:*:max-w-5xl",
};
/** The unit before the column: only where both units fit. */
const LEFT: Record<SideAdWidth, string> = {
  "2xl": "min-[1100px]:block",
  "3xl": "min-[1200px]:block",
  "4xl": "min-[1280px]:block",
  "5xl": "min-[1280px]:block",
};
/** The unit after the column: from 1100 px on every width. */
const RIGHT = "min-[1100px]:block";

/**
 * The 600 px unit stays in view just below the 66 px site header. Laptop
 * screens are short (1366×768 leaves about 640 px under the browser's bars),
 * so it sticks at 72 px rather than 96 px plus padding, which cut the bottom
 * of the ad off. The top margin lines it up with the page heading at first
 * and is not counted once the unit sticks.
 */
const STICKY = "sticky top-[72px] mt-10";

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

  const side = (visibleFrom: string) => (
    <div className={`hidden w-[160px] shrink-0 ${visibleFrom}`}>
      <div className={STICKY}>
        <AdSlot placement={placement} className="!my-0" />
      </div>
    </div>
  );
  return (
    <div className={FRAME[width]}>
      {side(LEFT[width])}
      {children}
      {side(RIGHT)}
    </div>
  );
}
