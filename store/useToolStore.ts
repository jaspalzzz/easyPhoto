/**
 * Tool state — Zustand, IN-MEMORY ONLY.
 * -------------------------------------
 * Hard privacy rule: image data lives here in memory and nowhere else. NO
 * localStorage / IndexedDB persistence of photos. Nothing is uploaded.
 */

import { create } from "zustand";
import { renderSpec as toRenderSpec, type CountrySpec } from "@/lib/countrySpecs";
import type { CropRect, CropResult, PersonEdges } from "@/lib/headPositioning";
import { recommendedDigitalDpi } from "@/lib/headPositioning";
import {
  detectFace,
  disposeLandmarker,
  FaceDetectionError,
  NoFaceError,
  type DetectionResult,
} from "@/lib/faceDetection";
import {
  buildPreset,
  buildPresetFromCrop,
  loadImageFromFile,
  canvasToObjectURL,
} from "@/lib/pipeline";
import { cutOut, findCrownY, compositeFull } from "@/lib/segmentation";
import { ensureDecodable } from "@/lib/heic";
import { track, deviceClass, type EngineLabel } from "@/lib/analytics";
import { keepDocumentWhile } from "@/lib/unsavedWork";

export type ToolStatus =
  | "idle"
  | "loading"
  | "detecting"
  | "segmenting"
  | "rendering"
  | "ready"
  | "error";

/**
 * Why processing failed — drives the recovery UI. "no-face" offers crop-and-
 * retry; "timeout" offers a plain retry; "error" is a generic dead-end.
 */
export type ToolErrorKind = "no-face" | "timeout" | "error";

export interface Preset {
  result: CropResult;
  canvas: HTMLCanvasElement;
  dpi: number;
  previewUrl: string;
}

interface ToolState {
  spec: CountrySpec | null;
  status: ToolStatus;
  error: string | null;
  errorKind: ToolErrorKind | null;

  sourceUrl: string | null;
  sourceImage: HTMLImageElement | null;
  sourceFile: File | null;
  sourceSize: { width: number; height: number } | null;
  measurements: DetectionResult | null;

  /** Raw RGBA person cutout at source dims — re-composited when bg changes. */
  cutout: HTMLCanvasElement | null;
  /** Where the person reaches the photo's own sides; null when it isn't known. */
  personEdges: PersonEdges | null;
  /** What is wrong with the photo itself, whatever its crop. In the visitor's words. */
  photoFaults: string[];
  /** Person cutout over the spec background, at source dims (Phase 2). */
  composite: HTMLCanvasElement | null;
  compositeUrl: string | null;
  /** True once background removal succeeded; false means Phase-1 fallback. */
  segmented: boolean;
  segmentationFailed: boolean;

  print: Preset | null;
  digital: Preset | null;

  /** A photo chosen in the hero, to be processed once the country page mounts. */
  pendingFile: File | null;
  brightness: number;
  contrast: number;
  /** The frame the person set by hand; null while the automatic one is used. */
  manualCrop: CropRect | null;
  /** The finished photo is being made again: what is on screen is out of date. */
  rebuilding: boolean;

  setSpec: (spec: CountrySpec) => void;
  setPendingFile: (file: File | null) => void;
  /** Both at once: one new photo for the two. */
  setLight: (brightness: number, contrast: number) => void;
  processFile: (file: File) => Promise<void>;
  applyManualCrop: (cropRect: CropRect) => Promise<void>;
  cropAndRetry: (cropRect: CropRect) => Promise<void>;
  recomputeAuto: () => Promise<void>;
  reset: () => void;
}

export const useToolStore = create<ToolState>((set, get) => ({
  spec: null,
  status: "idle",
  error: null,
  errorKind: null,
  sourceUrl: null,
  sourceImage: null,
  sourceFile: null,
  sourceSize: null,
  measurements: null,
  cutout: null,
  personEdges: null,
  photoFaults: [],
  composite: null,
  compositeUrl: null,
  segmented: false,
  segmentationFailed: false,
  print: null,
  digital: null,
  pendingFile: null,
  brightness: 100,
  contrast: 100,
  manualCrop: null,
  rebuilding: false,

  setPendingFile: (file) => set({ pendingFile: file }),

  setLight: (brightness, contrast) => {
    set({ brightness, contrast });
    void rebuildPresets(set, get);
  },

  setSpec: (spec) => {
    const prev = get();
    // Another country has another shape.
    set({ spec, manualCrop: null });
    if (prev.sourceImage && prev.measurements) {
      // Re-composite the cutout over the new country's background, then rerun.
      if (prev.cutout) {
        if (prev.compositeUrl) URL.revokeObjectURL(prev.compositeUrl);
        const composite = compositeFull(prev.cutout, spec.background.hex);
        // Object URL is async; set the canvas now, swap the URL in when ready.
        set({ composite, compositeUrl: null });
        void canvasToObjectURL(composite).then((compositeUrl) => {
          if (get().composite === composite) set({ compositeUrl });
          else URL.revokeObjectURL(compositeUrl);
        });
      }
      void rebuildPresets(set, get);
    }
  },

  processFile: async (file) => {
    const state = get();
    if (!state.spec) {
      set({ status: "error", error: "Pick a country first." });
      return;
    }
    if (state.sourceUrl) URL.revokeObjectURL(state.sourceUrl);
    if (state.compositeUrl) URL.revokeObjectURL(state.compositeUrl);
    // Preview URLs are now object URLs — revoke the previous ones too so a new
    // upload (without an explicit reset) doesn't leak them.
    if (state.print?.previewUrl) URL.revokeObjectURL(state.print.previewUrl);
    if (state.digital?.previewUrl) URL.revokeObjectURL(state.digital.previewUrl);

    set({
      status: "loading",
      error: null,
      errorKind: null,
      print: null,
      digital: null,
      measurements: null,
      cutout: null,
      personEdges: null,
      photoFaults: [],
      composite: null,
      compositeUrl: null,
      segmented: false,
      segmentationFailed: false,
      manualCrop: null,
      sourceFile: file,
      brightness: 100,
      contrast: 100,
      rebuilding: false,
    });

    // The visitor can leave for another country while the cut-out downloads. What
    // this photo still brings must not land on that page or on the next photo.
    const run = ++photoRun;
    const overtaken = () => run !== photoRun;

    // Privacy-safe analytics: anonymous outcome only — no file/photo data.
    const t0 = typeof performance !== "undefined" ? performance.now() : 0;
    const dev = deviceClass();
    let usedEngine: EngineLabel = "none";
    track({ name: "tool_start", tool: "passport-photo", device: dev });

    void checkPhoto(() => null); // fetches its code while the photo opens

    try {
      // iPhone HEIC → JPEG (no-op for already-decodable formats).
      const decodable = await ensureDecodable(file);
      if (overtaken()) return;
      set({ sourceFile: decodable });
      const { image, size, url } = await loadImageFromFile(decodable);
      if (overtaken()) return URL.revokeObjectURL(url);
      set({ sourceImage: image, sourceSize: size, sourceUrl: url });

      set({ status: "detecting" });
      // detectFace bounds the model load itself (FACE_MODEL_LOAD_TIMEOUT_MS) and
      // throws FaceModelLoadError if it stalls or fails, so a stalled model can
      // never strand the user on an endless spinner.
      const measurements = await detectFace(image, size, 2);
      const photoFaults = (await checkPhoto((c) => c.photoFaults(image, size, measurements))) ?? [];
      if (overtaken()) return;
      set({ photoFaults });

      // Segmentation: real background removal + the PREFERRED crownY.
      set({ status: "segmenting" });
      // On-device: only the model downloads, never the photo. Which engine runs
      // where is decided in one place for all tools (cutOut in lib/segmentation).
      // Detection is done; on phones, free MediaPipe (GPU+WASM) BEFORE loading
      // the segmentation runtime so the two don't fight for the tab's memory.
      const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
      if (/Android|iPhone|iPad|iPod/i.test(ua)) await disposeLandmarker();
      try {
        const { cutPlainBackground } = await import("@/lib/plainBackground");
        // Already on this country's plain background: no engine needed.
        let cutout = cutPlainBackground(image, size, get().spec!.background.hex);
        if (!cutout) ({ cutout, engine: usedEngine } = await cutOut(image, decodable, size));
        if (overtaken()) return;
        const crownY = findCrownY(cutout, measurements.faceXSpan);
        if (crownY != null && crownY < measurements.chinY) {
          measurements.crownY = crownY;
          measurements.crownIsEstimated = false;
        }
        const composite = compositeFull(cutout, get().spec!.background.hex);
        const compositeUrl = await canvasToObjectURL(composite);
        if (overtaken()) return URL.revokeObjectURL(compositeUrl);
        const made = cutout;
        const personEdges = await checkPhoto((c) => c.personEdges(made));
        if (overtaken()) return URL.revokeObjectURL(compositeUrl);
        set({ measurements, cutout, personEdges, composite, compositeUrl, segmented: true });
      } catch (segErr) {
        if (overtaken()) return;
        // Graceful fallback: crop the original (correct sizing), keep the
        // landmark-estimated crownY, surface segmentationFailed to the user.
        // Hit on low-memory iOS where the model can't be allocated.
        console.warn("Background removal failed; using original image.", segErr);
        set({ measurements, segmented: false, segmentationFailed: true });
      }

      set({ status: "rendering" });
      await rebuildPresets(set, get);
      if (overtaken()) return;
      set({ status: "ready" });
      track({
        name: "tool_success",
        tool: "passport-photo",
        device: dev,
        engine: usedEngine,
        ms:
          typeof performance !== "undefined"
            ? Math.round(performance.now() - t0)
            : undefined,
      });
    } catch (err) {
      if (overtaken()) return;
      const message =
        err instanceof FaceDetectionError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Something went wrong processing that photo.";
      // NoFaceError → crop-and-retry recovery; any other FaceDetectionError is
      // the face model failing to load (FaceModelLoadError) → plain retry;
      // anything else is a generic/decode failure.
      const errorKind: ToolErrorKind = err instanceof NoFaceError
        ? "no-face"
        : err instanceof FaceDetectionError
          ? "timeout"
          : "error";
      set({ status: "error", error: message, errorKind });
      track({
        name: "tool_failure",
        tool: "passport-photo",
        device: dev,
        reason: err instanceof NoFaceError ? "no-face" : "error",
      });
    }
  },

  applyManualCrop: async (cropRect) => {
    set({ manualCrop: cropRect });
    await rebuildPresets(set, get);
  },

  cropAndRetry: async (cropRect) => {
    // Recovery path for a no-face result: the user boxes their head on the
    // original photo; we crop that region and re-run the FULL pipeline on it.
    // A tighter crop makes the face large enough for MediaPipe to detect — the
    // common failure mode on full-body / wide / group shots.
    const { sourceImage, sourceSize, sourceFile } = get();
    if (!sourceImage || !sourceSize) return;

    // Clamp the crop to the image bounds (the cropper can report a box that
    // slightly overruns the natural edges).
    const sx = Math.max(0, Math.min(cropRect.sx, sourceSize.width - 1));
    const sy = Math.max(0, Math.min(cropRect.sy, sourceSize.height - 1));
    const sw = Math.max(1, Math.min(cropRect.sw, sourceSize.width - sx));
    const sh = Math.max(1, Math.min(cropRect.sh, sourceSize.height - sy));

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(sw);
    canvas.height = Math.round(sh);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      set({
        status: "error",
        error: "Couldn't prepare the crop. Try another photo.",
        errorKind: "error",
      });
      return;
    }
    ctx.drawImage(sourceImage, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/png")
    );
    if (!blob) {
      set({
        status: "error",
        error: "Couldn't prepare the crop. Try another photo.",
        errorKind: "error",
      });
      return;
    }

    const baseName = sourceFile?.name?.replace(/\.[^.]+$/, "") ?? "photo";
    const file = new File([blob], `${baseName}-cropped.png`, { type: "image/png" });
    // Re-enter the standard pipeline — detection, segmentation, render, and all
    // error handling are reused. If the crop still has no face, the user simply
    // lands back on the recovery screen and can crop tighter or pick a new photo.
    await get().processFile(file);
  },

  recomputeAuto: async () => {
    set({ manualCrop: null });
    await rebuildPresets(set, get);
  },

  reset: () => {
    const { sourceUrl, compositeUrl, print, digital } = get();
    photoRun += 1;
    rebuildRun += 1; // a rebuild still running must not bring the old photo back
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    if (compositeUrl) URL.revokeObjectURL(compositeUrl);
    if (print?.previewUrl) URL.revokeObjectURL(print.previewUrl);
    if (digital?.previewUrl) URL.revokeObjectURL(digital.previewUrl);
    set({
      status: "idle",
      error: null,
      errorKind: null,
      sourceUrl: null,
      sourceImage: null,
      sourceFile: null,
      sourceSize: null,
      measurements: null,
      cutout: null,
      personEdges: null,
      photoFaults: [],
      composite: null,
      compositeUrl: null,
      segmented: false,
      segmentationFailed: false,
      manualCrop: null,
      print: null,
      digital: null,
      brightness: 100,
      contrast: 100,
    });
  },
}));

/** Runs a check of the photo. A photo is never lost for a check that couldn't run: null then. */
async function checkPhoto<T>(read: (checks: typeof import("@/lib/makerChecks")) => T): Promise<T | null> {
  try {
    return read(await import("@/lib/makerChecks"));
  } catch (err) {
    console.warn("[maker] could not check the photo", err);
    return null;
  }
}

/** Counts photos and resets, so a photo the visitor has left is dropped. */
let photoRun = 0;

/** Counts rebuilds, so one that was overtaken by a newer one is dropped. */
let rebuildRun = 0;

/**
 * Build (or rebuild) the print + digital presets from current measurements,
 * with the frame set by hand when there is one.
 */
async function rebuildPresets(
  set: (partial: Partial<ToolState>) => void,
  get: () => ToolState
) {
  const { spec, sourceImage, sourceSize, measurements, cutout, personEdges, photoFaults, composite, manualCrop, brightness, contrast } =
    get();
  if (!spec || !sourceImage || !sourceSize || !measurements) return;

  const run = ++rebuildRun;
  set({ rebuilding: true });
  try {
    // The cut-out, not the composite: brightness must not touch the new background.
    const renderSource = cutout ?? composite ?? sourceImage;
    const rspec = toRenderSpec(spec);

    const build = async (
      dpi: number,
      exactOutput?: { width: number; height: number },
      digitalUploadHint?: string
    ): Promise<Preset> => {
      const preset = manualCrop
        ? await buildPresetFromCrop(
            renderSource, sourceSize, manualCrop, measurements, rspec, dpi, { brightness, contrast }, exactOutput
          )
        : await buildPreset(renderSource, sourceSize, measurements, rspec, {
            dpi,
            source: sourceSize,
            brightness,
            contrast,
            plainBackground: !!cutout,
            personEdges: personEdges ?? undefined,
            digitalUploadHint,
            exactOutput,
          });
      const frame = await checkPhoto((c) =>
        c.frameWarnings(preset.result.crop, measurements, rspec, sourceSize, personEdges, manualCrop !== null),
      );
      const result = { ...preset.result, warnings: [...photoFaults, ...preset.result.warnings, ...(frame ?? [])] };
      return { canvas: preset.canvas, result, dpi, previewUrl: await canvasToObjectURL(preset.canvas) };
    };

    const print = await build(
      rspec.dpiMin ?? 300,
      undefined,
      // Names ExportPanel's online-upload button; keep the two in step.
      "For online portals, use the “JPG for upload” download."
    );
    // Authorities that require an exact upload size (Singapore 400x514,
    // Saudi eVisa 200x200) cannot be satisfied by any integer DPI.
    const digital = await build(recommendedDigitalDpi(rspec), rspec.digital?.px);

    if (run !== rebuildRun) {
      URL.revokeObjectURL(print.previewUrl);
      URL.revokeObjectURL(digital.previewUrl);
      return;
    }
    const old = get();
    if (old.print?.previewUrl) URL.revokeObjectURL(old.print.previewUrl);
    if (old.digital?.previewUrl) URL.revokeObjectURL(old.digital.previewUrl);
    set({ print, digital });
  } finally {
    if (run === rebuildRun) set({ rebuilding: false });
  }
}

// A photo loaded in a maker, or picked on the homepage and waiting for one,
// lives only in this document: links keep the document while it is here
// (lib/unsavedWork.ts).
keepDocumentWhile(() => {
  const { sourceFile, pendingFile } = useToolStore.getState();
  return sourceFile !== null || pendingFile !== null;
});
