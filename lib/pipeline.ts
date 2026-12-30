/**
 * Processing pipeline glue (browser-only).
 * ----------------------------------------
 *   load image (in-memory)
 *     → detectFace            (MediaPipe)
 *     → computeCrop           (pure engine)
 *     → renderPhoto           (1:1 crop → Pica high-quality resize to exact px)
 *     → [Phase 2] background replace over spec.background.hex
 *
 * Pica is dynamically imported so it never lands in the server bundle and the
 * model/codec weight loads only when the user actually processes a photo.
 */

import type { CountrySpec } from "./countrySpecs";
import {
  computeCrop,
  DEFAULT_MAX_UPSCALE,
  HAND_CROP,
  LOW_RESOLUTION_WARNING,
  mmToPx,
  type CropResult,
  type CropRect,
  type FaceMeasurements,
  type ComputeCropOpts,
} from "./headPositioning";
import { fillBackground } from "./background";
import { UNREADABLE_PICTURE } from "./imageType";
import { CANVAS_ENCODE_FAILED_MESSAGE } from "./imaging";

export interface LoadedImage {
  image: HTMLImageElement;
  size: { width: number; height: number };
  /** Object URL — caller must revokeObjectURL when discarding. */
  url: string;
  /** The file's own pixel size, when it was larger than `size` and scaled down on load. */
  originalSize?: { width: number; height: number };
}

/**
 * Cap the longest edge of the working image. Modern phones shoot 48–108MP;
 * processing at that size allocates 200–400MB+ per full-res canvas across the
 * pipeline (detection, segmentation compose, crop) and can OOM any device.
 * Passport output is only ~500–800px, so even the mobile cap is far more than
 * enough — no visible quality loss, and every device uses less memory.
 *
 * Mobile gets a tighter cap (tab-memory limits); desktop can afford more detail.
 */
const SOURCE_MAX_EDGE_MOBILE = 2500;
// iOS Safari has a much tighter per-tab memory ceiling than Chrome, and the
// passport flow runs TWO models (face detection + background removal) plus
// several full-frame canvases at once. On a 4 GB iPhone (e.g. iPhone 11) the
// 2500px cap pushed Safari over its limit and the tab reloaded (OOM). Capping
// iOS at 1600px cuts canvas memory ~60%; the passport output is only ~800–
// 1000px, so the result stays sharp.
const SOURCE_MAX_EDGE_IOS = 1600;
// The memory a photo takes is width × height. A 1080 × 2340 picture has fewer pixels than the
// 1600 × 1600 a square photo always kept, yet was cut to under half of them for its long side,
// and a form photo made from it with them (30 Dec 2026). So an iPhone keeps a photo no larger
// than that square as it is. A larger one is brought to what a 3:4 photo has here.
const SOURCE_KEPT_PX_IOS = SOURCE_MAX_EDGE_IOS * SOURCE_MAX_EDGE_IOS;
const SOURCE_TARGET_PX_IOS = 1200 * SOURCE_MAX_EDGE_IOS;
const SOURCE_MAX_EDGE_DESKTOP = 4096;

/** How much of its size a photo keeps while it is worked on; 1 leaves it alone. */
export function workingScale(w: number, h: number): number {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const longest = Math.max(w, h);
  if (/iPhone|iPad|iPod/i.test(ua)) {
    if (w * h <= SOURCE_KEPT_PX_IOS) return 1;
    return Math.max(SOURCE_MAX_EDGE_IOS / longest, Math.sqrt(SOURCE_TARGET_PX_IOS / (w * h)));
  }
  return Math.min(1, (/Android/i.test(ua) ? SOURCE_MAX_EDGE_MOBILE : SOURCE_MAX_EDGE_DESKTOP) / longest);
}

/**
 * Encode a canvas to a PNG **object URL**. Object URLs reference a Blob held
 * once in memory; data: URIs (toDataURL) inline a base64 copy (~1.37× the
 * bytes) into a JS string that lives as long as the URL does. For preview
 * images that can be replaced repeatedly (re-crop, country switch), object URLs
 * are lighter — provided callers revokeObjectURL when replacing/discarding.
 */
export function canvasToObjectURL(canvas: HTMLCanvasElement): Promise<string> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error(CANVAS_ENCODE_FAILED_MESSAGE));
        return;
      }
      resolve(URL.createObjectURL(blob));
    }, "image/png");
  });
}

/** Read a user-selected File into an in-memory HTMLImageElement. No upload. */
export function loadImageFromFile(file: File): Promise<LoadedImage> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const w = image.naturalWidth;
      const h = image.naturalHeight;
      const scale = workingScale(w, h);
      if (scale === 1) {
        resolve({ image, size: { width: w, height: h }, url });
        return;
      }
      // Oversized photo: downscale ONCE here so the entire pipeline works in a
      // bounded, lower-memory space (coordinates stay consistent end to end).
      try {
        const dw = Math.max(1, Math.round(w * scale));
        const dh = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement("canvas");
        canvas.width = dw;
        canvas.height = dh;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("no 2d context");
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(image, 0, 0, dw, dh);
        canvas.toBlob((blob) => {
          if (!blob) {
            // Fall back to the original full-res image if encoding fails.
            resolve({ image, size: { width: w, height: h }, url });
            return;
          }
          URL.revokeObjectURL(url);
          const scaledUrl = URL.createObjectURL(blob);
          const scaled = new Image();
          scaled.onload = () =>
            resolve({
              image: scaled,
              size: { width: dw, height: dh },
              url: scaledUrl,
              originalSize: { width: w, height: h },
            });
          scaled.onerror = () => {
            URL.revokeObjectURL(scaledUrl);
            reject(new Error(UNREADABLE_PICTURE));
          };
          scaled.src = scaledUrl;
        }, "image/png");
      } catch {
        resolve({ image, size: { width: w, height: h }, url });
      }
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(UNREADABLE_PICTURE));
    };
    image.src = url;
  });
}

let picaInstance: unknown = null;
async function getPica() {
  if (!picaInstance) {
    const Pica = (await import("pica")).default;
    picaInstance = Pica();
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return picaInstance as any;
}

/**
 * Render the computed crop to a final, exact-size canvas using Pica for the
 * downscale (sharper than a single drawImage). The country's background colour is
 * painted first, so a frame that runs past the photo, or a cut-out drawn into
 * it, sits on that colour. Brightness and contrast change the photo only.
 */
export async function renderPhoto(
  image: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  result: CropResult,
  spec: CountrySpec,
  adjustments?: { brightness: number; contrast: number }
): Promise<HTMLCanvasElement> {
  const { crop, output } = result;

  // 1:1 crop into an intermediate canvas (no scaling here — keep all detail).
  const cropCanvas = document.createElement("canvas");
  cropCanvas.width = crop.sw;
  cropCanvas.height = crop.sh;
  const cctx = cropCanvas.getContext("2d");
  if (!cctx) throw new Error("Could not acquire 2D canvas context.");
  cctx.imageSmoothingQuality = "high";
  // Here and not on the output: pica replaces every output pixel, so empty
  // ones came through and turned black in the JPG.
  fillBackground(cropCanvas, spec.background.hex);

  const { brightness = 100, contrast = 100 } = adjustments ?? {};
  const adjusted = brightness !== 100 || contrast !== 100;
  if (adjusted && !("filter" in (cctx as object))) {
    // Safari has no canvas filter: there the light is changed pixel by pixel.
    const { drawLit } = await import("./canvasFilter");
    cctx.drawImage(drawLit(image, crop, { width: crop.sw, height: crop.sh }, { brightness, contrast }), 0, 0);
  } else {
    if (adjusted) cctx.filter = `brightness(${brightness}%) contrast(${contrast}%)`;
    cctx.drawImage(image, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, crop.sw, crop.sh);
  }

  const out = document.createElement("canvas");
  out.width = output.width;
  out.height = output.height;

  const pica = await getPica();
  await pica.resize(cropCanvas, out, { alpha: true });
  return out;
}

/**
 * Full single-pass helper: measurements + spec + dpi → crop result + canvas.
 * Detection is done by the caller (once) and the measurements reused across
 * the print and digital presets, which differ only by DPI.
 *
 * `renderSource` is what actually gets cropped + scaled — pass the bg-composited
 * canvas (Phase 2) so the export has the correct background; the crop geometry
 * is identical to the source image, so `source` must be the source dimensions.
 */
export async function buildPreset(
  renderSource: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  source: { width: number; height: number },
  measurements: FaceMeasurements,
  spec: CountrySpec,
  opts: ComputeCropOpts & { brightness?: number; contrast?: number }
): Promise<{ result: CropResult; canvas: HTMLCanvasElement }> {
  const result = computeCrop(measurements, spec, { ...opts, source });
  const canvas = await renderPhoto(renderSource, result, spec, {
    brightness: opts.brightness ?? 100,
    contrast: opts.contrast ?? 100,
  });
  return { result, canvas };
}

/**
 * Manual fine-tune path: the user dragged the crop box, so geometry comes from
 * their rect (source px) instead of computeCrop. We still recompute the
 * achieved head-size + the same quality warnings so the CompliancePanel stays
 * honest about a hand-adjusted crop.
 */
export async function buildPresetFromCrop(
  renderSource: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  source: { width: number; height: number },
  cropRect: CropRect,
  measurements: FaceMeasurements,
  spec: CountrySpec,
  dpi: number,
  adjustments?: { brightness: number; contrast: number },
  /** See ComputeCropOpts.exactOutput — required upload sizes no DPI reproduces. */
  exactOutput?: { width: number; height: number }
): Promise<{ result: CropResult; canvas: HTMLCanvasElement }> {
  const output = {
    width: exactOutput?.width ?? mmToPx(spec.printMm.width, dpi),
    height: exactOutput?.height ?? mmToPx(spec.printMm.height, dpi),
  };
  const crop: CropRect = {
    sx: Math.round(cropRect.sx),
    sy: Math.round(cropRect.sy),
    sw: Math.round(cropRect.sw),
    sh: Math.round(cropRect.sh),
  };

  const warnings: string[] = [];
  const srcHeadPx = measurements.chinY - measurements.crownY;
  const headPct = crop.sh > 0 ? (srcHeadPx / crop.sh) * 100 : 0;
  const upscale = crop.sh > 0 ? output.height / crop.sh : 0;

  if (upscale > DEFAULT_MAX_UPSCALE) warnings.push(LOW_RESOLUTION_WARNING);
  if (
    spec.headPercentOfFrame &&
    (headPct > spec.headPercentOfFrame.max + 0.5 ||
      headPct < spec.headPercentOfFrame.min - 0.5)
  )
    warnings.push(
      `${HAND_CROP} makes the head ${headPct.toFixed(0)}% of the photo's height, and the rule is ` +
        `${spec.headPercentOfFrame.min} to ${spec.headPercentOfFrame.max}%. ` +
        `Make the box ${headPct < spec.headPercentOfFrame.min ? "smaller" : "larger"}.`
    );

  const result: CropResult = {
    crop,
    output,
    dpi,
    achieved: {
      headPercentOfFrame: +headPct.toFixed(1),
      upscale: +upscale.toFixed(3),
    },
    warnings,
  };
  const canvas = await renderPhoto(renderSource, result, spec, adjustments);
  return { result, canvas };
}
