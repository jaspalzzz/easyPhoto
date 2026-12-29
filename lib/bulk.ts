/**
 * Bulk: one job applied to many images at once (owner, 7 Dec 2026: "I have
 * 100 images, need to convert to KB or reduce, I can do it one shot").
 * Plan: docs/feature-batch-2026-12.md.
 *
 * This module holds the settings, their validation and the pure helpers
 * (names, pixel conversion, PDF budget). The browser work (decode, frame,
 * encode, ZIP, PDF) lives in lib/bulkProcess.ts so these stay testable
 * without a canvas.
 */

import { minCapKbForFloor } from "./utils";

export type BulkFormat = "jpeg" | "png" | "webp";

/** What happens to each image's pixel size. */
export type BulkFrame =
  | { kind: "original" }
  | { kind: "pixels"; width: number; height: number; fit: BulkFit }
  | { kind: "physical"; width: number; height: number; unit: PhysicalUnit; dpi: number; fit: BulkFit };

/** crop: fill the frame, trimming the edges (see frameCut in bulkProcess.ts). pad: fit inside, no cropping. */
export type BulkFit = "crop" | "pad";
export type PhysicalUnit = "cm" | "mm";

export type BulkNaming = { kind: "original" } | { kind: "numbered"; base: string };

export interface BulkSettings {
  frame: BulkFrame;
  format: BulkFormat;
  /** "files": one output per image (downloaded as a ZIP). "pdf": every image on its own page of one PDF. */
  output: "files" | "pdf";
  /** Largest file allowed, in KB (for "pdf", the whole PDF). Null: no limit. */
  maxKb: number | null;
  /** Smallest file allowed, in KB (JPG files only: padded up, pixels untouched). */
  minKb: number | null;
  /** DPI written into each JPG (JFIF header). Null: the photo's own. */
  dpi: number | null;
  naming: BulkNaming;
}

export const DEFAULT_BULK_SETTINGS: BulkSettings = {
  frame: { kind: "original" },
  format: "jpeg",
  output: "files",
  maxKb: null,
  minKb: null,
  dpi: null,
  naming: { kind: "original" },
};

/** DPI values offered in the picker; any whole number 1–1200 can be typed. */
export const DPI_CHOICES = [72, 100, 150, 200, 300] as const;

/** Bounds that keep a typo from asking the browser for an impossible canvas. */
export const BULK_LIMITS = {
  maxPixels: 10_000,
  maxKb: 100_000,
  maxDpi: 1200,
  maxPhysical: { cm: 100, mm: 1000 },
  /** Above this many files on a phone, the view suggests a computer. */
  phoneSoftCap: 50,
} as const;

export const FORMAT_EXTENSION: Record<BulkFormat, string> = { jpeg: "jpg", png: "png", webp: "webp" };
export const FORMAT_MIME: Record<BulkFormat, "image/jpeg" | "image/png" | "image/webp"> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};
export const FORMAT_LABEL: Record<BulkFormat, string> = { jpeg: "JPG", png: "PNG", webp: "WebP" };

/** Whole pixels for a printed size at a DPI (2.54 cm to the inch). */
export function physicalToPixels(size: number, unit: PhysicalUnit, dpi: number): number {
  const inches = unit === "cm" ? size / 2.54 : size / 25.4;
  return Math.max(1, Math.round(inches * dpi));
}

/** The exact output frame in pixels, or null when each image keeps its own size. */
export function framePixels(frame: BulkFrame): { width: number; height: number } | null {
  if (frame.kind === "original") return null;
  if (frame.kind === "pixels") return { width: frame.width, height: frame.height };
  return {
    width: physicalToPixels(frame.width, frame.unit, frame.dpi),
    height: physicalToPixels(frame.height, frame.unit, frame.dpi),
  };
}

/** Photos are cut to a person's frame. A wider one is a signature's or a banner's. */
export function cutsPortraits({ frame }: BulkSettings): boolean {
  const px = framePixels(frame);
  return !!px && frame.kind !== "original" && frame.fit === "crop" && px.width > 0 && px.width <= px.height;
}

/** The DPI to write: the one asked for, else the one a printed size was converted at. */
export function effectiveDpi(settings: BulkSettings): number | null {
  if (settings.dpi) return settings.dpi;
  return settings.frame.kind === "physical" ? settings.frame.dpi : null;
}

/** JPG files are the only output that can carry a minimum (padding) and a DPI here. */
export function supportsMinKb(settings: BulkSettings): boolean {
  return settings.output === "files" && settings.format === "jpeg";
}

export function supportsDpi(settings: BulkSettings): boolean {
  return settings.output === "files" && settings.format === "jpeg";
}

const isWhole = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;

/**
 * Every problem with the settings, in the words the view shows next to the
 * field. Empty when the run can start.
 */
export function validateBulkSettings(settings: BulkSettings): string[] {
  const problems: string[] = [];
  const { frame } = settings;
  if (frame.kind === "pixels") {
    if (!isWhole(frame.width, 1, BULK_LIMITS.maxPixels) || !isWhole(frame.height, 1, BULK_LIMITS.maxPixels)) {
      problems.push(`Type the width and height as whole pixels from 1 to ${BULK_LIMITS.maxPixels.toLocaleString("en-IN")}.`);
    }
  } else if (frame.kind === "physical") {
    const max = BULK_LIMITS.maxPhysical[frame.unit];
    const ok = (n: number) => Number.isFinite(n) && n > 0 && n <= max;
    if (!ok(frame.width) || !ok(frame.height)) {
      problems.push(`Type the width and height in ${frame.unit}, more than 0 and up to ${max}.`);
    } else if (!isWhole(frame.dpi, 1, BULK_LIMITS.maxDpi)) {
      problems.push(`Type the DPI as a whole number from 1 to ${BULK_LIMITS.maxDpi}.`);
    } else {
      const px = framePixels(frame)!;
      if (px.width > BULK_LIMITS.maxPixels || px.height > BULK_LIMITS.maxPixels) {
        problems.push("That size at that DPI is too large to make. Lower the DPI or the size.");
      }
    }
  }
  if (settings.maxKb !== null && !isWhole(settings.maxKb, 1, BULK_LIMITS.maxKb)) {
    problems.push(`Type the maximum as whole KB from 1 to ${BULK_LIMITS.maxKb.toLocaleString("en-IN")}, or leave it empty.`);
  }
  if (settings.minKb !== null) {
    if (!supportsMinKb(settings)) {
      problems.push("A minimum size works for JPG files only.");
    } else if (!isWhole(settings.minKb, 1, BULK_LIMITS.maxKb)) {
      problems.push("Type the minimum as whole KB, or leave it empty.");
    } else if (settings.maxKb !== null && settings.minKb >= settings.maxKb) {
      problems.push("The minimum must be smaller than the maximum.");
    } else if (settings.maxKb !== null && settings.maxKb < minCapKbForFloor(settings.minKb)) {
      // No file is both: forms count 1 KB as 1000 or as 1024 bytes.
      problems.push(`For a ${settings.minKb} KB minimum, set the maximum to ${minCapKbForFloor(settings.minKb)} KB or more.`);
    }
  }
  if (settings.dpi !== null) {
    if (!supportsDpi(settings)) {
      problems.push("DPI can be written into JPG files only.");
    } else if (!isWhole(settings.dpi, 1, BULK_LIMITS.maxDpi)) {
      problems.push(`Type the DPI as a whole number from 1 to ${BULK_LIMITS.maxDpi}.`);
    }
  }
  if (settings.naming.kind === "numbered" && !sanitizeBaseName(settings.naming.base)) {
    problems.push("Type a name for the files, such as photo.");
  }
  return problems;
}

/**
 * A file-name stem safe on Windows, macOS, Android and in a ZIP: letters
 * (any script), digits, spaces, dot, dash and underscore; no path parts; at
 * most 60 characters.
 */
export function sanitizeBaseName(name: string): string {
  return name
    .normalize("NFC")
    .replace(/[^\p{L}\p{M}\p{N} ._-]+/gu, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^[\s.-]+|[\s.-]+$/g, "")
    .slice(0, 60)
    .trim();
}

/** The original name without its extension, made safe. */
export function stemOf(fileName: string): string {
  const stem = fileName.replace(/\.[^./\\]+$/, "");
  return sanitizeBaseName(stem) || "image";
}

/**
 * The output names for a run, in input order, unique within the run
 * ("scan.jpg", "scan (2).jpg") so a ZIP never silently overwrites a file.
 */
export function outputNames(fileNames: readonly string[], naming: BulkNaming, extension: string): string[] {
  const digits = Math.max(2, String(fileNames.length).length);
  const base = naming.kind === "numbered" ? sanitizeBaseName(naming.base) || "image" : "";
  const used = new Map<string, number>();
  return fileNames.map((name, index) => {
    const stem = naming.kind === "numbered" ? `${base}-${String(index + 1).padStart(digits, "0")}` : stemOf(name);
    const key = `${stem}.${extension}`.toLowerCase();
    const seen = used.get(key) ?? 0;
    used.set(key, seen + 1);
    return seen === 0 ? `${stem}.${extension}` : `${stem} (${seen + 1}).${extension}`;
  });
}

/**
 * The KB each page may use so the whole PDF stays under `maxKb`. The PDF's
 * own structure takes about 1 KB plus a few hundred bytes a page; the rest is
 * shared equally. `tightening` (0–1) shrinks it after an attempt came out over.
 */
export function pdfPageBudgetKb(maxKb: number, pages: number, tightening = 1): number {
  const overheadKb = 1 + pages * 0.4;
  return Math.max(1, Math.floor(((maxKb - overheadKb) / Math.max(1, pages)) * tightening));
}

/**
 * Bits per pixel of a detailed photo at the encoder's lowest normal quality.
 * Above capBytes × 8 / 0.25 pixels such a photo can't fit the cap, so bulk
 * starts its search there. A very plain image (a flat scan, a logo) could have
 * fit more pixels at a lower quality; bulk gives it fewer pixels at a higher
 * quality instead, which is what forms want.
 */
export const MIN_BITS_PER_PIXEL = 0.25;

/**
 * The scale (0–1] that brings an image down to MIN_BITS_PER_PIXEL's pixel
 * ceiling for `maxKb`. Starting the KB search there skips slow encodes at
 * sizes that won't fit (a 12 MP photo for a 50 KB cap: 3.3× faster in bulk,
 * measured 7 Dec 2026); the search still picks the largest size that fits
 * below it.
 */
export function prescaleForCap(width: number, height: number, maxKb: number): number {
  const maxPixels = (maxKb * 1000 * 8) / MIN_BITS_PER_PIXEL;
  const pixels = width * height;
  return pixels <= maxPixels ? 1 : Math.sqrt(maxPixels / pixels);
}

/** One image's outcome, as the results list shows it. */
export interface BulkItemResult {
  /** Index in the input list. */
  index: number;
  sourceName: string;
  outputName: string;
  blob: Blob | null;
  bytes: number;
  width: number;
  height: number;
  /** Met every limit that was asked for. */
  ok: boolean;
  /** Why it didn't, in the visitor's words. Null when ok. */
  problem: string | null;
  /** The size limit was met only by lowering quality a lot: worth a look. */
  qualityReduced: boolean;
  /** Edges were cut off to reach the width and height asked for: worth a look. */
  cropped: boolean;
  /**
   * The image's own size, when it was too large for this device and was made
   * smaller on load while "keep each image's size" was chosen (CLAUDE.md §4:
   * never shrink silently).
   */
  shrunkFrom: { width: number; height: number } | null;
  /** A small preview (object URL) made while the image was in memory. The view revokes it. */
  thumbUrl: string | null;
}

export interface BulkSummary {
  total: number;
  passed: number;
  failed: number;
  bytes: number;
}

export function summarize(results: readonly BulkItemResult[]): BulkSummary {
  const passed = results.filter((r) => r.ok).length;
  return {
    total: results.length,
    passed,
    failed: results.length - passed,
    // The ready files: what the ZIP holds.
    bytes: results.reduce((sum, r) => sum + (r.ok && r.blob ? r.bytes : 0), 0),
  };
}

/** Messages shown for a file that could not meet the settings. */
export const BULK_PROBLEMS = {
  unreadable: "Couldn't read this file. Re-export it as JPG or PNG from your gallery, then add it again.",
  overCap: (kb: number) =>
    `Couldn't get it under ${kb} KB without it turning blurry. Try a larger limit or a smaller size.`,
  pngOverCap: (kb: number) =>
    `Couldn't get this PNG under ${kb} KB at this size. Try JPG, a larger limit or a smaller size.`,
  webpUnsupported: "This browser can't save WebP files. Pick JPG or PNG, or try another browser.",
  backgroundFailed:
    "Couldn't remove the background from this photo in time. Run it again, or use a photo where the subject stands out from what's behind it.",
  backgroundFailedAll:
    "Couldn't remove the background from any of these photos. Run it again, or use photos where the subject stands out from what's behind it.",
  backgroundUnavailable:
    "Background removal isn't working in this browser right now. Check your connection, reload the page and try again.",
  pdfUnreadable: "Couldn't read any of these files. Re-export them as JPG or PNG from your gallery, then add them again.",
  pdfOverCap: (kb: number) =>
    `The PDF couldn't get under ${kb} KB with every page still readable. Try a larger limit or fewer images.`,
  /**
   * The image was downscaled on load (lib/pipeline.ts caps the longest side
   * per device). Only a phone can do better elsewhere, so only a phone is
   * told to use a computer.
   */
  shrunk: (from: { width: number; height: number }, onPhone: boolean) =>
    onPhone
      ? `Made smaller from ${from.width}×${from.height}px so this phone doesn't run out of memory. For full size, use a computer.`
      : `Made smaller from ${from.width}×${from.height}px, the largest this tool handles in a browser.`,
  shrunkForCutout: (from: { width: number; height: number }, maxEdge: number) =>
    `Made smaller from ${from.width}×${from.height}px to ${maxEdge}px on the long side before removing the background.`,
} as const;
