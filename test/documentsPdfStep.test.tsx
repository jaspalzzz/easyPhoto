import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const documentsToPdf = vi.hoisted(() => vi.fn());
vi.mock("@/lib/documentsPdf", () => ({ documentsToPdf }));

import { DocumentsPdfStep } from "@/components/tools/DocumentsPdfStep";

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  documentsToPdf.mockReset();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<DocumentsPdfStep />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const file = (name: string, type: string) => new File([new Uint8Array(4)], name, { type });
const button = (text: RegExp) => [...container.querySelectorAll("button")].find((b) => text.test(b.textContent ?? ""));

function choose(files: File[]) {
  const input = container.querySelector('input[aria-label="Choose documents"]') as HTMLInputElement;
  Object.defineProperty(input, "files", { value: files, configurable: true });
  act(() => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function make() {
  await act(async () => {
    button(/Make the PDF/)!.click();
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

const blob = (bytes: number) => new Blob([new Uint8Array(bytes)], { type: "application/pdf" });

describe("DocumentsPdfStep", () => {
  it("says which files were not added instead of dropping them quietly", () => {
    choose([file("marks.pdf", "application/pdf"), file("note.docx", "application/msword")]);
    expect(container.textContent).toContain("Not added, because only photos and PDFs can go in: note.docx");
    expect(container.querySelectorAll("li")).toHaveLength(1);
  });

  it("offers an over-limit PDF only as a plainly labelled lowest-quality copy", async () => {
    documentsToPdf.mockResolvedValue({
      blob: blob(44_000), pages: 4, underCap: false, problem: "The PDF couldn't get under 5 KB. Try a larger limit or fewer pages.",
      skipped: [], flattened: true, qualityReduced: false,
    });
    const limit = container.querySelector("#documents-pdf-limit") as HTMLInputElement;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(limit, "5");
      limit.dispatchEvent(new Event("input", { bubbles: true }));
    });
    choose([file("big.pdf", "application/pdf")]);
    await make();
    const status = container.querySelector('[role="status"]')!;
    expect(status.textContent).toContain("couldn't get under 5 KB");
    expect(status.textContent).toContain("at the lowest quality");
    expect(status.textContent).not.toContain("To fit");
    expect(button(/Download anyway/)?.textContent).toContain("over 5 KB");
    expect(button(/Download the PDF/)).toBeUndefined();
  });

  it("shows a PDF that fits with its size and the picture note", async () => {
    documentsToPdf.mockResolvedValue({
      blob: blob(180_000), pages: 3, underCap: true, problem: null, skipped: [], flattened: true, qualityReduced: false,
    });
    choose([file("a.jpg", "image/jpeg"), file("b.pdf", "application/pdf")]);
    await make();
    const status = container.querySelector('[role="status"]')!;
    expect(status.textContent).toContain("3 pages");
    expect(status.textContent).toContain("To fit, each page was saved as a picture");
    expect(button(/Download the PDF/)).toBeDefined();
  });

  it("keeps the status region in the page before anything happens", () => {
    expect(container.querySelector('[role="status"]')).not.toBeNull();
  });

  it("can be cancelled while it works, and ignores the late result", async () => {
    let finish: (v: unknown) => void = () => {};
    documentsToPdf.mockImplementation(() => new Promise((r) => (finish = r)));
    choose([file("a.pdf", "application/pdf")]);
    await act(async () => {
      button(/Make the PDF/)!.click();
    });
    expect(button(/Making the PDF/)?.getAttribute("aria-disabled")).toBe("true");
    act(() => button(/^Cancel$/)!.click());
    expect(button(/Make the PDF/)).toBeDefined();
    await act(async () => {
      finish({ blob: blob(10), pages: 1, underCap: true, problem: null, skipped: [], flattened: false, qualityReduced: false });
    });
    expect(button(/Download the PDF/)).toBeUndefined();
  });
});
