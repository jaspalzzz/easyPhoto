import { ensureDecodable } from "@/lib/heic";
import { loadImageFromFile } from "@/lib/pipeline";
import { signatureUploadTrim, trimToContent, type TransparentOptions } from "@/lib/signature";
import type { InkColour } from "@/lib/inkColour";
import { NoSignatureError } from "@/lib/signatureErrors";

/** Longest side a signature photo is cleaned at; far more than it is placed at. */
const MAX_SIDE = 2400;

export interface UploadedSignature {
  url: string;
  /** The ink was pale; it has been made stronger, but may still look light. */
  faint: boolean;
}

export interface CleanSignature {
  canvas: HTMLCanvasElement;
  /** The ink was pale; see {@link UploadedSignature}. */
  faint: boolean;
  /** Null when it isn't clear. */
  colour: InkColour | null;
  /** It shows a person or a thing, not ink on paper. */
  looksLikePhoto: boolean;
  /** It seems to lie on its side. */
  sideways: boolean;
  /** Something besides the signature is left in it. */
  strayMarks: boolean;
}

/**
 * The ink of a signature photo or scan on a see-through background, trimmed.
 * The paper is whitened first: a fixed "lighter than this is paper" cut kept
 * grey or shadowed phone-photo paper, so the signature came out as a grey block.
 */
export async function signatureInk(
  image: HTMLImageElement | HTMLCanvasElement,
  size: { width: number; height: number },
  cut?: TransparentOptions,
  /** How many signatures one below another the exam wants. */
  copies = 1,
): Promise<CleanSignature> {
  // Loaded on demand: people who draw their signature never need it.
  const { readSignature } = await import("@/lib/signatureRead");
  const k = Math.min(1, MAX_SIDE / Math.max(size.width, size.height));
  const width = Math.max(1, Math.round(size.width * k));
  const height = Math.max(1, Math.round(size.height * k));
  const reading = readSignature(image, { width, height });
  const ink = reading.cut(cut);
  const { canvas, bbox } = trimToContent(ink, signatureUploadTrim(width, height));
  if (!bbox) throw new NoSignatureError();
  const { faint, looksLikePhoto } = reading;
  return {
    canvas,
    faint,
    colour: reading.colourOf(canvas),
    looksLikePhoto,
    sideways: reading.sideways(canvas, copies),
    strayMarks: reading.strayMarksIn(ink, bbox),
  };
}

/** A signature cut out of a photo of it on paper, as a PNG data URL. */
export async function signatureFromPhoto(file: File): Promise<UploadedSignature> {
  const { image, size, url } = await loadImageFromFile(await ensureDecodable(file));
  try {
    const { canvas, faint } = await signatureInk(image, size);
    return { url: canvas.toDataURL("image/png"), faint };
  } finally {
    URL.revokeObjectURL(url);
  }
}
