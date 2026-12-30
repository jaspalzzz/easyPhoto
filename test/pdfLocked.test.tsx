/**
 * A locked PDF ended every PDF tool with "use a copy without a password", and no
 * way to get one (30 Dec 2026). The words now name the way, and name editing
 * restrictions only in the tools that can't take a restricted file.
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/lib/pdfToImages", async (original) => {
  const real = await original<typeof import("@/lib/pdfToImages")>();
  const locked = async () => { throw new real.PdfEncryptedError(); };
  return { ...real, assertPdfDecryptable: locked, loadPdfForEditing: locked, pdfToCanvases: locked, countPdfPages: locked };
});
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), deviceClass: () => "phone" }));
vi.mock("@/components/site/WorkflowNextSteps", () => ({ WorkflowNextSteps: () => null }));

import { PdfCompressTool } from "@/components/tools/PdfCompressTool";
import { PdfMergeTool } from "@/components/tools/PdfMergeTool";
import { PdfSplitTool } from "@/components/tools/PdfSplitTool";
import { PdfToJpgTool } from "@/components/tools/PdfToJpgTool";
import { PdfToTextTool } from "@/components/tools/PdfToTextTool";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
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

it.each([
  ["Compress PDF", PdfCompressTool, true],
  ["PDF to JPG", PdfToJpgTool, true],
  ["PDF to text", PdfToTextTool, true],
  ["Merge PDF", PdfMergeTool, false],
  ["Split PDF", PdfSplitTool, false],
])("%s says how to get a copy that opens", async (_name, Tool, readsRestricted) => {
  await act(async () => root.render(<Tool />));
  const input = box.querySelector<HTMLInputElement>('input[type="file"]')!;
  const files = [new File([new Uint8Array(200_000)], "bank.pdf", { type: "application/pdf" })];
  Object.defineProperty(input, "files", { value: files, configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  expect(box.textContent).toMatch(/Open it in your PDF app.*choose Print, then Save as PDF\. Then choose that new file here\./);
  expect(/editing restrictions/.test(box.textContent!)).toBe(!readsRestricted);
});
