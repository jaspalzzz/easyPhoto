import type { CropRect } from "@/lib/faceCoverage";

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

/**
 * The photo on a white background, cut out on this device. Drawn no larger
 * than MAX_EDIT_SIDE_PX, in the same shape as the photo.
 */
export async function withWhiteBackground(photo: {
  image: HTMLImageElement;
  file: Blob;
  size: { width: number; height: number };
}): Promise<HTMLCanvasElement> {
  const { removeBgSmart, compositeFull } = await import("@/lib/segmentation");
  return compositeFull(await removeBgSmart(photo.image, photo.file, fitWithin(photo.size)), "#FFFFFF");
}
