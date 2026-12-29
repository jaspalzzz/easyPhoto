import type Cropper from "cropperjs";
import type { CropRect } from "@/lib/faceCoverage";

/** Keeps a crop as large as the photo under Cropper's own limit after it has rounded. */
const JUST_UNDER = 1 - 1e-6;

/**
 * Puts a crop box where it was, or where a head is. Cropper sends a box that is larger than
 * the photo, by a pixel or by a rounding error, back to the middle: a crop at the left of
 * a wide photo moved to somebody else's face when the phone was turned (29 Dec 2026).
 */
export function putCrop(cropper: Cropper | undefined, crop: CropRect): void {
  if (!cropper) return;
  const { naturalWidth, naturalHeight } = cropper.getImageData();
  const shape = crop.width / crop.height;
  const width = Math.min(crop.width, naturalWidth * JUST_UNDER, naturalHeight * JUST_UNDER * shape);
  cropper.setData({ x: crop.x, y: crop.y, width, height: width / shape });
}
