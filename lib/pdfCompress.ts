/**
 * PDF size compressor — client-side, to hit an upload KB limit (marksheets,
 * certificates, income proofs for forms). Two steps, best first:
 *   1. Re-encode only the photos inside the PDF (lib/pdfImageShrink.ts). Text
 *      stays text.
 *   2. If that can't fit, render each page (pdfjs) and rebuild the PDF from
 *      page images, at the sharpest level that fits. Text is no longer
 *      selectable, and the UI says so.
 * Nothing is uploaded; all in-browser.
 */
import { firstFitting, isDigitallySigned, shrinkPdfImages, type ImageLevel, type ReencodedImage } from "./pdfImageShrink";
import { countPdfPages, loadPdfForEditing, pdfToCanvases } from "./pdfToImages";
import { kbCapBytes } from "./utils";

export interface PdfCompressResult {
  blob: Blob;
  bytes: number;
  /** True if we got at or under the requested target. */
  underTarget: boolean;
  pages: number;
  /**
   * True when the input was ALREADY at/under the target, so no compression was
   * attempted (rasterising a text/vector PDF would only inflate it). The blob is
   * the original file, unchanged.
   */
  alreadyUnder?: boolean;
  /** Set when pages became images: the resolution they were kept at. */
  imageDpi?: number;
  /** The original was digitally signed; compressing it breaks that signature. */
  signed?: boolean;
}

/** Below this, small print on a page image gets hard to read. */
export const READABLE_DPI = 100;

/** Sharpest first. Every step down is a smaller file. */
export const LEVELS: ReadonlyArray<ImageLevel> = [
  { dpi: 200, quality: 0.85 },
  { dpi: 200, quality: 0.72 },
  { dpi: 200, quality: 0.58 },
  { dpi: 170, quality: 0.6 },
  { dpi: 150, quality: 0.6 },
  { dpi: 150, quality: 0.5 },
  { dpi: 130, quality: 0.5 },
  { dpi: 120, quality: 0.5 },
  { dpi: 110, quality: 0.48 },
  { dpi: 100, quality: 0.48 },
  { dpi: 90, quality: 0.48 },
  { dpi: 84, quality: 0.45 },
  { dpi: 78, quality: 0.45 },
  { dpi: 72, quality: 0.45 },
  { dpi: 66, quality: 0.44 },
  { dpi: 60, quality: 0.42 },
  { dpi: 54, quality: 0.4 },
  { dpi: 48, quality: 0.4 },
  { dpi: 40, quality: 0.36 },
  { dpi: 32, quality: 0.28 },
];

const MAX_IMAGE_PAGES = 30;

/** Room for every rendered page at once, in bytes: a low-end phone has to survive it. */
const PAGE_MEMORY = 145e6;
const A4_SQUARE_INCHES = 8.27 * 11.7;

/** Rendering resolution. All pages are held in memory, so long documents render smaller. */
export function renderDpi(pages: number): number {
  const most = Math.sqrt(PAGE_MEMORY / (4 * A4_SQUARE_INCHES * Math.max(1, pages)));
  return [200, 170, 150, 130].find((dpi) => dpi <= most) ?? 110;
}

/** The ladder for pages rendered at `baseDpi`, starting at its best quality. */
export function pageLevels(baseDpi: number): ImageLevel[] {
  const top = [0.85, 0.72, 0.6].map((quality) => ({ dpi: baseDpi, quality }));
  return [...top, ...LEVELS.filter((l) => l.dpi < baseDpi || (l.dpi === baseDpi && l.quality < 0.6))];
}

/** Binary byte size of a base64 data URL (no re-encode needed). */
function dataUrlBytes(dataUrl: string): number {
  const i = dataUrl.indexOf(",");
  const b64 = i >= 0 ? dataUrl.slice(i + 1) : dataUrl;
  // 4 base64 chars → 3 bytes; subtract padding.
  const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - pad);
}

interface EncodedPage {
  dataUrl: string;
  mmW: number;
  mmH: number;
}

/** Yield to the event loop so the spinner animates during heavy encoding. */
const yieldToUi = () => new Promise<void>((r) => setTimeout(r, 0));

/** Encode every page at one level; returns the pages + total estimated bytes. */
async function encodeLevel(
  base: HTMLCanvasElement[],
  baseDpi: number,
  { dpi, quality }: ImageLevel
): Promise<{ pages: EncodedPage[]; total: number }> {
  const scale = dpi / baseDpi;
  const pages: EncodedPage[] = [];
  let total = 0;
  for (const b of base) {
    await yieldToUi(); // keep the UI responsive across many pages × levels
    // Physical size from the base render DPI (constant across levels).
    const mmW = (b.width / baseDpi) * 25.4;
    const mmH = (b.height / baseDpi) * 25.4;
    const w = Math.max(1, Math.round(b.width * scale));
    const h = Math.max(1, Math.round(b.height * scale));
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("Could not acquire 2D canvas context.");
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#ffffff"; // flatten transparency for JPEG
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(b, 0, 0, w, h);
    const dataUrl = c.toDataURL("image/jpeg", quality);
    total += dataUrlBytes(dataUrl);
    pages.push({ dataUrl, mmW, mmH });
  }
  return { pages, total };
}

/** Build a JPEG-per-page PDF blob from encoded pages. */
async function buildPdf(pages: EncodedPage[]): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  let doc: import("jspdf").jsPDF | null = null;
  for (const p of pages) {
    const orientation: "p" | "l" = p.mmW >= p.mmH ? "l" : "p";
    if (!doc) doc = new jsPDF({ unit: "mm", format: [p.mmW, p.mmH], orientation });
    else doc.addPage([p.mmW, p.mmH], orientation);
    doc.addImage(p.dataUrl, "JPEG", 0, 0, p.mmW, p.mmH);
  }
  if (!doc) throw new Error("Could not build the PDF.");
  return doc.output("blob");
}

/** Decode a JPEG and re-encode it, smaller if its long side is over `maxSide`. */
async function reencodeJpeg(
  jpeg: Uint8Array,
  maxSide: number,
  quality: number
): Promise<ReencodedImage | null> {
  await yieldToUi();
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(new Blob([jpeg as BlobPart], { type: "image/jpeg" }));
  } catch (err) {
    console.warn("[pdf-compress] left a picture as it was: could not decode it", err);
    return null;
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bitmap.width * scale));
  c.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Could not acquire 2D canvas context.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", quality));
  if (!blob) return null;
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width: c.width, height: c.height };
}

/** Step 1. Returns the page count either way, when the PDF could be opened. */
async function keepText(
  file: File,
  targetBytes: number,
  onProgress?: (msg: string) => void
): Promise<{ pages?: number; bytes?: Uint8Array; signed?: boolean }> {
  let pages: number | undefined;
  let signed: boolean | undefined;
  try {
    const doc = await loadPdfForEditing(file);
    pages = doc.getPageCount();
    signed = await isDigitallySigned(doc);
    const levels = LEVELS.filter((l) => l.dpi >= READABLE_DPI);
    const bytes = await shrinkPdfImages(doc, targetBytes, levels, reencodeJpeg, onProgress);
    return bytes ? { pages, signed, bytes } : { pages, signed };
  } catch (err) {
    // Restricted or unusual PDFs: pdfjs can still render them in step 2.
    console.warn("[pdf-compress] could not keep the text, using page images", err);
    return { pages, signed };
  }
}

/** Compress `file` to at most `targetKb`. See the top of this file. */
export async function compressPdfToTarget(
  file: File,
  targetKb: number,
  onProgress?: (msg: string) => void
): Promise<PdfCompressResult> {
  const targetBytes = kbCapBytes(targetKb);

  // Already within budget → return the original untouched. Rasterising a
  // text/vector PDF to fit a cap it ALREADY meets only inflates it (e.g. an
  // 82 KB report balloons to 132 KB of JPEGs), which then reads as a failure.
  if (file.size <= targetBytes) {
    return { blob: file, bytes: file.size, underTarget: true, alreadyUnder: true, pages: 0 };
  }

  const kept = await keepText(file, targetBytes, onProgress);
  if (kept.bytes && kept.pages) {
    const blob = new Blob([kept.bytes as BlobPart], { type: "application/pdf" });
    return { blob, bytes: blob.size, underTarget: true, pages: kept.pages, signed: kept.signed };
  }

  onProgress?.("Rendering PDF pages…");
  const baseDpi = renderDpi(kept.pages ?? (await countPdfPages(file)));
  const base = await pdfToCanvases(file, {
    scale: baseDpi / 72,
    maxPages: MAX_IMAGE_PAGES,
    // A phone scan's page can be its pixel size (3000 pt). A3 paper is 16.5 in.
    maxSide: 17 * baseDpi,
  });
  if (base.length === 0)
    throw new Error(
      "This PDF has no readable pages — it may be empty, corrupted, or password-protected. If it has a password, use a copy without one."
    );

  const levels = pageLevels(baseDpi);
  // The PDF around the page images: about 3 KB plus 600 bytes a page.
  const budget = targetBytes - 3_000 - 600 * base.length;
  let pass = 0;
  const found = await firstFitting(levels.length, async (i) => {
    pass += 1;
    onProgress?.(`Optimising… (pass ${pass})`);
    return (await encodeLevel(base, baseDpi, levels[i])).total <= budget;
  });
  const level = levels[found === -1 ? levels.length - 1 : found];
  const blob = await buildPdf((await encodeLevel(base, baseDpi, level)).pages);
  return {
    blob,
    bytes: blob.size,
    underTarget: blob.size <= targetBytes,
    pages: base.length,
    imageDpi: level.dpi,
    signed: kept.signed,
  };
}
