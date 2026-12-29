import type { Box, CropRect } from "@/lib/faceCoverage";
import { imageToCanvas } from "@/lib/imaging";

/**
 * Longest side of an edited photo. Phone photos are 12 MP or more, and several
 * full-size copies at once can crash a low-memory phone; this is still over
 * four times the pixels of a 4.5 × 3.5 cm print at 300 DPI, per side.
 */
export const MAX_EDIT_SIDE_PX = 2400;

/** `size` scaled down, never up, so its longest side fits `maxSide`. */
export function fitWithin(size: { width: number; height: number }, maxSide = MAX_EDIT_SIDE_PX) {
  const k = Math.min(1, maxSide / Math.max(size.width, size.height));
  return { width: Math.max(1, Math.round(size.width * k)), height: Math.max(1, Math.round(size.height * k)) };
}

/**
 * Where a photo is cut to reach `aspect` unless the person moves it, or null
 * if it is that shape already. Sides are trimmed equally. Top and bottom are
 * not: a tall photo loses a quarter of the excess above the head and the rest
 * below, since heads sit high in phone photos.
 */
export function startingCrop(size: { width: number; height: number }, aspect: number): CropRect | null {
  const { width, height } = size;
  if (Math.abs(width / height / aspect - 1) < 0.005) return null;
  if (width / height > aspect) {
    const w = Math.max(1, Math.round(height * aspect));
    return { x: Math.round((width - w) / 2), y: 0, width: w, height };
  }
  const h = Math.max(1, Math.round(width / aspect));
  return { x: 0, y: Math.round((height - h) / 4), width, height: h };
}

/** Whether a crop keeps the whole photo, give or take the rounding of the crop box. */
export function coversPhoto(crop: CropRect, size: { width: number; height: number }): boolean {
  return crop.width >= size.width * 0.997 && crop.height >= size.height * 0.997;
}

/**
 * The photo on a white background, cut out on this device. Drawn no larger
 * than MAX_EDIT_SIDE_PX, in the same shape as the photo.
 */
export async function withWhiteBackground(photo: {
  image: HTMLImageElement;
  file: Blob;
  size: { width: number; height: number };
}): Promise<HTMLCanvasElement> {
  const size = fitWithin(photo.size);
  const { cutPlainBackground } = await import("@/lib/plainBackground");
  if (cutPlainBackground(photo.image, size, "#FFFFFF")) return imageToCanvas(photo.image, size.width, size.height, "#FFFFFF");
  const { removeBgSmart, compositeFull } = await import("@/lib/segmentation");
  return compositeFull(await removeBgSmart(photo.image, photo.file, size), "#FFFFFF");
}

/** Share of the photo's height the head fills in a form photo: our choice, leaving the neck and shoulders in. */
const FORM_HEAD_SHARE = 0.6;
/** Share of the photo's height left above the head. */
const FORM_SPACE_ABOVE = 0.12;

/**
 * A head-and-shoulders crop of `aspect` around a detected head, or null when
 * the photo has no room for one that keeps the whole head.
 */
export function headAndShouldersCrop(
  head: Box,
  size: { width: number; height: number },
  aspect: number,
): CropRect | null {
  const headW = head.right - head.left;
  const headH = head.bottom - head.top;
  if (!(headW > 0) || !(headH > 0)) return null;
  // Tall enough for the head's share, and wide enough to keep both ears.
  const wanted = Math.max(headH / FORM_HEAD_SHARE, (headW * 1.2) / aspect);
  const h = Math.min(wanted, size.height, size.width / aspect);
  const w = h * aspect;
  const x = Math.min(Math.max(0, (head.left + head.right - w) / 2), size.width - w);
  const y = Math.min(Math.max(0, head.top - h * FORM_SPACE_ABOVE), size.height - h);
  if (head.left < x || head.right > x + w || head.top < y || head.bottom > y + h) return null;
  return { x: Math.round(x), y: Math.round(y), width: Math.round(w), height: Math.round(h) };
}
