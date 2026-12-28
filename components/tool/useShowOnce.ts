import * as React from "react";

const MOVES = ["pointerdown", "touchstart", "wheel", "keydown"] as const;

/**
 * Brings a finished result onto the screen, once for each picture chosen.
 * Call what it returns when the result has its final height. It does nothing if
 * the visitor has touched the page since choosing: work can take seconds on a
 * slow phone, and a page that moves by itself under a finger turns a scroll into
 * a tap on whatever slides there, an ad included.
 */
export function useShowOnce(target: React.RefObject<HTMLElement | null>, picture: object): () => void {
  const moved = React.useRef(false);
  const shownFor = React.useRef<object | null>(null);

  React.useEffect(() => {
    moved.current = false;
    const note = () => { moved.current = true; };
    MOVES.forEach((type) => window.addEventListener(type, note, { passive: true, capture: true }));
    return () => MOVES.forEach((type) => window.removeEventListener(type, note, { capture: true }));
  }, [picture]);

  return React.useCallback(() => {
    if (shownFor.current === picture) return;
    shownFor.current = picture;
    if (!moved.current) target.current?.scrollIntoView({ block: "nearest" });
  }, [target, picture]);
}
