/**
 * Voter ID asks for a white background and a 4.5 x 3.5 cm photo. The tool only
 * had a KB box: it trimmed photos from the middle without showing it, and left
 * the background to the applicant (10 Dec 2026).
 */
import { readFileSync } from "node:fs";
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { coversPhoto, fitWithin, startingCrop } from "@/lib/photoEdit";
import { PORTAL_PRESETS } from "@/lib/portalPresets";
import { watchDownload } from "@/lib/cutoutDownload";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ size: { width: 900, height: 1600 }, white: vi.fn(), compress: vi.fn(), crop: { x: 0, y: 0, width: 700, height: 900 } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));
vi.mock("@/lib/photoEdit", async (orig) => ({ ...(await orig<object>()), withWhiteBackground: h.white }));
vi.mock("@/lib/compress", async (orig) => ({ ...(await orig<object>()), compressToCap: h.compress }));
vi.mock("@/lib/imaging", async (orig) => ({
  ...(await orig<object>()),
  imageToCanvas: vi.fn(() => document.createElement("canvas")),
  cropToAspectRatio: vi.fn((c: unknown) => c),
}));
vi.mock("@/components/tools/ImageToolShell", () => {
  const source = { image: {}, get size() { return h.size; }, url: "blob:x", file: new File([], "a.jpg") };
  return {
    PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    ImageToolShell: ({ children }: { children: (s: unknown) => React.ReactNode }) => <>{children(source)}</>,
  };
});
vi.mock("@/components/tools/PhotoCropPanel", () => ({ PhotoCropPanel: Panel }));
function Panel({ crop, onApply }: { crop: object; onApply: (c: object) => void }) {
  return <button onClick={() => onApply(h.crop)}>panel {JSON.stringify(crop)}</button>;
}

import { ResizeKbTool } from "@/components/tools/ResizeKbTool";
import { preloadResizeKbBody } from "@/components/tools/LazyResizeKbBody";

const done = { blob: new Blob(["x"]), bytes: 50_000, width: 7, height: 9, quality: 0.9, scale: 1, underCap: true, qualityReduced: false };
let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let drawImage: ReturnType<typeof vi.fn>;
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const button = (name: string) => [...box.querySelectorAll("button")].find((b) => b.textContent?.includes(name));
const tap = async (name: string) => { await act(async () => button(name)!.click()); await tick(); };
const mount = async (photoEdit = true) => {
  await act(async () => root.render(<ResizeKbTool defaultKb={2000} requiredAspectRatio={3.5 / 4.5} photoEdit={photoEdit} />));
  await tick();
};

beforeAll(preloadResizeKbBody);
beforeEach(() => {
  h.size = { width: 900, height: 1600 };
  h.crop = { x: 0, y: 0, width: 700, height: 900 };
  h.white.mockReset();
  Element.prototype.scrollIntoView = vi.fn();
  h.compress.mockReset().mockResolvedValue(done);
  drawImage = vi.fn();
  URL.createObjectURL = vi.fn(() => "blob:r");
  URL.revokeObjectURL = vi.fn();
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage })) as never;
  HTMLCanvasElement.prototype.toDataURL = vi.fn(() => "data:,");
  vi.spyOn(console, "error").mockImplementation(() => {});
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.restoreAllMocks();
});

describe("which pages offer it", () => {
  it("voter ID does, and never an authority that forbids edited photos", () => {
    const ids = Object.values(PORTAL_PRESETS).filter((p) => p.photoEdit).map((p) => p.id);
    expect(ids.sort()).toEqual(["driving-licence", "voter-id"]);
  });
  it("is off elsewhere", async () => {
    await mount(false);
    expect(button("Adjust crop")).toBeUndefined();
    expect(button("Make background white")).toBeUndefined();
  });
});

describe("the crop", () => {
  it("shows the trimmed photo and says so before anything is made", async () => {
    await mount();
    expect(box.textContent).toContain("edges are trimmed");
    expect(box.querySelector("img")!.getAttribute("src")).toBe("data:,");
    const [, , y, w, ht] = drawImage.mock.calls[0];
    expect(w / ht).toBeCloseTo(3.5 / 4.5, 2);
    // Less comes off above the head than below it.
    expect(y).toBeLessThan((1600 - ht) / 2);
  });

  it("uses the crop the person picks", async () => {
    await mount();
    await tap("Adjust crop");
    await tap("panel");
    expect(drawImage.mock.calls.at(-1)!.slice(1, 5)).toEqual([0, 0, 700, 900]);
    expect(box.textContent).not.toContain("edges are trimmed");
  });

  it("keeps the photo when the crop box can't load, and can try again", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.resetModules();
    vi.doMock("@/components/tools/PhotoCropPanel", () => { throw new Error("ChunkLoadError"); });
    // Until the stand-in is in place, the page could still get the real crop box.
    await expect(import("@/components/tools/PhotoCropPanel")).rejects.toThrow();
    await mount();
    await tap("Adjust crop");
    expect(box.querySelector('[role="alert"]')!.textContent).toContain("couldn't open");
    expect(box.querySelector("img")).not.toBeNull();
    vi.resetModules();
    vi.doMock("@/components/tools/PhotoCropPanel", () => ({ PhotoCropPanel: Panel }));
    expect((await import("@/components/tools/PhotoCropPanel")).PhotoCropPanel).toBe(Panel);
    await tap("Adjust crop");
    expect(button("panel")).toBeDefined();
  });

  it("brings the crop box, then its button, onto the screen", async () => {
    const seen: string[] = [];
    Element.prototype.scrollIntoView = vi.fn(function (this: Element, o) {
      seen.push(`${this.tagName} ${(o as ScrollIntoViewOptions).block}`);
    });
    await mount();
    // The photo and the button under it, right after the photo is chosen.
    expect(seen.splice(0)).toEqual(["DIV nearest"]);
    await tap("Adjust crop");
    expect(seen).toEqual(["DIV start"]);
    await tap("panel");
    await tick();
    expect(seen).toEqual(["DIV start", "BUTTON center"]);
  });

  it("leaves a photo of the right shape alone", async () => {
    h.size = { width: 700, height: 900 };
    await mount();
    expect(box.textContent).not.toContain("edges are trimmed");
    expect(box.querySelector("img")!.getAttribute("src")).toBe("blob:x");
  });

  it("cuts sides evenly and never leaves the photo", () => {
    expect(startingCrop({ width: 2000, height: 900 }, 7 / 9)).toEqual({ x: 650, y: 0, width: 700, height: 900 });
    expect(startingCrop({ width: 700, height: 1300 }, 7 / 9)).toEqual({ x: 0, y: 100, width: 700, height: 900 });
    expect(startingCrop({ width: 3500, height: 4500 }, 7 / 9)).toBeNull();
  });

  it("keeps edited photos small enough for a phone, and never enlarges", () => {
    expect(fitWithin({ width: 3000, height: 4000 })).toEqual({ width: 1800, height: 2400 });
    expect(fitWithin({ width: 300, height: 400 })).toEqual({ width: 300, height: 400 });
  });
});

describe("the white background", () => {
  const whiteCanvas = () => Object.assign(document.createElement("canvas"), { width: 450, height: 800 });

  it("replaces the photo, at its own scale, and drops the old file", async () => {
    h.white.mockResolvedValue(whiteCanvas());
    await mount();
    expect(box.textContent).toContain("about 50 MB the first time, or 100 MB on some devices");
    await tap("Compress to size");
    expect(button("Download JPG")).toBeDefined();
    await tap("Make background white");
    expect(button("Download JPG")).toBeUndefined();
    expect(box.textContent).toContain("hair, ears and shoulders are whole");
    const [img, , , w] = drawImage.mock.calls.at(-1)!;
    expect(img.width).toBe(450);
    expect(w).toBe(450);
    await tap("Use original background");
    expect(drawImage.mock.calls.at(-1)![3]).toBe(900);
  });

  it("drops the old file on the tap, so the page doesn't jump when the wait ends", async () => {
    h.white.mockReturnValue(new Promise(() => {}));
    await mount();
    await tap("Compress to size");
    await tap("Make background white");
    expect(button("Download JPG")).toBeUndefined();
  });

  it("says so when it can't, and still resizes", async () => {
    h.white.mockRejectedValue(new Error("no"));
    await mount();
    await tap("Make background white");
    expect(box.querySelector('[role="alert"]')!.textContent).toContain("couldn't be changed");
    await tap("Compress to size");
    expect(button("Download JPG")).toBeDefined();
  });

  it("says how far the download is, and waits as long as it takes", async () => {
    h.white.mockReturnValue(new Promise(() => {}));
    await mount();
    vi.useFakeTimers();
    try {
      await act(async () => button("Make background white")!.click());
      expect(box.textContent).toContain("Making the background white…");
      let line!: ReadableStreamDefaultController<Uint8Array>;
      const body = new ReadableStream<Uint8Array>({ start: (c) => { line = c; } });
      const download = watchDownload(new Response(body, { headers: { "content-length": "44403226" } }), true).arrayBuffer();
      const send = (bytes: number, ms: number) => act(async () => {
        line.enqueue(new Uint8Array(bytes));
        await vi.advanceTimersByTimeAsync(ms);
      });
      await send(12_500_000, 10);
      expect(box.textContent).toContain("Downloading the cut-out software: 12 of 44 MB.");
      // A slow line: it gave up after ten minutes, with the download still coming in.
      for (let i = 0; i < 33; i++) await send(500_000, 20_000);
      expect(box.textContent).toContain("Still downloading the cut-out software: 29 of 44 MB.");
      expect(box.querySelector('[role="alert"]')).toBeNull();
      expect(button("Cancel")).toBeDefined();
      line.close();
      await act(async () => { await download; });
      expect(box.textContent).toContain("Making the background white…");
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores one that was cancelled", async () => {
    let finish!: (c: HTMLCanvasElement) => void;
    h.white.mockReturnValue(new Promise((r) => (finish = r)));
    await mount();
    await tap("Make background white");
    expect(button("Compress to size")!.disabled).toBe(true);
    await tap("Cancel");
    expect(box.textContent).toContain("The download may carry on");
    await act(async () => finish(whiteCanvas()));
    await tick();
    expect(button("Make background white")).toBeDefined();
    expect(button("Compress to size")!.disabled).toBe(false);
  });
});

/** /tools/resize-kb/: no form sets a shape, and the file may be a signature (19 Dec 2026). */
describe("on the standalone resizer, with no shape set", () => {
  const free = async () => {
    await act(async () => root.render(<ResizeKbTool defaultKb={50} quickSizes simple photoEdit />));
    await tick();
    await tap("More options");
  };

  it("is offered there", () => {
    const page = readFileSync("app/tools/resize-kb/page.tsx", "utf8");
    expect(page).toMatch(/<ResizeKbTool[^>]*\bphotoEdit\b/);
  });

  it("leaves the photo whole until the person crops it, then uses their crop", async () => {
    await free();
    expect(drawImage).not.toHaveBeenCalled();
    expect(box.textContent).not.toContain("edges are trimmed");
    await tap("Adjust crop");
    expect(box.textContent).toContain("panel null");
    await tap("panel");
    expect(drawImage.mock.calls[0].slice(1, 5)).toEqual([0, 0, 700, 900]);
    await tap("20 KB");
    expect(h.compress).toHaveBeenCalledTimes(1);
    expect(button("Download JPG")).toBeDefined();
  });

  it("doesn't redraw a photo whose whole area was kept", async () => {
    h.size = { width: 700, height: 900 };
    await free();
    await tap("Adjust crop");
    await tap("panel");
    expect(drawImage).not.toHaveBeenCalled();
    // 9 px off a 300 px high signature strip is a real trim, however wide it is.
    expect(coversPhoto({ x: 0, y: 0, width: 3000, height: 291 }, { width: 3000, height: 300 })).toBe(false);
  });

  it("won't make a file from the old background while the white one is on its way", async () => {
    h.white.mockReturnValue(new Promise(() => {}));
    await free();
    await tap("Make background white");
    expect(button("20 KB")!.disabled).toBe(true);
    await tap("Cancel");
    expect(button("20 KB")!.disabled).toBe(false);
    expect(document.activeElement).toBe(button("Make background white"));
    expect(box.textContent).toContain("Stopped.");
    await tap("20 KB");
    expect(box.textContent).not.toContain("Stopped.");
  });

  it("keeps every pixel of a crop from a large photo", async () => {
    h.size = { width: 3000, height: 4000 };
    h.crop = { x: 0, y: 0, width: 2900, height: 3900 };
    await free();
    await tap("Adjust crop");
    await tap("panel");
    expect(drawImage.mock.calls[0].slice(-2)).toEqual([2900, 3900]);
  });

  it("says when changing the background made the photo smaller, and warns about signatures", async () => {
    h.size = { width: 3000, height: 4000 };
    h.white.mockResolvedValue(Object.assign(document.createElement("canvas"), { width: 1800, height: 2400 }));
    h.compress.mockResolvedValue({ ...done, bytes: 10_000, quality: 1 });
    await free();
    await tap("Make background white");
    expect(box.textContent).toContain("part of a signature");
    expect(box.querySelector('img[alt="Original"]')).toBeNull();
    await tap("50 KB");
    expect(box.textContent).toContain("limited this photo to 2,400 pixels");
    // Also with the file and before its Download, More options open or not.
    const mentions = () => box.textContent!.split("part of a signature").length - 1;
    expect(mentions()).toBe(1);
    await tap("More options");
    expect(mentions()).toBe(1);
    expect(box.textContent!.indexOf("part of a signature")).toBeLessThan(box.textContent!.indexOf("Download JPG"));
    if (button("Before")) await tap("Before");
    expect(box.querySelector('img[alt="Original"]')!.getAttribute("src")).toBe("blob:x");
    expect(box.textContent).not.toContain("best quality there is");
  });
});
