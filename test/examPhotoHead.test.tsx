/**
 * The exam pages' own photo step: a photo cut without the face being found never gets a
 * green tick, and nobody waits long for the face finder (30 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  measure: vi.fn(),
  compress: vi.fn(),
  exact: vi.fn(),
  loadFinder: vi.fn(async () => {}),
  size: { width: 1080, height: 1920 },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));
vi.mock("@/lib/measureFace", () => ({ measureFace: h.measure }));
vi.mock("@/lib/faceDetection", () => ({ loadFaceFinder: h.loadFinder }));
vi.mock("@/lib/compress", async (orig) => ({ ...(await orig<object>()), compressToCap: h.compress }));
vi.mock("@/lib/imaging", async (orig) => ({
  ...(await orig<object>()),
  imageToCanvas: vi.fn(() => document.createElement("canvas")),
  cropToAspectRatio: vi.fn((c: unknown) => c),
  cropAndResizeToExact: h.exact,
}));
vi.mock("@/components/tools/ImageToolShell", () => {
  const source = { image: {}, get size() { return h.size; }, url: "blob:x", file: new File(["x"], "a.jpg"), pickedAt: 0 };
  return {
    PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    ImageToolShell: ({ children }: { children: (s: unknown) => React.ReactNode }) => <>{children(source)}</>,
  };
});

import { PortalResizer } from "@/components/tools/PortalResizer";
import { preloadResizeKbBody } from "@/components/tools/LazyResizeKbBody";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let drawImage: ReturnType<typeof vi.fn>;
const button = (name: string) => [...box.querySelectorAll("button")].find((b) => b.textContent?.includes(name));
const settle = (ms = 40) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const tap = async (name: string) => { await act(async () => button(name)!.click()); await settle(); };
const open = async (exam = "ibps") => {
  await act(async () => root.render(<PortalResizer portalId={exam} compact />));
  await settle();
};
const face = (head: object) => ({ state: "measured", faces: 1, coverage: 0.1, cut: false, head });
const text = () => box.textContent!;

beforeAll(preloadResizeKbBody);
beforeEach(() => {
  h.size = { width: 1080, height: 1920 };
  h.measure.mockReset().mockResolvedValue({ state: "noFace" });
  h.loadFinder.mockClear();
  h.exact.mockReset().mockImplementation(async (_: unknown, width: number, height: number) => ({ width, height }));
  h.compress.mockReset().mockImplementation(async (c: { width: number; height: number }) => ({
    blob: new Blob(["x"]), bytes: 30_000, width: c.width, height: c.height, quality: 0.9, scale: 1, underCap: true, qualityReduced: false,
  }));
  drawImage = vi.fn();
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage })) as never;
  HTMLCanvasElement.prototype.toDataURL = vi.fn(() => "data:,");
  Element.prototype.scrollIntoView = vi.fn();
  URL.createObjectURL = vi.fn(() => "blob:r");
  URL.revokeObjectURL = vi.fn();
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
  vi.spyOn(console, "warn").mockImplementation(() => {});
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("a photo cut to the exam's shape", () => {
  it("has the green line when the head was found and kept", async () => {
    h.measure.mockResolvedValue(face({ left: 300, right: 700, top: 200, bottom: 760 }));
    await open();
    await tap("Compress to size");
    expect(text()).toContain("No measurable issues detected for IBPS");
    expect(text()).not.toContain("Check the picture before you use it");
  });

  it.each([
    ["no face in it", { state: "noFace" }, "We couldn't find the face."],
    ["no way to look", { state: "unavailable" }, "We couldn't check where the face is."],
  ])("asks for a look instead, with %s", async (_, found, words) => {
    h.measure.mockResolvedValue(found);
    await open();
    await tap("Compress to size");
    expect(text()).not.toContain("No measurable issues");
    expect(text()).toContain(`${words} Check the picture before you use it.`);
    // Before Download, so nobody saves the file without seeing it.
    expect(text().indexOf(words)).toBeLessThan(text().indexOf("Download JPG"));
  });

  it("waits seven seconds for the face at most, then offers a crop to a face found later", async () => {
    let found!: (v: unknown) => void;
    h.measure.mockReturnValue(new Promise((r) => { found = r; }));
    await open();
    vi.useFakeTimers();
    await act(async () => button("Compress to size")!.click());
    expect(text()).toContain("Finding your face…");
    await act(async () => { await vi.advanceTimersByTimeAsync(7_100); });
    vi.useRealTimers();
    await settle();
    expect(h.compress).toHaveBeenCalledTimes(1);
    expect(text()).toContain("We couldn't check where the face is.");
    // In the lower part of the photo: the first cut has lost it.
    await act(async () => found(face({ left: 300, right: 700, top: 1300, bottom: 1860 })));
    await settle();
    expect(h.compress).toHaveBeenCalledTimes(1);
    await tap("Crop to the face");
    expect(h.compress).toHaveBeenCalledTimes(2);
    const [, , y, , height] = drawImage.mock.calls.at(-1)!;
    expect(y).toBeLessThanOrEqual(1300);
    expect(y + height).toBeGreaterThanOrEqual(1860);
    expect(text()).toContain("No measurable issues");
  });

  it("finds a small face in a sideways photo on the driving licence page too", async () => {
    h.size = { width: 2400, height: 1080 };
    // Seen only in the last square, which starts at x = 1320.
    h.measure
      .mockResolvedValueOnce({ state: "noFace" })
      .mockResolvedValueOnce({ state: "noFace" })
      .mockResolvedValueOnce({ state: "noFace" })
      .mockResolvedValue(face({ left: 500, right: 700, top: 300, bottom: 580 }));
    await open("driving-licence");
    await tap("Compress to size");
    expect(text()).not.toContain("couldn't frame one clear face");
    const [, x, , w] = drawImage.mock.calls.at(-1)!;
    expect(x).toBeGreaterThan(1320);
    expect(x + w).toBeLessThanOrEqual(2400);
  });
});

describe("loading the face finder", () => {
  it("starts with the tap that opens the picker, once, and only where the photo is cut", async () => {
    await open();
    expect(h.loadFinder).not.toHaveBeenCalled();
    await tap("Adjust crop");
    await settle();
    expect(h.loadFinder).toHaveBeenCalledTimes(1);
    h.loadFinder.mockClear();
    await open("cuet");
    await act(async () => box.querySelector("button")!.click());
    await settle();
    expect(h.loadFinder).not.toHaveBeenCalled();
  });
});
