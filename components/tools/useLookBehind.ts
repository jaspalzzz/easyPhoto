"use client";

import * as React from "react";
import type { BackgroundLook } from "@/lib/compliance";

/**
 * Looks at the background of a finished photo, for a form that names one (`asked`). The code
 * for it is loaded with the photo. Null when it couldn't be told.
 */
export function useLookBehind(url: string | undefined, asked: string | undefined): BackgroundLook | "checking" | null {
  const [seen, setSeen] = React.useState<{ url: string; look: BackgroundLook | null } | null>(null);
  React.useEffect(() => {
    if (!url || !asked) return;
    let active = true;
    import("@/lib/photoCheck")
      .then(({ lookBehind }) => lookBehind(url))
      .catch((err: unknown) => {
        console.warn("[background] could not look at the photo", err);
        return null;
      })
      .then((look) => {
        if (active) setSeen({ url, look });
      });
    return () => {
      active = false;
    };
  }, [url, asked]);
  return seen && seen.url === url ? seen.look : "checking";
}
