/**
 * "2 MB" typed as the limit made a 20 KB PDF nobody could read, under "under your
 * 20 KB limit" (30 Dec 2026). MB is understood, and a bare "2" is asked about.
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ compress: vi.fn(), photosToPdf: vi.fn() }));
vi.mock("@/lib/pdfToImages", async (original) => ({ ...(await original<object>()), assertPdfDecryptable: async () => {} }));
vi.mock("@/lib/pdfCompress", async (original) => ({ ...(await original<object>()), compressPdfToTarget: h.compress }));
vi.mock("@/lib/photosToPdf", () => ({ photosToPdf: h.photosToPdf }));
vi.mock("@/lib/heic", () => ({ ensureDecodable: async (f: File) => f }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), deviceClass: () => "phone" }));
vi.mock("@/components/site/WorkflowNextSteps", () => ({ WorkflowNextSteps: () => null }));

import { CompressDocumentTool } from "@/components/tools/CompressDocumentTool";
import { JpgToPdfTool } from "@/components/tools/JpgToPdfTool";
import { PdfCompressTool } from "@/components/tools/PdfCompressTool";
import { sizeName, smallLimit } from "@/lib/pdfSizeLimit";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const button = (words: string) => [...box.querySelectorAll("button")].find((b) => b.textContent?.includes(words))!;
const tap = (words: string) => act(async () => button(words).click());
const field = () => box.querySelector<HTMLInputElement>("#pdf-compress-target, #jpg-to-pdf-limit")!;
const type = async (text: string, leave = true) => {
  await act(async () => {
    field().focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field(), text);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
  if (leave) await act(async () => field().blur());
};
const choose = async (file: File) => {
  const input = box.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
};

beforeEach(() => {
  h.compress.mockReset().mockResolvedValue({ blob: new Blob(["x"]), bytes: 1_900_000, underTarget: true, pages: 3 });
  h.photosToPdf.mockReset().mockResolvedValue({ blob: new Blob(["x"]), pages: 1, underCap: true, skipped: [], qualityReduced: false, blackWhite: false });
  Element.prototype.scrollIntoView = () => {};
  URL.createObjectURL = () => "blob:x";
  URL.revokeObjectURL = () => {};
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
});

const tools = [
  {
    name: "Compress PDF", run: "Compress to", made: () => h.compress.mock.calls.map((c) => c[1]),
    open: async () => {
      await act(async () => root.render(<PdfCompressTool />));
      await choose(new File([new Uint8Array(9_000_000)], "marks.pdf", { type: "application/pdf" }));
    },
  },
  {
    name: "JPG to PDF", run: "Make the PDF", made: () => h.photosToPdf.mock.calls.map((c) => c[1].maxKb),
    open: async () => {
      await act(async () => root.render(<JpgToPdfTool />));
      await choose(new File(["x"], "a.jpg", { type: "image/jpeg" }));
    },
  },
];

describe.each(tools)("$name", ({ run, made, open }) => {
  it("reads 2 MB as 2 MB, typed or tapped", async () => {
    await open();
    await type("2 MB");
    await tap(run);
    expect(made()).toEqual([2000]);
    expect(box.querySelector('[role="status"]')!.textContent).toMatch(/under (your )?2 MB/i);
    await tap("Under 1 MB");
    await tap(run);
    expect(made()).toEqual([2000, 1000]);
  });

  it.each([true, false])("asks about a bare 2 before making anything (box left first: %s)", async (leave) => {
    await open();
    await type("2", leave);
    await tap(run);
    expect(made()).toEqual([]);
    expect(box.textContent).toContain("The smallest limit here is 20 KB. Did you mean 2 MB?");
    await tap("Yes, 2 MB");
    expect(box.textContent).not.toContain("Did you mean");
    expect(document.activeElement).toBe(button(run));
    await tap(run);
    expect(made()).toEqual([2000]);
  });

  it("takes no for an answer", async () => {
    await open();
    await type("1.5");
    expect(box.textContent).toContain("Did you mean 1.5 MB?");
    await tap("No, 20 KB");
    await tap(run);
    expect(made()).toEqual([20]);
  });
});

it("Compress a document reads 2 MB as 2 MB too", async () => {
  await act(async () => root.render(<CompressDocumentTool />));
  const target = box.querySelector<HTMLInputElement>('input[aria-label="Custom KB target"]')!;
  await act(async () => {
    target.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(target, "2 MB");
    target.dispatchEvent(new Event("input", { bubbles: true }));
    target.blur();
  });
  expect(target.value).toBe("2000");
});

it("names sizes the way forms do", () => {
  expect([50, 1000, 1500, 1024, 10_000].map(sizeName)).toEqual(["50 KB", "1 MB", "1.5 MB", "1024 KB", "10 MB"]);
  expect(smallLimit("50", 20, 10_000)).toBeNull();
  expect(smallLimit("", 20, 10_000)).toBeNull();
  expect(smallLimit("0", 20, 10_000)).toEqual({ meantKb: null });
  expect(smallLimit("15", 20, 10_000)).toEqual({ meantKb: null });
  expect(smallLimit("0.5", 20, 10_000)).toEqual({ meantKb: 500 });
});
