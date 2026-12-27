// @vitest-environment node
/**
 * Black-and-white PDF pages (19 Dec 2026): six typed pages under 300 KB were
 * 54-DPI colour pictures nobody could read; at one bit a pixel they keep 150+.
 */
import { describe, expect, it } from "vitest";
import { inflateSync } from "node:zlib";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { BLACK_WHITE_DPI, blackWhitePdf, inkMask, packRows, shrinkGray, toGray, type GrayPage } from "@/lib/pdfBlackWhite";
import { placeOnA4 } from "@/lib/photosToPdf";

const W = 400;
const H = 560;
/** Paper lit from bright (left) to a deep shadow (right), with a thin ink line across. */
function shadowedPage(): Uint8Array {
  const gray = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const paper = 240 - (150 * x) / W;
      gray[y * W + x] = y === 280 || y === 281 ? paper * 0.35 : paper;
    }
  return gray;
}
const page = (gray: Uint8Array, width = W, height = H): GrayPage => ({
  gray, width, height, pageWidth: 595, pageHeight: 842, x: 0, y: 0, drawWidth: 595, drawHeight: 842,
});
const pictures = async (blob: Blob) =>
  (await PDFDocument.load(await blob.arrayBuffer())).context.enumerateIndirectObjects().map(([, o]) => o)
    .filter((o): o is PDFRawStream => o instanceof PDFRawStream && o.dict.get(PDFName.of("Subtype")) === PDFName.of("Image"));
const num = (o: PDFRawStream, key: string) => Number(String(o.dict.get(PDFName.of(key))));

describe("inkMask", () => {
  it("keeps a thin line in the light and in the shadow, and no paper", () => {
    const ink = inkMask(shadowedPage(), W, H);
    for (const x of [5, 200, 395]) expect(ink[280 * W + x], `line at ${x}`).toBe(1);
    expect(ink.reduce((n, v) => n + v, 0)).toBe(2 * W);
  });

  it("doesn't turn the edge of a hard shadow into a black band", () => {
    const gray = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) gray[y * W + x] = (x < 200 ? 240 : 130) * (y % 40 < 2 ? 0.35 : 1);
    const ink = inkMask(gray, W, H);
    // A clean row between lines of print: at most a hairline where the shadow starts.
    const row = ink.subarray(20 * W, 21 * W).reduce((n, v) => n + v, 0);
    expect(row).toBeLessThanOrEqual(6);
    for (const x of [50, 350]) expect(ink[40 * W + x]).toBe(1);
  });

  it("keeps a wide dark block solid, so light print keeps its last character", () => {
    const gray = new Uint8Array(W * H).fill(240);
    for (let y = 100; y < 300; y++) for (let x = 40; x < 340; x++) gray[y * W + x] = 50;
    for (let y = 190; y < 200; y++) for (let x = 180; x < 183; x++) gray[y * W + x] = 240;
    const ink = inkMask(gray, W, H);
    for (const x of [60, 178, 184, 320]) expect(ink[195 * W + x], `block at ${x}`).toBe(1);
    expect(ink[195 * W + 181]).toBe(0);
  });

  it("keeps white print on a dark band", () => {
    const gray = new Uint8Array(W * H).fill(245);
    for (let y = 100; y < 130; y++) for (let x = 0; x < W; x++) gray[y * W + x] = x % 20 < 3 ? 245 : 40;
    const ink = inkMask(gray, W, H);
    expect(ink[115 * W + 210]).toBe(1);
    expect(ink[115 * W + 201]).toBe(0);
  });
});

it("turns transparent pixels into paper", () => {
  expect([...toGray(new Uint8Array([0, 0, 0, 0, 0, 0, 0, 255]))]).toEqual([255, 0]);
});

it("scales down by area, so a thin stroke fades instead of vanishing", () => {
  const src = new Uint8Array([255, 255, 0, 255, 255, 255, 0, 255]);
  expect([...shrinkGray(src, 4, 2, 2, 1)]).toEqual([255, 128]);
});

it("packs rows a PDF reader can undo: paper is 1, ink is 0", () => {
  const ink = new Uint8Array(20);
  ink[0] = ink[9] = ink[10] = 1;
  const rows = packRows(ink, 10, 2);
  expect(rows[0]).toBe(2);
  const first = [...rows.slice(1, 3)];
  const second = [...rows.slice(4, 6)].map((v, i) => (v + first[i]) & 0xff);
  expect(first).toEqual([0b01111111, 0b10111111]);
  expect(second).toEqual([0b01111111, 0b11111111]);
});

describe("blackWhitePdf", () => {
  it("writes one-bit pages that unpack to their full size", async () => {
    const made = (await blackWhitePdf([page(shadowedPage()), page(shadowedPage())], null))!;
    expect(made).toMatchObject({ dpi: 200, underTarget: true });
    const found = await pictures(made.blob);
    expect(found).toHaveLength(2);
    expect(num(found[0], "BitsPerComponent")).toBe(1);
    expect(num(found[0], "Width")).toBe(W);
    expect(inflateSync(found[0].contents).length).toBe((W / 8 + 1) * H);
  });

  it("gets under the limit at the sharpest size that fits, or says it didn't", async () => {
    // Random print: hard to compress, so size follows resolution.
    let seed = 7;
    const w = 1654;
    const h = 2339;
    const noise = new Uint8Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (x % 6 === 0) seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        noise[y * w + x] = seed % 5 === 0 ? 20 : 250;
      }
    const free = (await blackWhitePdf([page(noise, w, h)], null))!;
    const target = Math.round(free.blob.size * 0.6);
    const fitted = (await blackWhitePdf([page(noise, w, h)], target))!;
    expect(fitted.underTarget).toBe(true);
    expect(fitted.blob.size).toBeLessThanOrEqual(target);
    expect(fitted.dpi).toBeLessThan(200);
    const sharper = BLACK_WHITE_DPI[BLACK_WHITE_DPI.indexOf(fitted.dpi as (typeof BLACK_WHITE_DPI)[number]) - 1];
    expect(sharper).toBeGreaterThan(fitted.dpi);
    expect(await blackWhitePdf([page(noise, w, h)], 500)).toMatchObject({ underTarget: false, dpi: 72 });
  }, 60_000);

  it("stops when cancelled", async () => {
    const controller = new AbortController();
    controller.abort();
    expect(await blackWhitePdf([page(shadowedPage())], 50_000, undefined, controller.signal)).toBeNull();
  });
});

it("turns the A4 page to match the photo and keeps its shape", () => {
  const wide = placeOnA4(4000, 3000);
  expect(wide.pageWidth).toBeGreaterThan(wide.pageHeight);
  expect(wide.drawWidth / wide.drawHeight).toBeCloseTo(4 / 3);
  expect(placeOnA4(3000, 4000).pageHeight).toBeGreaterThan(800);
});
