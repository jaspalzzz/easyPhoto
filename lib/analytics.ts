/**
 * Privacy-safe analytics.
 * -----------------------
 * Records ANONYMOUS tool-usage events ONLY — which tool ran, on what device
 * class, how long it took, and whether it succeeded. It NEVER receives document
 * content, file names, image data, or any PII. The product promise ("your photos,
 * signatures and documents never leave your device") is preserved: these are
 * aggregate usage counters, not document data.
 *
 * Design:
 *  - Events are a strict union of enums/numbers — there's no free-form field a
 *    caller could accidentally leak data through.
 *  - A pluggable SINK decides where events go. With no sink set (the default),
 *    nothing is sent anywhere and no network/CSP change is needed. Wire a sink
 *    (Cloudflare Web Analytics, a Pages Function, Plausible, …) once chosen.
 *  - Respects Do-Not-Track and an explicit opt-out. Never throws.
 */

import type { SupportMethod } from "@/lib/supportCard";

/** Coarse device class — no fingerprinting, just routing/diagnostics buckets. */
export type DeviceClass = "desktop" | "android" | "ios";

/** Homepage three-path selector — bounded so no free-form value can leak. */
export type HomepagePath = "exam" | "passport" | "utilities";

/** Which search surface an event fired on (never the query text itself). */
export type SearchSurface = "homepage" | "tools" | "exam" | "blog";

/** Which on-device engine handled a job (for success/failure diagnostics). */
export type EngineLabel =
  | "isnet"
  | "webgpu-fp16"
  | "wasm-q8"
  | "none";

/** The strict, allow-listed event shapes. Add new variants here deliberately. */
export type AnalyticsEvent =
  | { name: "tool_view"; tool: string }
  | { name: "tool_start"; tool: string; device?: DeviceClass }
  | {
      name: "tool_success";
      tool: string;
      device?: DeviceClass;
      engine?: EngineLabel;
      ms?: number;
    }
  | {
      name: "tool_failure";
      tool: string;
      device?: DeviceClass;
      engine?: EngineLabel;
      /** Short, non-PII reason code only (e.g. "oom", "no-face", "decode"). */
      reason?: string;
    }
  | { name: "download"; tool: string; format?: string }
  | { name: "compliance_share"; tool: string; method: "native" | "download" }
  // ── Acquisition / navigation funnel ──────────────────────────────────────
  // All fields are stable SLUGS or bounded enums — never free-form user input.
  // `search_use` deliberately carries NO query text (would be PII); only the
  // surface it fired on and whether a suggestion was taken, so the privacy
  // invariant holds. exam/country/from/to are registry slugs, re-validated at
  // the collector.
  | { name: "path_select"; path: HomepagePath }
  | {
      name: "search_use";
      surface: SearchSurface;
      result: "selected" | "no_result";
    }
  | { name: "exam_select"; exam: string }
  | { name: "country_select"; country: string }
  | { name: "related_tool_click"; from: string; to: string }
  // ── Support card (components/site/SupportCard.tsx) ───────────────────────
  // Never the merchant VPA, never anything about the user: the page/tool slug,
  // the device class, and which route a tap took (UPI app or payment link).
  | { name: "support_view"; tool?: string; device?: DeviceClass }
  | { name: "support_tap"; tool?: string; method: SupportMethod };

export type AnalyticsSink = (event: AnalyticsEvent) => void;

let sink: AnalyticsSink | null = null;
let optedOut = false;

/** Wire the destination for events (call once at app init). null disables. */
export function setAnalyticsSink(next: AnalyticsSink | null): void {
  sink = next;
}

/** Explicit opt-out (e.g. from a privacy toggle). */
export function setAnalyticsOptOut(value: boolean): void {
  optedOut = value;
}

function collectionAllowed(): boolean {
  if (optedOut) return false;
  if (typeof navigator !== "undefined") {
    // Honour Do-Not-Track.
    const dnt =
      navigator.doNotTrack ||
      (window as unknown as { doNotTrack?: string }).doNotTrack;
    if (dnt === "1" || dnt === "yes") return false;
  }
  return true;
}

/** Detect the coarse device class from the UA (no fingerprinting). */
export function deviceClass(): DeviceClass {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "desktop";
}

/** Record an event. Safe to call anywhere; never throws, never blocks. */
export function track(event: AnalyticsEvent): void {
  // Remember the tool locally for the homepage "pick up where you left off"
  // strip. Device-local UX state (slug names only, nothing transmitted), so
  // it is independent of analytics consent.
  if (event.name === "tool_view" && event.tool) {
    const page = globalThis.location?.pathname;
    void import("@/lib/recentTools")
      .then((m) => m.recordRecentTool(event.tool, page))
      .catch(() => {});
  }
  try {
    if (!collectionAllowed() || !sink) return;
    sink(event);
  } catch {
    /* analytics must never break a user flow */
  }
}
