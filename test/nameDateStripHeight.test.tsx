/**
 * /tools/photo-with-name-date/: the file has the exact pixels the form asks for at every
 * strip height. With the strip above 15%, Kerala PSC got 134 × 200 px and not 150 × 200,
 * and the page said "Within selected size cap" (live from 18 Jul to 29 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Cropper's own arithmetic: a locked shape, and a canvas that fits inside the size asked for. */
const h = vi.hoisted(() => {
  const photo = { width: 900, height: 870 };
  const state = { ratio: 1, box: { x: 0, y: 0, width: 0, height: 0 } };
  const cropper = {
    setAspectRatio: vi.fn((ratio: number) => {
      state.ratio = ratio;
      state.box = { x: 90, y: 0, width: 720, height: 720 / ratio };
    }),
    setData: vi.fn(),
    getData: () => ({ ...state.box }),
    getImageData: () => ({ naturalWidth: photo.width, naturalHeight: photo.height }),
    getCroppedCanvas: vi.fn(({ width, height }: { width: number; height: number }) => {
      const ratio = state.box.width / state.box.height;
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(Math.min(width, height * ratio) + 1e-6);
      canvas.height = Math.floor(Math.min(height, width / ratio) + 1e-6);
      return canvas;
    }),
  };
  return { photo, state, cropper, image: {}, compress: vi.fn(), drawn: [] as unknown[][] };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));
vi.mock("cropperjs/dist/cropper.css", () => ({}));
// The head is in the box, which stays where it is.
vi.mock("@/lib/headBox", () => ({ headBoxMover: async () => (at: object) => at }));
vi.mock("@/lib/compress", async (orig) => ({ ...(await orig<object>()), compressToCap: h.compress }));
vi.mock("@/lib/download", () => ({ downloadBlob: vi.fn() }));
vi.mock("react-cropper", async () => {
  const R = await import("react");
  return {
    Cropper: R.forwardRef(function FakeCropper({ ready, aspectRatio }: { ready: () => void; aspectRatio: number }, ref) {
      R.useImperativeHandle(ref, () => ({ cropper: h.cropper }));
      R.useEffect(() => {
        h.cropper.setAspectRatio(aspectRatio);
        ready();
      }, []); // like the real one, only as it opens
      return null;
    }),
  };
});
vi.mock("@/components/tools/ImageToolShell", () => ({
  PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  ImageToolShell: ({ children }: { children: (s: unknown) => React.ReactNode }) => (
    <>{children({ image: h.image, size: h.photo, url: "blob:x", file: new File([], "a.jpg"), pickedAt: 0 })}</>
  ),
}));

import { NameDatePhotoTool } from "@/components/tools/NameDatePhotoTool";
import { reshapeCrop } from "@/lib/nameDatePresets";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const set = (selector: string, value: string, event = "input") => act(async () => {
  const input = box.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
  const proto = input instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(proto.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event(event, { bubbles: true }));
});
const strip = (percent: number) => set('[aria-label="White Strip Height"]', String(percent));
const pick = async (id: string) => {
  await set("#name-date-preset", id, "change");
  await act(async () => { await vi.waitUntil(() => !box.textContent!.includes("Finding your face…")); });
};
const settled = () => act(async () => { await new Promise((r) => setTimeout(r, 200)); });
/** The part of the photo drawn last, and where on the canvas. */
const drawnPart = () => h.drawn.findLast(([from]) => from === h.image)?.slice(1) as number[] | undefined;
/** Presses Download. Gives the file's pixels, and what was drawn from the photo itself. */
const made = async () => {
  h.drawn.length = 0;
  await act(async () => [...box.querySelectorAll("button")].find((b) => b.textContent?.includes("Download"))!.click());
  const file = h.compress.mock.calls.at(-1)![0] as HTMLCanvasElement;
  return { size: [file.width, file.height], part: drawnPart() };
};

beforeEach(async () => {
  const ctx = new Proxy({}, {
    get: (_, k) => (k === "measureText" ? () => ({ width: 10 })
      : k === "drawImage" ? (...args: unknown[]) => { h.drawn.push(args); }
      : vi.fn()),
    set: () => true,
  });
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ctx) as never;
  HTMLCanvasElement.prototype.toBlob = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
  URL.createObjectURL = vi.fn(() => "blob:r");
  URL.revokeObjectURL = vi.fn();
  h.compress.mockReset().mockResolvedValue({ blob: new Blob(["x"]), bytes: 15_000, width: 1, height: 1, underCap: true });
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  await act(async () => root.render(<NameDatePhotoTool />));
  await set("#name-date-candidate", "Asha");
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
});

it.each([
  ["kerala-psc", 150, 200],
  ["passport-35x45", 413, 531],
  ["appsc", 413, 531],
])("makes %s at %i × %i px at every strip height, not stretched, with all of the crop", async (id, width, height) => {
  await pick(id);
  const crop = { ...h.state.box };
  h.cropper.setAspectRatio.mockClear();
  for (const percent of [10, 11, 14, 16, 20, 24, 25]) {
    await strip(percent);
    const { size, part } = await made();
    expect(size, `${percent}%`).toEqual([width, height]);
    const [x, y, w, tall, outX, outY, outW, outH] = part!;
    expect([outX, outY], `${percent}%`).toEqual([0, 0]);
    expect(outW / outH, `${percent}%`).toBeCloseTo(w / tall, 6);
    expect(outH).toBe(height - Math.round((height * percent) / 100));
    expect(x).toBeLessThanOrEqual(crop.x);
    expect(y).toBeLessThanOrEqual(crop.y);
    expect(x + w).toBeGreaterThanOrEqual(crop.x + crop.width - 1e-6);
    expect(y + tall).toBeGreaterThanOrEqual(crop.y + crop.height - 1e-6);
  }
  // Moving the crop box from code made it jump, and cut a face (review, 29 Dec 2026).
  expect(h.cropper.setAspectRatio).not.toHaveBeenCalled();
  expect(h.cropper.setData).not.toHaveBeenCalled();
});

it("leaves the 15% strip, and a strip the form fixes, as they were", async () => {
  for (const [id, width, height] of [["kerala-psc", 150, 200], ["passport-35x45", 413, 531], ["tnpsc", 130, 170]] as const) {
    await pick(id);
    expect(await made()).toEqual({ size: [width, height], part: undefined });
  }
});

it("shows in the preview the same part of the photo as in the file", async () => {
  await pick("kerala-psc");
  for (const percent of [10, 24]) {
    h.drawn.length = 0;
    await strip(percent);
    await settled();
    const shown = drawnPart();
    expect(shown, `${percent}%`).toBeDefined();
    expect((await made()).part).toEqual(shown);
  }
});

// A clean crop got the table around a printed photo into the file (review, 29 Dec 2026).
it("says so while the file shows more than the crop, or less of its foot", async () => {
  const says = () => box.querySelector('[aria-label="White Strip Height"] ~ [role="status"]')!.textContent;
  const MORE = "The photo now shows a little more than your crop. Check the preview.";
  await pick("kerala-psc");
  await settled();
  expect(says()).toBe("");
  for (const percent of [10, 16, 25]) {
    await strip(percent);
    await settled();
    expect(says(), `${percent}%`).toBe(MORE);
  }
  h.photo.height = 1200;
  h.state.box = { x: 0, y: 50, width: 900, height: 1020 }; // as wide as the photo
  await strip(24);
  await settled();
  expect(says()).toBe("Check that your whole head shows above the strip.");
  await strip(15);
  await settled();
  expect(says()).toBe("");
  await strip(24);
  await pick("tnpsc"); // the form fixes this strip
  await settled();
  expect(says()).toBe("");
  h.photo.height = 870;
});

it("grows a crop inside the photo only", () => {
  const photo = { width: 900, height: 1200 };
  // To both sides alike.
  expect(reshapeCrop({ x: 200, y: 0, width: 400, height: 500 }, 1, photo)).toEqual({ x: 150, y: 0, width: 500, height: 500 });
  // No room below: it moves up.
  expect(reshapeCrop({ x: 60, y: 520, width: 600, height: 680 }, 600 / 720, photo)).toEqual({ x: 60, y: 480, width: 600, height: 720 });
  // No room at the side: it moves in.
  expect(reshapeCrop({ x: 300, y: 0, width: 600, height: 680 }, 1, photo)).toEqual({ x: 220, y: 0, width: 680, height: 680 });
  // At the left of a photo as tall as the crop: it stays there.
  expect(reshapeCrop({ x: 0, y: 0, width: 600, height: 1200 }, 0.6, photo)).toEqual({ x: 0, y: 0, width: 720, height: 1200 });
  // As wide as the photo: only the foot can go.
  expect(reshapeCrop({ x: 0, y: 50, width: 900, height: 1020 }, 1, photo)).toEqual({ x: 0, y: 50, width: 900, height: 900 });
});

it("takes a long full name, which was cut at 40 letters without a word", () => {
  expect(box.querySelector<HTMLInputElement>("#name-date-candidate")!.maxLength).toBeGreaterThanOrEqual(80);
});
