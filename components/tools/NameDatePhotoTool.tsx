"use client";

import * as React from "react";
import { WORKFLOW_PHOTO_KINDS } from "@/lib/workflowHandoff";
import { Loader2, Download, AlertCircle, Calendar, User, Info, ShieldCheck, Minimize2, FileStack, Crop } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ImageToolShell, PreviewFrame, type ToolSource } from "./ImageToolShell";
import { useResized } from "./useResized";
import { compressToCap } from "@/lib/compress";
import { originalDpi } from "@/lib/jpegDensity";
import { canvasToBlob, imageToCanvas } from "@/lib/imaging";
import { downloadBlob } from "@/lib/download";
import { WorkflowNextSteps } from "@/components/site/LazyWorkflowNextSteps";
import { formatKb, minCapKbForFloor } from "@/lib/utils";
import { FILE_NOT_MADE } from "@/lib/toolWords";
import { getPortalSpec, specProvenance } from "@/lib/specRegistry";
import {
  NAME_DATE_PRESETS,
  photoShape,
  reshapeCrop,
  stripPx,
  type NameDatePreset,
} from "@/lib/nameDatePresets";
import { Cropper as CropBox, type ReactCropperElement } from "react-cropper";
import type { CropRect } from "@/lib/faceCoverage";
import { putCrop } from "@/lib/putCrop";
import "cropperjs/dist/cropper.css";
import { track, deviceClass } from "@/lib/analytics";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import { useShowOnce } from "@/components/tool/useShowOnce";
import { getExamWorkflowDraft, MERGED_PHOTO_FILE } from "@/lib/workflowHandoff";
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
    dpi: 300,
  },
  // The photo as it is, for searchers with no form in mind ("add date to photo").
  { id: "whole", name: "Whole photo, no crop", specId: null, width: null, height: null, ar: Number.NaN, kb: 500, minKb: null, stripHeightPx: null, dpi: null },
  // Free-form crop: NaN is Cropper.js's "no aspect-ratio lock" value, so the
  // box can be dragged to ANY size — including the full width/height of a tall
  // screenshot or an odd source photo. The spec presets above stay locked to
  // their exact photo ratio (that is their whole purpose); this is the escape
  // hatch for anyone who needs to crop an arbitrary region. Was mistakenly
  // pinned to DEFAULT_AR, which made "Free Resize" behave identically to a
  // locked preset and blocked full-length cropping.
  { id: "custom", name: "Custom / Free Resize", specId: null, width: null, height: null, ar: Number.NaN, kb: 100, minKb: null, stripHeightPx: null, dpi: null },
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

/** "APPSC", without the figures and the free sizes' explanations. */
const shortName = (name: string) => name.split(/ size,| \(|, | \/ /)[0];

/**
 * The exam whose page the visitor was on just before this one, when its size is offered
 * here. Read from the browser's own history for this tab; nothing is kept.
 */
function examOfLastPage(): string | undefined {
  // Not in TypeScript's DOM types yet, nor in every browser.
  const { navigation } = window as {
    navigation?: { currentEntry: { index: number } | null; entries(): Array<{ url: string | null }> };
  };
  const at = navigation?.currentEntry?.index ?? 0;
  const last = (at > 0 && navigation?.entries()[at - 1]?.url) || document.referrer;
  if (!last) return undefined;
  const { origin, pathname } = new URL(last);
  if (origin !== window.location.origin) return undefined;
  const parts = pathname.split("/");
  return NAME_DATE_PRESETS.find(({ id }) => parts.includes(id) || parts.includes(`${id}-photo-resizer`))?.id;
}

/**
 * Cropper puts its box in the middle. In a tall photo that can be the chest, with the head
 * cut off, and in a wide one an empty wall beside a person at one side. An ordinary phone
 * portrait lost its hair (30 Dec 2026). The crop box that shows it is below Download. Only
 * a box that takes this share of the photo both ways cuts nothing worth looking for.
 */
const WHOLE_PHOTO_SHARE = 0.98;

/**
 * A box that takes this share of the photo both ways gets a quick look only. The slow one
 * finds smaller faces, but held the page for 5 to 7 seconds, while the name was being typed,
 * on every photo without a face (30 Dec 2026). In a longer photo more can be lost.
 */
const QUICK_LOOK_SHARE = 0.6;

/** A press sooner than this after a question appears was not an answer to it. */
const TIME_TO_READ_MS = 500;

const CHECK_HEAD = "Check that your whole head shows. If it doesn't, ";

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

/** An error can start below the screen or under the ad. Runs once, as it appears. */
const revealNote = (note: HTMLElement | null) => note?.scrollIntoView({ block: "nearest" });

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
    // An exam's crop would cut the signature off under the photo.
    const merged = source.handedOver && source.file.name === MERGED_PHOTO_FILE;
    if (merged && !workflowExamId) return PRESETS.find((pr) => pr.id === "whole")!;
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
  const [savedAnyway, setSavedAnyway] = React.useState(false);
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
    /** The limit it was made for: moving the slider later must not change what is said of it. */
    target: number;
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

  // Where the head is, looked for once each way and only when a size cuts the photo, with code
  // that loads only then. Gives a function that moves a crop box to it.
  const headLooks = React.useRef<Partial<Record<"quick" | "slow", Promise<((box: CropRect) => CropRect | null) | null>>>>({});
  const findHead = (look: "quick" | "slow") =>
    (headLooks.current[look] ??= import("@/lib/headBox")
      .then(({ headBoxMover }) => headBoxMover(source.image, source.size, look === "slow"))
      .catch((err: unknown) => {
        // Optional: the box stays in the middle, and can be moved.
        console.warn("[name-date] could not find the head", err);
        return null;
      }));
  // Each move of the box has a number: a search that ends after the visitor has moved
  // the box, or picked another size, changes nothing.
  const placing = React.useRef(0);
  // "check": the head was not found, or cannot fit, so the visitor has to look.
  // "done" keeps the line's space, so nothing under it moves when the search ends.
  // Stays "check" while the visitor moves the box, until Done by the crop.
  const [headState, setHeadState] = React.useState<"looking" | "check" | "done" | null>(null);
  const findingHead = headState === "looking";
  // Download was pressed during the search. Any change after that takes the press back:
  // the file was once made at the old size with the new box (review, 29 Dec 2026).
  const [waiting, setWaiting] = React.useState(false);
  // Goes up with every change to the file: one made before the last change isn't saved.
  const edits = React.useRef(0);
  // The file in the summary was made before the last change: "Download anyway" and the next
  // step must not hand on the old name.
  const [outOfDate, setOutOfDate] = React.useState(false);
  const changed = React.useCallback(() => {
    edits.current += 1;
    setWaiting(false);
    setOutOfDate(true);
  }, []);
  const stopPlacing = React.useCallback(() => {
    placing.current += 1;
    changed();
    // Stopped before the head was found, so nobody has checked it yet.
    setHeadState((state) => (state === "looking" ? "check" : state));
  }, [changed]);
  // Leaving the photo takes back a file that is still being made of it.
  React.useEffect(() => () => {
    placing.current += 1;
    edits.current += 1;
  }, []);
  const placeBox = () => {
    const run = (placing.current += 1);
    setHeadState((state) => state && "done");
    const cropper = cropperRef.current?.cropper;
    if (!cropper) return;
    const { naturalWidth, naturalHeight } = cropper.getImageData();
    const { width, height } = cropper.getData();
    const share = Math.min(width / naturalWidth, height / naturalHeight);
    if (share >= WHOLE_PHOTO_SHARE) return;
    setHeadState("looking");
    void findHead(share < QUICK_LOOK_SHARE ? "slow" : "quick").then((around) => {
      if (placing.current !== run) return;
      const now = cropperRef.current?.cropper;
      const at = now?.getData();
      const box = at && around?.(at);
      if (box && box !== at) putCrop(now, box);
      setHeadState(box ? "done" : "check");
    });
  };

  // Turning a phone starts the crop box again with the same crop (see useResized).
  const cropFrame = React.useRef<HTMLDivElement>(null);
  const keptCrop = React.useRef<CropRect | null>(null);
  const [cropLayout, setCropLayout] = React.useState(0);
  useResized(cropFrame, () => {
    const at = cropperReady && !findingHead ? cropperRef.current?.cropper?.getData() : null;
    if (at) keptCrop.current = { x: at.x, y: at.y, width: at.width, height: at.height };
    // A search still running is for the box that goes away; `ready` starts it again.
    placing.current += 1;
    setCropperReady(false);
    setCropLayout((n) => n + 1);
  }, !whole);

  // Handle preset change
  const handlePresetChange = (presetId: string) => {
    const p = PRESETS.find((pr) => pr.id === presetId);
    if (!p) return;
    setActivePreset(p);
    setTargetKb(p.kb);
    // The file made at the old size is no longer the one on screen.
    setResult(null);
    keptCrop.current = null;

    stopPlacing();
    setHeadState((state) => state && "done");
    const cropper = cropperRef.current?.cropper;
    if (cropper) {
      cropper.setAspectRatio(p.ar);
      if (cropperReady && p.id !== "whole") placeBox();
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

  // The photo, the name, the date and Download come onto the screen together,
  // unless the visitor has touched the page since choosing the photo.
  const downloadRow = React.useRef<HTMLDivElement>(null);
  const showDownload = useShowOnce(downloadRow, source.pickedAt);
  // Scrolling moved the keyboard's place too: the first Tab landed on Download,
  // past the size, the name and the date.
  const tool = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    showDownload();
    if (!document.activeElement || document.activeElement === document.body) {
      tool.current?.focus({ preventScroll: true });
    }
  }, [showDownload]);

  // The crop box is below the settings: "Adjust crop" goes to it, "Done" comes back.
  const cropArea = React.useRef<HTMLDivElement>(null);
  const cropButton = React.useRef<HTMLButtonElement>(null);
  const showCrop = () => {
    cropArea.current?.focus({ preventScroll: true });
    cropArea.current?.scrollIntoView({ block: "start" });
  };
  const cropDone = () => {
    setHeadState((state) => (state === "check" ? "done" : state));
    cropButton.current?.focus({ preventScroll: true });
    downloadRow.current?.scrollIntoView({ block: "end" });
  };
  // The same way back from the settings, which are below Download too.
  const downloadButton = React.useRef<HTMLButtonElement>(null);
  const settingsDone = () => {
    downloadButton.current?.focus({ preventScroll: true });
    downloadRow.current?.scrollIntoView({ block: "end" });
  };

  // What must be known about the file (it is over the limit, its text is too small)
  // is below Download, and could be under the ad or off the screen.
  const [exportedAt, setExportedAt] = React.useState(0);
  const resultNote = React.useRef<HTMLDivElement>(null);
  const showResultNote = useShowOnce(resultNote, exportedAt);
  React.useEffect(() => {
    if (result && (!result.underCap || result.textTooSmall)) showResultNote();
  }, [result, showResultNote]);

  // A strip meant to hold a name and a date was saved without the name.
  const [missing, setMissing] = React.useState<"name" | "date" | null>(null);
  const nameInput = React.useRef<HTMLInputElement>(null);
  const dateInput = React.useRef<HTMLInputElement>(null);
  const choosePrint = (text: StripText) => {
    setStripText(text);
    setMissing(null);
    // A field comes or goes above Download: keep it on the screen.
    requestAnimationFrame(() => downloadRow.current?.scrollIntoView({ block: "nearest" }));
  };

  // It pushes Download down, which must not end up under the ad.
  React.useEffect(() => {
    if (missing) downloadRow.current?.scrollIntoView({ block: "nearest" });
  }, [missing]);
  const missingNote = missing && (
    <div id="name-date-missing" role="alert" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm font-medium text-amber-700 dark:text-amber-400">
      <span>{missing === "name" ? "Type the name to print." : "Choose the date to print."}</span>
      {stripText === "both" && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            choosePrint(missing === "name" ? "date" : "name");
            // This button goes away: the keyboard's next step is Download.
            downloadButton.current?.focus({ preventScroll: true });
          }}
        >
          {missing === "name" ? "Print the date only" : "Print the name only"}
        </Button>
      )}
    </div>
  );

  // Run without an event when the search a press waited for has ended.
  const onDownload = async (press?: React.MouseEvent) => {
    if (busy) return;
    const cropper = cropperRef.current?.cropper;
    if (!whole && !cropper) return;

    if (stripText !== "date" && !name.trim()) {
      setMissing("name");
      nameInput.current?.focus();
      return;
    }
    if (stripText !== "name" && !date) {
      setMissing("date");
      dateInput.current?.focus();
      return;
    }

    // Counted from the first press: a touch while it waits means the page must not move.
    if (press && !waiting) setExportedAt(performance.now());
    if (findingHead) {
      setWaiting(true);
      return;
    }
    // The search can hold the page still: this press was on its way before the line that
    // asks could be read.
    if (press && headState === "check" && press.timeStamp < askedAt.current + TIME_TO_READ_MS) return;

    const made = edits.current;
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
        densityDpi: activePreset.dpi ?? (await originalDpi(source.file)),
      });

      if (edits.current !== made) return;

      // Previous result URL is revoked by the cleanup effect on result change.
      const downloadUrl = URL.createObjectURL(res.blob);
      setOutOfDate(false);
      setSavedAnyway(false);
      setResult({
        url: downloadUrl,
        bytes: res.bytes,
        width: res.width,
        height: res.height,
        underCap: res.underCap,
        target: targetKb,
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
      setExportError(FILE_NOT_MADE);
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

  React.useEffect(changed, [changed, name, date, dateSep, stripText, stripHeight, targetKb, onPhoto]);
  const askedAt = React.useRef(0);
  React.useLayoutEffect(() => {
    if (headState === "check") askedAt.current = performance.now();
  }, [headState]);
  React.useEffect(() => {
    if (findingHead) return;
    // The strip was made taller during the search, and cuts the box that was then placed.
    const cut = headState === "done" && stripEffect(stripHeight) === "foot";
    if (cut) setHeadState("check");
    if (!waiting) return;
    setWaiting(false);
    // Not a file that may have no head in it: the line under Download asks first.
    if (headState === "done" && !cut) void onDownload();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the search ends, with that render's values
  }, [waiting, findingHead]);

  const sizes = offeredPresets(workflowExamId);
  const overLimit = result && !result.underCap && !outOfDate && !savedAnyway;
  const nextSteps = result && (
    <WorkflowNextSteps
      getBlob={async () =>
        workflowExamId ? canvasToBlob(result.composite, "image/png") : result.blob
      }
      filename={workflowExamId ? "photo-with-name-date.png" : "photo-with-name-date.jpg"}
      assetKind="photo"
      rememberForExamKit={!!workflowExamId}
      examId={workflowExamId}
      outOfDate={outOfDate}
      steps={workflowExamId
        ? [
            {
              slug: "exam-package",
              label: "Continue in the Exam Kit",
              hint: "Your exam and photo go with you",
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
  );
  // The Exam Kit sent this visitor here in the middle of the job: the way back is right under
  // Download. A file over the limit says that first.
  const stepsFirst = !!workflowExamId && !!result?.underCap;

  return (
    // On a phone: the photo with its strip, the name and date, the size, then
    // Download, in one screen. Settings and the crop box come after. They used
    // to sit between, and Download was 2,290 px down a 390 px phone (28 Dec 2026).
    // On a laptop the name and Download stay beside the photo.
    <div
      ref={tool}
      tabIndex={-1}
      role="group"
      aria-label="Photo with name and date"
      className="grid grid-cols-1 gap-6 outline-none max-lg:[@media(max-height:700px)]:gap-2 lg:grid-cols-12 lg:grid-rows-[auto_1fr]"
    >
      <div className="space-y-4 lg:col-span-7">
        <div>
          <div className="mb-2 flex min-h-9 items-center justify-between gap-3">
            <h3 className="eyebrow">Real-time Result Preview</h3>
            {!whole && (
              <Button ref={cropButton} variant="outline" size="sm" onClick={showCrop}>
                <Crop className="h-4 w-4" strokeWidth={1.75} /> Adjust crop
              </Button>
            )}
          </div>
          {/* One height before and after the photo is drawn, and for every size. Smaller on
              a short phone, so the head shows with Download (28 Dec 2026). */}
          <PreviewFrame>
            <div className="flex h-52 items-center justify-center max-lg:[@media(max-height:600px)]:h-20 max-lg:[@media(min-height:601px)_and_(max-height:700px)]:h-32 lg:h-60">
              {previewUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewUrl}
                  alt="Real-time preview with Name & Date"
                  className="max-h-full w-auto max-w-full rounded border border-hairline bg-white shadow-sm"
                />
              )}
            </div>
          </PreviewFrame>
        </div>
      </div>

      {/* Right Column: Customization Controls */}
      <div className="space-y-6 lg:col-span-5 lg:row-span-2">
        <div className="panel space-y-3 p-4 sm:space-y-4 sm:p-5 max-lg:[@media(max-height:700px)]:space-y-2 max-lg:[@media(max-height:700px)]:py-3">
          {/* Name Input */}
          <div hidden={stripText === "date"}>
            <label htmlFor="name-date-candidate" className="block text-sm font-semibold mb-1.5 flex items-center gap-1.5">
              <User className="h-4 w-4 text-ink-soft" />
              Candidate Name
            </label>
            <input
              ref={nameInput}
              id="name-date-candidate"
              type="text"
              aria-invalid={missing === "name" || undefined}
              aria-describedby={missing === "name" ? "name-date-missing" : undefined}
              placeholder="e.g. JASPAL SINGH"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setMissing(null);
              }}
              className="w-full h-10 rounded-md border border-hairline-strong bg-background px-3 text-sm font-mono focus:border-brand uppercase placeholder:normal-case placeholder:font-sans"
              maxLength={80}
            />
            {missing === "name" && missingNote}
          </div>

          {/* Date Input */}
          <div hidden={stripText === "name"}>
            <label htmlFor="name-date-photo-date" className="block text-sm font-semibold mb-1.5 flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-ink-soft" />
              Date of Photo (DOP)
            </label>
            <input
              ref={dateInput}
              id="name-date-photo-date"
              type="date"
              aria-invalid={missing === "date" || undefined}
              aria-describedby={missing === "date" ? "name-date-missing name-date-hint" : "name-date-hint"}
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setMissing(null);
              }}
              className="w-full h-10 rounded-md border border-hairline-strong bg-background px-3 text-sm font-mono focus:border-brand"
            />
            {missing === "date" && missingNote}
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

          {/* Actions */}
          <div ref={downloadRow} className="scroll-mb-40 scroll-mt-20 space-y-2 lg:scroll-mb-56">
            {/* The list lies over the line, so one tap opens it. It used to be above the photo,
                off a phone's screen: a Kerala PSC visitor could save an APPSC file unaware. */}
            <div className="relative flex min-h-10 flex-wrap items-center justify-between gap-x-2 rounded-md border border-hairline-strong bg-background px-3 text-sm focus-within:border-brand focus-within:ring-2 focus-within:ring-brand">
              {/* On two lines: beside the photo on a laptop the figures were cut off. */}
              <span aria-hidden="true" className="min-w-0 leading-tight">
                <span className="block truncate">Size: {shortName(activePreset.name)}</span>
                {activePreset.width && (
                  <span className="block text-xs leading-tight text-muted-foreground">
                    {activePreset.width} × {activePreset.height} px
                  </span>
                )}
              </span>
              {sizes.length > 1 && (
                <span aria-hidden="true" className="shrink-0 font-medium text-brand underline underline-offset-2">Change</span>
              )}
              <select
                id="name-date-preset"
                aria-label="Exam or photo size"
                value={activePreset.id}
                onChange={(e) => handlePresetChange(e.target.value)}
                className="absolute inset-0 h-full w-full cursor-pointer bg-background text-base text-foreground opacity-0"
              >
                {sizes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            {/* Not disabled while it saves: that threw the keyboard to the top of the page. */}
            <Button ref={downloadButton} variant="cta" onClick={onDownload} className="h-auto min-h-11 w-full whitespace-normal" aria-disabled={busy} disabled={!ready}>
              {busy || waiting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                  {waiting && "Finding your face…"}
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" strokeWidth={2} />
                  Download JPG
                </>
              )}
            </Button>
            {exportError && (
              <div ref={revealNote} role="alert" className="flex scroll-mb-40 scroll-mt-20 items-center gap-2 rounded-md bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 dark:border-red-800/50 dark:bg-red-900/20 dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{exportError}</span>
              </div>
            )}
            {(headState || overLimit) && (
              <div className="grid text-sm *:[grid-area:1/1]">
                <p role="status" className="text-muted-foreground">
                  {/* On the button too while it waits, but that is not read out. */}
                  {findingHead && <span className={waiting ? "sr-only" : undefined}>Finding your face…</span>}
                  {/* The page may not scroll to the summary, which is read out by itself. */}
                  {overLimit && (
                    <span aria-hidden="true" className="font-medium text-amber-700 dark:text-amber-400">
                      Over the {result.target} KB limit, so it isn&apos;t saved yet. See below.
                    </span>
                  )}
                  {headState === "check" && !overLimit && (
                    <span className="font-medium text-amber-700 dark:text-amber-400">
                      {CHECK_HEAD}
                      <button type="button" onClick={showCrop} className="underline underline-offset-2">
                        adjust the crop
                      </button>
                      .
                    </span>
                  )}
                </p>
                {/* Keeps the longest line's space, at any width and text size. */}
                <p aria-hidden="true" className="invisible font-medium">
                  {CHECK_HEAD}<span className="inline-block">adjust the crop</span>.
                </p>
              </div>
            )}
          </div>
          {stepsFirst && nextSteps}
          <p id="name-date-hint" hidden={stripText === "name"} className="text-xs text-muted-foreground">
            Use the date the photograph was taken, as stated by the current notice.
          </p>
        </div>

        {/* What the strip prints. Near the fields it hides, so Download is still on the screen
            after a tap; a card of its own, or it sat half under the ad as the tool opened. */}
        <div className="panel p-4 sm:p-5">
          <fieldset>
            <legend className="mb-1.5 block text-sm font-semibold">What to print</legend>
            <div className="flex flex-wrap gap-2">
              {([
                ["both", "Name and date"],
                ["name", "Name only"],
                ["date", "Date only"],
              ] as [StripText, string][]).map(([val, label]) => (
                <Choice key={val} pressed={stripText === val} onClick={() => choosePrint(val)}>
                  {label}
                </Choice>
              ))}
            </div>
          </fieldset>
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

        {/* Compression statistics */}
        {result && (
          <div ref={resultNote} className="scroll-mb-40 scroll-mt-20 rounded-md border border-hairline bg-paper p-4 text-xs space-y-2">
            <p className="font-semibold text-ink">Export Summary{outOfDate && ", before your last change"}:</p>
            <ul className="space-y-1 text-ink-soft font-mono">
              <li>· Actual Size: {formatKb(result.bytes)}</li>
              <li>· Dimensions: {result.width}×{result.height}px</li>
              <li>
                · Status:{" "}
                {result.underCap ? (
                  <span className="text-emerald-700 dark:text-emerald-400">Within selected size cap</span>
                ) : (
                  <span className="text-amber-700 dark:text-amber-300">Over the {result.target} KB limit</span>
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
                <p role="alert" className="leading-relaxed text-amber-700 dark:text-amber-300">
                  Still above the {result.target} KB limit even after compression — your
                  portal may reject it. Try {onPhoto ? "smaller text" : "a smaller strip height"} or a higher
                  target below, or download it anyway.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  // Wider than its card at 1,024 px, it came within 14 px of the ad.
                  className="h-auto min-h-9 w-full whitespace-normal py-1.5"
                  disabled={outOfDate}
                  onClick={() => {
                    downloadBlob(result.blob, "photo-with-name-date.jpg");
                    setSavedAnyway(true);
                    track({ name: "download", tool: "photo-with-name-date", format: "jpg" });
                  }}
                >
                  <Download className="h-4 w-4" /> Download anyway (over limit)
                </Button>
              </div>
            )}
          </div>
        )}

        {!stepsFirst && nextSteps}

        {/* Already set by the size chosen above; here to change. */}
        <div role="group" aria-label="Print settings" className="panel space-y-5 p-4 sm:p-5">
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

          <div hidden={stripText === "name"}>
            <label className="flex items-center gap-2 text-sm">
              Printed as
              <select
                value={dateSep}
                onChange={(e) => setDateSep(e.target.value as DateSeparator)}
                className="h-10 rounded-md border border-hairline-strong bg-background px-2 font-mono text-xs text-foreground"
              >
                {DATE_SEPARATORS.map((sep) => (
                  <option key={sep} value={sep}>
                    {["DD", "MM", "YYYY"].join(sep)}
                  </option>
                ))}
              </select>
            </label>
          </div>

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

          <Button variant="outline" className="w-full" onClick={settingsDone}>Done</Button>
        </div>
      </div>

      <div className="space-y-6 lg:col-span-7">
        {!whole && <div ref={cropArea} tabIndex={-1} role="group" aria-labelledby="name-date-crop" className="scroll-mt-20 outline-none">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h3 id="name-date-crop" className="eyebrow">Crop Your Photo</h3>
            <Button variant="outline" size="sm" onClick={cropDone}>Done</Button>
          </div>
          <div ref={cropFrame} className="overflow-hidden rounded-md border border-hairline bg-paper">
            <CropBox
              key={cropLayout}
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
              responsive={false}
              checkOrientation={false}
              guides={true}
              ready={() => {
                if (keptCrop.current) putCrop(cropperRef.current?.cropper, keptCrop.current);
                else placeBox();
                keptCrop.current = null;
                setCropperReady(true);
                updatePreview();
              }}
              crop={onCropEvent}
              cropend={onCropEvent}
              cropstart={stopPlacing}
              zoom={() => {
                stopPlacing();
                onCropEvent();
              }}
            />
          </div>
        </div>}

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
  const [lastPageExamId, setLastPageExamId] = React.useState<string>();

  React.useEffect(() => {
    track({ name: "tool_view", tool: "photo-with-name-date" });
    setWorkflowExamId(getExamWorkflowDraft()?.examId);
    setLastPageExamId(examOfLastPage());
  }, []);

  const workflowPresetId =
    workflowExamId && NAME_DATE_PRESETS.some((preset) => preset.id === workflowExamId)
      ? workflowExamId
      : undefined;
  // In an Exam Kit visit the kit's exam decides, also when its size isn't one of these.
  const resolvedPresetId = defaultPresetId ?? workflowPresetId ?? (workflowExamId ? undefined : lastPageExamId);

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
