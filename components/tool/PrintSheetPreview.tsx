"use client";

import * as React from "react";
import { sheetPlacements, type PaperSize } from "@/lib/printSheet";

/** Longer side of the on-screen sheet, in px. */
const PREVIEW_MAX_PX = 180;

/**
 * The print sheet as the PDF will come out: the same grid and placement as
 * generatePrintSheet(), drawn small. Slots past `copies` show as empty
 * outlines. Shared by the country makers and the India form photo, so both
 * preview the sheet the same way.
 */
export function PrintSheetPreview({
  canvas,
  photoMm,
  paperSize,
  marginMm,
  gapMm,
  copies,
  label,
}: {
  canvas: HTMLCanvasElement;
  photoMm: { width: number; height: number };
  paperSize: PaperSize;
  marginMm?: number;
  gapMm?: number;
  /** Photos on the sheet; a full sheet when left out. */
  copies?: number;
  /** What a screen reader hears for the picture. */
  label?: string;
}) {
  const tileImageUrl = React.useMemo(() => canvas.toDataURL("image/jpeg", 0.7), [canvas]);
  // Every slot on the sheet, then fill the first `copies` of them.
  const { layout, placements } = React.useMemo(
    () => sheetPlacements({ width: photoMm.width, height: photoMm.height }, { paperSize, marginMm, gapMm }),
    [photoMm.width, photoMm.height, paperSize, marginMm, gapMm],
  );
  const filled = Math.min(copies ?? layout.capacity, layout.capacity);
  const scale = PREVIEW_MAX_PX / Math.max(layout.sheet.w, layout.sheet.h);

  return (
    <div className="flex justify-center rounded-md border border-hairline bg-accent/20 py-3">
      <div
        role={label ? "img" : undefined}
        aria-label={label}
        className="relative bg-white shadow-sm"
        style={{ width: layout.sheet.w * scale, height: layout.sheet.h * scale }}
      >
        {placements.map((p, i) => (
          <div
            key={i}
            className={
              i < filled
                ? "absolute border border-dashed border-ink-faint/60 bg-cover bg-center"
                : "absolute border border-dashed border-ink-faint/25"
            }
            style={{
              left: p.x * scale,
              top: p.y * scale,
              width: photoMm.width * scale,
              height: photoMm.height * scale,
              backgroundImage: i < filled ? `url(${tileImageUrl})` : undefined,
            }}
          />
        ))}
      </div>
    </div>
  );
}
