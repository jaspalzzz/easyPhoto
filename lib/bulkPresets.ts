/**
 * One-tap settings for the bulk view. Exam presets read the sourced records
 * in lib/portalPresets.ts (CLAUDE.md §3: no new numbers here). Generic
 * presets make no claim about anyone's rules.
 */

import { DEFAULT_BULK_SETTINGS, type BulkSettings } from "./bulk";
import type { PortalSpec } from "./portalPresets";

export interface BulkPreset {
  id: string;
  label: string;
  /** "exam": from an official source, shown with it. "general": our own convenience. */
  group: "general" | "exam";
  settings: BulkSettings;
  /** The exam record a preset came from, for its source line. */
  spec?: PortalSpec;
}

const general = (id: string, label: string, patch: Partial<BulkSettings>): BulkPreset => ({
  id,
  label,
  group: "general",
  settings: { ...DEFAULT_BULK_SETTINGS, ...patch },
});

export const GENERAL_BULK_PRESETS: readonly BulkPreset[] = [
  general("under-20", "Each under 20 KB (JPG)", { maxKb: 20 }),
  general("under-50", "Each under 50 KB (JPG)", { maxKb: 50 }),
  general("under-100", "Each under 100 KB (JPG)", { maxKb: 100 }),
  general("under-200", "Each under 200 KB (JPG)", { maxKb: 200 }),
  general("to-png", "Convert all to PNG", { format: "png" }),
  general("to-jpg", "Convert all to JPG", { format: "jpeg" }),
  general("to-webp", "Convert all to WebP", { format: "webp" }),
  general("square-white", "Square 1000 × 1000, white edges (JPG)", {
    frame: { kind: "pixels", width: 1000, height: 1000, fit: "pad" },
  }),
  general("one-pdf", "All in one PDF", { output: "pdf" }),
];

const shortName = (spec: PortalSpec) => spec.name.split(" (")[0];

/**
 * A preset is offered only when bulk enforces everything the record publishes
 * about the image's shape (MakeAdsenseTool review, 7 Dec 2026). Bulk can set
 * exact pixels or keep the shape; it can't crop to a ratio, keep a side range
 * or check a face. So:
 *   - a photo preset needs no published shape at all (KB band only), because
 *     a face crop belongs in the single-photo tool, which checks the face;
 *   - a signature preset needs exact pixels or no published shape.
 */
function photoFitsBulk(spec: PortalSpec): boolean {
  return !spec.photoWidthPx && !spec.photoHeightPx && !spec.photoAspectRatio && !spec.photoSidePx;
}

function signatureFitsBulk(spec: PortalSpec): boolean {
  if (spec.sigSidePx) return false;
  if (spec.sigWidthPx && spec.sigHeightPx) return true;
  return !spec.sigWidthPx && !spec.sigHeightPx && !spec.sigAspectRatio;
}

/**
 * Photo and signature presets for each listed exam, from its sourced record.
 * The photo is skipped where the form captures it live (no file to upload),
 * and wherever bulk couldn't enforce the published shape (see above).
 */
export function examBulkPresets(specs: readonly PortalSpec[]): BulkPreset[] {
  const presets: BulkPreset[] = [];
  for (const spec of specs) {
    if (!spec.noPhotoUpload && !spec.isLiveCapture && spec.photoLimitKb && photoFitsBulk(spec)) {
      presets.push({
        id: `${spec.id}-photo`,
        label: `${shortName(spec)} · Photo`,
        group: "exam",
        spec,
        settings: {
          ...DEFAULT_BULK_SETTINGS,
          frame: { kind: "original" },
          maxKb: spec.photoLimitKb,
          minKb: spec.photoMinKb ?? null,
          dpi: spec.dpi ?? null,
        },
      });
    }
    if (!spec.noSignatureUpload && spec.sigLimitKb && signatureFitsBulk(spec)) {
      presets.push({
        id: `${spec.id}-signature`,
        label: `${shortName(spec)} · Signature`,
        group: "exam",
        spec,
        settings: {
          ...DEFAULT_BULK_SETTINGS,
          frame:
            spec.sigWidthPx && spec.sigHeightPx
              ? { kind: "pixels", width: spec.sigWidthPx, height: spec.sigHeightPx, fit: "pad" }
              : { kind: "original" },
          maxKb: spec.sigLimitKb,
          minKb: spec.sigMinKb ?? null,
          dpi: spec.dpi ?? null,
        },
      });
    }
  }
  return presets;
}
