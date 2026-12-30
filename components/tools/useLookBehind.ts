"use client";

import * as React from "react";
import type { ReceiptCheck } from "@/components/site/ComplianceReceipt";

/**
 * Looks at the background of a finished photo, for a form that names one (`asked`), and gives
 * the line for its receipt. All it needs is loaded with the photo, not with the page.
 */
export function useLookBehind(url: string | undefined, asked: string | undefined): ReceiptCheck | null {
  const [seen, setSeen] = React.useState<{ url: string; line: ReceiptCheck } | null>(null);
  const needs = `(needs ${asked?.toLowerCase()})`;
  const waiting = { label: "Background", value: "still checking…", ok: null, holds: `looks dark or coloured ${needs}` };
  React.useEffect(() => {
    if (!url || !asked) return;
    let active = true;
    Promise.all([import("@/lib/photoCheck"), import("@/lib/compliance")])
      .then(async ([{ lookBehind }, { backgroundReceiptCheck }]) => backgroundReceiptCheck(await lookBehind(url), asked))
      .catch((err: unknown) => {
        console.warn("[background] could not look at the photo", err);
        return { ...waiting, value: `not checked ${needs}` };
      })
      .then((line) => {
        if (active) setSeen({ url, line });
      });
    return () => {
      active = false;
    };
    // `waiting` only repeats `asked`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, asked]);
  if (!asked) return null;
  return seen && seen.url === url ? seen.line : { ...waiting, pending: true };
}
