"use client";

import * as React from "react";
import { useNumericField } from "@/components/tool/useNumericField";
import { useUrlKbTarget } from "@/components/tool/useUrlKbTarget";
import { WORKFLOW_SIGNATURE_KINDS } from "@/lib/workflowHandoff";
import { Download, Eraser, Crop, Maximize2, FileStack, RotateCw } from "lucide-react";
import { ProcessingState } from "@/components/site/ProcessingState";
import { Button } from "@/components/ui/button";
import { useShowOnce } from "@/components/tool/useShowOnce";
import { ImageToolShell, PreviewFrame, type ToolSource } from "./ImageToolShell";
import { canvasToBlob, fitToExactFrame, imageToCanvas, picaResizeTo, pngUnderKb } from "@/lib/imaging";
import {
  SIGNATURE_CLEAN_DEFAULTS,
  signatureExportFormat,
  signatureKbFloor,
  signatureStackParams,
  signatureTrimAttach,
  alphaRowHits,
  countStackedSignatures,
  trimToContent,
  padToAspect,
  padCanvas,
  sideRangeFit,
  type SignatureInkColor,
} from "@/lib/signature";
import { downloadBlob } from "@/lib/download";
import { cn, formatKb, kbFloorBytes, minCapKbForFloor } from "@/lib/utils";
import { PORTAL_PRESETS } from "@/lib/portalPresets";
import type { InkColour } from "@/lib/inkColour";
import type { SignatureReading } from "@/lib/signatureRead";
import { CONNECTION_LOST, isConnectionError } from "@/lib/loadError";
import { FAINT_SIGNATURE, NOT_A_SIGNATURE } from "@/lib/toolWords";
import { nextPaint } from "@/lib/nextPaint";
import { nextTurn, turnImage, type QuarterTurns } from "@/lib/turnImage";

/** The exams people search signature sizes for most (GSC, Oct 2026). */
const QUICK_EXAMS: ReadonlyArray<{ key: string; label: string }> = [
  { key: "ssc", label: "SSC" },
  { key: "rrb", label: "RRB" },
  { key: "ibps", label: "IBPS" },
  { key: "upsc", label: "UPSC" },
];
import { NoSignatureError } from "@/lib/signatureErrors";
import { compressToCap } from "@/lib/compress";
import { padBlobToMin } from "@/lib/padBytes";
import { track, deviceClass } from "@/lib/analytics";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import {
  SignatureInkControls,
  useSignatureInkControls,
} from "./SignatureInkControls";
import { WorkflowNextSteps } from "@/components/site/LazyWorkflowNextSteps";

type Tab = "clean" | "crop" | "resize";

/** The picture worked on: the visitor's own, or a turned copy of it. */
type WorkSource = Omit<ToolSource, "image"> & { image: HTMLImageElement | HTMLCanvasElement; turns: QuarterTurns };

/** What the visitor should know about the signature in the finished file. */
interface SignatureNotes {
  looksLikePhoto: boolean;
  /** Something besides the signature is left in it. */
  strayMarks: boolean;
  strokesLost: boolean;
  faint: boolean;
  /** It seems to lie on its side. */
  sideways: boolean;
  /** How often the visitor had turned the picture. */
  turns: QuarterTurns;
  /** Null when it isn't clear. */
  inkColour: InkColour | null;
}

/** The ink cut out of the photo with one set of settings, whatever size it is then made. */
interface CleanedInk {
  source: WorkSource;
  settings: string;
  /** The whole picture: what the eraser works on. */
  full: HTMLCanvasElement;
  canvas: HTMLCanvasElement;
  cropped: boolean;
  notes: SignatureNotes;
}

/** Largest KB target the size slider offers. */
const SIGNATURE_MAX_KB = 150;

/**
 * How far a transparent PNG may shrink to meet its limit, in px on the long
 * side: the forms that name a size mostly ask for 140 × 60.
 */
const PNG_MIN_SIDE = 200;

/** Exams that take a signature file; the rest have no size to apply. */
const SIGNATURE_EXAMS = Object.keys(PORTAL_PRESETS).filter((key) => PORTAL_PRESETS[key].sigLimitKb);

const examNameOf = (key: string) => PORTAL_PRESETS[key]?.name.split(" (")[0] ?? "this form";

const NOTICE =
  "border-l-2 border-amber-500 bg-amber-50/60 p-2 text-xs text-amber-900 leading-normal dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300";

/** One thing to know about the file, with the way to put it right. It never stops the download. */
function Notice({
  children,
  action,
  disabled,
  onAction,
}: {
  children: React.ReactNode;
  action?: string;
  disabled?: boolean;
  onAction?: () => void;
}) {
  return (
    <div role="status" className={cn(NOTICE, "flex flex-wrap items-center justify-between gap-2")}>
      <span className="min-w-0 flex-1 basis-44">{children}</span>
      {action && (
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onAction}>
          {action}
        </Button>
      )}
    </div>
  );
}

interface SignatureWorkflowProps {
  defaultTab?: Tab;
  defaultKb?: number;
  /** Honour a `?target=<kb>` URL preset (the standalone /tools/signature-resize/ page). */
  targetFromUrl?: boolean;
  autoCropDefault?: boolean;
  /** Keep the full size until an exam or a KB size is chosen (the page that only removes the paper). */
  keepFullSize?: boolean;
  toolName?: string;
  /** Portal minimum file size (KB band floor) — output is padded up to it. */
  minKb?: number;
  /** Preselect and enforce the signature settings for an embedded portal tool. */
  defaultPresetKey?: string;
  defaultFormat?: "png" | "jpeg";
  /** Scan DPI to declare when no preset supplies one. */
  densityDpi?: number;
  /** Ink colour the cleaner starts on. */
  defaultInkColor?: SignatureInkColor;
  /** File name without its extension, where no exam gives one. */
  downloadName?: string;
  /** The page sets the limits: no exam presets or Exam Kit step, which would change them. */
  lockLimits?: boolean;
  /** Reports the currently-loaded source up to a parent that embeds this tool
   *  inline (e.g. a photo/signature tab switcher) so it can hand the same
   *  file to a sibling tool instead of losing it on switch. */
  onSourceChange?: (source: ToolSource | null) => void;
}

async function smoothCanvas(canvas: HTMLCanvasElement, radius: number): Promise<HTMLCanvasElement> {
  if (radius <= 0) return canvas;
  
  const width = canvas.width;
  const height = canvas.height;
  
  const temp = document.createElement("canvas");
  temp.width = width;
  temp.height = height;
  const tctx = temp.getContext("2d");
  if (!tctx) return canvas;
  
  // Safari has no canvas filter: there the same blur is worked out by hand.
  const canBlur = "filter" in tctx;
  if (canBlur) tctx.filter = `blur(${radius}px)`;
  tctx.drawImage(canvas, 0, 0);
  
  const imgData = tctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  if (!canBlur) (await import("@/lib/canvasFilter")).blurPixels(data, width, height, radius);
  
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    let newAlpha = (alpha - 64) * 4;
    if (newAlpha < 0) newAlpha = 0;
    if (newAlpha > 255) newAlpha = 255;
    data[i + 3] = newAlpha;
  }
  
  tctx.putImageData(imgData, 0, 0);
  return temp;
}

function Body({
  source,
  defaultTab = "clean",
  defaultKb = 20,
  autoCropDefault = true,
  keepFullSize = false,
  toolName = "signature-workflow",
  minKb: pageMinKb,
  defaultPresetKey,
  defaultFormat,
  densityDpi,
  defaultInkColor,
  downloadName = "signature-processed",
  lockLimits = false,
  chosenExam,
  onExamChange,
  onTurn,
}: {
  source: WorkSource;
  defaultTab?: Tab;
  defaultKb?: number;
  autoCropDefault?: boolean;
  keepFullSize?: boolean;
  toolName?: string;
  minKb?: number;
  defaultPresetKey?: string;
  defaultFormat?: "png" | "jpeg";
  densityDpi?: number;
  defaultInkColor?: SignatureInkColor;
  downloadName?: string;
  lockLimits?: boolean;
  /** The exam picked for the last photo; "" when it was taken off, undefined when none was touched. */
  chosenExam?: string;
  onExamChange: (key: string) => void;
  onTurn: () => void;
}) {
  // Tabs & Navigation
  const [activeTab, setActiveTab] = React.useState<Tab>(defaultTab);

  // Background Settings (PNG vs JPEG)
  const pagePreset = defaultPresetKey ? PORTAL_PRESETS[defaultPresetKey] : undefined;
  const pageFormat = defaultFormat ?? signatureExportFormat(pagePreset);
  const initialKey = chosenExam ?? defaultPresetKey ?? "";
  const initialPreset = initialKey ? PORTAL_PRESETS[initialKey] : undefined;
  const [bgFormat, setBgFormat] = React.useState<"png" | "jpeg">(
    chosenExam ? signatureExportFormat(initialPreset) : pageFormat
  );

  // Clean Settings
  const [threshold, setThreshold] = React.useState<number>(SIGNATURE_CLEAN_DEFAULTS.threshold);
  const [softness, setSoftness] = React.useState<number>(SIGNATURE_CLEAN_DEFAULTS.softness);
  const inkControls = useSignatureInkControls(undefined, defaultInkColor);

  // Crop Settings
  const [autoCrop, setAutoCrop] = React.useState(autoCropDefault || !!chosenExam);
  const [padding, setPadding] = React.useState(12);

  // Resize Settings
  const [presetKey, setPresetKey] = React.useState<string>(initialKey);
  const selectedPreset = presetKey ? PORTAL_PRESETS[presetKey] : undefined;
  const minKb = signatureKbFloor(selectedPreset, pageMinKb);
  // Lowest target the slider allows: above the band floor far enough that the
  // padded file still fits the cap when 1 KB is counted as 1000 bytes.
  const minTargetKb = minKb ? minCapKbForFloor(minKb) : 5;
  // OCI and HPSC allow more than the slider's usual end.
  const maxTargetKb = Math.max(SIGNATURE_MAX_KB, selectedPreset?.sigLimitKb ?? 0);
  // Some exams want the signature several times on one image (UPSC: three,
  // one below another). Checked after cleaning; see countStackedSignatures.
  const requiredCopies = selectedPreset?.sigCopies ?? 1;
  const [resizeMode, setResizeMode] = React.useState<"kb" | "pixels">(
    initialPreset?.sigWidthPx && initialPreset.sigHeightPx ? "pixels" : "kb"
  );
  const [targetKb, setTargetKb] = React.useState(initialPreset?.sigLimitKb ?? defaultKb);
  /** No KB limit: nobody has asked for one yet. */
  const [noLimit, setNoLimit] = React.useState(keepFullSize && !initialPreset?.sigLimitKb);
  
  // Custom Dimension Resizing
  const [width, setWidth] = React.useState<number>(initialPreset?.sigWidthPx ?? 0);
  const [height, setHeight] = React.useState<number>(initialPreset?.sigHeightPx ?? 0);
  const [lock, setLock] = React.useState(true);
  // Shape of the cleaned (and cropped) signature, before any resizing.
  const lockedAspectRef = React.useRef<number | null>(null);

  // Eraser Settings
  const [eraserEnabled, setEraserEnabled] = React.useState(false);
  const [brushSize, setBrushSize] = React.useState(15);
  const [eraserVersion, setEraserVersion] = React.useState(0);
  const eraserCanvasRef = React.useRef<HTMLCanvasElement | null>(null);

  // Smoothing Settings
  const [smoothing, setSmoothing] = React.useState(0);

  // The photo is read once, and its ink cut out once per clean and crop setting:
  // a tap on another exam or size only makes the file again.
  const readingRef = React.useRef<{ source: WorkSource; reading: SignatureReading } | null>(null);
  const cleanedRef = React.useRef<CleanedInk | null>(null);

  // Output Result State
  const [busy, setBusy] = React.useState(false);
  const [processingError, setProcessingError] = React.useState<string | null>(null);
  /** The tool itself could not load: the photo is fine, so offer to try again. */
  const [connectionLost, setConnectionLost] = React.useState(false);
  /** When "Try again" was last tapped: a fresh start, so Download is shown again. */
  const [attempt, setAttempt] = React.useState(0);
  // Pre-crop cleaned canvas URL — used as eraser drawing surface so coordinates stay in source space
  const [cleanedUrl, setCleanedUrl] = React.useState<string | null>(null);
  const [out, setOut] = React.useState<{
    url: string;
    blob: Blob;
    bytes: number;
    w: number;
    h: number;
    underCap: boolean;
    /** Signatures found stacked in the image; set only when the exam needs more than one. */
    stacked?: number;
    /** False when auto-crop found no ink to crop to. */
    cropped: boolean;
    notes: SignatureNotes;
    /** The exam it was made for: the ink it allows, and what of it this file does not meet. */
    exam: { key: string; ink: InkColour[] | null; needs: string | null } | null;
    /** The settings it was made with. */
    settings: string;
  } | null>(null);

  React.useEffect(() => {
    track({ name: "tool_start", tool: toolName, device: deviceClass() });
  }, [toolName]);

  // The finished signature and its Download come onto the screen together.
  const resultStep = React.useRef<HTMLDivElement>(null);
  const previewStep = React.useRef<HTMLDivElement>(null);
  const afterStep = React.useRef<HTMLElement>(null);
  const showResult = useShowOnce(resultStep, attempt || source.pickedAt, afterStep);
  // The page got shorter round the message, and left it far above a phone's screen.
  React.useEffect(() => { if (connectionLost) showResult(); }, [connectionLost, showResult]);

  // On a phone the picture to rub on is above the screen when the eraser is switched on.
  React.useEffect(() => {
    if (eraserEnabled) afterStep.current?.scrollIntoView({ block: "nearest" });
  }, [eraserEnabled]);

  // The finished picture has the erased part cut out, so the drawn trail goes.
  React.useEffect(() => {
    const trail = trailRef.current;
    if (trail) trail.width = 0;
  }, [out]);

  // Reset eraser mask when new source image is loaded
  React.useEffect(() => {
    if (source) {
      const canvas = document.createElement("canvas");
      canvas.width = source.size.width;
      canvas.height = source.size.height;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "rgba(0, 0, 0, 0)";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      eraserCanvasRef.current = canvas;
      setEraserVersion(0);
      // Reset stored aspect ratio so it is re-derived from the new source
      lockedAspectRef.current = null;
    }
  }, [source]);

  // Drawing event handlers for Eraser tool
  /** Where the finger or mouse was last, in the image's own pixels; null when nothing is being erased. */
  const lastPointRef = React.useRef<{ x: number; y: number } | null>(null);
  /** Shows the erased path while the finger moves; the signature itself is made again once it lifts. */
  const trailRef = React.useRef<HTMLCanvasElement>(null);
  const imgRef = React.useRef<HTMLImageElement>(null);

  const getCoordinates = (e: React.MouseEvent | React.TouchEvent) => {
    if (!imgRef.current || !source) return null;
    const rect = imgRef.current.getBoundingClientRect();
    
    // Support touch events
    let clientX = 0;
    let clientY = 0;
    if ("touches" in e) {
      if (e.touches.length === 0) return null;
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else {
      clientX = e.clientX;
      clientY = e.clientY;
    }

    const xPos = clientX - rect.left;
    const yPos = clientY - rect.top;

    // Scale back to natural canvas dimensions
    const scaleX = source.size.width / rect.width;
    const scaleY = source.size.height / rect.height;

    return {
      x: Math.round(xPos * scaleX),
      y: Math.round(yPos * scaleY),
    };
  };

  const handleStart = (e: React.MouseEvent | React.TouchEvent) => {
    if (!eraserEnabled) return;
    const coords = getCoordinates(e);
    if (!coords) return;
    erase(coords);
  };

  const handleMove = (e: React.MouseEvent | React.TouchEvent) => {
    if (!eraserEnabled || !lastPointRef.current) return;
    const coords = getCoordinates(e);
    if (!coords) return;
    erase(coords);
  };

  // One run per stroke. Running it for every dot swapped the picture for the
  // "Processing" box under the finger, so only the first dot was erased.
  const handleEnd = () => {
    if (!lastPointRef.current) return;
    lastPointRef.current = null;
    setEraserVersion((prev) => prev + 1);
  };

  /** Erase from the last point to this one, so a quick drag leaves no gaps. */
  const erase = (to: { x: number; y: number }) => {
    const from = lastPointRef.current ?? to;
    lastPointRef.current = to;
    const shown = imgRef.current?.getBoundingClientRect();
    if (!shown?.width) return;
    // The brush is as wide as it looks: 15 px of a large photo was 2 px under a finger.
    const perScreenPx = source.size.width / shown.width;
    const stroke = (ctx: CanvasRenderingContext2D | null | undefined, scale: number, colour: string) => {
      if (!ctx) return;
      ctx.strokeStyle = colour;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = brushSize * 2 * perScreenPx * scale;
      ctx.beginPath();
      ctx.moveTo(from.x * scale, from.y * scale);
      ctx.lineTo(to.x * scale, to.y * scale);
      ctx.stroke();
    };
    // Solid mask: the pipeline cuts it out of the signature.
    stroke(eraserCanvasRef.current?.getContext("2d"), 1, "black");
    const trail = trailRef.current;
    if (!trail) return;
    if (trail.width !== Math.round(shown.width) || trail.height !== Math.round(shown.height)) {
      trail.width = Math.round(shown.width);
      trail.height = Math.round(shown.height);
    }
    stroke(trail.getContext("2d"), trail.width / source.size.width, "white");
  };

  // Re-run pipeline whenever options change
  // Debounce continuous inputs so the full-res pipeline runs when the user
  // pauses, not on every slider tick / keystroke (mobile-perf). The inputs stay
  // bound to the raw state, so the controls themselves remain instant.
  const dThreshold = useDebouncedValue(threshold, 150);
  const dSoftness = useDebouncedValue(softness, 150);
  const dPadding = useDebouncedValue(padding, 150);
  const dSmoothing = useDebouncedValue(smoothing, 150);
  const dTargetKb = useDebouncedValue(targetKb, 200);
  const dWidth = useDebouncedValue(width, 200);
  const dHeight = useDebouncedValue(height, 200);
  // The file on offer is the one from before a change until the new one is made, and
  // that starts only after the wait above: compare the settings with those it has.
  const settings = [
    threshold, softness, padding, smoothing, targetKb, width, height, inkControls.inkContrast, inkControls.strokeWidth,
  ].join();
  const settledSettings = [
    dThreshold, dSoftness, dPadding, dSmoothing, dTargetKb, dWidth, dHeight,
    inkControls.processedInkContrast, inkControls.processedStrokeWidth,
  ].join();
  const settled = settings === settledSettings;
  const outdated = busy || out?.settings !== settings;

  React.useEffect(() => {
    // Still being changed: it runs once they rest, not once before and once after.
    if (!settled) return;
    let cancelled = false;
    const t0 = typeof performance !== "undefined" ? performance.now() : 0;

    const processCanvas = async () => {
      setBusy(true);
      setProcessingError(null);
      setConnectionLost(false);
      try {
        // Step 1: read the photo. Phone photos of a signature have grey paper,
        // shadows and often the table round it, which all read as ink; see
        // lib/signatureRead.ts.
        const [{ readSignature }, { allowedInk, outsideExam }] = await Promise.all([
          import("@/lib/signatureRead"),
          import("@/lib/signatureExam"),
        ]);
        if (cancelled) return;
        let reading = readingRef.current?.source === source ? readingRef.current.reading : null;
        if (!reading) {
          await nextPaint();
          if (cancelled) return;
          reading = readSignature(source.image, source.size);
          readingRef.current = { source, reading };
        }

        // Step 2: cut the ink out, and crop to it.
        const cleanSettings = [
          dThreshold, dSoftness, dSmoothing, autoCrop, dPadding, eraserVersion,
          inkControls.inkColor, inkControls.customInkColor,
          inkControls.processedInkContrast, inkControls.processedStrokeWidth,
        ].join();
        let clean = cleanedRef.current;
        if (clean?.source !== source || clean.settings !== cleanSettings) {
          if (
            reading.empty &&
            dThreshold === SIGNATURE_CLEAN_DEFAULTS.threshold &&
            dSoftness === SIGNATURE_CLEAN_DEFAULTS.softness
          ) {
            throw new NoSignatureError();
          }
          let full = reading.cut({
            threshold: dThreshold,
            softness: dSoftness,
            inkColor: inkControls.inkColor,
            customInkColor: inkControls.customInkColor,
            inkContrast: inkControls.processedInkContrast,
            strokeWidth: inkControls.processedStrokeWidth,
          });
          // Apply Eraser Mask if it exists
          const ctx = eraserVersion > 0 ? full.getContext("2d") : null;
          if (ctx && eraserCanvasRef.current) {
            ctx.save();
            ctx.globalCompositeOperation = "destination-out";
            ctx.drawImage(eraserCanvasRef.current, 0, 0);
            ctx.restore();
          }
          // Apply Ink Smoothing if specified
          if (dSmoothing > 0) full = await smoothCanvas(full, dSmoothing);
          if (cancelled) return;

          // Ignore sparse margin noise (specks, scanner dust, faint texture) so
          // the box snaps to the real ink, but keep every thin stroke attached
          // to the signature — the density floor alone cut ascenders and
          // lead-in strokes off phone photos. All thresholds scale with size.
          const { canvas: trimmed, bbox } = trimToContent(full, {
            mode: "alpha",
            padding: dPadding,
            ...signatureTrimAttach(full.width, full.height),
          });
          const canvas = autoCrop && bbox ? trimmed : full;
          clean = {
            source,
            settings: cleanSettings,
            full,
            canvas,
            cropped: !autoCrop || !!bbox,
            notes: {
              looksLikePhoto: reading.looksLikePhoto,
              strayMarks:
                !!bbox &&
                reading.strayMarksIn(full, autoCrop ? bbox : { x: 0, y: 0, width: full.width, height: full.height }),
              strokesLost: reading.strokesLost,
              faint: reading.faint,
              sideways: !!bbox && reading.sideways(trimmed),
              turns: source.turns,
              inkColour: reading.colourOf(trimmed),
            },
          };
          cleanedRef.current = clean;
        }
        let finalCanvas = clean.canvas;

        // "Lock Aspect Ratio" keeps this shape. The uploaded photo's own shape
        // left wide white bands around a cropped signature.
        lockedAspectRef.current = finalCanvas.width / finalCanvas.height;

        // Count stacked signatures on the cleaned (transparent) image, before
        // any flattening, so the white paper can't read as ink.
        const stacked =
          requiredCopies > 1
            ? countStackedSignatures(alphaRowHits(finalCanvas), signatureStackParams(finalCanvas.width, finalCanvas.height))
            : undefined;

        // Give the signature the exam's published shape (e.g. SSC's "about
        // 6.0 cm × 2.0 cm") when the exam sets a shape but no exact pixel
        // frame — the exact-frame branch below already fits its frame. Margins
        // only, so no stroke is cut; they turn white when flattened to JPEG.
        const shapeRatio = resizeMode === "kb" ? selectedPreset?.sigAspectRatio : undefined;
        if (shapeRatio) finalCanvas = padToAspect(finalCanvas, shapeRatio);

        // Exams that publish a pixel range per side (UPSC: 350–500 px wide and
        // high) reject anything outside it, so fit the image inside the range —
        // margins first if the shape needs them, then the smallest rescale.
        const sides = resizeMode === "kb" ? selectedPreset?.sigSidePx : undefined;
        const sideFit = sides ? sideRangeFit(finalCanvas.width, finalCanvas.height, sides.min, sides.max) : null;
        if (sideFit) {
          const padded = sideFit.pad ? padCanvas(finalCanvas, sideFit.pad) : finalCanvas;
          finalCanvas = await picaResizeTo(padded, sideFit.width, sideFit.height);
        }

        // Apply white background flattening if JPEG is requested
        let renderCanvas = finalCanvas;
        if (bgFormat === "jpeg") {
          const flat = document.createElement("canvas");
          flat.width = finalCanvas.width;
          flat.height = finalCanvas.height;
          const fctx = flat.getContext("2d")!;
          fctx.fillStyle = "#FFFFFF";
          fctx.fillRect(0, 0, flat.width, flat.height);
          fctx.drawImage(finalCanvas, 0, 0);
          renderCanvas = flat;
        }

        // Step 4: Resize / Compress
        let resultBlob: Blob;
        let resultCanvas = renderCanvas;
        let isUnderCap = true;

        if (noLimit) {
          if (resizeMode === "pixels") {
            resultCanvas = await fitToExactFrame(
              renderCanvas,
              dWidth || renderCanvas.width,
              dHeight || renderCanvas.height,
              bgFormat === "jpeg" ? "#ffffff" : undefined
            );
          }
          resultBlob = await canvasToBlob(resultCanvas, bgFormat === "jpeg" ? "image/jpeg" : "image/png", 0.95);
        } else if (resizeMode === "kb") {
          if (bgFormat === "jpeg") {
            // High-quality JPEG binary search compression
            const compressed = await compressToCap(renderCanvas, dTargetKb, {
              // Within a published side range, never shrink the short side below it.
              minScale: sides
                ? Math.min(1, sides.min / Math.min(renderCanvas.width, renderCanvas.height))
                : 0.1,
              densityDpi: selectedPreset?.dpi ?? densityDpi,
            });
            resultBlob = compressed.blob;
            resultCanvas = imageToCanvas(renderCanvas, compressed.width, compressed.height);
            // Draw compressed result
            const tempCtx = resultCanvas.getContext("2d");
            if (tempCtx) {
              const bmp = await createImageBitmap(compressed.blob);
              try {
                tempCtx.drawImage(bmp, 0, 0);
              } finally {
                // Always release the bitmap's GPU memory, even if draw throws.
                bmp.close?.();
              }
            }
            isUnderCap = compressed.underCap;
          } else {
            // PNG compression (scale down only)
            const compressed = await pngUnderKb(
              renderCanvas,
              dTargetKb,
              Math.min(0.2, PNG_MIN_SIDE / Math.max(renderCanvas.width, renderCanvas.height))
            );
            resultBlob = compressed.blob;
            resultCanvas = compressed.canvas;
            isUnderCap = compressed.underCap;
          }
          // Portals reject signatures below the band's floor (e.g. 10–20 KB)
          // too — pad up with inert metadata; the drawn pixels are untouched.
          if (minKb && isUnderCap && resultBlob.size < kbFloorBytes(minKb)) {
            resultBlob = await padBlobToMin(resultBlob, kbFloorBytes(minKb));
          }
        } else {
          // Exact portal frame: preserve handwriting proportions, then enforce
          // the selected KB band without shrinking away from the required pixels.
          const targetWidth = dWidth || renderCanvas.width;
          const targetHeight = dHeight || renderCanvas.height;
          const resized = await fitToExactFrame(
            renderCanvas,
            targetWidth,
            targetHeight,
            bgFormat === "jpeg" ? "#ffffff" : undefined
          );
          if (bgFormat === "jpeg") {
            const compressed = await compressToCap(resized, dTargetKb, {
              minScale: 1,
              minDimensions: { width: targetWidth, height: targetHeight },
              minKb,
              maxQuality: 1,
              densityDpi: selectedPreset?.dpi ?? densityDpi,
            });
            resultBlob = compressed.blob;
            isUnderCap = compressed.underCap;
          } else {
            const compressed = await pngUnderKb(resized, dTargetKb, 1);
            resultBlob = compressed.blob;
            isUnderCap = compressed.underCap;
            if (minKb && isUnderCap && resultBlob.size < kbFloorBytes(minKb)) {
              resultBlob = await padBlobToMin(resultBlob, kbFloorBytes(minKb));
            }
          }
          resultCanvas = resized;
        }

        if (cancelled) return;

        const file = { bytes: resultBlob.size, w: resultCanvas.width, h: resultCanvas.height, format: bgFormat };
        setOut({
          url: resultCanvas.toDataURL(bgFormat === "jpeg" ? "image/jpeg" : "image/png"),
          blob: resultBlob,
          bytes: file.bytes,
          w: file.w,
          h: file.h,
          underCap: isUnderCap,
          stacked,
          cropped: clean.cropped,
          // A sheet that counts right lies right.
          notes: stacked === undefined
            ? clean.notes
            : { ...clean.notes, sideways: stacked !== requiredCopies && reading.sideways(clean.canvas, requiredCopies) },
          exam: selectedPreset
            ? {
                key: presetKey,
                ink: allowedInk(selectedPreset.signatureInk),
                needs: lockLimits ? null : outsideExam(file, selectedPreset),
              }
            : null,
          settings: settledSettings,
        });

        const duration = typeof performance !== "undefined" ? performance.now() - t0 : 0;
        track({
          name: "tool_success",
          tool: toolName,
          device: deviceClass(),
          ms: Math.round(duration),
        });
      } catch (err) {
        console.error("Signature processing error:", err);
        if (!cancelled) {
          // Nothing to save: an empty picture must not look like a result.
          setOut(null);
          const lost = isConnectionError(err);
          setConnectionLost(lost);
          setProcessingError(
            err instanceof NoSignatureError
              ? err.message
              : lost
                ? CONNECTION_LOST
                : "Processing failed — try a different image or adjust the settings."
          );
          track({
            name: "tool_failure",
            tool: toolName,
            device: deviceClass(),
            reason: "clean-error",
          });
        }
      } finally {
        if (!cancelled) setBusy(false);
      }
    };

    processCanvas();

    return () => {
      cancelled = true;
    };
  }, [
    source,
    dThreshold,
    dSoftness,
    inkControls.inkColor,
    inkControls.customInkColor,
    inkControls.processedInkContrast,
    inkControls.processedStrokeWidth,
    autoCrop,
    dPadding,
    resizeMode,
    dTargetKb,
    noLimit,
    dWidth,
    dHeight,
    eraserVersion,
    dSmoothing,
    settled,
    settledSettings,
    attempt,
    bgFormat,
    toolName,
    minKb,
    requiredCopies,
    densityDpi,
    presetKey,
    selectedPreset,
    lockLimits,
  ]);

  // The eraser needs the uncropped picture, so what is touched and what is erased line up.
  React.useEffect(() => {
    if (eraserEnabled && out && cleanedRef.current) setCleanedUrl(cleanedRef.current.full.toDataURL("image/png"));
  }, [eraserEnabled, out]);

  // Every setting an exam can publish is set, so none is left from the exam before.
  const applyPreset = (key: string) => {
    const preset = key ? PORTAL_PRESETS[key] : undefined;
    setPresetKey(key);
    onExamChange(key);
    setResizeMode(preset?.sigWidthPx && preset.sigHeightPx ? "pixels" : "kb");
    setWidth(preset?.sigWidthPx ?? 0);
    setHeight(preset?.sigHeightPx ?? 0);
    setTargetKb(preset?.sigLimitKb ?? defaultKb);
    setNoLimit(keepFullSize && !preset?.sigLimitKb);
    setBgFormat(preset ? signatureExportFormat(preset) : pageFormat);
    // Auto-enable crop for portals to keep it clean
    if (preset) setAutoCrop(true);
  };

  /** Runs what a note offers. Its button goes with the note, so the keyboard stays with the signature. */
  const putRight = (act: () => void) => () => {
    previewStep.current?.focus({ preventScroll: true });
    act();
  };

  const eraseByHand = () => {
    setActiveTab("clean");
    setEraserEnabled(true);
  };

  const handleWidthChange = (val: number) => {
    setWidth(val);
    // Emptied: back to the signature's own size.
    if (!val) setHeight(0);
    else if (lock) {
      const aspect = lockedAspectRef.current ?? (out ? out.w / out.h : null);
      if (aspect) setHeight(Math.max(1, Math.round(val / aspect)));
    }
  };

  const handleHeightChange = (val: number) => {
    setHeight(val);
    if (!val) setWidth(0);
    else if (lock) {
      const aspect = lockedAspectRef.current ?? (out ? out.w / out.h : null);
      if (aspect) setWidth(Math.max(1, Math.round(val * aspect)));
    }
  };

  // Declared after their handlers so both are in scope. No early return sits
  // between the state above and here, so the hook order stays stable.
  const widthField = useNumericField(width || (out ? out.w : 0), handleWidthChange, {
    min: 1,
    empty: 0,
  });
  const heightField = useNumericField(height || (out ? out.h : 0), handleHeightChange, {
    min: 1,
    empty: 0,
  });

  const handleDownload = () => {
    if (!out) return;
    const ext = bgFormat === "jpeg" ? "jpg" : "png";
    // The authority's own file name when it names one (UPSC: "signature").
    const name = selectedPreset ? selectedPreset.sigFileName ?? `${presetKey}-signature` : downloadName;
    downloadBlob(out.blob, `${name}.${ext}`, toolName);
  };

  // On a phone the row is wider than the screen: it opens at the exam that is set.
  const showChosenExam = React.useCallback((row: HTMLDivElement | null) => {
    const chosen = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (row && chosen) row.scrollLeft = chosen.offsetLeft - row.offsetLeft - (row.clientWidth - chosen.offsetWidth) / 2;
  }, []);

  const examName = examNameOf(presetKey);
  const notes = out?.notes;
  // What the notes say is about the file shown, so also about the exam that was made for.
  const madeFor = out?.exam;
  const madeForName = examNameOf(madeFor?.key ?? "");
  const examInk = madeFor?.ink;
  const inkColour = notes?.inkColour ?? null;
  const asksToTurn = !!notes?.sideways && !notes.turns && !notes.looksLikePhoto;

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      {/* Left: Preview */}
      <div ref={previewStep} tabIndex={-1} className="space-y-4 outline-none">
        {out || busy ? (
          // Side-by-side Before / After — both states visible at once, no toggle
          // to interpret. The "After" frame doubles as the eraser surface.
          // Both stay while a changed setting is applied: taking them away moved
          // the setting out from under the visitor's finger on a phone.
          <div className="grid gap-3 sm:grid-cols-2">
            <figure className="space-y-1.5">
              <PreviewFrame>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={source.url}
                  alt="Original signature"
                  className="max-h-[220px] w-auto object-contain select-none"
                  draggable={false}
                />
              </PreviewFrame>
              <figcaption className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 font-mono text-xs text-ink-soft">
                Before · {source.size.width}×{source.size.height}px
                <Button type="button" variant="outline" size="sm" className="font-sans" onClick={onTurn}>
                  <RotateCw className="h-4 w-4" strokeWidth={1.75} /> Turn
                </Button>
              </figcaption>
            </figure>
            {out ? (
              <figure ref={afterStep} className={cn("scroll-mt-20 space-y-1.5", busy && "pointer-events-none")} aria-busy={busy}>
                <PreviewFrame checker={bgFormat === "png"}>
                  {/* As tall for a thin strip as for an exam's shape, so the exam buttons
                      below stay under the finger; lower on a short phone, for Download. */}
                  <div className="flex min-h-[100px] items-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      ref={imgRef}
                      src={eraserEnabled && cleanedUrl ? cleanedUrl : out.url}
                      alt="Processed signature preview"
                      onLoad={showResult}
                      className={`max-h-[220px] ${eraserEnabled ? "" : "max-sm:[@media(max-height:700px)]:max-h-[130px]"} w-auto object-contain select-none ${
                        bgFormat === "jpeg" ? "bg-white" : ""
                      } ${busy ? "opacity-40" : ""} ${eraserEnabled ? "cursor-crosshair touch-none outline-dashed outline-1 outline-brand/40" : ""}`}
                      draggable={false}
                      onMouseDown={handleStart}
                      onMouseMove={handleMove}
                      onMouseUp={handleEnd}
                      onMouseLeave={handleEnd}
                      onTouchStart={handleStart}
                      onTouchMove={handleMove}
                      onTouchEnd={handleEnd}
                      onTouchCancel={handleEnd}
                    />
                  </div>
                  {eraserEnabled && (
                    <canvas ref={trailRef} aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" />
                  )}
                </PreviewFrame>
                <figcaption className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 font-mono text-xs text-ink-soft">
                  {busy ? "Processing signature…" : `After · ${out.w}×${out.h}px`}
                </figcaption>
              </figure>
            ) : (
              <PreviewFrame checker={bgFormat === "png"}>
                <ProcessingState bare label="Processing signature…" />
              </PreviewFrame>
            )}
          </div>
        ) : processingError ? null : (
          <PreviewFrame checker={bgFormat === "png"}>
            <div className="py-20 text-sm text-muted-foreground">No preview available</div>
          </PreviewFrame>
        )}

        {eraserEnabled && out && (
          <p className="text-center text-xs font-medium text-brand">
            Drag on the <strong>After</strong> image to erase unwanted parts.
          </p>
        )}

        {processingError && (
          <p role="alert" className="border-l-2 border-red-500 bg-red-50/60 p-2 text-xs text-red-900 leading-normal dark:border-red-700 dark:bg-red-900/20 dark:text-red-300">
            {processingError}
          </p>
        )}
        {connectionLost && (
          <div ref={resultStep} className="scroll-mb-28 scroll-mt-40">
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={putRight(() => { setConnectionLost(false); setAttempt(performance.now()); })}>
              Try again
            </Button>
          </div>
        )}

        {notes?.looksLikePhoto && (
          <Notice>{NOT_A_SIGNATURE}</Notice>
        )}
        {notes && !notes.looksLikePhoto && (
          <>
            {asksToTurn && (
              <Notice action="Turn it" disabled={busy} onAction={putRight(onTurn)}>
                Is your {out.stacked === undefined ? "signature" : "sheet"} sideways?
              </Notice>
            )}
            {/* In the same place: which way round it lay can't be told. */}
            {!notes.sideways && notes.turns % 2 === 1 && (
              <Notice action="Turn it over" disabled={busy} onAction={putRight(() => { onTurn(); onTurn(); })}>
                Is it upside down now?
              </Notice>
            )}
            {notes.strayMarks && (
              <Notice action={eraserEnabled ? undefined : "Rub them out"} onAction={putRight(eraseByHand)}>
                There are other marks in the picture. Rub them out, or take a new photo of only the paper.
              </Notice>
            )}
            {notes.strokesLost && (
              <Notice>Some thin strokes are missing. Take a closer photo of your signature.</Notice>
            )}
            {notes.faint && <Notice>{FAINT_SIGNATURE}</Notice>}
          </>
        )}

        {out && !out.cropped && (
          <p className={NOTICE}>Auto-crop found no ink content — check your threshold settings.</p>
        )}

        {/* One-tap settings for the most-searched exams, right above Download, so
            the new file is on the screen after a tap. One line, which scrolls
            sideways on a phone: a second one pushed Download off it. Same
            applyPreset as the full list under Resize. */}
        {!lockLimits && (out || busy) && (
          <div>
            <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Quick exam settings</span>
            <div ref={showChosenExam} className="-mx-1 flex gap-1.5 overflow-x-auto p-1">
              {QUICK_EXAMS.map(({ key, label }) => {
                const p = PORTAL_PRESETS[key];
                if (!p?.sigLimitKb) return null;
                const kb = p.sigMinKb ? `${p.sigMinKb}–${p.sigLimitKb} KB` : `≤ ${p.sigLimitKb} KB`;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => applyPreset(key)}
                    aria-pressed={presetKey === key}
                    className={`shrink-0 rounded-md border px-2.5 py-2 text-xs font-medium transition-colors ${
                      presetKey === key
                        ? "border-brand bg-brand text-white"
                        : "border-hairline-strong bg-background text-foreground hover:bg-accent/40"
                    }`}
                  >
                    {label} <span className={presetKey === key ? "opacity-80" : "text-muted-foreground"}>{kb}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Below the exam buttons: a note that comes with a tap on one must not move them. */}
        {examInk && notes && !notes.looksLikePhoto && !(inkColour && examInk.includes(inkColour)) && (
          inkColour ? (
            <Notice>
              {madeForName}: sign in {[...examInk].reverse().join(" or ")} ink. This looks {inkColour}. Sign again with a{" "}
              {examInk[0]} pen.
            </Notice>
          ) : (
            <p className="text-xs text-muted-foreground">
              {madeForName}: sign in {[...examInk].reverse().join(" or ")} ink.
            </p>
          )
        )}

        {/* Holds the place of the box below, so the settings don't move when it comes. */}
        {!out && busy && <div aria-hidden="true" className="h-60 rounded-md border border-hairline bg-paper" />}

        {out && (
          <div className={cn("space-y-3 rounded-md border border-hairline bg-paper p-4", busy && "opacity-50")}>
            <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs text-muted-foreground">
              <span>File size: <strong className="text-foreground text-sm">{formatKb(out.bytes)}</strong></span>
              <span>Dimensions: <strong className="text-foreground text-sm">{out.w}×{out.h}px</strong></span>
            </div>
            
            {out.stacked !== undefined && out.stacked < requiredCopies && !asksToTurn && (
              <p role="alert" className="border-l-2 border-amber-500 bg-amber-50/60 p-2 text-xs text-amber-900 leading-normal dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
                {out.stacked === 0 ? "No signature found" : `Only ${out.stacked} signature${out.stacked === 1 ? "" : "s"} found`} —
                {" "}{examName} needs your signature {requiredCopies} times, one below
                another, on one image. Sign {requiredCopies} times on plain white paper with clear space between them, then upload
                a new photo of the sheet.
              </p>
            )}

            {!out.underCap && (
              <p className="border-l-2 border-amber-500 bg-amber-50/60 p-2 text-xs text-amber-900 leading-normal dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
                {resizeMode === "kb"
                  ? `Could not fit under ${targetKb} KB without losing detail. ${bgFormat === "png" ? "Try the JPG format or a higher limit." : "Try a higher target limit or crop closer."}`
                  : `Could not fit under ${targetKb} KB at ${out.w}×${out.h}px. ${bgFormat === "png" ? "Try the JPG format or a higher limit." : "Try a higher limit."}`}
              </p>
            )}

            {madeFor?.needs && (
              <Notice action={`Use ${madeForName} settings`} onAction={putRight(() => applyPreset(madeFor.key))}>
                {madeForName}: the signature must be {madeFor.needs}. This file is different.
              </Notice>
            )}

            <div ref={resultStep} className="scroll-mb-40 scroll-mt-20 pt-1">
              <Button id="sig-download" variant="cta" disabled={outdated} className="h-auto min-h-10 w-full whitespace-normal" onClick={handleDownload}>
                <Download className="h-4 w-4 mr-2" /> Download {bgFormat === "png" ? "PNG" : "JPG"}
              </Button>
            </div>
            {!lockLimits && (
              <div role="group" aria-label="File type" className="flex flex-wrap gap-2">
                {(["jpeg", "png"] as const).map((format) => (
                  <button
                    key={format}
                    type="button"
                    aria-pressed={bgFormat === format}
                    onClick={() => setBgFormat(format)}
                    className={`flex-1 basis-24 rounded-md border px-2 py-2 text-xs font-medium transition-colors ${
                      bgFormat === format
                        ? "bg-brand/10 border-brand text-brand"
                        : "bg-background border-hairline hover:bg-accent/40"
                    }`}
                  >
                    {format === "jpeg" ? "JPG, white paper" : "PNG, no background"}
                  </button>
                ))}
              </div>
            )}
            {!lockLimits && (
              <WorkflowNextSteps
                outOfDate={outdated}
                getBlob={async () => out.blob}
                filename={`prepared-signature.${bgFormat === "jpeg" ? "jpg" : "png"}`}
                assetKind="signature"
                rememberForExamKit
                examId={presetKey || undefined}
                strayMarks={out.notes.strayMarks}
                steps={[
                  {
                    slug: "exam-package",
                    label: "Continue in the Exam Kit",
                    hint: presetKey
                      ? "Your exam and signature go with you"
                      : "Choose your exam there, then add your photo",
                    icon: <FileStack className="h-4 w-4" strokeWidth={1.75} />,
                  },
                ]}
              />
            )}
          </div>
        )}
      </div>

      {/* Right: Controls Panel with Tabs */}
      <div className={`space-y-4 ${busy ? "pointer-events-none opacity-50" : ""}`}>
        {/* Navigation Tabs */}
        <div className="flex flex-wrap border-b border-hairline">
          <button
            id="sig-tab-clean"
            type="button"
            onClick={() => setActiveTab("clean")}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition-colors -mb-[2px] ${
              activeTab === "clean"
                ? "border-brand text-brand"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Eraser className="h-4 w-4" /> Clean
          </button>
          <button
            id="sig-tab-crop"
            type="button"
            onClick={() => setActiveTab("crop")}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition-colors -mb-[2px] ${
              activeTab === "crop"
                ? "border-brand text-brand"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Crop className="h-4 w-4" /> Crop
          </button>
          <button
            id="sig-tab-resize"
            type="button"
            onClick={() => setActiveTab("resize")}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition-colors -mb-[2px] ${
              activeTab === "resize"
                ? "border-brand text-brand"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Maximize2 className="h-4 w-4" /> <span className="whitespace-nowrap">Resize<span className="hidden sm:inline"> &amp; Presets</span></span>
          </button>
        </div>

        {/* Tab Contents */}
        <div className="bg-paper p-4 rounded-md border border-hairline min-h-[280px]">
          
          {/* Tab 1: Clean Background */}
          {activeTab === "clean" && (
            <div className="space-y-5">
              {/* Output format picker */}
              <div className="space-y-2">
                <span className="eyebrow block">Output Format &amp; Background</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setBgFormat("png")}
                    className={`rounded-md border py-1.5 text-xs font-medium transition-colors ${
                      bgFormat === "png"
                        ? "bg-brand/10 border-brand text-brand"
                        : "bg-background border-hairline hover:bg-accent/40"
                    }`}
                  >
                    Transparent PNG
                  </button>
                  <button
                    type="button"
                    onClick={() => setBgFormat("jpeg")}
                    className={`rounded-md border py-1.5 text-xs font-medium transition-colors ${
                      bgFormat === "jpeg"
                        ? "bg-brand/10 border-brand text-brand"
                        : "bg-background border-hairline hover:bg-accent/40"
                    }`}
                  >
                    Solid White JPG
                  </button>
                </div>
                <span className="text-xs text-muted-foreground block leading-relaxed">
                  {bgFormat === "jpeg"
                    ? "Recommended for SSC, UPSC, and most Indian government forms."
                    : "Transparent background, ideal for document overlays."}
                </span>
              </div>

              <div className="border-t border-hairline pt-4 space-y-1">
                <h4 className="text-sm font-semibold">Background Cleaning</h4>
                <p className="text-xs text-muted-foreground">Adjust transparency threshold to remove paper background textures.</p>
              </div>

              <label className="block text-sm">
                <span className="mb-1 flex items-center justify-between">
                  <span className="eyebrow">Paper Removal Strength</span>
                  <span className="font-mono text-xs text-brand font-semibold">{threshold}</span>
                </span>
                <input
                  id="sig-clean-threshold"
                  type="range"
                  min={100}
                  max={250}
                  value={threshold}
                  onChange={(e) => setThreshold(Number(e.target.value))}
                  className="w-full cursor-pointer accent-brand"
                />
                <span className="text-xs text-muted-foreground block mt-0.5">
                  Adjust gradually to remove paper texture while keeping faint ink visible.
                </span>
              </label>

              <label className="block text-sm">
                <span className="mb-1 flex items-center justify-between">
                  <span className="eyebrow">Anti-aliasing Softness</span>
                  <span className="font-mono text-xs text-brand font-semibold">{softness}px</span>
                </span>
                <input
                  id="sig-clean-softness"
                  type="range"
                  min={10}
                  max={80}
                  value={softness}
                  onChange={(e) => setSoftness(Number(e.target.value))}
                  className="w-full cursor-pointer accent-brand"
                />
              </label>

              {/* Manual Eraser Brush */}
              <div className="border-t border-hairline pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-semibold eyebrow uppercase tracking-wider text-muted-foreground">Manual Eraser</h4>
                    <p className="text-xs text-muted-foreground">Erase background noise or lines manually.</p>
                  </div>
                  <Button
                    id="sig-eraser-toggle"
                    type="button"
                    variant={eraserEnabled ? "cta" : "outline"}
                    size="sm"
                    className="h-8"
                    onClick={() => setEraserEnabled(!eraserEnabled)}
                  >
                    {eraserEnabled ? "Active" : "Enable"}
                  </Button>
                </div>

                {eraserEnabled && (
                  <div className="space-y-3 p-3 bg-accent/5 rounded-md border border-hairline animate-fadeIn">
                    <label className="block text-xs">
                      <span className="mb-1 flex items-center justify-between font-semibold uppercase text-xs text-muted-foreground">
                        <span>Brush Size</span>
                        <span>{brushSize}px</span>
                      </span>
                      <input
                        id="sig-eraser-brush-size"
                        type="range"
                        min={5}
                        max={60}
                        value={brushSize}
                        onChange={(e) => setBrushSize(Number(e.target.value))}
                        className="w-full accent-brand cursor-pointer"
                      />
                    </label>

                    <Button
                      id="sig-eraser-reset"
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full text-xs text-destructive hover:bg-destructive/10"
                      onClick={() => {
                        if (eraserCanvasRef.current) {
                          const ctx = eraserCanvasRef.current.getContext("2d");
                          if (ctx) {
                            ctx.clearRect(0, 0, eraserCanvasRef.current.width, eraserCanvasRef.current.height);
                            setEraserVersion(0);
                          }
                        }
                      }}
                    >
                      Reset Erasures
                    </Button>
                  </div>
                )}
              </div>

              <div className="border-t border-hairline pt-4 space-y-4">
                <SignatureInkControls controls={inkControls} />

                <label className="block text-sm">
                  <span className="mb-1 flex items-center justify-between">
                    <span className="eyebrow">Ink Smoothing</span>
                    <span className="font-mono text-xs text-brand font-semibold">
                      {smoothing === 0 ? "Off" : `${smoothing}px`}
                    </span>
                  </span>
                  <input
                    id="sig-ink-smoothing"
                    type="range"
                    min={0}
                    max={3}
                    step={0.5}
                    value={smoothing}
                    onChange={(e) => setSmoothing(Number(e.target.value))}
                    className="w-full cursor-pointer accent-brand"
                  />
                  <span className="text-xs text-muted-foreground block mt-0.5">
                    Smooth jagged edges for high-DPI scan look.
                  </span>
                </label>
              </div>
            </div>
          )}

          {/* Tab 2: Auto-Crop Bounding Box */}
          {activeTab === "crop" && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h4 className="text-sm font-semibold">Auto Crop Settings</h4>
                <p className="text-xs text-muted-foreground">Trim margins dynamically close to ink stroke boundaries.</p>
              </div>

              <label className="flex items-center gap-2 text-sm font-medium pt-1">
                <input
                  id="sig-crop-auto"
                  type="checkbox"
                  checked={autoCrop}
                  onChange={(e) => setAutoCrop(e.target.checked)}
                  className="rounded border-hairline text-brand focus:ring-brand h-4 w-4"
                />
                Enable Auto-Cropping
              </label>

              {autoCrop && (
                <label className="block text-sm pt-2 animate-fadeIn">
                  <span className="mb-1 flex items-center justify-between">
                    <span className="eyebrow">Crop Margin Padding</span>
                    <span className="font-mono text-xs text-brand font-semibold">{padding}px</span>
                  </span>
                  <input
                    id="sig-crop-padding"
                    type="range"
                    min={0}
                    max={40}
                    value={padding}
                    onChange={(e) => setPadding(Number(e.target.value))}
                    className="w-full cursor-pointer accent-brand"
                  />
                  <span className="text-xs text-muted-foreground block mt-0.5">
                    Border space left around the outermost strokes.
                  </span>
                </label>
              )}
            </div>
          )}

          {/* Tab 3: Resizing & Preset Limits */}
          {activeTab === "resize" && (
            <div className="space-y-5">
              <div className="space-y-1">
                <h4 className="text-sm font-semibold">Presets &amp; Compression</h4>
                <p className="text-xs text-muted-foreground">{lockLimits ? "Set to the limits for your form." : "Select a government form template or configure target boundaries."}</p>
              </div>

              {/* Portal Presets dropdown */}
              {!lockLimits && (
                <div>
                  <span className="text-xs font-medium text-muted-foreground block mb-1.5">Apply Exam / Form Preset</span>
                  <select
                    value={presetKey}
                    onChange={(e) => applyPreset(e.target.value)}
                    className="w-full h-9 rounded-md border border-hairline-strong bg-background px-3 text-xs focus:border-brand"
                  >
                    <option value="">-- Choose Preset Specs --</option>
                    {SIGNATURE_EXAMS.map((k) => (
                      <option key={k} value={k}>
                        {PORTAL_PRESETS[k].name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="border-t border-hairline pt-4 space-y-3">
                <span className="text-xs font-semibold eyebrow block">Resize Settings</span>
                
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setResizeMode("kb")}
                    className={`flex-1 rounded-md border py-1.5 text-xs font-medium transition-colors ${
                      resizeMode === "kb"
                        ? "bg-brand/10 border-brand text-brand"
                        : "bg-background border-hairline hover:bg-accent/40"
                    }`}
                  >
                    Compress to KB
                  </button>
                  <button
                    type="button"
                    onClick={() => setResizeMode("pixels")}
                    className={`flex-1 rounded-md border py-1.5 text-xs font-medium transition-colors ${
                      resizeMode === "pixels"
                        ? "bg-brand/10 border-brand text-brand"
                        : "bg-background border-hairline hover:bg-accent/40"
                    }`}
                  >
                    Exact Dimensions
                  </button>
                </div>

                {resizeMode === "pixels" && (
                  <div className="space-y-3 pt-2">
                    <div className="grid grid-cols-2 gap-3">
                      <label className="text-xs">
                        <span className="eyebrow mb-1 block">Width (px)</span>
                        <input
                          id="sig-resize-width"
                          type="text"
                          {...widthField}
                          className="w-full h-9 rounded-md border border-hairline bg-background px-3 font-mono text-xs focus:border-brand"
                        />
                      </label>
                      <label className="text-xs">
                        <span className="eyebrow mb-1 block">Height (px)</span>
                        <input
                          id="sig-resize-height"
                          type="text"
                          {...heightField}
                          className="w-full h-9 rounded-md border border-hairline bg-background px-3 font-mono text-xs focus:border-brand"
                        />
                      </label>
                    </div>

                    <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground pt-1">
                      <input
                        id="sig-resize-lock"
                        type="checkbox"
                        checked={lock}
                        onChange={(e) => setLock(e.target.checked)}
                        className="rounded border-hairline text-brand focus:ring-brand h-3.5 w-3.5"
                      />
                      Lock Aspect Ratio
                    </label>
                  </div>
                )}

                <label className="block text-sm pt-2">
                  <span className="mb-1 flex items-center justify-between">
                    <span className="eyebrow">Target File Size</span>
                    <span className="font-mono text-xs text-brand font-semibold">{noLimit ? "No limit" : `Under ${targetKb} KB`}</span>
                  </span>
                  <input
                    id="sig-resize-target-kb"
                    type="range"
                    min={minTargetKb}
                    max={maxTargetKb}
                    value={noLimit ? maxTargetKb : targetKb}
                    onChange={(e) => {
                      setNoLimit(false);
                      setTargetKb(Math.max(minTargetKb, Number(e.target.value)));
                    }}
                    className="w-full cursor-pointer accent-brand"
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Holds the picture the way up the visitor turned it, always from the original. */
function TurnableBody({
  source,
  onSourceChange,
  ...body
}: { source: ToolSource; onSourceChange?: (source: ToolSource | null) => void } & Omit<
  React.ComponentProps<typeof Body>,
  "source" | "onTurn"
>) {
  const [turns, setTurns] = React.useState<QuarterTurns>(0);
  React.useEffect(() => {
    onSourceChange?.(source);
    return () => onSourceChange?.(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  const work = React.useMemo<WorkSource>(() => {
    if (!turns) return { ...source, turns };
    const image = turnImage(source.image, source.size, turns);
    const size = { width: image.width, height: image.height };
    const k = Math.min(1, 480 / Math.max(size.width, size.height));
    const small = imageToCanvas(image, Math.round(size.width * k), Math.round(size.height * k), "#ffffff");
    return { ...source, turns, image, size, url: small.toDataURL("image/jpeg", 0.85) };
  }, [source, turns]);

  return <Body {...body} source={work} onTurn={() => setTurns(nextTurn)} />;
}

export function SignatureWorkflowTool({
  defaultTab = "clean",
  defaultKb = 20,
  autoCropDefault = true,
  keepFullSize = false,
  toolName = "signature-workflow",
  minKb,
  defaultPresetKey,
  defaultFormat,
  densityDpi,
  defaultInkColor,
  downloadName,
  lockLimits = false,
  onSourceChange,
  targetFromUrl = false,
}: SignatureWorkflowProps) {
  React.useEffect(() => {
    track({ name: "tool_view", tool: toolName });
  }, [toolName]);
  // Kept when a new photo is chosen: it is the same form.
  const [chosenExam, setChosenExam] = React.useState<string>();
  // Body mounts only after a file is loaded, by which point this has resolved.
  const urlKb = useUrlKbTarget(targetFromUrl, minKb ? minCapKbForFloor(minKb) : 5, SIGNATURE_MAX_KB);

  return (
    <ImageToolShell
      acceptedWorkflowKinds={WORKFLOW_SIGNATURE_KINDS}
      uploaderTitle="Drop your signature, or click to browse"
      uploaderHint="Sign in dark ink on plain white paper, then photograph or scan it straight on"
    >
      {(source) => (
        <TurnableBody
          key={source.pickedAt}
          source={source}
          defaultTab={defaultTab}
          defaultKb={urlKb ?? defaultKb}
          autoCropDefault={autoCropDefault}
          keepFullSize={keepFullSize}
          toolName={toolName}
          minKb={minKb}
          defaultPresetKey={defaultPresetKey}
          defaultFormat={defaultFormat}
          densityDpi={densityDpi}
          defaultInkColor={defaultInkColor}
          downloadName={downloadName}
          lockLimits={lockLimits}
          chosenExam={chosenExam}
          onExamChange={setChosenExam}
          onSourceChange={onSourceChange}
        />
      )}
    </ImageToolShell>
  );
}
