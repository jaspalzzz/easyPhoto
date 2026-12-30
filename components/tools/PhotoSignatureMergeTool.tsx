"use client";

import * as React from "react";
import { Crop, Download, Share2, ImagePlus, Loader2, Minimize2, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ensureDecodable } from "@/lib/heic";
import { loadImageFromFile } from "@/lib/pipeline";
import { NoSignatureError } from "@/lib/signatureErrors";
import type { CleanSignature } from "@/lib/signatureUpload";
import { CONNECTION_LOST, isConnectionError } from "@/lib/loadError";
import { MERGED_PHOTO_FILE } from "@/lib/workflowHandoff";
import { fitWithin, startingCrop } from "@/lib/photoEdit";
import type { CropRect } from "@/lib/faceCoverage";
import { nextPaint } from "@/lib/nextPaint";
import { formatKb } from "@/lib/utils";
import { useNumericField } from "@/components/tool/useNumericField";
import { downloadBlob, shareFile } from "@/lib/download";
import { LazyCropPanel, preloadCropPanel } from "@/components/tools/LazyCropPanel";
import { WorkflowNextSteps } from "@/components/site/WorkflowNextSteps";
import { track, deviceClass } from "@/lib/analytics";

type Layout = "stack" | "side";
/** "auto" keeps the natural layout size; "mm" prints at a DPI; "px" is exact pixels. */
type SizeMode = "auto" | "mm" | "px";
type SlotName = "photo" | "signature";

interface Slot {
  image: HTMLImageElement;
  width: number;
  height: number;
  url: string;
  /** The part of the image to use; all of it without this. */
  crop?: CropRect;
}

const PAD = 40; // white margin around the whole composite (px)
const GAP = 32; // space between photo and signature (px)
const PHOTO_W = 480; // target photo width in the composite (px)
const SIG_MAX_W = 480; // signature scaled to fit this width
const SIG_MAX_H = 200; // …but never taller than this
const SIG_MAX_SCALE = 2; // a small signature is enlarged up to this much
const BOX_PAD = 14; // space between the signature and its box (px)
/** Passport size, 35 × 45 mm: the shape the photo's crop box keeps. */
const PHOTO_ASPECT = 35 / 45;
/** The limits forms most often state (competitors lead with them). */
const KB_LIMITS = [20, 50, 100] as const;
const SIG_MAX_EDGE = 1600; // a phone photo of a signature is cleaned at this size at most
/** Longest side of the picture in the crop box; a full phone photo can exhaust a cheap phone. */
const CROP_PREVIEW_PX = 1000;
/** Enlarging by less than this doesn't show. */
const VISIBLE_ENLARGEMENT = 1.05;
const MM_PER_INCH = 25.4;

/** Load a File into an HTMLImageElement via the app's HEIC-safe decode path. */
async function loadSlot(file: File): Promise<Slot> {
  const decodable = await ensureDecodable(file);
  const loaded = await loadImageFromFile(decodable);
  return {
    image: loaded.image,
    width: loaded.size.width,
    height: loaded.size.height,
    url: loaded.url,
  };
}

/** The part of the slot's image in use, in the image's own pixels. */
const areaOf = (slot: Slot): CropRect => slot.crop ?? { x: 0, y: 0, width: slot.width, height: slot.height };

/** The whole image, on white, small enough to handle in the crop box. */
function cropPreview(slot: Slot): string {
  const c = document.createElement("canvas");
  Object.assign(c, fitWithin(slot, CROP_PREVIEW_PX));
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(slot.image, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
}

/** What the person should check in the result, in plain words; null when nothing. */
function qualityNotice(
  signature: CleanSignature,
  enlarged: { photo: boolean; signature: boolean },
  reducedToKb: number | null,
): string | null {
  const notes: string[] = [];
  // Two upload boxes side by side: a photo in the wrong one is easily done.
  if (signature.looksLikePhoto) {
    notes.push("This looks like a photo, not a signature. Sign on plain white paper, take a photo of it and choose that.");
  } else if (signature.faint) notes.push("Your signature looks faint. For a clearer one, sign with a dark pen.");
  if (enlarged.photo && enlarged.signature) notes.push("The photo and signature were enlarged, so they may look soft.");
  else if (enlarged.photo) notes.push("The photo was enlarged, so it may look soft.");
  else if (enlarged.signature) notes.push("The signature was enlarged, so it may look soft.");
  if (reducedToKb) notes.push(`Quality was reduced to fit ${reducedToKb} KB. Check that your face is still sharp.`);
  return notes.join(" ") || null;
}

/** A signature ready to be placed, and how much smaller than its photo it was read. */
type ReadSignature = CleanSignature & { scale: number };

/**
 * The signature's ink, trimmed, read the way every signature tool here reads it.
 * This tool had its own cut, which left half of a pale signature out, and an
 * empty space for blank paper, without a word (30 Dec 2026).
 */
async function cutSignature(slot: Slot): Promise<ReadSignature> {
  const { signatureInk } = await import("@/lib/signatureUpload");
  await nextPaint();
  const area = areaOf(slot);
  const scale = Math.min(1, SIG_MAX_EDGE / Math.max(area.width, area.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(area.width * scale));
  c.height = Math.max(1, Math.round(area.height * scale));
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(slot.image, area.x, area.y, area.width, area.height, 0, 0, c.width, c.height);
  return { ...(await signatureInk(c, c)), scale };
}

/** What to say when no merged file could be made. */
function mergeErrorMessage(error: unknown): string {
  if (error instanceof NoSignatureError) return error.message;
  return isConnectionError(error) ? CONNECTION_LOST : "Something went wrong while merging. Try again, or use smaller images.";
}

/** Draw `source` centred on a white `width × height` canvas, scaled to fit without stretching. */
function fitOnWhite(source: HTMLCanvasElement, width: number, height: number): HTMLCanvasElement {
  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  const s = Math.min(width / source.width, height / source.height);
  const w = Math.round(source.width * s);
  const h = Math.round(source.height * s);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, Math.round((width - w) / 2), Math.round((height - h) / 2), w, h);
  return out;
}

function NumberInput({
  label,
  value,
  onChange,
  min,
  max,
  suffix,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  suffix: string;
}) {
  const field = useNumericField(value, onChange, { min, max, kb: suffix === "KB" });
  return (
    <label className="text-sm">
      <span className="mb-1 block text-xs text-muted-foreground">{label}</span>
      <span className="flex items-center gap-1.5">
        <input
          type="text"
          aria-label={`${label} (${suffix})`}
          {...field}
          className="h-10 w-20 rounded-md border border-hairline-strong bg-background px-2 font-mono text-[14px]"
        />
        <span className="text-xs text-muted-foreground">{suffix}</span>
      </span>
    </label>
  );
}

function SlotUploader({
  label,
  slot,
  busy,
  onPick,
}: {
  label: string;
  slot: Slot | null;
  busy: boolean;
  onPick: (file: File) => void;
}) {
  const [dragging, setDragging] = React.useState(false);

  // A <label> around the input: tapping it opens the file picker, and the
  // input stays focusable for keyboard users (Tab, then Enter or Space).
  return (
    <label
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const f = e.dataTransfer.files[0];
        if (f && f.type.startsWith("image/")) onPick(f);
      }}
      className={`flex min-h-[140px] cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-4 text-center transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand has-[:focus-visible]:ring-offset-2 ${
        dragging
          ? "border-brand bg-brand-soft/20"
          : "border-hairline-strong bg-accent/20 hover:border-brand/50 hover:bg-accent/40"
      }`}
    >
      <input
        type="file"
        accept="image/*"
        aria-label={label}
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onPick(f);
        }}
      />
      {busy ? (
        <Loader2 className="h-6 w-6 animate-spin text-brand" strokeWidth={1.75} />
      ) : slot ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={slot.url}
          alt={label}
          className="max-h-[110px] w-auto rounded-md border border-hairline object-contain"
        />
      ) : (
        <>
          <ImagePlus className="h-6 w-6 text-brand" strokeWidth={1.5} />
          <p className="text-sm font-medium text-foreground">{label}</p>
          <p className="text-xs text-muted-foreground">Tap or drop an image</p>
        </>
      )}
    </label>
  );
}

/** An error can start under the ad. Runs once, as it appears. */
const revealNote = (note: HTMLElement | null) => note?.scrollIntoView({ block: "nearest" });

export function PhotoSignatureMergeTool() {
  const [photo, setPhoto] = React.useState<Slot | null>(null);
  const [signature, setSignature] = React.useState<Slot | null>(null);
  const [layout, setLayout] = React.useState<Layout>("stack");
  const [photoBusy, setPhotoBusy] = React.useState(false);
  const [sigBusy, setSigBusy] = React.useState(false);
  const [resultBlob, setResultBlob] = React.useState<Blob | null>(null);
  const [resultUrl, setResultUrl] = React.useState<string | null>(null);
  const [sizeMode, setSizeMode] = React.useState<SizeMode>("auto");
  const [widthMm, setWidthMm] = React.useState(35);
  const [heightMm, setHeightMm] = React.useState(45);
  const [dpi, setDpi] = React.useState(200);
  const [widthPx, setWidthPx] = React.useState(350);
  const [heightPx, setHeightPx] = React.useState(450);
  const [limitKb, setLimitKb] = React.useState(false);
  const [otherKb, setOtherKb] = React.useState(false);
  const [boxed, setBoxed] = React.useState(false);
  const [cropping, setCropping] = React.useState<SlotName | null>(null);
  const [cropFailed, setCropFailed] = React.useState(false);
  const [maxKb, setMaxKb] = React.useState(50);
  const [merging, setMerging] = React.useState(false);
  const [resultInfo, setResultInfo] = React.useState<{ width: number; height: number; bytes: number } | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  // True after a setting changes, until the next merge starts.
  const [settingsChanged, setSettingsChanged] = React.useState(false);

  // Each merge gets a number; only the latest one may show its result or a
  // notice, so a merge started with old settings or a replaced image can't
  // win (a 20 KB limit set during the automatic merge was ignored and the
  // 70 KB result shown, MakeAdsenseTool, 9 Dec 2026).
  const mergeRunRef = React.useRef(0);
  /** Drops the current result and any merge still running. */
  const invalidate = () => {
    mergeRunRef.current += 1;
    setMerging(false);
    setNotice(null);
    setResultBlob(null);
  };
  // Raised by every choice made with one tap, which merges again on its own.
  const [choices, setChoices] = React.useState(0);
  /** A one-tap choice: nothing left to type, so merge again straight away. */
  const chose = (apply: () => void) => {
    apply();
    invalidate();
    setChoices((n) => n + 1);
  };
  // A typed setting drops the last result and waits for the button.
  const changed = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    invalidate();
    setSettingsChanged(true);
  };

  // The images and choices already merged automatically.
  const autoMergedRef = React.useRef<string | null>(null);
  const photoUrlRef = React.useRef<string | null>(null);
  const sigUrlRef = React.useRef<string | null>(null);
  const resultUrlRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    track({ name: "tool_view", tool: "photo-signature-merge" });
  }, []);

  // Every visitor now merges as soon as both images are in, so fetch the
  // merge code while the page is idle instead of after the second pick.
  React.useEffect(() => {
    const preload = () => {
      // A failed preload is retried, and reported, by the merge itself.
      const ignore = () => {};
      import("@/lib/compress").catch(ignore);
      import("@/lib/jpegDensity").catch(ignore);
      import("@/lib/signatureUpload").catch(ignore);
      import("@/lib/signatureRead").catch(ignore);
    };
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(preload, { timeout: 3000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(preload, 1500);
    return () => clearTimeout(id);
  }, []);

  // Revoke object URLs on unmount.
  React.useEffect(() => {
    return () => {
      [photoUrlRef, sigUrlRef, resultUrlRef].forEach((r) => {
        if (r.current) URL.revokeObjectURL(r.current);
      });
    };
  }, []);

  const pickPhoto = async (file: File) => {
    setPhotoBusy(true);
    setLoadError(null);
    try {
      const slot = await loadSlot(file);
      if (photoUrlRef.current) URL.revokeObjectURL(photoUrlRef.current);
      photoUrlRef.current = slot.url;
      setPhoto(slot);
      invalidate();
    } catch (e) {
      console.error("[photo-signature-merge] could not open the image", e);
      setLoadError("This image couldn't be opened. Save it as JPG or PNG and pick it again.");
    } finally {
      setPhotoBusy(false);
    }
  };

  const pickSignature = async (file: File) => {
    setSigBusy(true);
    setLoadError(null);
    try {
      const slot = await loadSlot(file);
      if (sigUrlRef.current) URL.revokeObjectURL(sigUrlRef.current);
      sigUrlRef.current = slot.url;
      setSignature(slot);
      invalidate();
    } catch (e) {
      console.error("[photo-signature-merge] could not open the image", e);
      setLoadError("This image couldn't be opened. Save it as JPG or PNG and pick it again.");
    } finally {
      setSigBusy(false);
    }
  };

  // The signature is read once for each photo or crop of it, not again for a layout or a limit.
  const readRef = React.useRef<{ slot: Slot; ink: Promise<ReadSignature> } | null>(null);
  const readSignatureOnce = React.useCallback((slot: Slot) => {
    if (readRef.current?.slot !== slot) {
      const ink = cutSignature(slot);
      readRef.current = { slot, ink };
      // After a failure the next try starts anew.
      ink.catch(() => {
        if (readRef.current?.ink === ink) readRef.current = null;
      });
    }
    return readRef.current!.ink;
  }, []);

  const merge = React.useCallback(async () => {
    if (!photo || !signature) return;
    const run = ++mergeRunRef.current;
    setMerging(true);
    setSettingsChanged(false);
    setNotice(null);
    try {
      // Photo scaled to a fixed width, preserving aspect.
      const from = areaOf(photo);
      const pW = PHOTO_W;
      const pH = Math.round((from.height / from.width) * pW);

      // Signature trimmed, then scaled to fit within the max box.
      const sig = await readSignatureOnce(signature);
      const sScale = Math.min(SIG_MAX_W / sig.canvas.width, SIG_MAX_H / sig.canvas.height, SIG_MAX_SCALE);
      const sW = Math.round(sig.canvas.width * sScale);
      const sH = Math.round(sig.canvas.height * sScale);
      // The space the signature takes: its own size, or its box's. Stacked,
      // the box is as wide as the photo above it.
      const boxH = boxed ? sH + BOX_PAD * 2 : sH;
      const boxW = boxed ? (layout === "stack" ? Math.max(pW, sW + BOX_PAD * 2) : sW + BOX_PAD * 2) : sW;

      let canvasW: number;
      let canvasH: number;
      const canvas = document.createElement("canvas");

      if (layout === "stack") {
        canvasW = PAD * 2 + Math.max(pW, boxW);
        canvasH = PAD * 2 + pH + GAP + boxH;
      } else {
        canvasW = PAD * 2 + pW + GAP + boxW;
        canvasH = PAD * 2 + Math.max(pH, boxH);
      }
      canvas.width = canvasW;
      canvas.height = canvasH;
      const ctx = canvas.getContext("2d")!;
      ctx.imageSmoothingQuality = "high";
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvasW, canvasH);

      const at =
        layout === "stack"
          ? {
              px: Math.round((canvasW - pW) / 2),
              py: PAD,
              bx: Math.round((canvasW - boxW) / 2),
              by: PAD + pH + GAP,
            }
          : {
              px: PAD,
              py: Math.round((canvasH - pH) / 2),
              bx: PAD + pW + GAP,
              by: Math.round((canvasH - boxH) / 2),
            };
      ctx.drawImage(photo.image, from.x, from.y, from.width, from.height, at.px, at.py, pW, pH);
      ctx.drawImage(
        sig.canvas,
        at.bx + Math.round((boxW - sW) / 2),
        at.by + Math.round((boxH - sH) / 2),
        sW,
        sH,
      );
      if (boxed) {
        ctx.strokeStyle = "#000000";
        ctx.lineWidth = 2;
        ctx.strokeRect(at.bx + 1, at.by + 1, boxW - 2, boxH - 2);
      }

      const target =
        sizeMode === "mm"
          ? fitOnWhite(
              canvas,
              Math.round((widthMm / MM_PER_INCH) * dpi),
              Math.round((heightMm / MM_PER_INCH) * dpi)
            )
          : sizeMode === "px"
            ? fitOnWhite(canvas, widthPx, heightPx)
            : canvas;
      const densityDpi = sizeMode === "mm" ? dpi : undefined;

      // Preloaded on idle (above); this waits only if that hasn't finished.
      const [{ compressToCap }, { setBlobDensityDpi }] = await Promise.all([
        import("@/lib/compress"),
        import("@/lib/jpegDensity"),
      ]);
      let blob: Blob;
      let shrunk = 1;
      let reduced = false;
      let overLimit: string | null = null;
      if (limitKb) {
        // A chosen size is kept exactly; only the natural layout may shrink to fit.
        const res = await compressToCap(target, maxKb, { densityDpi, minScale: sizeMode === "auto" ? 0.3 : 1 });
        blob = res.blob;
        shrunk = res.scale;
        reduced = res.qualityReduced;
        if (!res.underCap) {
          overLimit =
            `This couldn't be brought under ${maxKb} KB at this size (it's ${formatKb(res.bytes)}). ` +
            "Choose a smaller size or a higher KB limit.";
        }
      } else {
        blob = await new Promise<Blob>((resolve, reject) =>
          target.toBlob((b) => (b ? resolve(b) : reject(new Error("canvas.toBlob returned null"))), "image/jpeg", 0.92)
        );
        if (densityDpi) blob = await setBlobDensityDpi(blob, densityDpi);
      }

      const bitmap = await createImageBitmap(blob);
      if (run !== mergeRunRef.current) {
        bitmap.close();
        return;
      }
      // How much bigger each image ended up than the pixels it came with.
      const fitted = target === canvas ? 1 : Math.min(target.width / canvasW, target.height / canvasH);
      const grew = (k: number) => k * fitted * shrunk > VISIBLE_ENLARGEMENT;
      setNotice(
        overLimit ??
          qualityNotice(
            sig,
            { photo: grew(pW / from.width), signature: grew(sScale * sig.scale) },
            reduced ? maxKb : null,
          ),
      );
      setResultInfo({ width: bitmap.width, height: bitmap.height, bytes: blob.size });
      bitmap.close();
      setResultBlob(blob);
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
      const url = URL.createObjectURL(blob);
      resultUrlRef.current = url;
      setResultUrl(url);
      track({ name: "tool_success", tool: "photo-signature-merge", device: deviceClass() });
    } catch (e) {
      console.error("[photo-signature-merge] merge failed", e);
      if (run === mergeRunRef.current) {
        setNotice(mergeErrorMessage(e));
      }
    } finally {
      if (run === mergeRunRef.current) setMerging(false);
    }
  }, [photo, signature, layout, sizeMode, widthMm, heightMm, dpi, widthPx, heightPx, limitKb, maxKb, boxed, readSignatureOnce]);

  // Both Merge buttons go away when pressed, which threw the keyboard to the top of the
  // page; and the lower one is a screen below the result it makes.
  const actionButton = React.useRef<HTMLButtonElement>(null);
  const pressedRef = React.useRef(false);
  const mergeByPress = () => {
    if (merging) return;
    pressedRef.current = true;
    actionButton.current?.focus({ preventScroll: true });
    resultArea.current?.scrollIntoView({ block: "nearest" });
    void merge();
  };
  React.useEffect(() => {
    if (!resultBlob || !pressedRef.current) return;
    pressedRef.current = false;
    // Unless the visitor has moved on meanwhile.
    if (document.activeElement === document.body) actionButton.current?.focus({ preventScroll: true });
  }, [resultBlob]);

  // Merge as soon as both images are in, with the current settings. On a
  // 390 × 844 phone the "Merge into one image" button sat at 901 px, below the
  // first screen, so after picking the signature nothing seemed to happen
  // (9 Dec 2026). Again after each one-tap choice; a typed size or limit still
  // waits for the button, so it doesn't merge on every key.
  React.useEffect(() => {
    if (!photo || !signature) return;
    const wanted = `${photo.url}|${signature.url}|${choices}`;
    if (autoMergedRef.current === wanted) return;
    autoMergedRef.current = wanted;
    void merge();
  }, [photo, signature, choices, merge]);

  const bothIn = !!photo && !!signature;
  React.useEffect(() => {
    if (bothIn) preloadCropPanel();
  }, [bothIn]);

  const cropTarget = cropping === "photo" ? photo : cropping === "signature" ? signature : null;
  const cropButtons = {
    photo: React.useRef<HTMLButtonElement>(null),
    signature: React.useRef<HTMLButtonElement>(null),
  };
  const cropSrc = React.useMemo(() => (cropTarget ? cropPreview(cropTarget) : ""), [cropTarget]);
  const cropArea = React.useRef<HTMLDivElement>(null);
  const resultArea = React.useRef<HTMLDivElement>(null);
  // What to show once the box has closed: the new result, or the button it opened from.
  const closedBy = React.useRef<{ name: SlotName; applied: boolean } | null>(null);
  const openCrop = (name: SlotName) => {
    setCropFailed(false);
    setCropping(name);
  };
  const closeCrop = (applied: boolean) => {
    if (cropping) closedBy.current = { name: cropping, applied };
    setCropping(null);
  };
  // The box takes the result's place, above the button that was tapped, so on
  // most screens it opened half out of view, and so did the new result.
  React.useEffect(() => {
    if (cropping) {
      cropArea.current?.scrollIntoView({ block: "start" });
      return;
    }
    const closed = closedBy.current;
    closedBy.current = null;
    if (!closed) return;
    const button = cropButtons[closed.name].current;
    button?.focus({ preventScroll: true });
    if (closed.applied) resultArea.current?.scrollIntoView({ block: "start" });
    else button?.scrollIntoView({ block: "center" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the button refs never change
  }, [cropping]);
  const setCrop = (name: SlotName, crop: CropRect | undefined) =>
    chose(() => (name === "photo" ? setPhoto : setSignature)((slot) => slot && { ...slot, crop }));

  const handleDownload = () => {
    if (!resultBlob) return;
    downloadBlob(resultBlob, MERGED_PHOTO_FILE);
    track({ name: "download", tool: "photo-signature-merge", format: "jpg" });
  };

  const handleShare = async () => {
    if (!resultBlob) return;
    await shareFile(resultBlob, MERGED_PHOTO_FILE, "Photo and signature");
  };

  return (
    <div className="space-y-5">
      {/* Side by side on phones too, so the boxes don't move when an image
          arrives and the result below starts high on the first screen. */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <SlotUploader label="Your photo" slot={photo} busy={photoBusy} onPick={pickPhoto} />
        <SlotUploader label="Your signature" slot={signature} busy={sigBusy} onPick={pickSignature} />
      </div>
      {loadError && (
        <p role="alert" className="text-sm text-amber-700 dark:text-amber-300">
          {loadError}
        </p>
      )}

      {/* The result comes straight after the two images, with Download above
          the preview, so it is on the first screen when the merge finishes
          (on a phone Download sat at 1373 px, two scrolls down). Its space is
          held from the moment both images are in: the status line, the
          action row and a fixed-height preview box, so nothing below moves
          when the result arrives. */}
      {cropping && cropTarget && (
        <div ref={cropArea} className="scroll-mt-20">
          <LazyCropPanel
            key={`${cropping} ${cropTarget.url}`}
            src={cropSrc}
            photoSize={cropTarget}
            aspect={cropping === "photo" ? PHOTO_ASPECT : undefined}
            hint={cropping === "signature" ? "Keep your whole signature inside." : undefined}
            crop={cropTarget.crop ?? (cropping === "photo" ? startingCrop(cropTarget, PHOTO_ASPECT) : null)}
            onCancel={() => closeCrop(false)}
            onApply={(rect) => {
              setCrop(cropping, rect);
              closeCrop(true);
            }}
            onFailed={() => {
              closeCrop(false);
              setCropFailed(true);
            }}
          />
        </div>
      )}

      {photo && signature && !cropping && (
        <div ref={resultArea} className="scroll-mb-28 scroll-mt-20 space-y-3">
          <p role="status" aria-live="polite" className="min-h-4 text-xs text-muted-foreground">
            {resultBlob && resultInfo ? (
              <>
                <span className="eyebrow">Merged result</span>
                <span className="ml-2">
                  {resultInfo.width} × {resultInfo.height} px · {formatKb(resultInfo.bytes)}
                </span>
              </>
            ) : merging ? (
              "Merging…"
            ) : settingsChanged ? (
              "Settings changed: merge again to update the image."
            ) : notice ? (
              "The images weren't merged."
            ) : (
              // The automatic merge starts in the same commit as this render.
              "Merging…"
            )}
          </p>
          {/* Why there is no file: in the box below, a small phone's screen ended above it. */}
          {notice && !resultBlob && (
            <p ref={revealNote} role="alert" className="scroll-mb-40 scroll-mt-20 text-sm text-amber-700 dark:text-amber-300">
              {notice}
            </p>
          )}
          <div className="flex min-h-10 flex-wrap items-center gap-3">
            {resultBlob ? (
              <>
                <Button ref={actionButton} variant="cta" onClick={handleDownload}>
                  <Download className="h-4 w-4" strokeWidth={1.75} /> Download JPG
                </Button>
                {"share" in navigator && (
                  <Button variant="outline" onClick={handleShare}>
                    <Share2 className="h-4 w-4" strokeWidth={1.75} /> Share
                  </Button>
                )}
              </>
            ) : (
              <Button ref={actionButton} variant="cta" onClick={mergeByPress} aria-disabled={merging}>
                {merging && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />}
                Merge into one image
              </Button>
            )}
          </div>
          <div className="flex h-60 w-full max-w-sm flex-col items-center justify-center gap-2 overflow-hidden rounded-lg border border-hairline bg-white p-2 shadow-sm">
            {resultBlob && resultUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={resultUrl} alt="Merged photo and signature" className="min-h-0 max-w-full flex-1 object-contain" />
            ) : merging ? (
              <Loader2 className="h-6 w-6 animate-spin text-brand" strokeWidth={1.75} />
            ) : resultUrl ? (
              // The last result, faded: it no longer matches the settings.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={resultUrl} alt="" className="min-h-0 max-w-full flex-1 object-contain opacity-30" />
            ) : null}
            {notice && resultBlob && (
              <p role="alert" className="shrink-0 text-center text-sm text-amber-700">
                {notice}
              </p>
            )}
          </div>
        </div>
      )}

      {photo && signature && !cropping && (
        <>
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              {(["photo", "signature"] as const).map((name) => (
                <Button key={name} ref={cropButtons[name]} variant="outline" onClick={() => openCrop(name)}>
                  <Crop className="h-4 w-4" strokeWidth={1.75} /> Crop {name}
                </Button>
              ))}
              {photo.crop && (
                <Button variant="ghost" onClick={() => setCrop("photo", undefined)}>
                  Use whole photo
                </Button>
              )}
              {signature.crop && (
                <Button variant="ghost" onClick={() => setCrop("signature", undefined)}>
                  Use whole signature
                </Button>
              )}
            </div>
            {cropFailed && (
              <p role="alert" className="text-sm text-amber-700 dark:text-amber-300">
                The crop box couldn&apos;t open. Check your connection and try again.
              </p>
            )}
            {!photo.crop && (
              <p className="text-sm text-muted-foreground">
                If your photo shows more than head and shoulders, crop it to passport shape.
              </p>
            )}
          </div>

          <fieldset>
            <legend className="eyebrow mb-2 block text-xs">File size limit</legend>
            <div className="flex flex-wrap gap-2">
              {[null, ...KB_LIMITS, "other" as const].map((kb) => {
                const on = kb === null ? !limitKb : limitKb && (kb === "other" ? otherKb : !otherKb && maxKb === kb);
                return (
                  <button
                    key={kb ?? "none"}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      chose(() => {
                        setLimitKb(kb !== null);
                        setOtherKb(kb === "other");
                        if (typeof kb === "number") setMaxKb(kb);
                      })
                    }
                    className={`h-10 rounded-md border px-3 text-sm font-medium transition-colors ${
                      on
                        ? "border-brand bg-brand text-white"
                        : "border-hairline-strong bg-background text-foreground hover:bg-accent/40"
                    }`}
                  >
                    {kb === null ? "No limit" : kb === "other" ? "Other" : `${kb} KB`}
                  </button>
                );
              })}
            </div>
            {limitKb && otherKb && (
              <div className="mt-3">
                <NumberInput label="Limit" value={maxKb} onChange={changed(setMaxKb)} min={5} max={5000} suffix="KB" />
              </div>
            )}
          </fieldset>

          <fieldset>
            <legend className="eyebrow mb-2 block text-xs">Layout</legend>
            <div className="flex gap-2">
              {([
                ["stack", "Stacked (photo above)"],
                ["side", "Side by side"],
              ] as [Layout, string][]).map(([val, lbl]) => (
                <button
                  key={val}
                  onClick={() => chose(() => setLayout(val))}
                  aria-pressed={layout === val}
                  className={`rounded-md border px-4 py-2 text-sm font-medium transition-colors ${
                    layout === val
                      ? "border-brand bg-brand text-white"
                      : "border-hairline-strong bg-background text-foreground hover:bg-accent/40"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="eyebrow mb-2 block text-xs">Output size</legend>
            <div className="flex flex-wrap gap-2">
              {([
                ["auto", "Keep as is"],
                ["mm", "Size in mm"],
                ["px", "Size in pixels"],
              ] as [SizeMode, string][]).map(([val, lbl]) => (
                <button
                  key={val}
                  onClick={() => chose(() => setSizeMode(val))}
                  aria-pressed={sizeMode === val}
                  className={`rounded-md border px-4 py-2 text-sm font-medium transition-colors ${
                    sizeMode === val
                      ? "border-brand bg-brand text-white"
                      : "border-hairline-strong bg-background text-foreground hover:bg-accent/40"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            {sizeMode === "mm" && (
              <div className="mt-3 flex flex-wrap items-end gap-3">
                <NumberInput label="Width" value={widthMm} onChange={changed(setWidthMm)} min={10} max={300} suffix="mm" />
                <NumberInput label="Height" value={heightMm} onChange={changed(setHeightMm)} min={10} max={300} suffix="mm" />
                <label className="text-sm">
                  <span className="mb-1 block text-xs text-muted-foreground">DPI</span>
                  <select
                    value={dpi}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      chose(() => setDpi(next));
                    }}
                    className="h-10 rounded-md border border-hairline-strong bg-background px-2 text-[14px]"
                  >
                    <option value={200}>200</option>
                    <option value={300}>300</option>
                  </select>
                </label>
              </div>
            )}
            {sizeMode === "px" && (
              <div className="mt-3 flex flex-wrap items-end gap-3">
                <NumberInput label="Width" value={widthPx} onChange={changed(setWidthPx)} min={50} max={4000} suffix="px" />
                <NumberInput label="Height" value={heightPx} onChange={changed(setHeightPx)} min={50} max={4000} suffix="px" />
              </div>
            )}
            {sizeMode !== "auto" && (
              <p className="mt-2 text-xs text-muted-foreground">
                The merged image is fitted inside this size on white, never stretched.
              </p>
            )}
          </fieldset>

          <label className="flex min-h-10 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={boxed}
              onChange={(e) => {
                const next = e.target.checked;
                chose(() => setBoxed(next));
              }}
              className="h-4 w-4"
            />
            Box around the signature
          </label>

          {/* Next to the settings, for a visitor who changed one. */}
          {!resultBlob && settingsChanged && (
            <Button variant="outline" onClick={mergeByPress}>
              Merge with these settings
            </Button>
          )}
        </>
      )}

      {resultBlob && !cropping && (
        <WorkflowNextSteps
          getBlob={async () => {
            if (!resultBlob) throw new Error("No output");
            return resultBlob;
          }}
          filename={MERGED_PHOTO_FILE}
          assetKind="photo"
          steps={[
            {
              slug: "resize-kb",
              label: "Compress to KB",
              hint: "Hit exact file size limits for exam and visa portals",
              icon: <Minimize2 className="h-4 w-4" strokeWidth={1.75} />,
            },
            {
              slug: "photo-with-name-date",
              label: "Add Name & Date",
              hint: "Add exam strip with your name, roll number, and date",
              icon: <FileText className="h-4 w-4" strokeWidth={1.75} />,
            },
          ]}
        />
      )}

    </div>
  );
}
