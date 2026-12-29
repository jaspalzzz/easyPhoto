/**
 * While a PDF was compressed, its size buttons left the page and came back with
 * the result, so everything below the tool jumped 700 px (layout shift 0.73 on
 * a phone, 29 Dec 2026). They stay, switched off, with the progress under them.
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const engine = vi.hoisted(() => ({ finish: (() => {}) as (r: unknown) => void }));
vi.mock("@/lib/pdfCompress", async (original) => ({
  ...(await original<typeof import("@/lib/pdfCompress")>()),
  compressPdfToTarget: () => new Promise((resolve) => { engine.finish = resolve; }),
}));
vi.mock("@/lib/pdfToImages", async (original) => ({
  ...(await original<typeof import("@/lib/pdfToImages")>()),
  assertPdfDecryptable: async () => {},
}));
vi.mock("@/components/site/WorkflowNextSteps", () => ({ WorkflowNextSteps: () => null }));

import { PdfCompressTool } from "@/components/tools/PdfCompressTool";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const run = () => box.querySelector<HTMLButtonElement>("#pdf-compress-run")!;

beforeEach(async () => {
  Element.prototype.scrollIntoView = () => {};
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  await act(async () => root.render(<PdfCompressTool />));
  const input = box.querySelector<HTMLInputElement>("#pdf-compress-file-input")!;
  Object.defineProperty(input, "files", { value: [new File(["%PDF"], "marks.pdf", { type: "application/pdf" })] });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
});

it("keeps the sizes and the button on the page, switched off, until the PDF is ready", async () => {
  await act(async () => run().click());
  expect(box.textContent).toContain("Compressing");
  expect(run().matches(":disabled")).toBe(true);
  expect(box.querySelector("#pdf-compress-target")!.matches(":disabled")).toBe(true);

  await act(async () => engine.finish({
    blob: new Blob(["x"]), bytes: 90_000, pages: 1, underTarget: true, alreadyUnder: false, blackWhite: false, signed: false,
  }));
  expect(run().matches(":disabled")).toBe(false);
  expect(box.textContent).not.toContain("Compressing");
  expect(box.querySelector('[role="status"]')!.textContent).toContain("Under 100 KB");
});

it("gives the keyboard its place back, so the next Tab is Download", async () => {
  run().focus();
  await act(async () => run().click());
  // Browsers drop the focus from a switched-off button; jsdom doesn't.
  run().blur();
  await act(async () => engine.finish({
    blob: new Blob(["x"]), bytes: 90_000, pages: 1, underTarget: true, alreadyUnder: false, blackWhite: false, signed: false,
  }));
  expect(document.activeElement).toBe(run());
});
