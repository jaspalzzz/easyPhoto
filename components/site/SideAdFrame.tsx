"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { AdSlot, slotState, type AdPlacement } from "./AdSlot";

/**
 * The site's one layout for side ads (owner, 6 Dec 2026): every page with ads
 * has the same content width and the same side ad boxes, one in each margin,
 * sticky while the visitor scrolls, on every screen from 1024 px.
 *
 * Used by the passport page, tool pages, exam pages, the lists, the blog list
 * and blog posts. Each kind of page keeps its own unit so its earnings show
 * apart.
 *
 * Widths, on any screen of 1024 px or more:
 *   - The content column is 920 px: two-thirds of a 1366 px laptop (owner,
 *     6 Dec 2026; 768 px made the side ads look bigger than the page). Inside
 *     the frame its padding is 20 px.
 *   - Each side ad is an exact standard size, centred in its margin with at
 *     least 16 px of white space on each side (owner, 6 Dec 2026, after
 *     imageresizer.com: an ad that fills its box exactly, with white space
 *     around it, looks cleaner than a wider box with a 160 px ad inside).
 *     It is 160 × 600, or 300 × 600 from 1640 px (920 + 16 px gaps +
 *     2 × (300 + 32) = 1616, plus Windows' 17 px scrollbar).
 *   - Below about 1350 px the column gives way so each margin keeps
 *     160 + 32 px: 864 px of column at 1280 px, 608 px at 1024 px. Under
 *     1210 px the column is narrower than the 728 px banner plus padding, so
 *     the top banner drops to 468 × 60 there (AdSlot's banner sizes).
 *   - Below 1024 px there are no side boxes. The page renders as before;
 *     phones get the in-content units and the anchor.
 *
 * The side units are Responsive in AdSense (switched from fixed 160 × 600 on
 * 6 Dec 2026, when they filled 12% of requests). The exact box tells Google
 * which sizes fit: 160 × 600 and 120 × 600, and at 300 px also 300 × 600 and
 * 300 × 250, the sizes advertisers buy most.
 *
 * Our own units take the margins, so Google's Auto ads side rails must stay
 * off: Google places them in the space it thinks is free and they end up over
 * the page (seen on /passport-photo/, 3 Dec 2026; turned off again 6 Dec).
 */

/**
 * The frame: from 1024 px, a grid of three tracks: left margin, column, right
 * margin. The column is 920 px or the room left once both margins have 192 px
 * (a 160 px ad and 16 px either side) beside the 16 px gaps:
 * 2 × (16 + 192) = 416 px. Its page loses its own max width and takes a 20 px
 * side padding, so every page is the same.
 *
 * A grid, not a flex row: the right margin comes after the whole page in the
 * HTML. On a slow connection the browser paints the page before that part has
 * arrived, and in a flex row the left margin then took all the free space;
 * when the right margin arrived the column jumped left (1280 px, 6× CPU,
 * 400 kbps: x 416 → 208, layout shift 0.115–0.122 in 3 of 6 loads, 9 Dec
 * 2026). In the grid the column's track is fixed whether or not the right
 * margin is there yet.
 */
const FRAME = "min-[1024px]:grid min-[1024px]:grid-cols-[1fr_min(920px,calc(100%-416px))_1fr] min-[1024px]:gap-4";
const COLUMN = "min-w-0 min-[1024px]:*:!max-w-none min-[1024px]:*:!px-5";
/** A margin: fills its track and centres its ad there. */
const SIDE = "hidden items-start justify-center min-[1024px]:flex";
/** The ad itself: exactly 160 px wide, 300 px from 1640 px. */
const AD_WIDTH = "w-[160px] shrink-0 min-[1640px]:w-[300px]";

/**
 * The 600 px unit stays in view just below the 66 px site header. Laptop
 * screens are short (1366×768 leaves about 640 px under the browser's bars),
 * so it sticks at 72 px rather than 96 px plus padding, which cut the bottom
 * of the ad off. The top margin lines it up with the page heading at first
 * and is not counted once the unit sticks.
 */
const STICKY = "sticky top-[72px] mt-10";

/** The screens that show the margins: Tailwind's min-[1024px]. */
const WIDE_SCREEN = "(min-width: 1024px)";

function subscribeToWidth(onChange: () => void): () => void {
  const query = window.matchMedia(WIDE_SCREEN);
  // Safari before 14 (old iPhones) has only addListener.
  if (typeof query.addEventListener === "function") {
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }
  query.addListener(onChange);
  return () => query.removeListener(onChange);
}

/**
 * Whether the margins are on screen. False in the static HTML and on phones
 * and tablets.
 *
 * The side units are mounted only when it is true. AdSense's push({}) fills
 * the first unfilled ad unit in the page, not the one that asked, and the left
 * side unit comes first. While it was in the page but hidden (display:none),
 * on every phone it took the request of the first ad the visitor reaches, and
 * that ad was never requested: passport-hero, article-top, exam-mid or
 * tool-content (seen on the live site, 6 Dec 2026).
 */
function useWideScreen(): boolean {
  return React.useSyncExternalStore(
    subscribeToWidth,
    () => window.matchMedia(WIDE_SCREEN).matches,
    () => false,
  );
}

export type SidePlacement = Extract<AdPlacement, "page-side" | "passport-side" | "article-side" | "hub-side">;

export function SideAdFrame({
  placement = "page-side",
  children,
}: {
  placement?: SidePlacement;
  children: React.ReactNode;
}) {
  const pathname = usePathname() || "/";
  const { show, preview } = slotState(placement, pathname);
  const wide = useWideScreen();
  // No unit on this page (ads off, no unit id, or an ad-free page): no frame,
  // so the column keeps its usual centring and nothing is reserved.
  if (!show && !preview) return <>{children}</>;

  const side = (
    <div className={SIDE}>
      <div className={`${AD_WIDTH} ${STICKY}`}>{wide && <AdSlot placement={placement} className="!my-0" />}</div>
    </div>
  );
  return (
    <div className={FRAME}>
      {side}
      <div className={COLUMN}>{children}</div>
      {side}
    </div>
  );
}
