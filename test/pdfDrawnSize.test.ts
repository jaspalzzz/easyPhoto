/**
 * A typed form with one large face photo lost all its text under 100 KB: the
 * photo was sized as if it filled the sheet, never fitted, and the pages became
 * pictures (30 Dec 2026). A photo now needs only the pixels for the size it is
 * drawn at. Scans that fill the page keep the old rule to the pixel.
 */
import { describe, expect, it, vi } from "vitest";
import { PDFDocument, PDFName, type PDFRef, StandardFonts } from "pdf-lib";
import { LEVELS, READABLE_DPI } from "@/lib/pdfCompress";
import { drawnInches, readContent } from "@/lib/pdfDrawnSize";
import { shrinkPdfImages } from "@/lib/pdfImageShrink";

const A4: [number, number] = [595.28, 841.89];
const JPEG = (size: number) => {
  const bytes = new Uint8Array(size).map((_, i) => (i * 7919) % 251);
  bytes.set([0xff, 0xd8, 0xff, 0xda]);
  return bytes;
};
const jpeg = (doc: PDFDocument, width: number, height: number, size = 400_000) =>
  doc.context.register(doc.context.stream(JPEG(size), {
    Type: "XObject", Subtype: "Image", Width: width, Height: height,
    ColorSpace: "DeviceRGB", BitsPerComponent: 8, Filter: "DCTDecode",
  } as never));
const form = (doc: PDFDocument, content: string, resources?: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  doc.context.register(doc.context.flateStream(content, { Type: "XObject", Subtype: "Form", BBox: [0, 0, 9, 9], ...(resources ? { Resources: resources } : {}), ...extra } as never));
const addPage = (doc: PDFDocument, content: string, xobjects: Record<string, PDFRef>, size = A4) => {
  const page = doc.addPage(size);
  for (const [name, ref] of Object.entries(xobjects)) page.node.setXObject(PDFName.of(name), ref);
  page.node.set(PDFName.of("Contents"), doc.context.register(doc.context.flateStream(content)));
  return page;
};
const same = () => 1;

describe("drawnInches", () => {
  it("reads the size a picture is drawn at, and the largest of several", async () => {
    const doc = await PDFDocument.create();
    const photo = jpeg(doc, 1500, 2000);
    addPage(doc, "q 81 0 0 108 400 600 cm /P Do Q", { P: photo });
    addPage(doc, "q 162 0 0 216 40 60 cm /P Do Q q 54 0 0 72 0 0 cm /P Do Q", { P: photo });
    expect((await drawnInches(doc, same)).get(photo)).toBeCloseTo(3);
  });

  it("follows nested scales, forms, turns and stretching", async () => {
    const doc = await PDFDocument.create();
    const photo = jpeg(doc, 1000, 1000);
    // 0.5 x 2 x 144 pt = 2 inches, turned a quarter, half as high as wide.
    const inner = form(doc, "q 0 144 -72 0 0 0 cm /P Do Q", { XObject: { P: photo } }, { Matrix: [2, 0, 0, 2, 5, 5] });
    addPage(doc, "q .5 0 0 .5 10 10 cm /F Do Q", { F: inner });
    expect((await drawnInches(doc, same)).get(photo)).toBeCloseTo(2);
  });

  it("is not misled by text, comments or inline picture data that look like commands", async () => {
    const doc = await PDFDocument.create();
    const photo = jpeg(doc, 1000, 1000);
    addPage(doc, [
      "% 9 0 0 9 0 0 cm",
      "BT (a \\) 9 0 0 9 0 0 cm \\( (b) q) Tj <</X (>>)>> BDC [(q) 3 <71>] TJ ET",
      "q 9 0 0 9 0 0 cm BI /W 1 /H 1 ID \x01 EI \x02\x03 cm Q EI Q",
      "q 72 0 0 72 0 0 cm /P Do Q",
    ].join("\n"), { P: photo });
    expect((await drawnInches(doc, same)).get(photo)).toBeCloseTo(1);
  });

  it("says nothing about a picture that something unread also uses", async () => {
    const doc = await PDFDocument.create();
    const shared = jpeg(doc, 1000, 1000);
    const alone = jpeg(doc, 1000, 1000);
    addPage(doc, "q 72 0 0 72 0 0 cm /S Do /A Do Q", { S: shared, A: alone });
    // A form field's look, drawn outside the page content.
    form(doc, "q 500 0 0 500 0 0 cm /S Do Q", { XObject: { S: shared } });
    const sizes = await drawnInches(doc, same);
    expect(sizes.has(shared)).toBe(false);
    expect(sizes.get(alone)).toBeCloseTo(1);
  });

  it("reads page content in pieces as one", () => {
    const seen: string[] = [];
    readContent(new TextEncoder().encode("q 1 0 0 1 0 0 cm/Im0 Do Q"), (op, numbers, name) => seen.push(`${op}${numbers.length}${name}`));
    expect(seen).toEqual(["q0", "cm6", "Do0Im0", "Q0"]);
  });
});

/** As a JPEG encoder does: bytes follow the pixels and the quality. */
const encoder = (ratio: number, sides: number[] = []) => vi.fn(async (_b: Uint8Array, side: number, quality: number) => {
  sides.push(side);
  return { bytes: JPEG(Math.round(side * side * ratio * quality * 0.18)), width: Math.round(side * ratio), height: side };
});
const levels = LEVELS.filter((l) => l.dpi >= READABLE_DPI);

describe("shrinkPdfImages", () => {
  it("keeps a typed form's text when only its face photo is too large", async () => {
    const made = await PDFDocument.create();
    const photo = jpeg(made, 1652, 2124);
    addPage(made, "BT /F1 9 Tf 60 700 Td (Roll number 1234) Tj ET q 110 0 0 140 430 620 cm /P Do Q", { P: photo })
      .node.setFontDictionary(PDFName.of("F1"), (await made.embedFont(StandardFonts.Helvetica)).ref);
    const doc = await PDFDocument.load(await made.save());
    const sides: number[] = [];
    const out = await shrinkPdfImages(doc, 50_000, levels, encoder(0.78, sides));
    expect(out!.length).toBeLessThanOrEqual(50_000);
    // The one kept has at least the pixels of a 200 DPI print of 140 pt.
    const image = (await PDFDocument.load(out!)).context.enumerateIndirectObjects()
      .map(([, o]) => o as { dict?: { get(k: PDFName): unknown } })
      .find((o) => o.dict?.get(PDFName.of("Subtype")) === PDFName.of("Image"))!;
    expect(Number(String(image.dict!.get(PDFName.of("Height"))))).toBeGreaterThanOrEqual((140 / 72) * 200);
  });

  it("asks for the same pixels as ever for a scan that fills the page", async () => {
    const made = await PDFDocument.create();
    addPage(made, "q 595.28 0 0 841.89 0 0 cm /P Do Q", { P: jpeg(made, 2480, 3508) });
    const sides: number[] = [];
    await shrinkPdfImages(await PDFDocument.load(await made.save()), 20_000, levels, encoder(0.7, sides));
    const allowed = levels.map((l) => Math.round((841.89 / 72) * l.dpi));
    expect(sides.filter((s) => !allowed.includes(s))).toEqual([]);
    // No second round for it either: that is only time on a slow phone.
    expect(sides.length).toBeLessThanOrEqual(4);
  });

  it("falls back to the page's size when the page content can't be read", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const made = await PDFDocument.create();
    const page = addPage(made, "q 72 0 0 72 0 0 cm /P Do Q", { P: jpeg(made, 1000, 1000) });
    page.node.set(PDFName.of("Contents"), made.context.register(made.context.stream("xx", { Filter: "Crypt" })));
    const doc = await PDFDocument.load(await made.save());
    expect(await shrinkPdfImages(doc, 20_000, levels, encoder(1))).toBeNull();
  });
});
