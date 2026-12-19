/**
 * Black-and-white PDF pages. At one bit a pixel, a page of print keeps its
 * full sharpness in far fewer KB than a colour picture of it: six typed pages
 * under 300 KB stay at 200 DPI, where JPEG pages drop to 54 (measured
 * 19 Dec 2026). Colour, photos and faint marks are lost, so the visitor
 * chooses this; it is never applied without saying so.
 */
import { firstFitting } from "./pdfImageShrink";

/** One page picture in shades of grey, and where it sits on its page (points). */
export interface GrayPage {
  gray: Uint8Array;
  width: number;
  height: number;
  pageWidth: number;
  pageHeight: number;
  x: number;
  y: number;
  drawWidth: number;
  drawHeight: number;
}

export interface BlackWhitePdf {
  blob: Blob;
  dpi: number;
  underTarget: boolean;
}

/** Sharpest first. Below 72, print breaks up and black and white has no point. */
export const BLACK_WHITE_DPI = [200, 170, 150, 130, 115, 100, 85, 72] as const;

/** Ink is anything darker than this share of the paper around it. */
const INK_RATIO = 0.75;
/** The paper's brightness is read on a grid about this many cells wide. */
const GRID = 200;
/** Dark shapes up to about twice this many cells across are ink, wider ones shade. */
const INK_REACH = 4;
/** A shadow leaves paper at least this bright next to the page's lit paper; a printed dark block is darker. */
const DARKEST_SHADE = 0.45;

/** Rec. 601 luma of RGBA pixels, over white where transparent. */
export function toGray(rgba: Uint8ClampedArray | Uint8Array): Uint8Array {
  const out = new Uint8Array(rgba.length / 4);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    const luma = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
    const alpha = rgba[p + 3] / 255;
    out[i] = Math.round(luma * alpha + 255 * (1 - alpha));
  }
  return out;
}

/** Scale down by averaging whole areas, so thin strokes and paper noise even out. */
export function shrinkGray(
  src: Uint8Array, width: number, height: number, toWidth: number, toHeight: number,
): Uint8Array {
  if (toWidth >= width && toHeight >= height) return src;
  // One axis at a time: rows first, then columns.
  const across = new Float32Array(toWidth * height);
  scaleAxis(src, across, width, toWidth, height, 1, width, 1, toWidth);
  const both = new Float32Array(toWidth * toHeight);
  scaleAxis(across, both, height, toHeight, toWidth, toWidth, 1, toWidth, 1);
  return Uint8Array.from(both, Math.round);
}

function scaleAxis(
  from: ArrayLike<number>, to: Float32Array, size: number, toSize: number, lines: number,
  step: number, line: number, toStep: number, toLine: number,
): void {
  const ratio = size / toSize;
  for (let i = 0; i < toSize; i++) {
    const start = i * ratio;
    const end = Math.min(size, start + ratio);
    for (let j = Math.floor(start); j < end; j++) {
      const weight = (Math.min(end, j + 1) - Math.max(start, j)) / (end - start);
      if (weight <= 0) continue;
      for (let l = 0; l < lines; l++) to[i * toStep + l * toLine] += from[j * step + l * line] * weight;
    }
  }
}

type Spread = "max" | "min" | "mean";

/** Replace each cell by the largest, smallest or mean value near it along one axis. */
function sweep(src: Float32Array, cols: number, rows: number, radius: number, vertical: boolean, how: Spread): Float32Array {
  const out = new Float32Array(src.length);
  const limit = vertical ? rows : cols;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const at = vertical ? y : x;
      const from = Math.max(0, at - radius);
      const to = Math.min(limit - 1, at + radius);
      let value = how === "min" ? Infinity : 0;
      for (let k = from; k <= to; k++) {
        const v = vertical ? src[k * cols + x] : src[y * cols + k];
        value = how === "mean" ? value + v : how === "max" ? Math.max(value, v) : Math.min(value, v);
      }
      out[y * cols + x] = how === "mean" ? value / (to - from + 1) : value;
    }
  }
  return out;
}

/**
 * 1 for ink, 0 for paper, judged against the paper around each pixel, so a
 * shadow across a phone photo doesn't turn half the page black.
 */
export function inkMask(gray: Uint8Array, width: number, height: number): Uint8Array {
  const cell = Math.max(1, Math.round(Math.max(width, height) / GRID));
  const cols = Math.max(1, Math.ceil(width / cell));
  const rows = Math.max(1, Math.ceil(height / cell));
  const sums = new Float32Array(cols * rows);
  const counts = new Uint32Array(cols * rows);
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / cell) * cols;
    for (let x = 0; x < width; x++) {
      const c = row + Math.floor(x / cell);
      sums[c] += gray[y * width + x];
      counts[c]++;
    }
  }
  let paper: Float32Array = sums.map((s, i) => s / counts[i]);
  // Brightest then darkest nearby cell: print and lines, being narrow, take the
  // paper's level, while a shadow wider than about 1.3 cm on A4 keeps its own,
  // so its edge doesn't become a black band.
  for (const how of ["max", "min"] as const) {
    for (const vertical of [false, true]) paper = sweep(paper, cols, rows, INK_REACH, vertical, how);
  }
  for (const vertical of [false, true]) paper = sweep(paper, cols, rows, 1, vertical, "mean");
  // A printed dark block is ink however wide it is, so light print on it keeps its edges.
  const lit = Float32Array.from(paper).sort()[Math.floor(paper.length * 0.9)];
  paper = paper.map((v) => Math.max(v, lit * DARKEST_SHADE));

  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const gy = Math.min(rows - 1, Math.max(0, (y + 0.5) / cell - 0.5));
    const y0 = Math.floor(gy);
    const y1 = Math.min(rows - 1, y0 + 1);
    const fy = gy - y0;
    for (let x = 0; x < width; x++) {
      const gx = Math.min(cols - 1, Math.max(0, (x + 0.5) / cell - 0.5));
      const x0 = Math.floor(gx);
      const x1 = Math.min(cols - 1, x0 + 1);
      const fx = gx - x0;
      const top = paper[y0 * cols + x0] * (1 - fx) + paper[y0 * cols + x1] * fx;
      const bottom = paper[y1 * cols + x0] * (1 - fx) + paper[y1 * cols + x1] * fx;
      if (gray[y * width + x] < (top * (1 - fy) + bottom * fy) * INK_RATIO) out[y * width + x] = 1;
    }
  }
  return out;
}

/**
 * Pack to one bit a pixel (1 = paper, as DeviceGray), each row led by PNG's
 * "up" filter byte: rows of print repeat, so the differences compress well.
 */
export function packRows(ink: Uint8Array, width: number, height: number): Uint8Array {
  const rowBytes = Math.ceil(width / 8);
  const out = new Uint8Array((rowBytes + 1) * height);
  let above = new Uint8Array(rowBytes);
  for (let y = 0; y < height; y++) {
    const row = new Uint8Array(rowBytes).fill(0xff);
    for (let x = 0; x < width; x++) {
      if (ink[y * width + x]) row[x >> 3] &= ~(0x80 >> (x & 7));
    }
    const at = y * (rowBytes + 1);
    out[at] = 2;
    for (let i = 0; i < rowBytes; i++) out[at + 1 + i] = (row[i] - above[i]) & 0xff;
    above = row;
  }
  return out;
}

const yieldToUi = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function build(pages: readonly GrayPage[], dpi: number, signal?: AbortSignal): Promise<Uint8Array | null> {
  const { PDFDocument, PDFName, pushGraphicsState, popGraphicsState, concatTransformationMatrix, drawObject } =
    await import("pdf-lib");
  const doc = await PDFDocument.create();
  for (const p of pages) {
    await yieldToUi();
    if (signal?.aborted) return null;
    const scale = Math.min(1, ((p.drawWidth / 72) * dpi) / p.width);
    const width = Math.max(1, Math.round(p.width * scale));
    const height = Math.max(1, Math.round(p.height * scale));
    const ink = inkMask(shrinkGray(p.gray, p.width, p.height, width, height), width, height);
    const image = doc.context.flateStream(packRows(ink, width, height), {
      Type: "XObject",
      Subtype: "Image",
      Width: width,
      Height: height,
      ColorSpace: "DeviceGray",
      BitsPerComponent: 1,
      DecodeParms: { Predictor: 15, Colors: 1, BitsPerComponent: 1, Columns: width },
    });
    const page = doc.addPage([p.pageWidth, p.pageHeight]);
    page.node.setXObject(PDFName.of("Page"), doc.context.register(image));
    page.pushOperators(
      pushGraphicsState(),
      concatTransformationMatrix(p.drawWidth, 0, 0, p.drawHeight, p.x, p.y),
      drawObject("Page"),
      popGraphicsState(),
    );
  }
  return doc.save();
}

/**
 * The sharpest black-and-white PDF at or under `targetBytes` (null: no limit).
 * Returns null only when stopped.
 */
export async function blackWhitePdf(
  pages: readonly GrayPage[],
  targetBytes: number | null,
  onProgress?: (msg: string) => void,
  signal?: AbortSignal,
): Promise<BlackWhitePdf | null> {
  const made = new Map<number, Uint8Array>();
  let pass = 0;
  const found = await firstFitting(BLACK_WHITE_DPI.length, async (i) => {
    if (signal?.aborted || (targetBytes === null && i > 0)) return true;
    pass += 1;
    onProgress?.(`Making the pages black and white… (pass ${pass})`);
    const bytes = await build(pages, BLACK_WHITE_DPI[i], signal);
    if (!bytes) return true;
    made.set(i, bytes);
    return targetBytes === null || bytes.length <= targetBytes;
  });
  if (signal?.aborted) return null;
  const index = found === -1 ? BLACK_WHITE_DPI.length - 1 : found;
  const bytes = made.get(index) ?? (await build(pages, BLACK_WHITE_DPI[index], signal));
  if (!bytes) return null;
  return {
    blob: new Blob([bytes as BlobPart], { type: "application/pdf" }),
    dpi: BLACK_WHITE_DPI[index],
    underTarget: found !== -1,
  };
}
