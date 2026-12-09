/**
 * /tools/photo-signature-merge/ on a phone: the merged file has to come out
 * without hunting for buttons. At 390 × 844 the "Merge into one image" button
 * sat at 901 px, below the first screen, and after it Download sat at 1373 px
 * under a tall preview (9 Dec 2026). Now the tool merges as soon as both
 * images are in, and the result, with Download above its preview, comes
 * straight after the two upload boxes.
 */
import * as fs from "node:fs";
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let loads = 0;
vi.mock("@/lib/heic", () => ({ ensureDecodable: vi.fn(async (file: File) => file) }));
vi.mock("@/lib/pipeline", () => ({
  loadImageFromFile: vi.fn(async () => ({
    image: document.createElement("img"),
    size: { width: 600, height: 800 },
    url: `blob:image-${++loads}`,
  })),
}));
vi.mock("@/lib/paperFlatten", () => ({ whitenPaperOnCanvas: vi.fn() }));
vi.mock("@/lib/signature", () => ({
  trimToContent: vi.fn((canvas: HTMLCanvasElement) => ({ canvas })),
}));
vi.mock("@/lib/jpegDensity", () => ({ setBlobDensityDpi: vi.fn(async (b: Blob) => b) }));
vi.mock("@/lib/compress", () => ({
  compressToCap: vi.fn(async () => ({ blob: new Blob([new Uint8Array(10)]), bytes: 10, underCap: true })),
}));
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), deviceClass: () => "mobile" }));
vi.mock("@/components/site/WorkflowNextSteps", () => ({ WorkflowNextSteps: () => null }));

import { PhotoSignatureMergeTool } from "@/components/tools/PhotoSignatureMergeTool";

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  loads = 0;
  // jsdom has no canvas or image decoding: a 2D context that draws nothing,
  // toBlob that returns a small JPEG-typed blob, and a 560 × 692 bitmap.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect: () => {},
    drawImage: () => {},
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (cb: BlobCallback) {
    cb(new Blob([new Uint8Array(70_000)], { type: "image/jpeg" }));
  });
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 560, height: 692, close: () => {} })));
  URL.createObjectURL = vi.fn(() => "blob:result");
  URL.revokeObjectURL = vi.fn();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const image = (name: string) => new File([new Uint8Array(4)], name, { type: "image/jpeg" });

async function pick(index: number, file: File) {
  const input = container.querySelectorAll('input[type="file"]')[index] as HTMLInputElement;
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

const buttonByText = (re: RegExp) =>
  Array.from(container.querySelectorAll("button")).find((b) => re.test(b.textContent ?? ""));

describe("PhotoSignatureMergeTool", () => {
  it("keeps the static HTML the same: two upload boxes, no result, no settings", () => {
    const html = renderToStaticMarkup(<PhotoSignatureMergeTool />);
    expect(html).toContain("Your photo");
    expect(html).toContain("Your signature");
    expect(html).not.toContain("Merged result");
    expect(html).not.toContain("Merge into one image");
  });

  it("merges as soon as both images are in, without the Merge button", async () => {
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.jpg"));
    expect(buttonByText(/Download JPG/)).toBeUndefined();
    await pick(1, image("signature.jpg"));
    await vi.waitFor(() => expect(buttonByText(/Download JPG/)).toBeDefined());
    expect(container.textContent).toContain("560 × 692 px");
  });

  it("puts the result after the upload boxes and before the settings, Download above the preview", async () => {
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.jpg"));
    await pick(1, image("signature.jpg"));
    await vi.waitFor(() => expect(buttonByText(/Download JPG/)).toBeDefined());
    const html = container.innerHTML;
    const signatureBox = html.indexOf("Your signature");
    const download = html.indexOf("Download JPG");
    const preview = html.indexOf('alt="Merged photo and signature"');
    const settings = html.indexOf(">Layout<");
    expect(signatureBox).toBeGreaterThan(0);
    expect(download).toBeGreaterThan(signatureBox);
    expect(download).toBeLessThan(preview);
    expect(preview).toBeLessThan(settings);
  });

  it("waits for the button after a setting changes", async () => {
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.jpg"));
    await pick(1, image("signature.jpg"));
    await vi.waitFor(() => expect(buttonByText(/Download JPG/)).toBeDefined());
    await act(async () => {
      buttonByText(/Side by side/)!.click();
    });
    expect(buttonByText(/Download JPG/)).toBeUndefined();
    expect(buttonByText(/Merge into one image/)).toBeDefined();
  });

  it("drops a merge that was running when a setting changed (no stale result)", async () => {
    // The automatic merge is still running when the visitor ticks a KB limit:
    // its result, made with the old settings, must not appear as the answer.
    let finish: (v: unknown) => void = () => {};
    vi.mocked(createImageBitmap).mockImplementationOnce(() => new Promise((r) => (finish = r)) as never);
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.jpg"));
    await pick(1, image("signature.jpg"));
    await vi.waitFor(() => expect(vi.mocked(createImageBitmap)).toHaveBeenCalled());
    const limit = Array.from(container.querySelectorAll('input[type="checkbox"]'))[0] as HTMLInputElement;
    await act(async () => {
      limit.click();
    });
    await act(async () => {
      finish({ width: 560, height: 692, close: () => {} });
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(buttonByText(/Download JPG/)).toBeUndefined();
    expect(buttonByText(/Merge into one image/)).toBeDefined();
    expect(container.querySelector('[role="status"]')?.textContent).toMatch(/Settings changed/);
  });

  it("holds the result's space and says it is merging while the merge runs", async () => {
    let finish: (v: unknown) => void = () => {};
    vi.mocked(createImageBitmap).mockImplementationOnce(() => new Promise((r) => (finish = r)) as never);
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.jpg"));
    await pick(1, image("signature.jpg"));
    const status = container.querySelector('[role="status"]');
    expect(status?.getAttribute("aria-live")).toBe("polite");
    expect(status?.textContent).toBe("Merging…");
    // The preview box has a fixed height before and after the result.
    expect(container.querySelector(".h-60")).not.toBeNull();
    await act(async () => {
      finish({ width: 560, height: 692, close: () => {} });
      await new Promise((r) => setTimeout(r, 0));
    });
    await vi.waitFor(() => expect(status?.textContent).toContain("560 × 692 px"));
    expect(container.querySelector(".h-60 img")).not.toBeNull();
  });

  it("stops saying it is merging when the merge fails", async () => {
    vi.mocked(createImageBitmap).mockRejectedValueOnce(new Error("out of memory"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.jpg"));
    await pick(1, image("signature.jpg"));
    await vi.waitFor(() => expect(container.querySelector('[role="alert"]')).not.toBeNull());
    expect(container.querySelector('[role="status"]')?.textContent).not.toMatch(/Merging/);
    expect(buttonByText(/Merge into one image/)).toBeDefined();
  });

  it("says so when an image can't be opened", async () => {
    const { loadImageFromFile } = await import("@/lib/pipeline");
    vi.mocked(loadImageFromFile).mockRejectedValueOnce(new Error("undecodable"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.heic"));
    expect(container.querySelector('[role="alert"]')?.textContent).toMatch(/couldn't be opened/);
  });

  it("lets keyboard users reach both upload boxes", () => {
    const html = renderToStaticMarkup(<PhotoSignatureMergeTool />);
    expect(html.match(/<label[^>]*>\s*<input type="file"[^>]*class="sr-only"/g)).toHaveLength(2);
    expect(html).not.toMatch(/<input type="file"[^>]*class="hidden"/);
  });

  it("merges again on its own when a new photo is picked", async () => {
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.jpg"));
    await pick(1, image("signature.jpg"));
    await vi.waitFor(() => expect(buttonByText(/Download JPG/)).toBeDefined());
    const bitmaps = vi.mocked(createImageBitmap).mock.calls.length;
    await pick(0, image("photo-2.jpg"));
    await vi.waitFor(() => expect(vi.mocked(createImageBitmap).mock.calls.length).toBe(bitmaps + 1));
    await vi.waitFor(() => expect(buttonByText(/Download JPG/)).toBeDefined());
  });
});

describe("photo-signature-merge page", () => {
  const page = fs.readFileSync("app/tools/photo-signature-merge/page.tsx", "utf8");

  it("puts the tool before the top banner on phones", () => {
    expect(page).toMatch(/<ToolPage[^>]*\bphoneToolFirst\b/);
  });

  it("keeps the result ad at least 48 px from the tool's controls", () => {
    expect(page).toContain('<AdSlot placement="tool-result" className="!mt-12" />');
  });
});
