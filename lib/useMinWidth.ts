import * as React from "react";

/**
 * Whether the window is at least `px` wide, kept current as it resizes.
 * False in the static HTML, so only use it for UI that renders after the
 * visitor acts (a picked file), never for text Google reads.
 */
export function useMinWidth(px: number): boolean {
  const query = `(min-width: ${px}px)`;
  const subscribe = React.useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      // Safari before 14 (old iPhones) has only addListener.
      if (typeof list.addEventListener === "function") {
        list.addEventListener("change", onChange);
        return () => list.removeEventListener("change", onChange);
      }
      list.addListener(onChange);
      return () => list.removeListener(onChange);
    },
    [query],
  );
  return React.useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
