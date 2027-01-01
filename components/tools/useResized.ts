import * as React from "react";

/**
 * Calls `onResized` once an element has settled at a new size. For the crop boxes:
 * Cropper.js rescales badly when a phone is turned (the photo came back five times
 * too large with the box on its corner), so its own resizing is off and each crop box
 * starts again with the same crop.
 */
export function useResized(target: React.RefObject<HTMLElement | null>, onResized: () => void, active = true): void {
  const latest = React.useRef(onResized);
  React.useEffect(() => {
    latest.current = onResized;
  });
  React.useEffect(() => {
    const el = target.current;
    if (!active || !el || typeof ResizeObserver === "undefined") return;
    let { offsetWidth: w, offsetHeight: h } = el;
    let timer: ReturnType<typeof setTimeout>;
    const watcher = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (el.offsetWidth === w && el.offsetHeight === h) return;
        w = el.offsetWidth;
        h = el.offsetHeight;
        latest.current();
      }, 150);
    });
    watcher.observe(el);
    return () => {
      clearTimeout(timer);
      watcher.disconnect();
    };
  }, [target, active]);
}
