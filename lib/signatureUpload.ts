import { ensureDecodable } from "@/lib/heic";
import { loadImageFromFile } from "@/lib/pipeline";
import {
  SIGNATURE_CLEAN_DEFAULTS,
  signatureUploadTrim,
  trimToContent,
  whiteToTransparent,
} from "@/lib/signature";
import { NoSignatureError } from "@/lib/signatureErrors";

/** Longest side a signature photo is cleaned at; far more than it is placed at. */
const MAX_SIDE = 2400;

/**
 * Pale pencil or thin ballpoint is only a little darker than its paper, and
 * the usual cuts made it vanish without a word. When they leave weak ink, the
 * picture is done again with these, which keep more. Not from the start: on
 * ruled paper they keep the lines too.
 */
const KEEP_PALE_INK = { whitePoint: 0.9, inkPoint: 0.7 };
const PALE_CUT = { threshold: 240, softness: 80 };
/** Ink below this (0–255) is weak: kept more carefully, then strengthened to it. */
const SOLID_ALPHA = 230;
/** Below this it was hard to read before strengthening, so the person is told. */
const FAINT_ALPHA = 130;

/** How solid the darker part of the ink is: the 80th percentile of its alpha, 0 with no ink. */
export function inkStrength(pixels: Uint8ClampedArray): number {
  const counts = new Uint32Array(256);
  let total = 0;
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] <= 16) continue;
    counts[pixels[i]] += 1;
    total += 1;
  }
  for (let a = 255, seen = 0; a > 16 && total > 0; a -= 1) {
    seen += counts[a];
    if (seen >= total * 0.2) return a;
  }
  return 0;
}

const strengthOf = (ink: HTMLCanvasElement) =>
  inkStrength(ink.getContext("2d")!.getImageData(0, 0, ink.width, ink.height).data);

export interface UploadedSignature {
  url: string;
  /** The ink was pale; it has been made stronger, but may still look light. */
  faint: boolean;
}

/**
 * A signature cut out of a photo of it on paper: the ink on a transparent
 * background, trimmed, as a PNG data URL. The paper is whitened first. A fixed
 * "lighter than 200 is paper" cut kept grey or shadowed phone-photo paper, so
 * the signature landed on the photo as a grey block (11 Dec 2026).
 */
export async function signatureFromPhoto(file: File): Promise<UploadedSignature> {
  const { image, size, url } = await loadImageFromFile(await ensureDecodable(file));
  try {
    // Loaded on demand: people who draw their signature never need it.
    const { whitenedPaperCopy } = await import("@/lib/paperFlatten");
    const k = Math.min(1, MAX_SIDE / Math.max(size.width, size.height));
    const width = Math.max(1, Math.round(size.width * k));
    const height = Math.max(1, Math.round(size.height * k));
    let ink = whiteToTransparent(whitenedPaperCopy(image, width, height), SIGNATURE_CLEAN_DEFAULTS);
    let strength = strengthOf(ink);
    if (strength < SOLID_ALPHA) {
      const paper = whitenedPaperCopy(image, width, height, KEEP_PALE_INK);
      ink = whiteToTransparent(paper, PALE_CUT);
      strength = strengthOf(ink);
      if (strength > 0 && strength < SOLID_ALPHA) {
        ink = whiteToTransparent(paper, { ...PALE_CUT, inkContrast: Math.min(3, SOLID_ALPHA / strength) });
      }
    }
    const { canvas, bbox } = trimToContent(ink, signatureUploadTrim(ink.width, ink.height));
    if (!bbox) throw new NoSignatureError();
    return { url: canvas.toDataURL("image/png"), faint: strength < FAINT_ALPHA };
  } finally {
    URL.revokeObjectURL(url);
  }
}
