/** What the two PDF tools tell the visitor about the file they just made. */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const photosToPdf = vi.hoisted(() => vi.fn());
vi.mock("@/lib/photosToPdf", () => ({ photosToPdf }));
vi.mock("@/lib/heic", () => ({ ensureDecodable: async (f: File) => f }));
vi.mock("@/components/site/WorkflowNextSteps", () => ({ WorkflowNextSteps: () => null }));

import { JpgToPdfTool } from "@/components/tools/JpgToPdfTool";
import { PdfCompressResultPanel } from "@/components/tools/PdfCompressResultPanel";
import type { PdfCompressResult } from "@/lib/pdfCompress";

let root: Root;
let box: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
  Element.prototype.scrollIntoView = vi.fn(); // not in jsdom
  photosToPdf.mockReset();
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
});
const button = (text: RegExp) =>
  [...box.querySelectorAll("button")].find((b) => text.test(b.getAttribute("aria-label") ?? b.textContent ?? ""));
const click = (text: RegExp) => act(async () => button(text)!.click());

describe("compressor result", () => {
  const show = (over: Partial<PdfCompressResult>) => {
    const result: PdfCompressResult = { blob: new Blob(["x"]), bytes: 90_000, underTarget: true, pages: 3, ...over };
    act(() => root.render(
      <PdfCompressResultPanel result={result} originalBytes={900_000} targetKb={100} onDownload={() => {}} onBlackWhite={() => {}} />,
    ));
    return box.textContent!;
  };

  it("warns about blurry print and offers black and white", () => {
    expect(show({ imageDpi: 60 })).toMatch(/hard to read/);
    expect(box.textContent).toMatch(/white print on a coloured band/);
    expect(button(/Make it black and white/)).toBeTruthy();
  });
  it("says colour is gone, and stops offering it", () => {
    expect(show({ imageDpi: 150, blackWhite: true })).toMatch(/Colour is gone/);
    expect(button(/Make it black and white/)).toBeUndefined();
  });
  it("says one thing when the PDF can't get smaller: what the visitor's own file is", () => {
    // 25 typed pages, 87 KB: "the smallest is 335 KB", then an offer of black and white at 677 KB.
    const text = show({ underTarget: false, bytes: 1_300_000, imageDpi: 32 });
    expect(text).toMatch(/Couldn't reach 100 KB. Your PDF is 878.91 KB, and this tool can't make it smaller\./);
    expect(text).not.toMatch(/the smallest is|pictures/);
    expect(button(/./)).toBeUndefined();
    expect(show({ underTarget: false, bytes: 1_300_000, imageDpi: 72, blackWhite: true })).toMatch(/and black and white doesn't make it smaller/);
  });
  it("never calls a file over the limit a success", () => {
    const text = show({ underTarget: false, bytes: 140_000, imageDpi: 32 });
    expect(text).toMatch(/Couldn't reach 100 KB/);
    expect(button(/Download anyway/)).toBeTruthy();
  });
});

describe("JPG to PDF", () => {
  const addPhotos = async () => {
    act(() => root.render(<JpgToPdfTool />));
    const input = box.querySelector<HTMLInputElement>("input[type=file]")!;
    const files = ["a.jpg", "b.jpg", "c.jpg"].map((n) => new File(["x"], n, { type: "image/jpeg" }));
    Object.defineProperty(input, "files", { value: files, configurable: true });
    await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
  };

  it("makes the pages in the order shown, under the limit chosen", async () => {
    photosToPdf.mockResolvedValue({ blob: new Blob(["pdf"]), pages: 3, underCap: true, skipped: [], qualityReduced: false, blackWhite: false });
    await addPhotos();
    await click(/Move page 3 earlier/);
    await click(/Under 100 KB/);
    await click(/Make the PDF/);
    const [files, options] = photosToPdf.mock.calls[0];
    expect(files.map((f: File) => f.name)).toEqual(["a.jpg", "c.jpg", "b.jpg"]);
    expect(options).toEqual({ maxKb: 100, blackWhite: false });
    expect(box.textContent).toMatch(/under your 100 KB limit/);
  });

  it("stays ready after Cancel, though the page being made still reports", async () => {
    let late: (message: string) => void = () => {};
    let end = () => {};
    photosToPdf.mockImplementation((_files, _options, onProgress) => {
      late = onProgress;
      return new Promise((resolve) => { end = () => resolve({ blob: null, pages: 0, underCap: false, skipped: [], qualityReduced: false, blackWhite: false }); });
    });
    await addPhotos();
    await click(/Make the PDF/);
    await act(async () => late("Page 1 of 3…"));
    expect(box.textContent).toMatch(/Page 1 of 3/);
    await click(/Cancel/);
    await act(async () => late("Page 2 of 3…"));
    await act(async () => end());
    expect(box.textContent).not.toMatch(/Page 2 of 3/);
    expect(button(/Make the PDF \(3 pages\)/)).toBeTruthy();
    expect(button(/Cancel/)).toBeUndefined();
  });

  it("drops the result when the limit changes, so it can't claim the wrong one", async () => {
    photosToPdf.mockResolvedValue({ blob: new Blob(["pdf"]), pages: 3, underCap: true, skipped: [], qualityReduced: false, blackWhite: false });
    await addPhotos();
    await click(/Under 200 KB/);
    await click(/Make the PDF/);
    expect(button(/Download PDF/)).toBeTruthy();
    await click(/Under 100 KB/);
    expect(button(/Download PDF/)).toBeUndefined();
  });

  it("says when the PDF is over the limit and offers black and white", async () => {
    photosToPdf.mockResolvedValue({ blob: new Blob(["pdf"]), pages: 3, underCap: false, skipped: [], qualityReduced: true, blackWhite: false });
    await addPhotos();
    await click(/Under 100 KB/);
    await click(/Make the PDF/);
    expect(box.textContent).toMatch(/over your 100 KB limit/);
    await click(/Try black and white/);
    expect(photosToPdf.mock.calls[1][1]).toEqual({ maxKb: 100, blackWhite: true });
  });

  it("warns when colour pages are too small to read, even at good JPEG quality", async () => {
    photosToPdf.mockResolvedValue({ blob: new Blob(["pdf"]), pages: 3, underCap: true, skipped: [], qualityReduced: false, dpi: 21, blackWhite: false });
    await addPhotos();
    await click(/Under 100 KB/);
    await click(/Make the PDF/);
    expect(box.textContent).toMatch(/hard to read/);
    expect(button(/Try black and white/)).toBeTruthy();
  });

  const typeLimit = (text: string | null) => act(async () => {
    const field = box.querySelector<HTMLInputElement>("#jpg-to-pdf-limit")!;
    field.focus();
    if (text !== null) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, text);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    }
    field.blur();
  });

  it("keeps 'No limit' and the finished PDF when the size box is only tapped", async () => {
    photosToPdf.mockResolvedValue({ blob: new Blob(["pdf"]), pages: 3, underCap: true, skipped: [], qualityReduced: false, blackWhite: false });
    await addPhotos();
    await click(/Make the PDF/);
    await typeLimit(null);
    expect(button(/Download PDF/)).toBeTruthy();
    expect(button(/No limit/)!.getAttribute("aria-pressed")).toBe("true");
    // The number the box starts with, typed: that is a choice.
    await typeLimit("200 ");
    expect(button(/Download PDF/)).toBeUndefined();
    await click(/Make the PDF/);
    expect(photosToPdf.mock.calls.map((call) => call[1].maxKb)).toEqual([null, 200]);
  });

  // The box showed 200 with No limit on: the visitor saw the right number and got 641 KB.
  it("the size box is empty until a limit is set, and again without one", async () => {
    photosToPdf.mockResolvedValue({ blob: new Blob(["pdf"]), pages: 3, underCap: true, skipped: [], qualityReduced: false, blackWhite: false });
    await addPhotos();
    const field = box.querySelector<HTMLInputElement>("#jpg-to-pdf-limit")!;
    const pressed = (words: RegExp) => button(words)!.getAttribute("aria-pressed");
    expect([field.value, field.placeholder]).toEqual(["", "e.g. 200"]);
    await typeLimit("x");
    expect([field.value, pressed(/No limit/)]).toEqual(["", "true"]);
    await typeLimit("150");
    expect([field.value, pressed(/No limit/)]).toEqual(["150", "false"]);
    await click(/No limit/);
    expect(field.value).toBe("");
    await click(/Under 300 KB/);
    expect(field.value).toBe("300");
    await typeLimit("");
    expect(field.value).toBe("300"); // the limit that was chosen stays
    await click(/No limit/);
    // A number typed by mistake and deleted again is no limit.
    await act(async () => {
      field.focus();
      for (const text of ["5", ""]) {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, text);
        field.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    await act(async () => field.blur());
    expect([field.value, pressed(/No limit/)]).toEqual(["", "true"]);
    expect(box.textContent).not.toMatch(/smallest/);
    await click(/Make the PDF/);
    expect(photosToPdf.mock.calls.map((call) => call[1].maxKb)).toEqual([null]);
  });

  it("without a limit, says the photo is small and offers nothing that can't help", async () => {
    photosToPdf.mockResolvedValue({ blob: new Blob(["pdf"]), pages: 3, underCap: true, skipped: [], qualityReduced: false, dpi: 60, blackWhite: false });
    await addPhotos();
    await click(/Make the PDF/);
    expect(box.textContent).toMatch(/At least one photo is small, so small print may be hard to read\. Take a closer or clearer photo/);
    expect(box.textContent).not.toMatch(/A larger limit/);
    expect(button(/Try black and white/)).toBeUndefined();
  });
});
