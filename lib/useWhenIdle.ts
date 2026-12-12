import * as React from "react";

/** Runs `task` once the page is idle after load, such as fetching code before it's needed. */
export function useWhenIdle(task: () => void, enabled = true): void {
  const latest = React.useRef(task);
  React.useEffect(() => {
    latest.current = task;
  });
  React.useEffect(() => {
    if (!enabled) return;
    const run = () => latest.current();
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(run, { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(run, 1500);
    return () => window.clearTimeout(id);
  }, [enabled]);
}
