import { beforeEach, describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";

const buildPdf = vi.hoisted(() => vi.fn());
const imagesToPdf = vi.hoisted(() => vi.fn());
const compressPdfToTarget = vi.hoisted(() => vi.fn());
const loadPdfForEditing = vi.hoisted(() => vi.fn());

vi.mock("@/lib/bulkProcess", () => ({ buildPdf }));
vi.mock("@/lib/imagesToPdf", () => ({ imagesToPdf }));
vi.mock("@/lib/pdfCompress", () => ({ compressPdfToTarget }));
vi.mock("@/lib/pdfToImages", async () => {
  class PdfEncryptedError extends Error {}
  class PdfTooLargeError extends Error {
    constructor(public readonly totalPages: number, public readonly maxPages: number) {
      super("too large");
    }
  }
  return { loadPdfForEditing, PdfEncryptedError, PdfTooLargeError };
});

import { documentsToPdf, DOCUMENT_PROBLEMS } from "@/lib/documentsPdf";
import { PdfEncryptedError, PdfTooLargeError } from "@/lib/pdfToImages";

async function pdfWithPages(n: number, padChars = 0): Promise<PDFDocument> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < n; i++) {
    const page = doc.addPage([200, 200]);
    // Random page text, so the joined PDF is really over a small limit
    // (copyPages copies page content, not document metadata).
    if (padChars) {
      const text = Array.from({ length: padChars }, () => Math.random().toString(36).charAt(2)).join("");
      page.drawText(text, { x: 0, y: 100, size: 4 });
    }
  }
  return doc;
}

const image = (name: string) => new File([new Uint8Array(8)], name, { type: "image/jpeg" });
const pdf = (name: string) => new File([new Uint8Array(8)], name, { type: "application/pdf" });

beforeEach(() => {
  vi.clearAllMocks();
  // jsdom's Blob has no arrayBuffer(); the browser's does.
  imagesToPdf.mockImplementation(async () => {
    const bytes = await (await pdfWithPages(1)).save();
    return { arrayBuffer: async () => bytes.buffer };
  });
});

describe("documentsToPdf", () => {
  it("sends images-only batches to the bulk PDF builder with the limit", async () => {
    buildPdf.mockResolvedValue({ blob: new Blob(["x"]), pages: 2, ok: true, problem: null, skipped: [], qualityReduced: false });
    const made = await documentsToPdf([image("a.jpg"), image("b.jpg")], 200);
    expect(buildPdf.mock.calls[0][1]).toMatchObject({ output: "pdf", maxKb: 200 });
    expect(made).toMatchObject({ pages: 2, underCap: true, flattened: false });
  });

  it("uses document wording when photos alone can't fit", async () => {
    buildPdf.mockResolvedValue({ blob: new Blob(["x"]), pages: 2, ok: false, problem: "bulk wording", skipped: [], qualityReduced: true });
    const made = await documentsToPdf([image("a.jpg")], 5);
    expect(made.underCap).toBe(false);
    expect(made.problem).toBe(DOCUMENT_PROBLEMS.overCap(5));
  });

  it("joins PDFs and images in order without re-rendering when already under the limit", async () => {
    loadPdfForEditing.mockResolvedValue(await pdfWithPages(3));
    const made = await documentsToPdf([image("photo.jpg"), pdf("marksheet.pdf")], 500);
    expect(made.pages).toBe(4);
    expect(made.underCap).toBe(true);
    expect(made.flattened).toBe(false);
    expect(compressPdfToTarget).not.toHaveBeenCalled();
  });

  it("re-renders smaller when over the limit and says the text is now pictures", async () => {
    loadPdfForEditing.mockResolvedValue(await pdfWithPages(2, 4000));
    compressPdfToTarget.mockResolvedValue({ blob: new Blob(["small"]), bytes: 5, underTarget: true, pages: 2, imageDpi: 150 });
    const made = await documentsToPdf([pdf("big.pdf")], 1);
    expect(compressPdfToTarget).toHaveBeenCalledWith(expect.any(File), 1);
    expect(made).toMatchObject({ underCap: true, flattened: true, problem: null });
  });

  it("doesn't say the text became pictures when it was kept", async () => {
    loadPdfForEditing.mockResolvedValue(await pdfWithPages(2, 4000));
    compressPdfToTarget.mockResolvedValue({ blob: new Blob(["small"]), bytes: 5, underTarget: true, pages: 2 });
    expect((await documentsToPdf([pdf("big.pdf")], 1)).flattened).toBe(false);
  });

  it("never hands back an over-limit PDF without saying so", async () => {
    loadPdfForEditing.mockResolvedValue(await pdfWithPages(2, 4000));
    compressPdfToTarget.mockResolvedValue({ blob: new Blob(["still big"]), bytes: 9, underTarget: false, pages: 2 });
    const made = await documentsToPdf([pdf("big.pdf")], 1);
    expect(made.underCap).toBe(false);
    expect(made.problem).toBe(DOCUMENT_PROBLEMS.overCap(1));
  });

  it("names a locked PDF", async () => {
    loadPdfForEditing.mockRejectedValue(new PdfEncryptedError());
    const made = await documentsToPdf([pdf("aadhaar.pdf")], 200);
    expect(made.blob).toBeNull();
    expect(made.problem).toBe(DOCUMENT_PROBLEMS.locked("aadhaar.pdf"));
  });

  it("explains the page limit instead of dropping pages", async () => {
    loadPdfForEditing.mockResolvedValue(await pdfWithPages(2, 4000));
    compressPdfToTarget.mockRejectedValue(new PdfTooLargeError(42, 30));
    const made = await documentsToPdf([pdf("all.pdf")], 1);
    expect(made.blob).toBeNull();
    expect(made.problem).toBe(DOCUMENT_PROBLEMS.tooManyPages(42, 30));
  });

  it("leaves out unreadable files and lists them", async () => {
    loadPdfForEditing.mockResolvedValue(await pdfWithPages(1));
    imagesToPdf.mockRejectedValueOnce(new Error("bad"));
    const made = await documentsToPdf([image("broken.jpg"), pdf("ok.pdf")], 500);
    expect(made.skipped).toEqual(["broken.jpg"]);
    expect(made.pages).toBe(1);
  });

  it("says so when nothing could be read", async () => {
    loadPdfForEditing.mockRejectedValue(new Error("corrupt"));
    const made = await documentsToPdf([pdf("bad.pdf")], 500);
    expect(made.blob).toBeNull();
    expect(made.problem).toBe(DOCUMENT_PROBLEMS.nothingReadable);
  });
});
