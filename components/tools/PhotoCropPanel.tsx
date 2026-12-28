"use client";

import * as React from "react";
import { Cropper, type ReactCropperElement } from "react-cropper";
import "cropperjs/dist/cropper.css";
import { ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CropRect } from "@/lib/faceCoverage";
import { CROP_H } from "./cropHeight";

const PHOTO_HINT = "Keep your whole head inside, with a little space above it.";

/**
 * A crop box, locked to a shape when `aspect` is given. Loaded once a photo is in, so
 * the cropping library stays out of the page's first load.
 * Crops are in the original photo's pixels, whatever size `src` is.
 */
export function PhotoCropPanel({
  src,
  photoSize,
  aspect,
  crop,
  hint = PHOTO_HINT,
  onApply,
  onCancel,
}: {
  src: string;
  photoSize: { width: number; height: number };
  /** Width ÷ height to keep; any shape without it. */
  aspect?: number;
  /** The crop in use, so the box opens where it was left. */
  crop: CropRect | null;
  /** What to keep inside the box. */
  hint?: string;
  onApply: (crop: CropRect) => void;
  onCancel: () => void;
}) {
  const ref = React.useRef<ReactCropperElement>(null);
  const [ready, setReady] = React.useState(false);
  const cropper = () => ref.current?.cropper;
  /** Photo pixels per pixel of `src`. */
  const perSrcPx = () => photoSize.width / (cropper()?.getImageData().naturalWidth || photoSize.width);

  const readCrop = (): CropRect | null => {
    const box = cropper()?.getData();
    if (!box) return null;
    const k = perSrcPx();
    const x = Math.max(0, Math.round(box.x * k));
    const y = Math.max(0, Math.round(box.y * k));
    return {
      x,
      y,
      width: Math.max(1, Math.min(photoSize.width - x, Math.round(box.width * k))),
      height: Math.max(1, Math.min(photoSize.height - y, Math.round(box.height * k))),
    };
  };

  const apply = () => {
    const rect = readCrop();
    if (rect) onApply(rect);
  };

  // Cropper.js rescales badly when a phone is turned: the photo came back five
  // times too large with the box on its corner. So its own resizing is off,
  // and a new size starts it again with the same crop.
  const frame = React.useRef<HTMLDivElement>(null);
  const startCrop = React.useRef(crop);
  const [layout, setLayout] = React.useState(0);
  const onResized = React.useRef(() => {});
  React.useEffect(() => {
    onResized.current = () => {
      if (ready) startCrop.current = readCrop() ?? startCrop.current;
      setReady(false);
      setLayout((n) => n + 1);
    };
  });
  React.useEffect(() => {
    const el = frame.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let { offsetWidth: w, offsetHeight: ht } = el;
    let timer: ReturnType<typeof setTimeout>;
    const watcher = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (el.offsetWidth === w && el.offsetHeight === ht) return;
        w = el.offsetWidth;
        ht = el.offsetHeight;
        onResized.current();
      }, 150);
    });
    watcher.observe(el);
    return () => {
      clearTimeout(timer);
      watcher.disconnect();
    };
  }, []);

  React.useEffect(() => frame.current?.focus({ preventScroll: true }), []);
  const nudge = (e: React.KeyboardEvent) => {
    const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key] ?? [0, 0];
    const box = cropper()?.getData();
    if (!ready || !box || (!dx && !dy)) return;
    e.preventDefault();
    const step = box.width * 0.02;
    if (e.shiftKey && !aspect) {
      cropper()?.setData({ ...box, width: box.width + dx * step, height: box.height + dy * step });
      return;
    }
    cropper()?.setData({ ...box, x: box.x + dx * step, y: box.y + dy * step });
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Move the box or drag its corners. {hint}
      </p>
      <div
        ref={frame}
        tabIndex={0}
        role="group"
        aria-label={`Crop box. Use the arrow keys to move it${aspect ? "" : ", with Shift to resize it"}.`}
        onKeyDown={nudge}
        className={`${CROP_H} h-[var(--crop-h)] overflow-hidden rounded-md border border-hairline bg-paper [&_img]:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand`}
      >
        <Cropper
          key={layout}
          ref={ref}
          src={src}
          style={{ height: "100%", width: "100%" }}
          aspectRatio={aspect ?? NaN}
          viewMode={1}
          dragMode="move"
          autoCropArea={1}
          background={false}
          responsive={false}
          checkOrientation={false}
          guides
          ready={() => {
            const at = startCrop.current;
            if (at) {
              const k = perSrcPx();
              cropper()?.setData({ x: at.x / k, y: at.y / k, width: at.width / k, height: at.height / k });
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
