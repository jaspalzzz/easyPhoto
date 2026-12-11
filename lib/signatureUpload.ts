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
const MAX_SIDE = 1600;

/**
 * A signature cut out of a photo of it on paper: the ink on a transparent
 * background, trimmed, as a PNG data URL. The paper is whitened first. A fixed
 * "lighter than 200 is paper" cut kept grey or shadowed phone-photo paper, so
 * the signature landed on the photo as a grey block (11 Dec 2026).
 */
export async function signatureFromPhoto(file: File): Promise<string> {
  const { image, size, url } = await loadImageFromFile(await ensureDecodable(file));
  try {
    // Loaded on demand: people who draw their signature never need it.
    const { whitenedPaperCopy } = await import("@/lib/paperFlatten");
    const k = Math.min(1, MAX_SIDE / Math.max(size.width, size.height));
    const paper = whitenedPaperCopy(
      image,
      Math.max(1, Math.round(size.width * k)),
      Math.max(1, Math.round(size.height * k)),
    );
    const ink = whiteToTransparent(paper, { ...SIGNATURE_CLEAN_DEFAULTS, inkColor: "original" });
    const { canvas, bbox } = trimToContent(ink, signatureUploadTrim(ink.width, ink.height));
    if (!bbox) throw new NoSignatureError();
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}
