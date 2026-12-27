/**
 * Photos → one PDF, a page each, for /tools/jpg-to-pdf/. With a limit the
 * result is checked against it: colour pages come from the bulk PDF builder,
 * black-and-white ones from lib/pdfBlackWhite.ts. Runs in the browser.
 */
import { DEFAULT_BULK_SETTINGS } from "./bulk";
import { buildPdf } from "./bulkProcess";
import { ensureDecodable } from "./heic";
import { imageToCanvas } from "./imaging";
import { blackWhitePdf, toGray, type GrayPage } from "./pdfBlackWhite";
import { loadImageFromFile } from "./pipeline";
import { kbCapBytes } from "./utils";

/** A4 in points, with the same 10 mm margin as the colour pages. */
const A4 = { short: 595.28, long: 841.89 };
const MARGIN = 28.35;
/** A4 at 200 DPI is 2,339 px long; more pixels only cost memory. */
const MAX_EDGE = 2400;

export interface PhotosPdfResult {
  /** Null when stopped, or when no photo could be read. */
  blob: Blob | null;
  pages: number;
  /** At or under the limit; always true without one. */
  underCap: boolean;
  /** Photos left out because they couldn't be read. */
  skipped: string[];
  /** Colour pages whose quality had to drop a lot. */
  qualityReduced: boolean;
  /** Sharpness of the least sharp page. */
  dpi?: number;
  blackWhite: boolean;
}

/** Where a photo sits on an A4 page turned to match it. */
export function placeOnA4(width: number, height: number): Omit<GrayPage, "gray" | "width" | "height"> {
  const wide = width >= height;
  const pageWidth = wide ? A4.long : A4.short;
  const pageHeight = wide ? A4.short : A4.long;
  const fit = Math.min((pageWidth - 2 * MARGIN) / width, (pageHeight - 2 * MARGIN) / height);
  const drawWidth = width * fit;
  const drawHeight = height * fit;
  return { pageWidth, pageHeight, drawWidth, drawHeight, x: (pageWidth - drawWidth) / 2, y: (pageHeight - drawHeight) / 2 };
}

async function readGray(file: File): Promise<GrayPage> {
  const { image, size, url } = await loadImageFromFile(await ensureDecodable(file));
  try {
    const scale = Math.min(1, MAX_EDGE / Math.max(size.width, size.height));
    const width = Math.max(1, Math.round(size.width * scale));
    const height = Math.max(1, Math.round(size.height * scale));
    const canvas = imageToCanvas(image, width, height, "#ffffff");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not acquire 2D canvas context.");
    const gray = toGray(ctx.getImageData(0, 0, width, height).data);
    canvas.width = 0; // release the pixels now, not at the next GC
    return { gray, width, height, ...placeOnA4(width, height) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function photosToPdf(
  files: readonly File[],
  { maxKb, blackWhite }: { maxKb: number | null; blackWhite: boolean },
  onProgress: (msg: string) => void = () => {},
  signal?: AbortSignal,
): Promise<PhotosPdfResult> {
  if (!blackWhite) {
    const made = await buildPdf(
      files,
      { ...DEFAULT_BULK_SETTINGS, output: "pdf", maxKb },
      ({ done, total }) => onProgress(`Page ${Math.min(done + 1, total)} of ${total}…`),
      signal,
    );
    return { blob: made.blob, pages: made.pages, underCap: made.ok, skipped: made.skipped, qualityReduced: made.qualityReduced, dpi: made.lowestDpi, blackWhite: false };
  }

  const pages: GrayPage[] = [];
  const skipped: string[] = [];
  const nothing = { blob: null, pages: 0, underCap: false, skipped, qualityReduced: false, blackWhite: true };
  for (const [index, file] of files.entries()) {
    if (signal?.aborted) return nothing;
    onProgress(`Page ${index + 1} of ${files.length}…`);
    try {
      pages.push(await readGray(file));
    } catch (error) {
      console.error("[photos-pdf] could not read a photo", error);
      skipped.push(file.name);
    }
  }
  if (pages.length === 0) return nothing;
  const made = await blackWhitePdf(pages, maxKb === null ? null : kbCapBytes(maxKb), onProgress, signal);
  if (!made) return nothing;
  // A small photo can't be sharper than its own pixels.
  const dpi = Math.min(made.dpi, ...pages.map((p) => p.width / (p.drawWidth / 72)));
  return { blob: made.blob, pages: pages.length, underCap: made.underTarget, skipped, qualityReduced: false, dpi, blackWhite: true };
}
