/**
 * The line drops after the page opens, and a part of the tool can't load. The
 * PDF tools then called a good PDF "not valid", and a good HEIC photo not a photo
 * (30 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ open: vi.fn(), edit: vi.fn(), render: vi.fn(), photosToPdf: vi.fn(), heic: vi.fn() }));
vi.mock("@/lib/pdfToImages", async (original) => ({
  ...(await original<object>()), assertPdfDecryptable: h.open, loadPdfForEditing: h.edit, pdfToCanvases: h.render, countPdfPages: async () => 1,
}));
vi.mock("@/lib/photosToPdf", () => ({ photosToPdf: h.photosToPdf }));
vi.mock("heic2any", () => { throw new Error("no line"); });
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), deviceClass: () => "phone" }));
vi.mock("@/components/site/WorkflowNextSteps", () => ({ WorkflowNextSteps: () => null }));

import { JpgToPdfTool } from "@/components/tools/JpgToPdfTool";
import { PdfCompressTool } from "@/components/tools/PdfCompressTool";

const LOST = Object.assign(new Error("Loading chunk 412 failed."), { name: "ChunkLoadError" });
let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const button = (words: string) => [...box.querySelectorAll("button")].find((b) => b.textContent?.includes(words));
const choose = async (file: File) => {
  const input = box.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
};
const pdf = new File([new Uint8Array(200_000)], "marks.pdf", { type: "application/pdf" });

beforeEach(() => {
  Object.values(h).forEach((mock) => mock.mockReset());
  vi.spyOn(console, "error").mockImplementation(() => {});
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

it("Compress PDF keeps the PDF and opens it on Try again", async () => {
  h.open.mockRejectedValueOnce(LOST).mockResolvedValue(undefined);
  await act(async () => root.render(<PdfCompressTool />));
  await choose(pdf);
  expect(box.querySelector('[role="alert"]')!.textContent).toContain("Check your connection");
  expect(box.textContent).not.toContain("valid, unencrypted");
  // Without the button that was pressed, the keyboard's place goes on to the next step.
  button("Try again")!.focus();
  await act(async () => button("Try again")!.click());
  expect(box.textContent).toContain("marks.pdf");
  expect(document.activeElement).toBe(button("Compress to 100 KB"));
  expect(box.querySelector('[role="alert"]')).toBeNull();
});

it("Compress PDF does not turn the pages into pictures because the line dropped", async () => {
  h.open.mockResolvedValue(undefined);
  h.edit.mockRejectedValue(LOST);
  await act(async () => root.render(<PdfCompressTool />));
  await choose(pdf);
  await act(async () => button("Compress to 100 KB")!.click());
  expect(box.querySelector('[role="alert"]')!.textContent).toContain("Check your connection");
  expect(h.render).not.toHaveBeenCalled();
});

it("still says when the PDF itself is damaged", async () => {
  h.open.mockRejectedValue(Object.assign(new Error("Invalid PDF structure."), { name: "InvalidPDFException" }));
  await act(async () => root.render(<PdfCompressTool />));
  await choose(pdf);
  expect(box.querySelector('[role="alert"]')!.textContent).toContain("Could not read this PDF");
  expect(button("Try again")).toBeUndefined();
});

it("JPG to PDF says it is the connection, while making and while adding a HEIC photo", async () => {
  h.photosToPdf.mockRejectedValue(LOST);
  await act(async () => root.render(<JpgToPdfTool />));
  await choose(new File(["x"], "a.jpg", { type: "image/jpeg" }));
  await act(async () => button("Make the PDF")!.click());
  expect(box.querySelector('[role="status"]')!.textContent).toContain("Check your connection");
  await choose(new File(["x"], "b.heic", { type: "image/heic" }));
  expect(box.querySelector('[role="alert"]')!.textContent).toContain("Check your connection");
  expect(box.querySelector('[role="alert"]')!.textContent).toContain("Not added: b.heic");
  expect(box.textContent).not.toContain("aren't photos");
});
