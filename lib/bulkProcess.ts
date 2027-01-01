/**
 * Bulk, browser side: decode → frame → encode for each image, one at a time,
 * then package the results as a ZIP or one PDF. Settings and pure helpers are
 * in lib/bulk.ts. Nothing leaves the browser.
 *
 * One image at a time on purpose: each is decoded, processed, encoded and its
 * canvases released before the next, so 100 phone photos fit in a cheap
 * phone's memory (docs/feature-batch-2026-12.md §5).
 */

import {
  BULK_PROBLEMS,
  FORMAT_EXTENSION,
  cutsPortraits,
  effectiveDpi,
  framePixels,
  outputNames,
  pdfPageBudgetKb,
  prescaleForCap,
  supportsDpi,
  type BulkItemResult,
  type BulkSettings,
} from "./bulk";
import { compressToCap, smallestScale } from "./compress";
import type { Box } from "./faceCoverage";
import { cutRoundHead, findHead } from "./headBox";
import { ensureDecodable } from "./heic";
import { canvasToBlob, cropAndResizeToExact, drawPart, padToExact, imageToCanvas, picaResizeTo, pngUnderKb } from "./imaging";
import { originalDpi, setBlobDensityDpi } from "./jpegDensity";
import { CONNECTION_LOST, isConnectionError } from "./loadError";
import { padBlobToMin } from "./padBytes";
import { startingCrop } from "./photoEdit";
import { loadImageFromFile } from "./pipeline";
import { kbCapBytes, kbFloorBytes } from "./utils";
import { withTimeout } from "@/lib/withTimeout";

/** Quality for a JPG or WebP with no size limit: visually lossless, about a third of PNG. */
const UNCAPPED_QUALITY = 0.92;
/** Smallest share of its own size a PDF page may shrink to, to meet a KB limit: it has to stay readable. */
const MIN_SCALE_PDF = 0.1;
/** PNG has no quality knob; it shrinks pixels down to this share at most. */
const MIN_SCALE_PNG = 0.2;
/** PDF pages: the longest edge each image is drawn at, before any KB squeeze. */
const PDF_MAX_EDGE = 2000;
/** PDF attempts: each one shrinks every page's budget to this share of the last. */
const PDF_TIGHTENING = 0.85;
const PDF_ATTEMPTS = 4;

export interface BulkProgress {
  done: number;
  total: number;
  /** The result just finished, for the list to show at once. */
  latest: BulkItemResult | null;
}

/**
 * An optional step run on each decoded image before framing, such as removing
 * the background (/tools/background-removal/). It returns the image to frame;
 * transparency it adds is kept for PNG/WebP and filled white for JPG/PDF.
 */
export type ImagePrepare = (
  image: CanvasImageSource,
  file: File,
  size: { width: number; height: number },
) => Promise<HTMLCanvasElement>;

/**
 * Wrap a prepare step so that `limit` failures in a row call `onStop` once:
 * when the step itself is broken here (the model didn't load), the run stops
 * instead of failing every remaining file one timeout at a time.
 */
export function stopAfterFailuresInARow(prepare: ImagePrepare, limit: number, onStop: (error: unknown) => void): ImagePrepare {
  let inARow = 0;
  return async (image, file, size) => {
    try {
      const out = await prepare(image, file, size);
      inARow = 0;
      return out;
    } catch (error) {
      inARow += 1;
      if (inARow === limit) onStop(error);
      throw error;
    }
  };
}

/**
 * Give each call `timeoutMs`, and never start a call while an earlier one is
 * still working (a timed-out cut-out keeps running on the device and would
 * slow the next one into a timeout too). Waits at most `settleCapMs` for it.
 */
export function oneAtATime(prepare: ImagePrepare, timeoutMs: number, settleCapMs: number, message?: string): ImagePrepare {
  let running: Promise<unknown> = Promise.resolve();
  return async (image, file, size) => {
    let capTimer: ReturnType<typeof setTimeout> | undefined;
    const cap = new Promise<void>((resolve) => { capTimer = setTimeout(resolve, settleCapMs); });
    await Promise.race([running.then(() => undefined, () => undefined), cap]);
    clearTimeout(capTimer);
    const call = prepare(image, file, size);
    running = call;
    return withTimeout(call, timeoutMs, message);
  };
}

/** The prepare step failed (not the file): the row says which. */
class PrepareError extends Error {
  constructor(cause: unknown) {
    super("prepare step failed");
    this.name = "PrepareError";
    this.cause = cause;
  }
}

interface FramedImage {
  canvas: HTMLCanvasElement;
  /** Set when the file was larger than this device can handle and was scaled down on load. */
  shrunkFrom: { width: number; height: number } | null;
  /** Edges were cut off to reach the shape asked for. */
  cropped: boolean;
}

/** Heads sit in about the upper two thirds of a tall photo: in the full-height selfies tried, the chin was at 0.66. */
const HEADS_ABOVE = 0.68;

/** Where the head is in one photo of a run, or null when that isn't known. */
type FindOneHead = (file: File, image: HTMLImageElement | HTMLCanvasElement, size: { width: number; height: number }) => Promise<Box | null>;

/**
 * Finds the heads for one run. Each file is looked at once, since a PDF is built several
 * times. When the face finder can't be used (saving data, offline, a slow line) the rest of
 * the run doesn't wait for it again.
 */
function headFinder(signal?: AbortSignal): FindOneHead {
  const seen = new Map<File, Box | null>();
  let usable = true;
  return async (file, image, size) => {
    const known = seen.get(file);
    if (known !== undefined || !usable) return known ?? null;
    const look = await findHead(image, size, { signal });
    usable = look.state !== "unchecked";
    const head = look.state === "found" ? look.head : null;
    seen.set(file, head);
    return head;
  };
}

/**
 * What stays of a photo cut to `aspect`, or null when it has that shape: round the head, as for
 * one photo. Without one to go by, a tall photo is cut below where heads usually are first, and
 * above them only when it must be: cut from the middle, a phone portrait made to 200 × 230 px
 * lost the forehead (30 Dec 2026). That is a guess, so the result asks to check. A wide frame is
 * a signature's or a banner's, and is cut from the middle.
 */
function frameCut(size: { width: number; height: number }, aspect: number, head: Box | null) {
  const cut = startingCrop(size, aspect);
  if (!cut) return null;
  const round = head && cutRoundHead(head, size, aspect);
  if (round) return round;
  const middle = Math.round((size.height - cut.height) / 2);
  const underHeads = Math.max(0, Math.round(size.height * HEADS_ABOVE) - cut.height);
  return { ...cut, y: aspect <= 1 ? Math.min(middle, underHeads) : middle };
}

function background(settings: BulkSettings): string | undefined {
  // JPG and PDF pages can't hold transparency: white. PNG and WebP keep it.
  return settings.output === "pdf" || settings.format === "jpeg" ? "#ffffff" : undefined;
}

/** Decode a file and put it in the frame asked for. The caller drops the canvas when done. */
async function frameImage(file: File, settings: BulkSettings, maxEdge?: number, prepare?: ImagePrepare, findOneHead?: FindOneHead): Promise<FramedImage> {
  const decodable = await ensureDecodable(file);
  const { image: loaded, size: loadedSize, url, originalSize } = await loadImageFromFile(decodable);
  let image: CanvasImageSource = loaded;
  let size = loadedSize;
  let preShrunk = false;
  try {
    if (prepare) {
      // The prepare step (a cut-out model) is the costly part: run it on the
      // size that will be kept, not on the full photo.
      if (maxEdge && Math.max(size.width, size.height) > maxEdge) {
        const scale = maxEdge / Math.max(size.width, size.height);
        size = { width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)) };
        image = imageToCanvas(loaded, size.width, size.height);
        preShrunk = true;
      }
      const source = image;
      try {
        image = await prepare(source, decodable, size);
      } catch (error) {
        throw new PrepareError(error);
      } finally {
        if (source !== loaded && source !== image && source instanceof HTMLCanvasElement) source.width = 0;
      }
    }
    const bg = background(settings);
    const frame = framePixels(settings.frame);
    if (frame && settings.frame.kind !== "original") {
      if (settings.frame.fit === "crop") {
        const from = image instanceof HTMLCanvasElement ? image : size;
        const aspect = frame.width / frame.height;
        const head = findOneHead && cutsPortraits(settings) && startingCrop(from, aspect) ? await findOneHead(file, loaded, size) : null;
        const cut = frameCut(from, aspect, head);
        if (!cut) return { canvas: await cropAndResizeToExact(image, frame.width, frame.height, bg ?? ""), shrunkFrom: null, cropped: false };
        const part = drawPart(image, cut, bg ?? "");
        const canvas = await picaResizeTo(part, frame.width, frame.height);
        part.width = 0;
        return { canvas, shrunkFrom: null, cropped: true };
      }
      const whole = imageToCanvas(image, size.width, size.height);
      return { canvas: await padToExact(whole, frame.width, frame.height, bg ?? ""), shrunkFrom: null, cropped: false };
    }
    let { width, height } = size;
    if (maxEdge && Math.max(width, height) > maxEdge) {
      const scale = maxEdge / Math.max(width, height);
      width = Math.max(1, Math.round(width * scale));
      height = Math.max(1, Math.round(height * scale));
    }
    const shrunkFrom = preShrunk ? (originalSize ?? loadedSize) : maxEdge ? null : (originalSize ?? null);
    return { canvas: imageToCanvas(image, width, height, bg), shrunkFrom, cropped: false };
  } finally {
    URL.revokeObjectURL(url);
    // The prepared copy has been drawn into the frame: free its pixels now.
    if (image !== loaded && image instanceof HTMLCanvasElement) image.width = 0;
  }
}

interface Encoded {
  /** Null when the browser couldn't make the format asked for. */
  blob: Blob | null;
  width: number;
  height: number;
  ok: boolean;
  problem: string | null;
  qualityReduced: boolean;
}

/** Encode one framed image to the format and limits asked for, with its own DPI unless one was asked for. */
async function encodeImage(canvas: HTMLCanvasElement, settings: BulkSettings, maxKb: number | null, ownDpi?: number): Promise<Encoded> {
  const fixed = settings.frame.kind !== "original";
  const dpi = effectiveDpi(settings) ?? ownDpi;

  if (settings.format === "png" && settings.output === "files") {
    if (maxKb === null) {
      const blob = await canvasToBlob(canvas, "image/png");
      return { blob, width: canvas.width, height: canvas.height, ok: true, problem: null, qualityReduced: false };
    }
    // A fixed frame must keep its pixels; only a free image may shrink.
    const res = await pngUnderKb(canvas, maxKb, fixed ? 1 : MIN_SCALE_PNG);
    return {
      blob: res.blob,
      width: res.canvas.width,
      height: res.canvas.height,
      ok: res.underCap,
      problem: res.underCap ? null : BULK_PROBLEMS.pngOverCap(maxKb),
      qualityReduced: false,
    };
  }

  const mimeType = settings.output === "pdf" || settings.format === "jpeg" ? "image/jpeg" : "image/webp";
  if (maxKb === null) {
    let blob = await canvasToBlob(canvas, mimeType, UNCAPPED_QUALITY);
    if (mimeType === "image/webp" && blob.type !== "image/webp") {
      // The browser gave a PNG instead: keep nothing rather than a PNG named .webp.
      return { blob: null, width: 0, height: 0, ok: false, problem: BULK_PROBLEMS.webpUnsupported, qualityReduced: false };
    }
    const jpgFile = mimeType === "image/jpeg" && settings.output === "files";
    const floor = jpgFile && settings.minKb ? kbFloorBytes(settings.minKb) : 0;
    // More quality first, and padding only for what is still missing.
    if (blob.size < floor) blob = await canvasToBlob(canvas, mimeType, 1);
    if (jpgFile && dpi) blob = await setBlobDensityDpi(blob, dpi);
    if (blob.size < floor) blob = await padBlobToMin(blob, floor);
    return { blob, width: canvas.width, height: canvas.height, ok: true, problem: null, qualityReduced: false };
  }

  // A free-size image starts at the largest size that could fit the cap
  // (prescaleForCap); a fixed frame keeps its pixels.
  const prescale = fixed ? 1 : prescaleForCap(canvas.width, canvas.height, maxKb);
  const start =
    prescale < 1
      ? await picaResizeTo(canvas, Math.max(1, Math.round(canvas.width * prescale)), Math.max(1, Math.round(canvas.height * prescale)))
      : canvas;
  // Same options as the single-file resizer (components/tools/ResizeKbTool.tsx).
  const minScale = settings.output === "pdf" ? MIN_SCALE_PDF : smallestScale(canvas);
  const res = await compressToCap(start, maxKb, {
    minScale: fixed ? 1 : Math.min(1, minScale / prescale),
    minKb: settings.output === "files" ? (settings.minKb ?? undefined) : undefined,
    densityDpi: settings.output === "files" ? (dpi ?? undefined) : undefined,
    allowLowQualityFallback: fixed,
    maxQuality: 1,
    mimeType,
  });
  if (start !== canvas) start.width = 0;
  if (mimeType === "image/webp" && res.blob.type !== "image/webp") {
    return { blob: null, width: 0, height: 0, ok: false, problem: BULK_PROBLEMS.webpUnsupported, qualityReduced: false };
  }
  return {
    blob: res.blob,
    width: res.width,
    height: res.height,
    ok: res.underCap,
    problem: res.underCap ? null : BULK_PROBLEMS.overCap(maxKb),
    qualityReduced: res.qualityReduced,
  };
}

function aborted(signal?: AbortSignal): boolean {
  return signal?.aborted === true;
}

/** Longest edge of a result's preview in the list, and of one shown larger because its edges were cut. */
const THUMB_EDGE = 96;
const CROPPED_THUMB_EDGE = 192;

/**
 * A small PNG preview made from the canvas while it is still in memory, so
 * the list never decodes 100 full-size outputs (MakeAdsenseTool review,
 * 7 Dec 2026). PNG keeps transparency visible on the checkerboard.
 */
async function makeThumbUrl(canvas: HTMLCanvasElement, edge: number): Promise<string | null> {
  try {
    const scale = Math.min(1, edge / Math.max(canvas.width, canvas.height));
    const small = imageToCanvas(canvas, Math.max(1, Math.round(canvas.width * scale)), Math.max(1, Math.round(canvas.height * scale)));
    return URL.createObjectURL(await canvasToBlob(small, "image/png"));
  } catch (error) {
    console.warn("[bulk] no preview for an image", error);
    return null;
  }
}

/** Let the browser paint the progress bar between images. */
const yieldToBrowser = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Process each file into its own output file. Stops early when `signal` is
 * aborted; the results so far are returned and stay downloadable.
 */
export async function processFiles(
  files: readonly File[],
  settings: BulkSettings,
  onProgress: (progress: BulkProgress) => void,
  signal?: AbortSignal,
  prepare?: ImagePrepare,
  /** With `prepare`: scale each photo to this long side first (memory and time). */
  prepareMaxEdge?: number,
): Promise<BulkItemResult[]> {
  const names = outputNames(
    files.map((f) => f.name),
    settings.naming,
    FORMAT_EXTENSION[settings.format],
  );
  const results: BulkItemResult[] = [];
  // Not beside a cut-out model: a phone's memory doesn't hold both.
  const findOneHead = prepare ? undefined : headFinder(signal);
  onProgress({ done: 0, total: files.length, latest: null });
  for (let index = 0; index < files.length; index++) {
    if (aborted(signal)) break;
    await yieldToBrowser();
    const file = files[index];
    let result: BulkItemResult;
    try {
      const { canvas, shrunkFrom, cropped } = await frameImage(file, settings, prepare ? prepareMaxEdge : undefined, prepare, findOneHead);
      const ownDpi = supportsDpi(settings) ? await originalDpi(file) : undefined;
      const encoded = await encodeImage(canvas, settings, settings.maxKb, ownDpi);
      const thumbUrl = encoded.blob ? await makeThumbUrl(canvas, cropped ? CROPPED_THUMB_EDGE : THUMB_EDGE) : null;
      canvas.width = 0; // release the pixels now, not at the next GC
      result = {
        index,
        sourceName: file.name,
        outputName: names[index],
        blob: encoded.blob,
        bytes: encoded.blob?.size ?? 0,
        width: encoded.width,
        height: encoded.height,
        ok: encoded.ok,
        problem: encoded.problem,
        qualityReduced: encoded.qualityReduced,
        cropped,
        // With a KB limit the image is made smaller to fit anyway; say so only
        // when the visitor asked for each image's own size with no limit.
        shrunkFrom: settings.maxKb === null ? shrunkFrom : null,
        thumbUrl,
      };
    } catch (error) {
      console.error("[bulk] could not process a file", error);
      const problem =
        error instanceof PrepareError ? BULK_PROBLEMS.backgroundFailed
        : isConnectionError(error) ? CONNECTION_LOST
        : BULK_PROBLEMS.unreadable;
      result = {
        index,
        sourceName: file.name,
        outputName: names[index],
        blob: null,
        bytes: 0,
        width: 0,
        height: 0,
        ok: false,
        problem,
        qualityReduced: false,
        cropped: false,
        shrunkFrom: null,
        thumbUrl: null,
      };
    }
    results.push(result);
    onProgress({ done: results.length, total: files.length, latest: result });
  }
  return results;
}

/**
 * One ZIP of the ready files only: a file that missed a limit stays out, so
 * nothing over the visitor's KB limit hides among the good ones. STORE:
 * JPG/PNG/WebP are already compressed.
 */
export async function zipResults(results: readonly BulkItemResult[]): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (const r of results) {
    if (r.ok && r.blob) zip.file(r.outputName, r.blob);
  }
  return zip.generateAsync({ type: "blob", compression: "STORE", mimeType: "application/zip" });
}

export interface PdfResult {
  blob: Blob | null;
  pages: number;
  ok: boolean;
  problem: string | null;
  /** Files that could not be read and were left out. */
  skipped: string[];
  /** Files left out because the prepare step (background removal) failed on them. */
  prepareFailed: string[];
  /** Some pages only fit by lowering quality a lot: worth a look. */
  qualityReduced: boolean;
  /** Sharpness of the least sharp page, from its pixels and printed size. */
  lowestDpi?: number;
  /** Pages whose edges were cut off to reach the width and height asked for. */
  cropped?: number;
}

const A4 = { w: 210, h: 297 };
const MARGIN_MM = 10;

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the page image."));
    reader.readAsDataURL(blob);
  });
}

/** Quality of the in-between page copies kept after the prepare step (re-encoded again later). */
const PREPARED_PAGE_QUALITY = 0.95;

/**
 * Run `prepare` once per file for a PDF: each result becomes a white-backed
 * JPG at most PDF_MAX_EDGE on its long side, which every size attempt then
 * reuses. Null when stopped.
 */
async function prepareForPdf(
  files: readonly File[],
  settings: BulkSettings,
  prepare: ImagePrepare,
  onProgress: (progress: BulkProgress) => void,
  signal: AbortSignal | undefined,
  prepareFailed: string[],
  unreadable: string[],
): Promise<File[] | null> {
  const out: File[] = [];
  const asIs: BulkSettings = { ...settings, frame: { kind: "original" } };
  onProgress({ done: 0, total: files.length, latest: null });
  for (const [index, file] of files.entries()) {
    if (aborted(signal)) return null;
    await yieldToBrowser();
    try {
      const { canvas } = await frameImage(file, asIs, PDF_MAX_EDGE, prepare);
      const blob = await canvasToBlob(canvas, "image/jpeg", PREPARED_PAGE_QUALITY);
      canvas.width = 0;
      out.push(new File([blob], file.name, { type: "image/jpeg" }));
    } catch (error) {
      console.error("[bulk] could not prepare a page", error);
      // As below: the PDF would look finished without it.
      if (isConnectionError(error)) throw error;
      (error instanceof PrepareError ? prepareFailed : unreadable).push(file.name);
    }
    onProgress({ done: index + 1, total: files.length, latest: null });
  }
  return out;
}

/**
 * Every image on its own A4 page (orientation follows the image, 10 mm
 * margin, as lib/imagesToPdf.ts). With a KB limit the pages share it equally;
 * if the PDF still comes out over, every page gets a tighter budget and the
 * PDF is built again, up to PDF_ATTEMPTS times.
 */
export async function buildPdf(
  files: readonly File[],
  settings: BulkSettings,
  onProgress: (progress: BulkProgress) => void,
  signal?: AbortSignal,
  prepare?: ImagePrepare,
): Promise<PdfResult> {
  const { jsPDF } = await import("jspdf");
  let sources: readonly File[] = files;
  const prepareFailed: string[] = [];
  const unreadable: string[] = [];
  if (prepare) {
    // Run the costly step once per photo, not once per size attempt below.
    const prepared = await prepareForPdf(files, settings, prepare, onProgress, signal, prepareFailed, unreadable);
    if (prepared === null) {
      return { blob: null, pages: 0, ok: false, problem: null, skipped: unreadable, prepareFailed, qualityReduced: false };
    }
    sources = prepared;
    if (sources.length === 0) {
      const problem = prepareFailed.length ? BULK_PROBLEMS.backgroundFailedAll : BULK_PROBLEMS.pdfUnreadable;
      return { blob: null, pages: 0, ok: false, problem, skipped: unreadable, prepareFailed, qualityReduced: false };
    }
  }
  const total = sources.length;
  const findOneHead = prepare ? undefined : headFinder(signal);
  let tightening = 1;
  let last: PdfResult = {
    blob: null, pages: 0, ok: false, problem: BULK_PROBLEMS.pdfUnreadable, skipped: unreadable, prepareFailed, qualityReduced: false,
  };

  for (let attempt = 0; attempt < (settings.maxKb ? PDF_ATTEMPTS : 1); attempt++) {
    const budget = settings.maxKb ? pdfPageBudgetKb(settings.maxKb, total, tightening) : null;
    let doc: import("jspdf").jsPDF | null = null;
    const skipped: string[] = [...unreadable];
    let pages = 0;
    let qualityReduced = false;
    let lowestDpi = Infinity;
    let cut = 0;
    onProgress({ done: 0, total, latest: null });
    for (let index = 0; index < total; index++) {
      if (aborted(signal)) return { blob: null, pages: 0, ok: false, problem: null, skipped, prepareFailed, qualityReduced };
      await yieldToBrowser();
      try {
        const { canvas, cropped } = await frameImage(sources[index], settings, PDF_MAX_EDGE, undefined, findOneHead);
        const encoded = await encodeImage(canvas, settings, budget);
        canvas.width = 0;
        if (!encoded.blob) throw new Error("page could not be encoded");
        qualityReduced ||= encoded.qualityReduced;
        const orientation: "p" | "l" = encoded.width >= encoded.height ? "l" : "p";
        const page = orientation === "l" ? { w: A4.h, h: A4.w } : A4;
        if (!doc) doc = new jsPDF({ unit: "mm", format: "a4", orientation });
        else doc.addPage("a4", orientation);
        const availW = page.w - 2 * MARGIN_MM;
        const availH = page.h - 2 * MARGIN_MM;
        const fit = Math.min(availW / encoded.width, availH / encoded.height);
        const drawW = encoded.width * fit;
        const drawH = encoded.height * fit;
        doc.addImage(
          await blobToDataUrl(encoded.blob),
          "JPEG",
          MARGIN_MM + (availW - drawW) / 2,
          MARGIN_MM + (availH - drawH) / 2,
          drawW,
          drawH,
          undefined,
          "NONE",
        );
        lowestDpi = Math.min(lowestDpi, encoded.width / (drawW / 25.4));
        pages++;
        if (cropped) cut++;
      } catch (error) {
        console.error("[bulk] could not add a page", error);
        // A PDF without that page would look finished.
        if (isConnectionError(error)) {
          return { blob: null, pages: 0, ok: false, problem: CONNECTION_LOST, skipped: [], prepareFailed, qualityReduced };
        }
        skipped.push(sources[index].name);
      }
      onProgress({ done: index + 1, total, latest: null });
    }
    if (!doc) return { blob: null, pages: 0, ok: false, problem: BULK_PROBLEMS.pdfUnreadable, skipped, prepareFailed, qualityReduced };
    const blob = doc.output("blob");
    const fits = settings.maxKb === null || blob.size <= kbCapBytes(settings.maxKb);
    last = {
      blob,
      pages,
      ok: fits,
      problem: fits ? null : BULK_PROBLEMS.pdfOverCap(settings.maxKb!),
      skipped,
      prepareFailed,
      qualityReduced,
      lowestDpi,
      cropped: cut,
    };
    if (fits) return last;
    tightening *= PDF_TIGHTENING;
  }
  return last;
}
