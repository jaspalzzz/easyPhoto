"use client";

import * as React from "react";
import { WORKFLOW_PHOTO_KINDS } from "@/lib/workflowHandoff";
import { Loader2, Download, AlertCircle, Calendar, User, Info, ShieldCheck, Minimize2, FileStack } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ImageToolShell, PreviewFrame, type ToolSource } from "./ImageToolShell";
import { compressToCap } from "@/lib/compress";
import { canvasToBlob, imageToCanvas } from "@/lib/imaging";
import { downloadBlob } from "@/lib/download";
import { WorkflowNextSteps } from "@/components/site/WorkflowNextSteps";
import { formatKb, minCapKbForFloor } from "@/lib/utils";
import { getPortalSpec, specProvenance } from "@/lib/specRegistry";
import {
  NAME_DATE_PRESETS,
  photoShape,
  reshapeCrop,
  stripPx,
  type NameDatePreset,
} from "@/lib/nameDatePresets";
import { Cropper, type ReactCropperElement } from "react-cropper";
import "cropperjs/dist/cropper.css";
import { track, deviceClass } from "@/lib/analytics";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import { getExamWorkflowDraft } from "@/lib/workflowHandoff";
import { layoutStripText, MIN_LEGIBLE_FONT_PX, STRIP_LINE_HEIGHT } from "@/lib/nameDateLayout";

// Returns today as YYYY-MM-DD (value format for type='date' inputs).
function getTodayIsoString() {
  const today = new Date();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, "0");
  const d = String(today.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Separators offered for the printed date; forms write it either way. */
const DATE_SEPARATORS = ["/", "-", "."] as const;
type DateSeparator = (typeof DATE_SEPARATORS)[number];

/** What the strip prints: forms ask for both, or only one of them. */
type StripText = "both" | "name" | "date";

// Convert a YYYY-MM-DD string to DD/MM/YYYY (or DD-MM-YYYY, DD.MM.YYYY) for the photo.
function isoToDmy(iso: string, sep: DateSeparator = "/"): string {
  if (!iso) return "";
  const parts = iso.split("-");
  if (parts.length !== 3) return iso; // fallback: return as-is
  return [parts[2], parts[1], parts[0]].join(sep);
}

/** A photo with no set size is kept under this, so phones with a canvas limit
 *  (about 16.7 megapixels on iPhone) can still make it with its strip. */
const MAX_FREE_SIDE_PX = 3600;

/** Said by the strip slider when the file shows another part of the photo than the crop box. */
const STRIP_NOTES = {
  foot: "Check that your whole head shows above the strip.",
  more: "The photo now shows a little more than your crop. Check the preview.",
};

/** 35 × 45 mm at 300 DPI, the strip inside the frame as studios print it. */
const PASSPORT_W = 413;
const PASSPORT_H = 531;

const PRESETS: Array<NameDatePreset | (Omit<NameDatePreset, "specId"> & { specId: null })> = [
  ...NAME_DATE_PRESETS,
  // Passport size for searchers who name no exam ("passport size photo with
  // name and date"). A size, not an exam rule: no specId, no provenance block.
  {
    id: "passport-35x45",
    name: `Passport size, 35 × 45 mm (${PASSPORT_W} × ${PASSPORT_H} px)`,
    specId: null,
    width: PASSPORT_W,
    height: PASSPORT_H,
    ar: PASSPORT_W / (PASSPORT_H - Math.round(PASSPORT_H * 0.15)),
    kb: 100,
    minKb: null,
    stripHeightPx: null,
  },
  // The photo as it is, for searchers with no form in mind ("add date to photo").
  { id: "whole", name: "Whole photo, no crop", specId: null, width: null, height: null, ar: Number.NaN, kb: 500, minKb: null, stripHeightPx: null },
  // Free-form crop: NaN is Cropper.js's "no aspect-ratio lock" value, so the
  // box can be dragged to ANY size — including the full width/height of a tall
  // screenshot or an odd source photo. The spec presets above stay locked to
  // their exact photo ratio (that is their whole purpose); this is the escape
  // hatch for anyone who needs to crop an arbitrary region. Was mistakenly
  // pinned to DEFAULT_AR, which made "Free Resize" behave identically to a
  // locked preset and blocked full-length cropping.
  { id: "custom", name: "Custom / Free Resize", specId: null, width: null, height: null, ar: Number.NaN, kb: 100, minKb: null, stripHeightPx: null },
];

type TextAlign = "left" | "center" | "right";

/**
 * In an Exam Kit visit, only sizes the kit can use: it crops to its exam's
 * shape, so a name printed on any other shape can lose its ends.
 */
function offeredPresets(workflowExamId?: string) {
  if (!workflowExamId) return PRESETS;
  const own = PRESETS.filter((p) => p.id === workflowExamId);
  return own.length > 0 ? own : PRESETS.filter((p) => p.id !== "whole" && p.id !== "custom");
}

interface RenderOptions {
  name: string;
  date: string;
  stripHeightPercent: number;
  /** Final frame height; when present, the strip stays inside this frame. */
  totalHeight?: number;
  stripHeightPx?: number;
  /** Print on the photo itself, at this side of its bottom edge, with no strip. */
  onPhoto?: TextAlign;
}

export function drawNameDateStrip(
  imgCanvas: HTMLCanvasElement,
  options: RenderOptions
): { canvas: HTMLCanvasElement; smallestFontPx: number } {
  const w = imgCanvas.width;
  const h = imgCanvas.height;
  
  const s = Math.max(
    1,
    options.stripHeightPx ??
      Math.round((options.totalHeight ?? h) * (options.stripHeightPercent / 100))
  );
  const outHeight = options.onPhoto ? h : (options.totalHeight ?? h + s);
  const imageHeight = options.onPhoto ? h : Math.max(1, outHeight - s);
  
  const out = document.createElement("canvas");
  out.width = w;
  out.height = outHeight;
  
  const ctx = out.getContext("2d");
  if (!ctx) throw new Error("Could not acquire 2D canvas context");
  
  // Fill background white
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, out.width, out.height);
  
  // Draw main cropped image
  ctx.drawImage(imgCanvas, 0, 0, w, imageHeight);
  
  if (!options.onPhoto) {
    // Draw white strip at the bottom (covers any image bleed)
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, imageHeight, w, s);

    // Draw a thin grey border at the top of the strip to separate photo from text area
    ctx.strokeStyle = "#E5E7EB";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, imageHeight);
    ctx.lineTo(w, imageHeight);
    ctx.stroke();
  }

  // Draw text — every line at one font size, wrapping a long name rather than
  // clipping it (see lib/nameDateLayout).
  const align = options.onPhoto ?? "center";
  const x = align === "left" ? w * 0.04 : align === "right" ? w * 0.96 : w / 2;
  // White with a dark edge stays readable on any photo.
  ctx.fillStyle = options.onPhoto ? "#FFFFFF" : "#000000";
  ctx.strokeStyle = "#000000";
  ctx.lineJoin = "round";
  ctx.textAlign = align;
  ctx.textBaseline = "middle";

  const measure = (text: string, px: number) => {
    ctx.font = `bold ${px}px sans-serif`;
    return ctx.measureText(text).width;
  };
  const layout = layoutStripText(
    options.name.toUpperCase(),
    options.date.toUpperCase(),
    measure,
    w * (options.onPhoto ? 0.92 : 0.95),
    s * 0.8,
    Math.round(s * 0.3),
  );
  // Lines may differ in size (the date never shrinks with a long name), so
  // stack them by their own line heights, centred in the strip.
  const total = layout.lines.reduce((sum, l) => sum + l.fontPx * STRIP_LINE_HEIGHT, 0);
  let y = options.onPhoto ? h - total - Math.min(w, h) * 0.03 : imageHeight + (s - total) / 2;
  for (const line of layout.lines) {
    const lineH = line.fontPx * STRIP_LINE_HEIGHT;
    ctx.font = `bold ${line.fontPx}px sans-serif`;
    if (options.onPhoto) {
      ctx.lineWidth = Math.max(1, line.fontPx * 0.18);
      ctx.strokeText(line.text, x, y + lineH / 2);
    }
    ctx.fillText(line.text, x, y + lineH / 2);
    y += lineH;
  }

  return { canvas: out, smallestFontPx: Math.min(...layout.lines.map((line) => line.fontPx)) };
}

function Choice({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      className={`rounded-md border px-3 py-1.5 text-sm font-medium transition-colors ${
        pressed
          ? "border-brand bg-brand text-white"
          : "border-hairline-strong bg-background text-foreground hover:bg-accent/40"
      }`}
    >
      {children}
    </button>
  );
}

function Body({
  source,
  defaultPresetId,
  workflowExamId,
}: {
  source: ToolSource;
  defaultPresetId?: string;
  workflowExamId?: string;
}) {
  const cropperRef = React.useRef<ReactCropperElement>(null);
  
  const initialPreset = React.useMemo(() => {
    if (defaultPresetId) {
      const p = PRESETS.find((pr) => pr.id === defaultPresetId);
      if (p) return p;
    }
    // A wide photo isn't a passport-style one; an exam crop would cut most of it away.
    // The Exam Kit crops to its exam's shape, so there it would lose the text.
    const wide = !workflowExamId && source.size.width > source.size.height;
    return (wide && PRESETS.find((pr) => pr.id === "whole")) || PRESETS[0];
  }, [defaultPresetId, source, workflowExamId]);

  const [cropperReady, setCropperReady] = React.useState(false);
  const [activePreset, setActivePreset] = React.useState(initialPreset);
  const [name, setName] = React.useState("");
  const [date, setDate] = React.useState(getTodayIsoString());
  const [stripText, setStripText] = React.useState<StripText>("both");
  const [dateSep, setDateSep] = React.useState<DateSeparator>("/");
  const [placement, setPlacement] = React.useState<"strip" | "photo">("strip");
  const [align, setAlign] = React.useState<TextAlign>("right");
  // Exam and passport sizes always use the strip; a photo with no set size may not.
  const canPrintOnPhoto = !workflowExamId && activePreset.height === null && activePreset.specId === null;
  const onPhoto = canPrintOnPhoto && placement === "photo" ? align : undefined;
  // Drawn from the photo itself, so no crop box can cut it.
  const whole = activePreset.id === "whole";
  const ready = whole || cropperReady;
  const wholeCanvas = (maxSide: number) => {
    const { width, height } = source.size;
    const scale = Math.min(1, maxSide / Math.max(width, height));
    return imageToCanvas(source.image, Math.round(width * scale), Math.round(height * scale), "#ffffff");
  };
  const printedName = (n: string) => (stripText === "date" ? "" : n);
  const printedDate = (iso: string) => (stripText === "name" ? "" : isoToDmy(iso, dateSep));
  const [stripHeight, setStripHeight] = React.useState(15);
  const [targetKb, setTargetKb] = React.useState(initialPreset.kb);
  // Lowest target the slider allows: above a portal floor far enough that the
  // padded file still fits the cap when 1 KB is counted as 1000 bytes.
  const minTargetKb = activePreset.minKb ? minCapKbForFloor(activePreset.minKb) : 15;
  
  const [busy, setBusy] = React.useState(false);
  const [exportError, setExportError] = React.useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  // The name/date only fits this preset's width below a readable font size.
  const [textTooSmall, setTextTooSmall] = React.useState(false);
  const [stripNote, setStripNote] = React.useState<keyof typeof STRIP_NOTES | null>(null);
  const [result, setResult] = React.useState<{
    url: string;
    bytes: number;
    width: number;
    height: number;
    underCap: boolean;
    textTooSmall: boolean;
    blob: Blob;
    /** Lossless strip composite. The Exam Kit encodes this to its spec once,
     *  instead of re-encoding the JPEG above. */
    composite: HTMLCanvasElement;
  } | null>(null);

  React.useEffect(() => {
    track({ name: "tool_start", tool: "photo-with-name-date", device: deviceClass() });
  }, []);

  // Revoke the download blob's object URL when replaced or on unmount.
  React.useEffect(() => {
    const url = result?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [result?.url]);

  // Load portal spec for provenance display
  const spec = activePreset.specId ? getPortalSpec(activePreset.specId) : undefined;
  const provenance = spec ? specProvenance(spec) : undefined;

  // Handle preset change
  const handlePresetChange = (presetId: string) => {
    const p = PRESETS.find((pr) => pr.id === presetId);
    if (!p) return;
    setActivePreset(p);
    setTargetKb(p.kb);
    // The file made at the old size is no longer the one on screen.
    setResult(null);
    
    const cropper = cropperRef.current?.cropper;
    if (cropper) {
      cropper.setAspectRatio(p.ar);
    }
    // The crop box is not on the page for a whole photo; it gets ready again after.
    if (p.id === "whole") setCropperReady(false);
  };

  // Debounce text/slider inputs so the preview re-renders when typing/dragging
  // pauses, not on every keystroke (each render is a full toDataURL pass).
  const dName = useDebouncedValue(name, 200);
  const dDate = useDebouncedValue(date, 200);
  const dStripHeight = useDebouncedValue(stripHeight, 150);

  // The crop box has the shape for a 15% strip. With another strip the photo above it has
  // another shape: Cropper then gave a narrower canvas, so Kerala PSC got 134 × 200 px in
  // place of 150 × 200, or stretched the face. Drawn from the photo here, and the crop box
  // is left alone: giving it a new shape can make it jump. Null when its shape is right.
  const reshapedPhoto = (cropper: ReactCropperElement["cropper"] | undefined, percent: number) => {
    const { width, height } = activePreset;
    const shape = photoShape(activePreset, percent);
    if (!cropper || !width || !height || shape === activePreset.ar) return null;
    const part = reshapeCrop(cropper.getData(), shape, source.size);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height - (stripPx(activePreset, percent) ?? 0);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not acquire 2D canvas context");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source.image, part.x, part.y, part.width, part.height, 0, 0, canvas.width, canvas.height);
    return canvas;
  };

  // What the strip height does to the crop on the screen, which stays as it was drawn.
  const stripEffect = (percent: number): keyof typeof STRIP_NOTES | null => {
    const crop = cropperRef.current?.cropper?.getData();
    if (whole || !crop || !activePreset.width) return null;
    const part = reshapeCrop(crop, photoShape(activePreset, percent), source.size);
    if (part.height < crop.height - 1) return "foot";
    return part.width > crop.width + 1 || part.height > crop.height + 1 ? "more" : null;
  };

  // Generate live preview when crop boundaries or text options change
  const updatePreview = React.useCallback(() => {
    const cropper = cropperRef.current?.cropper;
    if (!ready || (!whole && !cropper)) return;

    // Use low-res crop to keep preview rendering snappy.
    // Pass both width and height when known so the preview aspect ratio
    // matches the final export exactly.
    const previewStripPx = stripPx(activePreset, dStripHeight);
    try {
      const croppedCanvas = whole ? wholeCanvas(600) : reshapedPhoto(cropper, dStripHeight) ?? cropper?.getCroppedCanvas(
        activePreset.width && activePreset.height
          ? {
              width: activePreset.width,
              height: Math.max(1, activePreset.height - (previewStripPx ?? 0)),
              fillColor: "#ffffff",
            }
          : { width: 400, fillColor: "#ffffff" }
      );
      if (!croppedCanvas) return;

      const { canvas: annotCanvas, smallestFontPx } = drawNameDateStrip(croppedCanvas, {
        name: printedName(dName),
        date: printedDate(dDate),
        stripHeightPercent: dStripHeight,
        totalHeight: activePreset.height ?? undefined,
        stripHeightPx: previewStripPx,
        onPhoto,
      });
      setStripNote(stripEffect(dStripHeight));
      // Judge the text at the size the file is made, not at this small preview.
      const { width, height } = whole ? source.size : (cropper?.getData() ?? source.size);
      const exportWidth = activePreset.width ?? width * Math.min(1, MAX_FREE_SIDE_PX / Math.max(width, height));
      setTextTooSmall((smallestFontPx * exportWidth) / croppedCanvas.width < MIN_LEGIBLE_FONT_PX);

      // Object URL, not a base64 data URI: each data URI held a ~1.37× copy
      // of the JPEG as a JS string, re-created on every debounced keystroke.
      annotCanvas.toBlob(
        (b) => {
          if (b) setPreviewUrl(URL.createObjectURL(b));
        },
        "image/jpeg",
        0.9
      );
    } catch (e) {
      console.error("Preview render failed:", e);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- printedName/printedDate read stripText and dateSep; wholeCanvas, reshapedPhoto and stripEffect read source
  }, [dName, dDate, dStripHeight, activePreset, ready, stripText, dateSep, onPhoto, source]);

  React.useEffect(() => {
    updatePreview();
  }, [updatePreview]);

  // Live preview while cropping/panning/zooming. THE GOTCHA: react-cropper binds
  // its event callbacks once at cropper-init, so a normal handler captures a
  // STALE updatePreview (cropperReady=false at init) and never refreshes — which
  // is exactly why the crop only updated after typing (that path goes through
  // the React effect below, not the cropper events). Fix: a STABLE handler
  // (empty deps, frozen identity is fine) that dereferences a ref to the latest
  // updatePreview, debounced so a drag doesn't re-render on every pixel.
  const updatePreviewRef = React.useRef(updatePreview);
  React.useEffect(() => {
    updatePreviewRef.current = updatePreview;
  }, [updatePreview]);
  const previewTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCropEvent = React.useCallback(() => {
    if (previewTimer.current) clearTimeout(previewTimer.current);
    previewTimer.current = setTimeout(() => updatePreviewRef.current(), 120);
  }, []);
  React.useEffect(
    () => () => {
      if (previewTimer.current) clearTimeout(previewTimer.current);
    },
    []
  );

  // Revoke each preview's object URL when replaced or on unmount.
  React.useEffect(() => {
    const url = previewUrl;
    return () => {
      if (url?.startsWith("blob:")) URL.revokeObjectURL(url);
    };
  }, [previewUrl]);

  const onDownload = async () => {
    const cropper = cropperRef.current?.cropper;
    if (!whole && !cropper) return;

    setBusy(true);
    setExportError(null);
    const t0 = typeof performance !== "undefined" ? performance.now() : 0;
    try {
      // Get full resolution cropped canvas for high-quality output
      const exportStripPx = stripPx(activePreset, stripHeight);
      const croppedCanvas = whole ? wholeCanvas(MAX_FREE_SIDE_PX) : reshapedPhoto(cropper, stripHeight) ?? cropper?.getCroppedCanvas({
        ...(activePreset.width && activePreset.height
          ? {
              width: activePreset.width,
              height: Math.max(1, activePreset.height - (exportStripPx ?? 0)),
            }
          : { maxWidth: MAX_FREE_SIDE_PX, maxHeight: MAX_FREE_SIDE_PX }),
        imageSmoothingEnabled: true,
        imageSmoothingQuality: "high",
        fillColor: "#ffffff",
      });

      if (!croppedCanvas) throw new Error("Could not acquire cropped canvas");

      // Draw Name/Date strip at full resolution
      const { canvas: annotCanvas, smallestFontPx } = drawNameDateStrip(croppedCanvas, {
        name: printedName(name),
        date: printedDate(date),
        stripHeightPercent: stripHeight,
        totalHeight: activePreset.height ?? undefined,
        stripHeightPx: exportStripPx,
        onPhoto,
      });

      // Compress output canvas to target KB
      const res = await compressToCap(annotCanvas, targetKb, {
        minScale: activePreset.width && activePreset.height ? 1 : 0.1,
        minDimensions:
          activePreset.width && activePreset.height
            ? { width: activePreset.width, height: activePreset.height }
            : undefined,
        minKb: activePreset.minKb ?? undefined,
      });

      // Previous result URL is revoked by the cleanup effect on result change.
      const downloadUrl = URL.createObjectURL(res.blob);
      setResult({
        url: downloadUrl,
        bytes: res.bytes,
        width: res.width,
        height: res.height,
        underCap: res.underCap,
        // Fitting the KB limit may have shrunk the photo, and the text with it.
        textTooSmall: (smallestFontPx * res.width) / annotCanvas.width < MIN_LEGIBLE_FONT_PX,
        blob: res.blob,
        composite: annotCanvas,
      });

      const duration = typeof performance !== "undefined" ? performance.now() - t0 : 0;
      track({
        name: "tool_success",
        tool: "photo-with-name-date",
        device: deviceClass(),
        ms: Math.round(duration),
      });

      // Only hand over the file automatically when it meets the KB cap. If it's
      // still over after auto-compression, hold the download — the result panel
      // surfaces the overage with an explicit "Download anyway" — so a
      // non-compliant file is never delivered silently.
      if (res.underCap) {
        downloadBlob(res.blob, `photo-with-name-date.jpg`);
        track({ name: "download", tool: "photo-with-name-date", format: "jpg" });
      }
    } catch (e) {
      // Analytics reason must be a stable CODE, not a free-form message (no PII).
      console.error(e);
      setExportError("Export didn't complete. Closing other browser tabs frees up memory, which usually fixes this — then try again.");
      track({
        name: "tool_failure",
        tool: "photo-with-name-date",
        device: deviceClass(),
        reason: "export-error",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left Column: Crop Workspace & Real-time preview */}
      <div className="lg:col-span-7 space-y-6">
        {/* Preset Selector */}
        <div>
          <label htmlFor="name-date-preset" className="block text-sm font-semibold mb-2">Exam or photo size</label>
          <select
            id="name-date-preset"
            value={activePreset.id}
            onChange={(e) => handlePresetChange(e.target.value)}
            className="w-full h-10 rounded-md border border-hairline-strong bg-background px-3 text-sm focus:border-brand"
          >
            {offeredPresets(workflowExamId).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {/* Form Provenance Block */}
        {provenance && (
          <div className="flex gap-2 rounded-md bg-brand-soft/30 border border-brand/10 p-3 text-xs text-ink-soft leading-relaxed">
            <Info className="h-4 w-4 shrink-0 text-brand mt-0.5" />
            <div>
              <span>{provenance.label}. </span>
              {provenance.url && (
                <a
                  href={provenance.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-brand underline font-medium inline-flex items-center gap-0.5"
                >
                  Confirm on official portal
                </a>
              )}
            </div>
          </div>
        )}

        {!whole && <div>
          <h3 className="eyebrow mb-2">Crop Your Photo</h3>
          <div className="overflow-hidden rounded-md border border-hairline bg-paper">
            <Cropper
              ref={cropperRef}
              src={source.url}
              // A flat 320px starves the crop box's usable size for tall/narrow
              // source photos (very common — phone camera portrait shots,
              // uncropped screenshots): Cropper.js contain-fits the image
              // inside this box, so for a narrow image the box's HEIGHT is
              // what's actually limiting the rendered width, not its width.
              // 320px rendered a 1080x2400 test image at only 144px wide,
              // capping the aspect-locked crop box's max size well short of
              // the 320px of height that was sitting unused. Matches the
              // viewport-responsive convention PrintSheetTool already uses,
              // sized a bit larger since cropping is this tool's primary task.
              style={{ height: "min(480px, 60vh)", width: "100%" }}
              aspectRatio={activePreset.ar}
              viewMode={1}
              dragMode="move"
              autoCropArea={0.8}
              background={false}
              responsive
              checkOrientation={false}
              guides={true}
              ready={() => {
                setCropperReady(true);
                updatePreview();
              }}
              crop={onCropEvent}
              cropend={onCropEvent}
              zoom={onCropEvent}
            />
          </div>
        </div>}

        {previewUrl && (
          <div>
            <h3 className="eyebrow mb-2">Real-time Result Preview</h3>
            <PreviewFrame>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt="Real-time preview with Name & Date"
                className="max-h-[300px] w-auto border border-hairline shadow-sm rounded bg-white"
              />
            </PreviewFrame>
          </div>
        )}
      </div>

      {/* Right Column: Customization Controls */}
      <div className="lg:col-span-5 space-y-6">
        <div className="panel p-5 space-y-5">
          {/* What the strip prints */}
          <fieldset>
            <legend className="mb-1.5 block text-sm font-semibold">What to print</legend>
            <div className="flex flex-wrap gap-2">
              {([
                ["both", "Name and date"],
                ["name", "Name only"],
                ["date", "Date only"],
              ] as [StripText, string][]).map(([val, label]) => (
                <Choice key={val} pressed={stripText === val} onClick={() => setStripText(val)}>
                  {label}
                </Choice>
              ))}
            </div>
          </fieldset>

          {canPrintOnPhoto && (
            <fieldset>
              <legend className="mb-1.5 block text-sm font-semibold">Where to print it</legend>
              <div className="flex flex-wrap gap-2">
                {([
                  ["strip", "White strip below"],
                  ["photo", "On the photo"],
                ] as ["strip" | "photo", string][]).map(([val, label]) => (
                  <Choice key={val} pressed={placement === val} onClick={() => setPlacement(val)}>
                    {label}
                  </Choice>
                ))}
              </div>
              {onPhoto && (
                <div role="group" aria-label="Side of the photo" className="mt-2 flex flex-wrap gap-2">
                  {([
                    ["left", "Left"],
                    ["center", "Centre"],
                    ["right", "Right"],
                  ] as [TextAlign, string][]).map(([val, label]) => (
                    <Choice key={val} pressed={align === val} onClick={() => setAlign(val)}>
                      {label}
                    </Choice>
                  ))}
                </div>
              )}
            </fieldset>
          )}

          {/* Name Input */}
          <div hidden={stripText === "date"}>
            <label htmlFor="name-date-candidate" className="block text-sm font-semibold mb-1.5 flex items-center gap-1.5">
              <User className="h-4 w-4 text-ink-soft" />
              Candidate Name
            </label>
            <input
              id="name-date-candidate"
              type="text"
              placeholder="e.g. JASPAL SINGH"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-10 rounded-md border border-hairline-strong bg-background px-3 text-sm font-mono focus:border-brand uppercase placeholder:normal-case placeholder:font-sans"
              maxLength={80}
            />
            <span className="text-xs text-muted-foreground mt-1 block">
              {onPhoto
                ? "Printed at the bottom in bold white letters with a dark edge."
                : "Printed at the bottom in bold black letters."}
            </span>
          </div>

          {/* Date Input */}
          <div hidden={stripText === "name"}>
            <label htmlFor="name-date-photo-date" className="block text-sm font-semibold mb-1.5 flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-ink-soft" />
              Date of Photo (DOP)
            </label>
            <input
              id="name-date-photo-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full h-10 rounded-md border border-hairline-strong bg-background px-3 text-sm font-mono focus:border-brand"
            />
            <label className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
              Printed as
              <select
                value={dateSep}
                onChange={(e) => setDateSep(e.target.value as DateSeparator)}
                className="h-8 rounded-md border border-hairline-strong bg-background px-2 font-mono text-xs text-foreground"
              >
                {DATE_SEPARATORS.map((sep) => (
                  <option key={sep} value={sep}>
                    {["DD", "MM", "YYYY"].join(sep)}
                  </option>
                ))}
              </select>
            </label>
            <span className="text-xs text-muted-foreground mt-1 block">
              Use the date the photograph was taken, as stated by the current notice.
            </span>
          </div>

          {/* Outside the name box, which Date only hides */}
          {textTooSmall && (
            <span role="alert" className="block text-xs font-medium text-amber-700 dark:text-amber-400">
              {activePreset.width ? (
                <>
                  {activePreset.stripHeightPx === null && stripHeight < 25
                    ? "This text will be too small to read. Make the strip taller below, or shorten"
                    : "This name is too long to print clearly at this photo\u2019s width. Shorten"}{" "}
                  middle names to initials (e.g. &ldquo;RAVI K SHARMA&rdquo;) if the form allows it.
                </>
              ) : onPhoto ? (
                "This text will be too small to read. Make it bigger below."
              ) : (
                "This text will be too small to read. Make the strip taller below."
              )}
            </span>
          )}

          {/* Strip Height slider */}
          <div>
            <div className="flex items-center justify-between text-sm mb-1.5">
              <span className="font-semibold">{onPhoto ? "Text Size" : "White Strip Height"}</span>
              <span className="font-mono text-xs text-ink-soft">
                {activePreset.stripHeightPx ? `${activePreset.stripHeightPx}px` : onPhoto ? null : `${stripHeight}%`}
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={25}
              value={stripHeight}
              onChange={(e) => setStripHeight(Number(e.target.value))}
              disabled={activePreset.stripHeightPx !== null}
              className="w-full h-1.5 bg-hairline rounded-lg cursor-pointer accent-brand"
              aria-label={onPhoto ? "Text Size" : "White Strip Height"}
              aria-valuemin={10}
              aria-valuemax={25}
              aria-valuenow={stripHeight}
            />
            {/* Under the slider, which must not move under a finger. */}
            <span role="status" className="block text-xs font-medium text-amber-700 dark:text-amber-400">
              {stripNote && <span className="mt-1 block">{STRIP_NOTES[stripNote]}</span>}
            </span>
            {activePreset.stripHeightPx && (
              <span className="mt-1 block text-xs text-muted-foreground">
                Fixed by the selected preset and included inside the final {activePreset.height}px frame.
              </span>
            )}
          </div>

          {/* Target KB slider */}
          <div>
            <div className="flex items-center justify-between text-sm mb-1.5">
              <span className="font-semibold">Target File Size (KB)</span>
              <span className="font-mono text-xs text-ink-soft">Max {targetKb} KB</span>
            </div>
            <input
              type="range"
              min={minTargetKb}
              max={500}
              value={targetKb}
              onChange={(e) => setTargetKb(Math.max(minTargetKb, Number(e.target.value)))}
              className="w-full h-1.5 bg-hairline rounded-lg cursor-pointer accent-brand"
              aria-label="Target File Size in KB"
              aria-valuemin={minTargetKb}
              aria-valuemax={500}
              aria-valuenow={targetKb}
            />
            <span className="text-xs text-muted-foreground mt-1.5 block">
              Compression adjusts quality automatically to fit under the cap.
            </span>
          </div>

          {/* Actions */}
          <div className="pt-2 space-y-2">
            <Button variant="cta" onClick={onDownload} className="w-full h-11" disabled={busy || !ready}>
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin text-white" strokeWidth={2} />
              ) : (
                <>
                  <Download className="h-4 w-4" strokeWidth={2} />
                  Download &amp; Export JPG
                </>
              )}
            </Button>
            {exportError && (
              <div className="flex items-center gap-2 rounded-md bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 dark:border-red-800/50 dark:bg-red-900/20 dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{exportError}</span>
              </div>
            )}
          </div>
        </div>

        {/* Compression statistics */}
        {result && (
          <div className="rounded-md border border-hairline bg-paper p-4 text-xs space-y-2">
            <p className="font-semibold text-ink">Export Summary:</p>
            <ul className="space-y-1 text-ink-soft font-mono">
              <li>· Actual Size: {formatKb(result.bytes)}</li>
              <li>· Dimensions: {result.width}×{result.height}px</li>
              <li>
                · Status:{" "}
                {result.underCap ? (
                  <span className="text-emerald-700 dark:text-emerald-400">Within selected size cap</span>
                ) : (
                  <span className="text-amber-700 dark:text-amber-300">Over the {targetKb} KB limit</span>
                )}
              </li>
            </ul>
            {result.textTooSmall && result.underCap && !activePreset.width && (
              <p role="alert" className="border-t border-hairline pt-2 leading-relaxed text-amber-700 dark:text-amber-300">
                The text came out too small to read clearly.{" "}
                {activePreset.specId
                  ? "Make the strip taller or shorten the name, then download again."
                  : onPhoto
                    ? "Make the text bigger or raise the target file size, then download again."
                    : "Make the strip taller or raise the target file size, then download again."}
              </p>
            )}
            {!result.underCap && (
              <div className="space-y-2 border-t border-hairline pt-2">
                <p className="leading-relaxed text-amber-700 dark:text-amber-300">
                  Still above the {targetKb} KB limit even after compression — your
                  portal may reject it. Try {onPhoto ? "smaller text" : "a smaller strip height"} or a higher
                  target, or download it anyway.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    downloadBlob(result.blob, "photo-with-name-date.jpg");
                    track({ name: "download", tool: "photo-with-name-date", format: "jpg" });
                  }}
                >
                  <Download className="h-4 w-4" /> Download anyway (over limit)
                </Button>
              </div>
            )}
          </div>
        )}

        {result && (
          <WorkflowNextSteps
            getBlob={async () =>
              workflowExamId ? canvasToBlob(result.composite, "image/png") : result.blob
            }
            filename={workflowExamId ? "photo-with-name-date.png" : "photo-with-name-date.jpg"}
            assetKind="photo"
            rememberForExamKit={!!workflowExamId}
            examId={workflowExamId}
            steps={workflowExamId
              ? [
                  {
                    slug: "exam-package",
                    label: "Continue in the Exam Kit",
                    hint: "The updated photo and selected exam will carry into the package builder",
                    icon: <FileStack className="h-4 w-4" strokeWidth={1.75} />,
                  },
                ]
              : [
                  {
                    slug: "resize-kb",
                    label: "Compress to KB",
                    hint: "Adjust to the file-size limit listed by the application portal",
                    icon: <Minimize2 className="h-4 w-4" strokeWidth={1.75} />,
                  },
                ]}
          />
        )}

        <div className="flex items-start gap-2 text-xs text-muted-foreground px-1">
          <ShieldCheck className="h-4 w-4 shrink-0 text-brand mt-0.5" />
          <p>
            Privacy First: All processing and canvas editing occurs strictly inside your web browser. No photos or data are uploaded.
          </p>
        </div>
      </div>
    </div>
  );
}

export function NameDatePhotoTool({ defaultPresetId }: { defaultPresetId?: string }) {
  const [workflowExamId, setWorkflowExamId] = React.useState<string>();

  React.useEffect(() => {
    track({ name: "tool_view", tool: "photo-with-name-date" });
    setWorkflowExamId(getExamWorkflowDraft()?.examId);
  }, []);

  const workflowPresetId =
    workflowExamId && NAME_DATE_PRESETS.some((preset) => preset.id === workflowExamId)
      ? workflowExamId
      : undefined;
  const resolvedPresetId = defaultPresetId ?? workflowPresetId;

  return (
    <ImageToolShell
      acceptedWorkflowKinds={WORKFLOW_PHOTO_KINDS}
      allowCamera
      uploaderHint="A recent passport-style photo; your name and the date go in a strip at the bottom"
    >
      {(source) => (
        <Body
          key={`${resolvedPresetId ?? "default"} ${workflowExamId ?? ""}`}
          source={source}
          defaultPresetId={resolvedPresetId}
          workflowExamId={workflowExamId}
        />
      )}
    </ImageToolShell>
  );
}
