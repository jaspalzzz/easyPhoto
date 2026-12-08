"use client";

import * as React from "react";

/**
 * Loading the bulk view (BulkTool, about 18 KB gzipped) without adding to
 * first-load JS, yet having it ready when the file picker closes.
 *
 * A view that appears more than half a second after the files are chosen
 * counts as a layout shift the visitor didn't cause. On a throttled phone
 * (6× CPU, 400 kbps) loading only after the pick put the bulk view on screen
 * 2 s late: 0.26 CLS. Fetching it once the page is idle measured 0.033.
 */

let bulkToolModule: Promise<typeof import("./BulkTool")> | null = null;

/** Start (or reuse) the download of the bulk view's code. Safe to call often. */
export function preloadBulkTool(): Promise<typeof import("./BulkTool")> {
  bulkToolModule ??= import("./BulkTool");
  return bulkToolModule;
}

export const LazyBulkTool = React.lazy(() => preloadBulkTool().then((m) => ({ default: m.BulkTool })));

/** Fetch the bulk view's code once the page is idle after load. */
export function useIdleBulkPreload(enabled = true): void {
  React.useEffect(() => {
    if (!enabled) return;
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(() => void preloadBulkTool(), { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(() => void preloadBulkTool(), 1500);
    return () => window.clearTimeout(id);
  }, [enabled]);
}
