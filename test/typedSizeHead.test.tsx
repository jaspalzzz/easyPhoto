/**
 * /tools/resize-kb/ with a width and height typed: a tall phone photo made to 200 × 230 px
 * was cut across the eyebrows, also after Adjust crop had been used (30 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ measure: vi.fn(), exact: vi.fn(), compress: vi.fn(), panel: vi.fn(), chosen: {} as object }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));
vi.mock("@/lib/measureFace", () => ({ measureFace: h.measure }));
vi.mock("@/lib/compress", async (orig) => ({ ...(await orig<object>()), compressToCap: h.compress }));
vi.mock("@/lib/imaging", async (orig) => ({ ...(await orig<object>()), cropAndResizeToExact: h.exact }));
vi.mock("@/components/tools/PhotoCropPanel", () => ({
  PhotoCropPanel: (props: { onApply: (c: object) => void }) => {
    h.panel(props);
    return <button onClick={() => props.onApply(h.chosen)}>use this crop</button>;
  },
}));
vi.mock("@/components/tools/ImageToolShell", () => {
  const source = { image: {}, size: { width: 1080, height: 1920 }, url: "blob:x", file: new File(["x"], "a.jpg"), pickedAt: 0 };
  return {
    PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    ImageToolShell: ({ children }: { children: (s: unknown) => React.ReactNode }) => <>{children(source)}</>,
  };
});

import { ResizeKbTool } from "@/components/tools/ResizeKbTool";
import { preloadResizeKbBody } from "@/components/tools/LazyResizeKbBody";

const head = { left: 340, right: 740, top: 120, bottom: 680 };
const found = { state: "measured", faces: 1, coverage: 0.1, cut: false, head };
let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let drawn: number[][];
const button = (name: string) => [...box.querySelectorAll("button")].find((b) => b.textContent?.includes(name));
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });
const tap = async (name: string) => { await act(async () => button(name)!.click()); await settle(); };
const type = async (label: string, value: string) => {
  const input = [...box.querySelectorAll("label")].find((l) => l.textContent === label)!.querySelector("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
};
const size = async (width: string, height: string) => { await type("Width", width); await type("Height", height); };

beforeAll(preloadResizeKbBody);
beforeEach(async () => {
  vi.clearAllMocks();
  h.measure.mockReset().mockResolvedValue(found);
  h.exact.mockImplementation(async (_: unknown, width: number, height: number) => ({ width, height }));
  h.compress.mockImplementation(async (c: { width: number; height: number }) => ({
    blob: new Blob(["x"]), bytes: 30_000, width: c.width, height: c.height, quality: 0.9, scale: 1, underCap: true, qualityReduced: false,
  }));
  drawn = [];
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ fillRect() {}, drawImage: (_: unknown, ...at: number[]) => drawn.push(at) })) as never;
  HTMLCanvasElement.prototype.toDataURL = vi.fn(() => "data:,");
  Element.prototype.scrollIntoView = vi.fn();
  URL.createObjectURL = vi.fn(() => "blob:r");
  URL.revokeObjectURL = vi.fn();
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  await act(async () => root.render(<ResizeKbTool defaultKb={200} minField quickSizes sizeOptions photoEdit simple />));
  await settle();
  await tap("More options");
  await tap("Set pixels, cm or DPI");
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.restoreAllMocks();
});

it("cuts round the head, to the shape typed", async () => {
  await size("200", "230");
  await tap("50 KB");
  const [x, y, w, height] = drawn.at(-1)!;
  expect(w / height).toBeCloseTo(200 / 230, 2);
  expect(x).toBeLessThanOrEqual(head.left);
  expect(y).toBeLessThan(head.top);
  expect(y + height).toBeGreaterThanOrEqual(head.bottom);
  expect(h.exact.mock.calls[0].slice(1, 3)).toEqual([200, 230]);
});

it("waits for the face when a size is tapped before it is found", async () => {
  let answer!: (v: unknown) => void;
  h.measure.mockReturnValue(new Promise((r) => { answer = r; }));
  await size("200", "230");
  await tap("50 KB");
  expect(h.compress).not.toHaveBeenCalled();
  expect(box.textContent).toContain("Finding your face…");
  await act(async () => answer(found));
  await settle();
  expect(h.compress.mock.calls[0][1]).toBe(50);
  expect(drawn.at(-1)![1]).toBeLessThan(head.top);
});

it("locks the crop box to the shape, on the head, and cuts nothing more after it", async () => {
  await size("200", "230");
  await tap("Adjust crop");
  const { aspect, crop } = h.panel.mock.calls.at(-1)![0];
  expect(aspect).toBeCloseTo(200 / 230, 5);
  expect(crop.y).toBeLessThan(head.top);
  // As the crop box gives it: rounded to whole pixels of the photo.
  h.chosen = { x: 100, y: 30, width: 800, height: 920 };
  await tap("use this crop");
  drawn.length = 0;
  await tap("50 KB");
  expect(drawn).toEqual([]);
  expect(box.textContent).not.toContain("edges were cropped");
});

it("keeps the head when the size changes after Adjust crop", async () => {
  h.chosen = { x: 0, y: 0, width: 1080, height: 1700 };
  await tap("Adjust crop");
  await tap("use this crop");
  await size("300", "300");
  await tap("50 KB");
  const [, y, w, height] = drawn.at(-1)!;
  expect(w).toBe(height);
  expect(y).toBeLessThan(head.top);
  expect(y + height).toBeGreaterThanOrEqual(head.bottom);
});

it("leaves a wide size, a signature's, and a picture without a face cut from the middle", async () => {
  await size("140", "60");
  await tap("50 KB");
  expect(h.measure).not.toHaveBeenCalled();
  expect(h.exact.mock.calls[0].slice(1, 3)).toEqual([140, 60]);
  h.measure.mockResolvedValue({ state: "noFace" });
  drawn.length = 0;
  await size("200", "230");
  await tap("50 KB");
  // Only the looks for a face; cropAndResizeToExact takes the middle, as before.
  expect(h.exact.mock.calls.at(-1)![0]).not.toBeInstanceOf(HTMLCanvasElement);
  expect(box.textContent).toContain("The edges were cropped to make this shape.");
  // With the picture to check beside those words.
  expect(box.querySelectorAll('p img[src="blob:r"]')).toHaveLength(1);
});

it("doesn't look for a face when only KB is asked for", async () => {
  await tap("50 KB");
  expect(h.measure).not.toHaveBeenCalled();
});
