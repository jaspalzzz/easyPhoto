/**
 * Pre-submission checker for measurable exam-upload requirements.
 * ------------------------------------------------------------
 * Pure (no DOM, no model) so it is fully unit-testable. The UI decodes the file
 * (bytes, pixel size, format) and passes the facts here; this returns a
 * per-criterion report checked against the verified PortalSpec. The background
 * wording is here too, for the look at the photo itself (lib/photoCheck.ts); it
 * is a heuristic and only ever warns.
 */
import type { ReceiptCheck } from "@/components/site/ComplianceReceipt";
import type { PortalSpec } from "./portalPresets";

export type CheckStatus = "pass" | "fail" | "warn";
export type DocKind = "photo" | "signature";

export interface ComplianceCheck {
  label: string;
  status: CheckStatus;
  detail: string;
}

export interface ComplianceReport {
  verdict: CheckStatus;
  checks: ComplianceCheck[];
  /** What could not be checked because the form says nothing about it: no fault of the file. */
  note?: string;
}

export interface FileFacts {
  /** Raw file size in bytes (as it will be uploaded). */
  bytes: number;
  /** Natural pixel dimensions, or null if it couldn't be decoded. */
  width: number | null;
  height: number | null;
  /** MIME type or extension-derived hint, lowercased (e.g. "image/jpeg", "heic"). */
  type: string;
}

/** "white" is plain and near-white, "light" is plain and pale, "other" is the rest. */
export type BackgroundLook = "white" | "light" | "other";

const round = (n: number) => Math.round(n);

/** A colour can't be told apart from a busy room by how bright it is. */
const ANY_COLOUR = /solid colour|plain colour/i;

/** Background check against what THIS form asks for. A guess from a few parts of the photo, so it only ever warns. */
export function backgroundCheck(look: BackgroundLook, asked?: string): ComplianceCheck {
  const label = "Background";
  if (!asked) {
    return look === "white"
      ? { label, status: "pass", detail: "Looks like a plain light/white background." }
      : { label, status: "warn", detail: "Background doesn't look plain white — most exam photos need a white background." };
  }
  const wants = `This form asks for: ${asked.charAt(0).toLowerCase()}${asked.slice(1)}.`;
  const warn = (what: string): ComplianceCheck => ({ label, status: "warn", detail: `${what} ${wants}` });
  const notWhite = /not white|solid colour/i.test(asked);
  if (look === "white") {
    return notWhite ? warn("The background looks white.") : { label, status: "pass", detail: `Looks plain and light. ${wants}` };
  }
  if (ANY_COLOUR.test(asked)) return warn("Check the background colour yourself: we can't judge it here.");
  if (look === "other") return warn("The background looks dark or coloured.");
  // Pale grey, cream or sky blue: right for "light", wrong for "white".
  return /light/i.test(asked) || /^plain$/i.test(asked)
    ? { label, status: "pass", detail: `Looks plain and light. ${wants}` }
    : warn("The background looks light, but not white.");
}

/**
 * The same as a line on the receipt of a photo made for the form. `look`: null when it
 * could not be told. No form that names a background gets a clean receipt without it.
 */
export function backgroundReceiptCheck(look: BackgroundLook | "checking" | null, asked: string): ReceiptCheck {
  const needs = `(needs ${asked.charAt(0).toLowerCase()}${asked.slice(1).replace(/ \((.*)\)$/, ", $1")})`;
  const line = { label: "Background", holds: `looks dark or coloured ${needs}` };
  if (look === "checking") return { ...line, value: "still checking…", ok: null, pending: true };
  // "Plain" may be a plain blue, and a pale wall may be off-white: neither can be told here.
  const unsure = ANY_COLOUR.test(asked) || (look === "other" && /^plain$/i.test(asked)) || (look === "light" && /off-white/i.test(asked));
  if (!look || unsure) {
    return { ...line, value: `not checked ${needs}`, ok: null };
  }
  const ok = backgroundCheck(look, asked).status === "pass";
  const seen = look === "other" ? "dark or coloured" : look === "light" && !ok ? "light, not white" : look;
  return { ...line, value: `looks ${seen} ${needs}`, ok };
}

/** Check a file's facts against an exam spec for one document kind. */
export function checkCompliance(
  f: FileFacts,
  spec: PortalSpec,
  kind: DocKind
): ComplianceReport {
  const checks: ComplianceCheck[] = [];
  const kb = f.bytes / 1024;

  // --- File size (definitive) ---
  const maxKb = kind === "photo" ? spec.photoLimitKb : spec.sigLimitKb;
  const minKb = kind === "photo" ? spec.photoMinKb : spec.sigMinKb;
  if (maxKb != null) {
    if (kb > maxKb) {
      checks.push({
        label: "File size",
        status: "fail",
        // Rounded up to a tenth: "50 KB, over the 50 KB limit" explains nothing.
        detail: `${round(kb) > maxKb ? round(kb) : Math.ceil(kb * 10) / 10} KB — over the ${maxKb} KB limit. Compress it before uploading.`,
      });
    } else if (minKb != null && kb < minKb) {
      checks.push({
        label: "File size",
        status: "warn",
        detail: `${round(kb) < minKb ? round(kb) : Math.floor(kb * 10) / 10} KB — below the ${minKb} KB minimum; some portals reject undersized files.`,
      });
    } else {
      checks.push({
        label: "File size",
        status: "pass",
        detail: `${round(kb)} KB — within ${minKb ? `${minKb}–` : "≤ "}${maxKb} KB.`,
      });
    }
  }

  // --- Pixel dimensions (definitive when decodable) ---
  const w = kind === "photo" ? spec.photoWidthPx : spec.sigWidthPx;
  const h = kind === "photo" ? spec.photoHeightPx : spec.sigHeightPx;
  const qualifier = kind === "photo" ? spec.photoDimsQualifier : spec.sigDimsQualifier;
  const sides = kind === "photo" ? spec.photoSidePx : spec.sigSidePx;
  if (w && h) {
    if (f.width == null || f.height == null) {
      checks.push({
        label: "Dimensions",
        status: "warn",
        detail: `Expected ~${w}×${h} px. Couldn't read this file's dimensions — convert it to JPG and check again.`,
      });
    } else {
      const exact = f.width === w && f.height === h;
      const near = Math.abs(f.width - w) / w <= 0.06 && Math.abs(f.height - h) / h <= 0.06;
      // Near is enough only where the size is a preference, or is our own
      // conversion of a centimetre size. An exact rule means exactly that.
      const ok =
        exact ||
        (qualifier === "minimum" && f.width >= w && f.height >= h) ||
        (near && (qualifier === "preferred" || !!spec.sizeIsPreference || !!spec.pixelsConverted));
      checks.push({
        label: "Dimensions",
        status: ok ? "pass" : "warn",
        detail: ok
          ? `${f.width}×${f.height} px — ${exact ? "matches" : qualifier === "minimum" ? "at least" : "close to"} ${w}×${h} px.`
          : `${f.width}×${f.height} px — expected ~${w}×${h} px. Resize to the exact dimensions.`,
      });
    }
  }

  // --- Aspect ratio (fallback only when exact pixel dims aren't specified;
  // otherwise the dimensions check above is authoritative and subsumes it) ---
  const ar = kind === "photo" ? spec.photoAspectRatio : spec.sigAspectRatio;
  if (!(w && h) && sides && f.width && f.height) {
    const inside = [f.width, f.height].every((side) => side >= sides.min && side <= sides.max);
    checks.push({
      label: "Dimensions",
      status: inside ? "pass" : "fail",
      detail: `${f.width}×${f.height} px — each side ${inside ? "is within" : "must be"} ${sides.min}–${sides.max} px.`,
    });
  }
  if (ar && f.width && f.height && !(w && h)) {
    const actual = f.width / f.height;
    const ok = Math.abs(actual - ar) / ar <= 0.08;
    checks.push({
      label: "Aspect ratio",
      status: ok ? "pass" : "warn",
      detail: ok
        ? `Correct shape (${actual.toFixed(2)}).`
        : `${actual.toFixed(2)} — expected ${ar.toFixed(2)}. Crop to the right shape.`,
    });
  }
  // A warning here kept a faultless file for 23 forms from ever being clean.
  const note =
    !(w && h) && !ar && !sides ? "This form doesn't say how many pixels it needs, so we didn't check that." : undefined;

  // --- Format ---
  const isJpg = /jpe?g/.test(f.type);
  const accepted = (kind === "photo" ? spec.photoFormat : spec.sigFormat) ?? "";
  const okPng = /png/.test(f.type) && /png/i.test(accepted);
  checks.push({
    label: "Format",
    status: isJpg || okPng ? "pass" : "warn",
    detail: isJpg
      ? "JPG / JPEG."
      : okPng
      ? "PNG. This form takes PNG files too."
      : `${f.type || "unknown"} — most portals require JPG/JPEG. Convert it first.`,
  });

  const hasFail = checks.some((c) => c.status === "fail");
  const hasWarn = checks.some((c) => c.status === "warn");
  return {
    verdict: hasFail ? "fail" : hasWarn ? "warn" : "pass",
    checks,
    ...(note ? { note } : {}),
  };
}

const STATUS_RANK: Record<CheckStatus, number> = { pass: 0, warn: 1, fail: 2 };

/**
 * The headline verdict across the file-fact report AND any extra checks shown
 * with it (e.g. the automated face/lighting checks). The banner must reflect
 * every check on screen: keying it off the file facts alone showed a green
 * "No measurable issues detected" for an image with no face in it.
 */
export function overallVerdict(
  fileVerdict: CheckStatus,
  extraChecks: readonly { status: CheckStatus }[] | null,
): CheckStatus {
  return (extraChecks ?? []).reduce<CheckStatus>(
    (worst, c) => (STATUS_RANK[c.status] > STATUS_RANK[worst] ? c.status : worst),
    fileVerdict,
  );
}

const WARN_COST = 10;
const FAIL_COST = 40;

/**
 * The score out of 100. Counted off for each problem and not as a share of the rows: among
 * a dozen green rows a nearly black face still scored 96, the same as a good photo.
 */
export function readinessScore(checks: readonly { status: CheckStatus }[]): number {
  const off = checks.reduce((sum, c) => sum + (c.status === "fail" ? FAIL_COST : c.status === "warn" ? WARN_COST : 0), 0);
  return Math.max(0, 100 - off);
}
