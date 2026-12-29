/**
 * /tools/resize-kb/: what the result says and keeps of the photo as it was chosen. An iPhone
 * photo was named by the size of our JPG copy, and a studio photo lost its DPI (30 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setJpegDensityDpi } from "@/lib/jpegDensity";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ compress: vi.fn(), decodable: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));
vi.mock("@/lib/compress", async (orig) => ({ ...(await orig<object>()), compressToCap: h.compress }));
vi.mock("@/lib/imaging", async (orig) => ({ ...(await orig<object>()), imageToCanvas: vi.fn(() => ({ width: 9, height: 9 })) }));
vi.mock("@/lib/heic", () => ({ ensureDecodable: h.decodable }));
vi.mock("@/lib/pipeline", () => ({ loadImageFromFile: vi.fn(async () => ({ image: document.createElement("img"), size: { width: 1024, height: 1024 }, url: "blob:x" })) }));

import { ResizeKbTool } from "@/components/tools/ResizeKbTool";
import { preloadResizeKbBody } from "@/components/tools/LazyResizeKbBody";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const button = (name: string) => [...box.querySelectorAll("button")].find((b) => b.textContent === name)!;
const choose = async (file: File, props: Partial<React.ComponentProps<typeof ResizeKbTool>> = {}) => {
  await act(async () => root.render(<ResizeKbTool simple quickSizes {...props} />));
  const input = box.querySelector("input[type=file]")!;
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await vi.waitFor(() => expect(button("50 KB")).toBeDefined());
};
const make = () => act(async () => { button("50 KB").click(); await new Promise((r) => setTimeout(r, 40)); });

beforeAll(preloadResizeKbBody);
beforeEach(() => {
  // jsdom's Blob lacks arrayBuffer(); real browsers have it.
  Blob.prototype.arrayBuffer ??= function (this: Blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(this);
    });
  };
  h.decodable.mockReset().mockImplementation(async (file: File) => file);
  h.compress.mockReset().mockResolvedValue({
    blob: new Blob(["x"]), bytes: 49_000, width: 900, height: 900, quality: 0.8, scale: 0.3, underCap: true, qualityReduced: false,
  });
  Element.prototype.scrollIntoView = vi.fn();
  URL.createObjectURL = vi.fn(() => "blob:r");
  URL.revokeObjectURL = vi.fn();
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
});

describe("the photo as it was chosen", () => {
  it("names an iPhone photo by its own size, not our copy's", async () => {
    h.decodable.mockImplementation(async (file: File) => new File([new Uint8Array(208 * 1024)], file.name.replace("heic", "jpg")));
    await choose(new File([new Uint8Array(116 * 1024)], "face.heic", { type: "image/heic" }));
    expect(box.textContent).toContain("1024 × 1024 px, 116.00 KB");
    await make();
    expect(box.textContent).toContain("It was 1024 × 1024 px, 116.00 KB");
    expect(box.textContent).not.toContain("208.00 KB");
  });

  const jpeg = (dpi?: number) => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    return new File([(dpi ? setJpegDensityDpi(bytes, dpi) : bytes) as BlobPart], "a.jpg", { type: "image/jpeg" });
  };

  it.each([[300, 300], [1, undefined], [undefined, undefined]])("keeps a photo's own DPI: %s", async (dpi, written) => {
    await choose(jpeg(dpi));
    await make();
    expect(h.compress.mock.calls[0][2].densityDpi).toBe(written);
  });

  it("writes the DPI the page asks for instead", async () => {
    await choose(jpeg(300), { densityDpi: 200 });
    await make();
    expect(h.compress.mock.calls[0][2].densityDpi).toBe(200);
  });
});
