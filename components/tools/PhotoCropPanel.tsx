"use client";

import * as React from "react";
import { Cropper, type ReactCropperElement } from "react-cropper";
import "cropperjs/dist/cropper.css";
import { ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CropRect } from "@/lib/faceCoverage";

/**
 * A crop box locked to the form's photo shape. Loaded only when someone taps
 * "Adjust crop", so the cropping library stays out of the page's first load.
 * Crops are in the original photo's pixels, whatever size `src` is.
 */
export function PhotoCropPanel({
  src,
  photoSize,
  aspect,
  crop,
  onApply,
  onCancel,
}: {
  src: string;
  photoSize: { width: number; height: number };
  aspect: number;
  /** The crop in use, so the box opens where it was left. */
  crop: CropRect | null;
  onApply: (crop: CropRect) => void;
  onCancel: () => void;
}) {
  const ref = React.useRef<ReactCropperElement>(null);
  const [ready, setReady] = React.useState(false);
  const cropper = () => ref.current?.cropper;
  /** Photo pixels per pixel of `src`. */
  const perSrcPx = () => photoSize.width / (cropper()?.getImageData().naturalWidth || photoSize.width);

  const apply = () => {
    const box = cropper()?.getData();
    if (!box) return;
    const k = perSrcPx();
    const x = Math.max(0, Math.round(box.x * k));
    const y = Math.max(0, Math.round(box.y * k));
    onApply({
      x,
      y,
      width: Math.max(1, Math.min(photoSize.width - x, Math.round(box.width * k))),
      height: Math.max(1, Math.min(photoSize.height - y, Math.round(box.height * k))),
    });
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Move the box or drag its corners. Keep your whole head inside, with a little space above it.
      </p>
      <div className="overflow-hidden rounded-md border border-hairline bg-paper">
        <Cropper
          ref={ref}
          src={src}
          style={{ height: "min(420px, 55vh)", width: "100%" }}
          aspectRatio={aspect}
          viewMode={1}
          dragMode="move"
          autoCropArea={1}
          background={false}
          responsive
          checkOrientation={false}
          guides
          ready={() => {
            if (crop) {
              const k = perSrcPx();
              cropper()?.setData({ x: crop.x / k, y: crop.y / k, width: crop.width / k, height: crop.height / k });
            }
            setReady(true);
          }}
        />
      </div>
      <div className="flex justify-center gap-2">
        <Button variant="outline" size="icon" aria-label="Zoom in" onClick={() => cropper()?.zoom(0.1)} disabled={!ready}>
          <ZoomIn className="h-4 w-4" strokeWidth={1.75} />
        </Button>
        <Button variant="outline" size="icon" aria-label="Zoom out" onClick={() => cropper()?.zoom(-0.1)} disabled={!ready}>
          <ZoomOut className="h-4 w-4" strokeWidth={1.75} />
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="cta" onClick={apply} disabled={!ready}>
          Use this crop
        </Button>
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
