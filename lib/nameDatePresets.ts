import type { PortalSpec } from "@/lib/portalPresets";
import { allPortalSpecs, photoDimsPx } from "@/lib/specRegistry";

export interface NameDatePreset {
  id: string;
  name: string;
  specId: string;
  width: number | null;
  height: number | null;
  ar: number;
  kb: number;
  minKb: number | null;
  /** Published fixed strip height, when the authority specifies one. */
  stripHeightPx: number | null;
  /** What the file has to state; null to keep what the photo itself states. */
  dpi: number | null;
}

/**
 * 3.5 x 4.5 cm at 300 DPI: the finished photo, strip included, where a form gives
 * its size in centimetres only. The APPSC manual (OTPR user manual, page 7, read
 * 29 Dec 2026) shows its 3.5cm x 4.5cm sample with the name and date inside it.
 */
const CM_FRAME = { width: 413, height: 531, dpi: 300 };

/**
 * Build the name/date tool's portal choices from the registry flag. A newly
 * verified portal therefore appears automatically instead of requiring a
 * second manually-maintained list in the tool component.
 */
export function buildNameDatePresets(
  specs: PortalSpec[] = allPortalSpecs()
): NameDatePreset[] {
  return specs
    .filter((spec) => spec.requiresNameDate === true)
    .map((spec) => {
      const dims = photoDimsPx(spec) ?? "";
      const kbRange = spec.photoMinKb
        ? `${spec.photoMinKb}–${spec.photoLimitKb} KB`
        : `≤${spec.photoLimitKb} KB`;
      const detail = [dims, kbRange].filter(Boolean).join(", ");
      const stripMatch = spec.description.match(/lower\s+(\d+)\s*px/i);
      const stripHeightPx = stripMatch ? Number(stripMatch[1]) : null;
      const { width, height, dpi } =
        spec.photoWidthPx && spec.photoHeightPx
          ? { width: spec.photoWidthPx, height: spec.photoHeightPx, dpi: spec.dpi ?? null }
          : { ...CM_FRAME, dpi: spec.dpi ?? CM_FRAME.dpi };

      return {
        id: spec.id,
        name: detail ? `${spec.name} (${detail})` : spec.name,
        specId: spec.id,
        width,
        height,
        ar: width / Math.max(1, height - (stripHeightPx ?? Math.round(height * 0.15))),
        kb: spec.photoLimitKb,
        minKb: spec.photoMinKb ?? null,
        stripHeightPx,
        dpi,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

type Frame = Pick<NameDatePreset, "width" | "height" | "ar" | "stripHeightPx">;
type CropBox = { x: number; y: number; width: number; height: number };

/** Height of the white strip in the finished file; undefined when no form sets the height. */
export function stripPx(frame: Frame, percent: number): number | undefined {
  if (!frame.height) return undefined;
  return frame.stripHeightPx ?? Math.max(1, Math.round(frame.height * (percent / 100)));
}

/** Shape (width / height) of the photo above the strip; `ar`, the crop box's, is for 15%. */
export function photoShape(frame: Frame, percent: number): number {
  const strip = stripPx(frame, percent);
  return frame.width && frame.height && strip ? frame.width / Math.max(1, frame.height - strip) : frame.ar;
}

/**
 * The crop in another shape, with all that was in it: it grows to the sides or down, as
 * trimming it cut a chin. Only a crop with no room left to grow loses some of its foot.
 */
export function reshapeCrop(crop: CropBox, shape: number, photo: { width: number; height: number }): CropBox {
  const width = Math.min(Math.max(crop.width, crop.height * shape), photo.width, photo.height * shape);
  const height = width / shape;
  const inside = (at: number, size: number, limit: number) => Math.max(0, Math.min(at, limit - size));
  return {
    x: inside(crop.x + (crop.width - width) / 2, width, photo.width),
    y: inside(crop.y, height, photo.height),
    width,
    height,
  };
}

export const NAME_DATE_PRESETS = buildNameDatePresets();
