/**
 * PDF compressor output (measured 10 Dec 2026): typed text used to become
 * pictures, and a 4-page scan went to 49 DPI with no warning.
 */
import { describe, expect, it, vi } from "vitest";
import { PDFDocument, PDFName, PDFRawStream, StandardFonts } from "pdf-lib";
import { LEVELS, pageLevels, renderDpi } from "@/lib/pdfCompress";
import { firstFitting, isDigitallySigned, shrinkPdfImages, stripExif } from "@/lib/pdfImageShrink";

const JPEG = (size: number) => {
  const bytes = new Uint8Array(size).map((_, i) => (i * 7919) % 251);
  bytes.set([0xff, 0xd8, 0xff, 0xda]);
  return bytes;
};

async function withPhoto(size: number, extra: Record<string, unknown> = {}) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  page.drawText("Experience certificate", { x: 50, y: 700, font: await doc.embedFont(StandardFonts.Helvetica) });
  const ref = doc.context.register(
    doc.context.stream(JPEG(size), {
      Type: "XObject", Subtype: "Image", Width: 2000, Height: 1000,
      ColorSpace: "DeviceRGB", BitsPerComponent: 8, Filter: "DCTDecode", ...extra,
    } as never),
  );
  page.node.setXObject(PDFName.of("Im1"), ref);
  return { doc: await PDFDocument.load(await doc.save()), ref };
}
const image = (doc: PDFDocument) =>
  doc.context.enumerateIndirectObjects().map(([, o]) => o)
    .find((o) => o instanceof PDFRawStream && o.dict.get(PDFName.of("Subtype")) === PDFName.of("Image")) as PDFRawStream;

describe("shrinkPdfImages", () => {
  it("shrinks only the photo and keeps the page and its text", async () => {
    const { doc } = await withPhoto(300_000);
    const out = await shrinkPdfImages(doc, 100_000, LEVELS, async () => ({ bytes: JPEG(40_000), width: 800, height: 400 }));
    expect(out!.length).toBeLessThanOrEqual(100_000);
    const back = await PDFDocument.load(out!);
    expect(back.getPageCount()).toBe(1);
    expect(back.getPage(0).node.Resources()!.lookup(PDFName.of("Font"))).toBeTruthy();
    expect(image(back).contents.length).toBe(40_000);
    expect(String(image(back).dict.get(PDFName.of("Width")))).toBe("800");
  });

  it("uses the sharpest level that fits", async () => {
    const { doc } = await withPhoto(300_000);
    // Distinct sizes per level; the third is the first under the target.
    const size = (q: number) => 40_000 + 10_000 * (LEVELS.findIndex((l) => l.quality === q) < 2 ? 10 : 2);
    const sharp = LEVELS.slice(0, 5);
    const out = await shrinkPdfImages(doc, 100_000, sharp, async (_b, _side, q) => ({
      bytes: JPEG(size(q)), width: Math.round(q * 1000), height: 9,
    }));
    const width = Number(String(image(await PDFDocument.load(out!)).dict.get(PDFName.of("Width"))));
    expect(width).toBe(LEVELS[2].quality * 1000);
  });

  it("gives up when the photos can't get small enough", async () => {
    const { doc } = await withPhoto(300_000);
    expect(await shrinkPdfImages(doc, 100_000, LEVELS, async () => ({ bytes: JPEG(250_000), width: 9, height: 9 }))).toBeNull();
  });

  it("keeps what decides where the photo shows: cut-outs, transparency, layers", async () => {
    // Losing /Mask painted a solid picture over the page's text.
    const { doc } = await withPhoto(300_000);
    const ctx = doc.context;
    const marks = ["Mask", "SMask", "OC"].map((key) => [key, ctx.register(ctx.stream(new Uint8Array(4)))] as const);
    for (const [key, ref] of marks) image(doc).dict.set(PDFName.of(key), ref);
    const out = await shrinkPdfImages(doc, 100_000, LEVELS, async () => ({ bytes: JPEG(40_000), width: 8, height: 4 }));
    const after = image(await PDFDocument.load(out!));
    expect(after.contents.length).toBe(40_000);
    for (const [key] of marks) expect(after.dict.get(PDFName.of(key)), key).toBeTruthy();
  });

  it.each([
    ["CMYK", { ColorSpace: "DeviceCMYK" }],
    ["a colour-key mask", { Mask: [0, 1, 0, 1, 0, 1] }],
    ["remapped colours", { Decode: [1, 0, 1, 0, 1, 0] }],
  ])("leaves a picture with %s alone", async (_name, extra) => {
    const { doc } = await withPhoto(300_000, extra);
    const reencode = vi.fn();
    expect(await shrinkPdfImages(doc, 100_000, LEVELS, reencode)).toBeNull();
    expect(reencode).not.toHaveBeenCalled();
  });
});

it("strips EXIF, so a browser can't rotate the picture on the page", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 4, 1, 2, 0xff, 0xdb, 0, 3, 9, 0xff, 0xda, 5, 6]);
  expect([...stripExif(jpeg)]).toEqual([0xff, 0xd8, 0xff, 0xdb, 0, 3, 9, 0xff, 0xda, 5, 6]);
});

describe("page images", () => {
  it("finds the first level that fits, or none", async () => {
    for (const first of [0, 1, 7, 16]) expect(await firstFitting(17, async (i) => i >= first)).toBe(first);
    expect(await firstFitting(17, async () => false)).toBe(-1);
  });

  it("starts every resolution at its best quality", () => {
    for (const dpi of [200, 150, 110]) expect(pageLevels(dpi)[0]).toEqual({ dpi, quality: 0.85 });
  });

  it("renders short documents sharply and long ones within a phone's memory", () => {
    expect(renderDpi(1)).toBe(200);
    const megabytes = (n: number) => (n * (8.27 * renderDpi(n)) * (11.7 * renderDpi(n)) * 4) / 1e6;
    for (let n = 1; n <= 30; n++) expect(megabytes(n)).toBeLessThan(150);
  });
});

it("knows a digitally signed PDF", async () => {
  const doc = await PDFDocument.create();
  doc.addPage();
  expect(await isDigitallySigned(doc)).toBe(false);
  doc.context.register(doc.context.obj({ Type: "Sig" }));
  expect(await isDigitallySigned(doc)).toBe(true);
});
