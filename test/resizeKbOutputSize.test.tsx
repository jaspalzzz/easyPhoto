/**
 * /tools/resize-kb/: the optional width, height and DPI reach the file, and the
 * result says what they did to the photo.
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { compress, crop, pad } = vi.hoisted(() => ({ compress: vi.fn(), crop: vi.fn(), pad: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));
vi.mock("@/lib/compress", async (orig) => ({ ...(await orig<object>()), compressToCap: compress }));
vi.mock("@/lib/imaging", async (orig) => ({
  ...(await orig<object>()),
  imageToCanvas: vi.fn(() => ({ width: 300, height: 400 })),
  cropAndResizeToExact: crop,
  padToExact: pad,
}));
vi.mock("@/components/tools/ImageToolShell", () => {
  const source = { image: {}, size: { width: 3024, height: 4032 }, url: "blob:x", file: new File([], "a.jpg") };
  return { PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>, ImageToolShell: ({ children }: { children: (s: unknown) => React.ReactNode }) => <>{children(source)}</> };
});

import { ResizeKbTool } from "@/components/tools/ResizeKbTool";
import { preloadResizeKbBody } from "@/components/tools/LazyResizeKbBody";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let underCap = true;
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const tap = (name: string) =>
  act(async () => { [...box.querySelectorAll("button, label")].find((b) => b.textContent?.includes(name))!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); });
const type = (label: string, value: string) =>
  act(async () => {
    const input = [...box.querySelectorAll("label")].find((l) => l.textContent === label)!.querySelector("input")!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const compressNow = async () => { await tap("Compress to size"); await tick(); };

beforeAll(preloadResizeKbBody);
beforeEach(async () => {
  vi.clearAllMocks();
  underCap = true;
  const exact = async (_: unknown, width: number, height: number) => ({ width, height });
  crop.mockImplementation(exact);
  pad.mockImplementation(exact);
  compress.mockImplementation(async (c: { width: number; height: number }) => ({
    blob: new Blob(["x"]), bytes: 50_000, width: c.width, height: c.height, quality: 0.9, scale: 1, underCap, qualityReduced: false,
  }));
  URL.createObjectURL = vi.fn(() => "blob:r");
  URL.revokeObjectURL = vi.fn();
  // jsdom has no scrolling; the tool brings the download button into view.
  Element.prototype.scrollIntoView = vi.fn();
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  await act(async () => root.render(<ResizeKbTool defaultKb={200} sizeOptions />));
  await tap("Set pixels, cm or DPI");
  await vi.waitFor(async () => { await tick(); expect(box.textContent).toContain("Width"); });
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
});

describe("ResizeKbTool with a typed size", () => {
  it("leaves the photo's size alone when nothing is typed", async () => {
    await compressNow();
    expect(crop).not.toHaveBeenCalled();
    expect(box.textContent).not.toContain("Dimensions");
  });

  it("crops to the size, never below it, and says so", async () => {
    await type("Width", "200");
    await type("Height", "200");
    await type("DPI", "300");
    await compressNow();
    expect(crop.mock.calls[0].slice(1, 3)).toEqual([200, 200]);
    expect(compress.mock.calls[0][2]).toMatchObject({ minScale: 1, minDimensions: { width: 200, height: 200 }, densityDpi: 300 });
    expect(box.textContent).toContain("200×200px (you asked for 200 × 200 px)");
    expect(box.textContent).toContain("edges were cropped");
    expect(box.textContent).not.toContain("enlarged");
  });

  it("adds white edges instead when asked, and a frame is not an enlargement", async () => {
    await type("Width", "4000");
    await type("Height", "4032");
    await tap("Add white edges");
    await compressNow();
    expect(pad.mock.calls[0].slice(1, 3)).toEqual([4000, 4032]);
    expect(box.textContent).toContain("White edges were added");
    expect(box.textContent).not.toContain("enlarged");
  });

  it("doesn't claim a crop when only one side was typed", async () => {
    await type("Width", "350");
    await compressNow();
    expect(crop.mock.calls[0].slice(1, 3)).toEqual([350, 467]);
    expect(box.textContent).not.toMatch(/cropped|White edges were/);
  });

  it("says which DPI it used when none was typed", async () => {
    await act(async () => {
      const select = box.querySelector("select")!;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, "cm");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await type("Width", "3.5");
    await type("Height", "4.5");
    await compressNow();
    expect(box.textContent).toContain("3.5 × 4.5 cm at 200 DPI");
    expect(box.textContent).toContain("You left DPI empty, so we used 200");
  });

  it("takes the download away as soon as the size changes", async () => {
    await compressNow();
    expect(box.textContent).toContain("Download JPG");
    await type("Width", "600");
    expect(box.textContent).not.toContain("Download JPG");
  });

  it("warns when the photo was enlarged", async () => {
    await type("Width", "3500");
    await compressNow();
    expect(box.textContent).toContain("enlarged");
  });

  it("makes no file when the size is out of range", async () => {
    await type("Width", "9000");
    await compressNow();
    expect(box.textContent).toContain("from 20 to 5000 px");
    expect(box.textContent).not.toContain("Download JPG");
    await type("Width", "200");
    expect(box.textContent).not.toContain("from 20 to 5000 px");
  });

  it("suggests a smaller size, not a crop, when the KB can't be met", async () => {
    underCap = false;
    await type("Width", "300");
    await compressNow();
    expect(box.textContent).toContain("smaller width and height");
    expect(box.textContent).not.toContain("Cropping closer");
  });

  it("goes back to KB only when the size is removed", async () => {
    await type("Width", "200");
    await tap("Remove pixels, cm or DPI");
    await compressNow();
    expect(crop).not.toHaveBeenCalled();
  });
});
