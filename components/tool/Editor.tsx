"use client";

import * as React from "react";
import { Cropper, type ReactCropperElement } from "react-cropper";
import "cropperjs/dist/cropper.css";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CountrySpec } from "@/lib/countrySpecs";
import type { CropRect } from "@/lib/headPositioning";
import { headGuide, type HeadGuide } from "@/lib/headGuide";

interface EditorProps {
  /** Image to crop: the picture on its new background, or the original. */
  src: string;
  /** print width / height — locks the crop box to the country's aspect ratio. */
  aspectRatio: number;
  /** The crop in use (source px), where the box starts. */
  initialCrop: CropRect;
  /** The document whose head size the oval shows. Without it there is no oval. */
  guideFor?: CountrySpec;
  /**
   * The plain colour behind the person, when there is one. The box may then go past the
   * photo, as the automatic crop does, and the space around it has this colour.
   */
  surround?: string;
  /** `moved` is false when the box is still where it started. */
  onApply: (crop: CropRect, moved: boolean) => void;
  onCancel: () => void;
}

type CropperInstance = ReactCropperElement["cropper"];

/** A phone being turned reports several sizes on the way. */
const RESIZE_PAUSE_MS = 150;

/** A photo that has to be zoomed out leaves this share of the space free, to grip the corners. */
const GRIP_SPACE = 0.06;

const read = (cropper: CropperInstance, rounded: boolean): CropRect => {
  const d = cropper.getData(rounded);
  return { sx: d.x, sy: d.y, sw: d.width, sh: d.height };
};

/** Zooms out until a crop that goes past the photo is on the screen. */
function showWhole(cropper: CropperInstance, crop: CropRect) {
  const { naturalWidth, naturalHeight } = cropper.getImageData();
  const left = Math.min(0, crop.sx);
  const top = Math.min(0, crop.sy);
  const right = Math.max(naturalWidth, crop.sx + crop.sw);
  const bottom = Math.max(naturalHeight, crop.sy + crop.sh);
  if (left === 0 && top === 0 && right === naturalWidth && bottom === naturalHeight) return;
  const frame = cropper.getContainerData();
  const scale = Math.min(frame.width / (right - left), frame.height / (bottom - top)) * (1 - GRIP_SPACE);
  cropper.setCanvasData({
    width: naturalWidth * scale,
    left: frame.width / 2 - ((left + right) / 2) * scale,
    top: frame.height / 2 - ((top + bottom) / 2) * scale,
  });
}

/**
 * Optional manual fine-tune. The auto-crop from the engine is almost always
 * right; this lets the user nudge it. The crop box is aspect-locked to the
 * country's print ratio so the output proportions can never drift.
 */
export function Editor({ src, aspectRatio, initialCrop, guideFor, surround, onApply, onCancel }: EditorProps) {
  const cropperRef = React.useRef<ReactCropperElement>(null);
  const frameRef = React.useRef<HTMLDivElement>(null);
  /** Where the box stood before the visitor touched it. */
  const start = React.useRef<CropRect | null>(null);
  /** Where it stood when the space for it changed. */
  const kept = React.useRef<CropRect | null>(null);
  const [drawing, setDrawing] = React.useState(0);
  const [box, setBox] = React.useState<{ top: number; left: number; width: number; height: number } | null>(null);

  const seed = () => {
    const cropper = cropperRef.current?.cropper;
    if (!cropper) return;
    const crop = kept.current ?? initialCrop;
    if (surround) showWhole(cropper, crop);
    cropper.setData({ x: crop.sx, y: crop.sy, width: crop.sw, height: crop.sh });
    start.current ??= read(cropper, false);
    handleCrop();
  };

  // The library's own answer to a turned phone zooms the photo and cuts the box off, so a
  // head that filled two thirds of the photo filled nearly twice its height. Drawn anew instead.
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const redraw = () => {
      const cropper = cropperRef.current?.cropper;
      const frame = frameRef.current;
      if (!cropper || !frame || !start.current) return;
      const { width, height } = cropper.getContainerData();
      if (frame.clientWidth === width && frame.clientHeight === height) return;
      kept.current = read(cropper, false);
      setDrawing((n) => n + 1);
    };
    const onResize = () => {
      clearTimeout(timer);
      timer = setTimeout(redraw, RESIZE_PAUSE_MS);
    };
    window.addEventListener("resize", onResize);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  const handleCrop = () => {
    const cropper = cropperRef.current?.cropper;
    if (!cropper) return;
    const { top, left, width, height } = cropper.getCropBoxData();
    setBox({ top, left, width, height });
  };

  const apply = () => {
    const cropper = cropperRef.current?.cropper;
    if (!cropper) return;
    const from = start.current;
    const now = read(cropper, false);
    const moved = !from || (["sx", "sy", "sw", "sh"] as const).some((side) => Math.abs(now[side] - from[side]) > Math.max(1, from.sw * 0.002));
    onApply(read(cropper, true), moved);
  };

  const guide = guideFor && headGuide(guideFor);

  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-soft">
        Drag to move, drag a corner to resize.
        {guide && ` The top of the hair and the chin should touch the oval${guide.eyes === null ? "" : ", and the eyes should be on the line"}.`}
      </p>
      <div
        ref={frameRef}
        className="relative overflow-hidden rounded-md border border-hairline bg-[var(--surround,hsl(var(--paper)))] [&_.cropper-view-box]:bg-[var(--surround)]"
        style={{ "--surround": surround } as React.CSSProperties}
      >
        <Cropper
          key={drawing}
          ref={cropperRef}
          src={src}
          // Fixed 380px overflows small phones once the 64px header and the
          // controls are accounted for — cap to the viewport so the Apply
          // button stays reachable without scrolling mid-crop.
          style={{ height: "min(380px, 52vh)", width: "100%" }}
          aspectRatio={aspectRatio}
          viewMode={surround ? 0 : 1}
          dragMode="move"
          autoCropArea={1}
          background={false}
          responsive={false}
          checkOrientation={false}
          guides
          ready={seed}
          crop={handleCrop}
        />

        {guide && box && (
          <svg
            className="pointer-events-none absolute z-10"
            style={{ top: box.top, left: box.left, width: box.width, height: box.height }}
            viewBox={`0 0 ${guide.width} 1`}
            aria-hidden
          >
            {/* Light under dark, so the lines show on every photo. */}
            <HeadLines guide={guide} stroke="white" strokeWidth={3} />
            <HeadLines guide={guide} stroke="#163A6B" strokeWidth={1.5} strokeDasharray="5 4" />
          </svg>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="cta" onClick={apply}>
          <Check className="h-4 w-4" strokeWidth={1.75} /> Apply crop
        </Button>
        <Button size="sm" variant="outline" onClick={onCancel}>
          <X className="h-4 w-4" strokeWidth={1.75} /> Cancel
        </Button>
      </div>
    </div>
  );
}

/** Width of the drawn oval against its height. The rules are about the height only. */
const HEAD_SHAPE = 0.75;

function HeadLines({ guide, ...line }: { guide: HeadGuide } & React.SVGProps<SVGGElement>) {
  const { width, top, head, eyes } = guide;
  return (
    <g fill="none" {...line}>
      <ellipse cx={width / 2} cy={top + head / 2} rx={(head / 2) * HEAD_SHAPE} ry={head / 2} vectorEffect="non-scaling-stroke" />
      {eyes !== null && <line x1={width * 0.1} x2={width * 0.9} y1={eyes} y2={eyes} vectorEffect="non-scaling-stroke" />}
    </g>
  );
}
