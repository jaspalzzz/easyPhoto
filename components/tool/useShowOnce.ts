import * as React from "react";

const TOUCHES = ["pointerdown", "touchstart", "wheel", "keydown"] as const;

/** What the site's header covers at the top of the screen, as in `scroll-mt-20`. */
const HEADER_PX = 80;

/** When the visitor last touched the page, on the performance.now() clock. */
let lastTouch = -Infinity;
const noteTouch = () => { lastTouch = performance.now(); };

/** Notes touches while the component is on the page. Safe in several at once. */
export function useTouchWatch(): void {
  React.useEffect(() => {
    TOUCHES.forEach((type) => window.addEventListener(type, noteTouch, { passive: true, capture: true }));
    return () => TOUCHES.forEach((type) => window.removeEventListener(type, noteTouch, { capture: true }));
  }, []);
}

/**
 * Whether the visitor has touched the page since they chose a file. Counted from
 * the choice, not from when the picture opened: a large photo takes ten seconds
 * and more to open on a slow phone, and people scroll meanwhile.
 */
export const touchedSince = (pickedAt: number): boolean => lastTouch > pickedAt;

/**
 * Brings the next step or the finished result onto the screen, once for each file
 * chosen. Call what it returns when the target has its final height. It does
 * nothing if the visitor has touched the page since choosing: a page that moves by
 * itself under a finger turns a scroll into a tap on whatever slides there, an ad
 * included.
 *
 * `picture` is what the visitor has to see together with the target. Going up the page,
 * the shortest way there stops at the target, with the picture still above the screen.
 */
export function useShowOnce(
  target: React.RefObject<HTMLElement | null>,
  pickedAt: number,
  picture?: React.RefObject<HTMLElement | null>,
): () => void {
  useTouchWatch();
  const shownFor = React.useRef<number | null>(null);
  return React.useCallback(() => {
    if (shownFor.current === pickedAt) return;
    shownFor.current = pickedAt;
    if (touchedSince(pickedAt)) return;
    const above = !!picture?.current && picture.current.getBoundingClientRect().top < HEADER_PX;
    target.current?.scrollIntoView({ block: above ? "end" : "nearest" });
  }, [target, pickedAt, picture]);
}
