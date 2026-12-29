/**
 * A see-through signature PNG (what Resize Signature saves by default) came out
 * almost invisible in a merged photo: its empty pixels read as black, so the
 * paper looked dark and the ink was washed to white.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { whitenPaperOnCanvas } from "@/lib/paperFlatten";
import { detectInkBBox } from "@/lib/signature";

/** jsdom has no canvas: just enough of one to hold pixels, fill a colour and draw another canvas. */
const pixels = new WeakMap<HTMLCanvasElement, { data: Uint8ClampedArray; w: number; h: number }>();
const store = (c: HTMLCanvasElement) => {
  const kept = pixels.get(c);
  if (kept && kept.w === c.width && kept.h === c.height) return kept;
  const fresh = { data: new Uint8ClampedArray(c.width * c.height * 4), w: c.width, h: c.height };
  pixels.set(c, fresh);
  return fresh;
};
function context(canvas: HTMLCanvasElement) {
  return {
    globalCompositeOperation: "source-over",
    fillStyle: "",
    save() {},
    restore() { this.globalCompositeOperation = "source-over"; },
    fillRect() {
      const { data } = store(canvas);
      const under = this.globalCompositeOperation === "destination-over";
      for (let i = 0; i < data.length; i += 4) if (!under || data[i + 3] === 0) data.set([255, 255, 255, 255], i);
    },
    drawImage(source: HTMLCanvasElement) {
      const from = store(source);
      const to = store(canvas);
      for (let y = 0; y < to.h; y += 1) for (let x = 0; x < to.w; x += 1) {
        const at = (Math.floor((y * from.h) / to.h) * from.w + Math.floor((x * from.w) / to.w)) * 4;
        if (from.data[at + 3]) to.data.set(from.data.subarray(at, at + 4), (y * to.w + x) * 4);
      }
    },
    getImageData: () => ({ data: store(canvas).data.slice(), width: canvas.width, height: canvas.height }),
    putImageData(image: { data: Uint8ClampedArray }) { store(canvas).data.set(image.data); },
  };
}

/** Dark blue ink, rows 40 to 44, on nothing at all. */
function seeThroughSignature(): HTMLCanvasElement {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    return context(this) as unknown as CanvasRenderingContext2D;
  } as never);
  const canvas = document.createElement("canvas");
  canvas.width = 160;
  canvas.height = 80;
  const { data } = store(canvas);
  for (let y = 40; y < 45; y += 1) for (let x = 30; x < 130; x += 1) data.set([27, 47, 128, 255], (y * 160 + x) * 4);
  return canvas;
}
const at = (c: HTMLCanvasElement, x: number, y: number) => [...store(c).data.subarray((y * c.width + x) * 4, (y * c.width + x) * 4 + 4)];

afterEach(() => vi.restoreAllMocks());

describe("a signature with no paper behind it", () => {
  it("keeps its ink and gets white paper", () => {
    const canvas = seeThroughSignature();
    whitenPaperOnCanvas(canvas);
    expect(at(canvas, 80, 42)).toEqual([27, 47, 128, 255]);
    expect(at(canvas, 5, 5)).toEqual([255, 255, 255, 255]);
  });

  it("is found by auto-detect", () => {
    const box = detectInkBBox(seeThroughSignature());
    expect(box).toEqual({ x: 30, y: 40, width: 100, height: 5 });
  });
});
