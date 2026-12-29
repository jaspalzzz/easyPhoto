import { ensureDecodable } from "@/lib/heic";
import { loadImageFromFile } from "@/lib/pipeline";
import {
  SIGNATURE_CLEAN_DEFAULTS,
  signatureUploadTrim,
  trimToContent,
  whiteToTransparent,
} from "@/lib/signature";
import { NoSignatureError } from "@/lib/signatureErrors";
import { cutPaleInk, FAINT_ALPHA, findPaleInk } from "@/lib/signatureInk";

/** Longest side a signature photo is cleaned at; far more than it is placed at. */
const MAX_SIDE = 2400;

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
    const pale = findPaleInk(ink, (opts) => whitenedPaperCopy(image, width, height, opts));
    if (pale) ink = cutPaleInk(pale);
    const { canvas, bbox } = trimToContent(ink, signatureUploadTrim(ink.width, ink.height));
    if (!bbox) throw new NoSignatureError();
    return { url: canvas.toDataURL("image/png"), faint: !!pale && pale.strength < FAINT_ALPHA };
  } finally {
    URL.revokeObjectURL(url);
  }
}
