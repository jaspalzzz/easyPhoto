/**
 * A small 2D canvas with real pixels for jsdom, which has none, so that a test
 * can look at the picture the visitor gets. Only what the signature code uses:
 * fills, pictures scaled or turned by quarters, and reading and writing pixels.
 */
import { vi } from "vitest";

type Rgba = [number, number, number, number];
type Mode = "source-over" | "destination-over" | "destination-out";

const buffers = new WeakMap<object, { width: number; height: number; data: Uint8ClampedArray }>();

function bufferOf(canvas: HTMLCanvasElement) {
  let b = buffers.get(canvas);
  if (!b || b.width !== canvas.width || b.height !== canvas.height) {
    b = { width: canvas.width, height: canvas.height, data: new Uint8ClampedArray(canvas.width * canvas.height * 4) };
    buffers.set(canvas, b);
  }
  return b;
}

function blend(data: Uint8ClampedArray, i: number, [r, g, b, a]: Rgba, mode: Mode) {
  const top = a / 255;
  const under = data[i + 3] / 255;
  if (mode === "destination-out") {
    data[i + 3] = 255 * under * (1 - top);
    return;
  }
  const over = mode === "source-over";
  const out = top + under * (1 - top);
  if (!out) return;
  const share = over ? top / out : (top * (1 - under)) / out;
  [r, g, b].forEach((v, c) => { data[i + c] = v * share + data[i + c] * (1 - share); });
  data[i + 3] = 255 * out;
}

const hex = (colour: string): Rgba => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16)).concat(255) as Rgba;

function context(canvas: HTMLCanvasElement) {
  const saved: Mode[] = [];
  const ctx = {
    canvas,
    fillStyle: "#000000",
    globalCompositeOperation: "source-over" as Mode,
    imageSmoothingQuality: "low",
    matrix: [1, 0, 0, 1, 0, 0],
    save: () => saved.push(ctx.globalCompositeOperation),
    restore: () => { ctx.globalCompositeOperation = saved.pop()!; },
    setTransform: (...m: number[]) => { ctx.matrix = m; },
    fillRect(x: number, y: number, w: number, h: number) {
      const b = bufferOf(canvas);
      for (let yy = y; yy < Math.min(b.height, y + h); yy++)
        for (let xx = x; xx < Math.min(b.width, x + w); xx++) blend(b.data, (yy * b.width + xx) * 4, hex(ctx.fillStyle), ctx.globalCompositeOperation);
    },
    strokeRect: () => {},
    createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    getImageData(x: number, y: number, width: number, height: number) {
      const b = bufferOf(canvas);
      const data = new Uint8ClampedArray(width * height * 4);
      for (let yy = 0; yy < height; yy++)
        data.set(b.data.subarray(((y + yy) * b.width + x) * 4, ((y + yy) * b.width + x + width) * 4), yy * width * 4);
      return { width, height, data };
    },
    putImageData(img: { width: number; height: number; data: Uint8ClampedArray }, x: number, y: number) {
      const b = bufferOf(canvas);
      for (let yy = 0; yy < img.height; yy++)
        b.data.set(img.data.subarray(yy * img.width * 4, (yy + 1) * img.width * 4), ((y + yy) * b.width + x) * 4);
    },
    drawImage(source: HTMLCanvasElement, ...n: number[]) {
      const from = bufferOf(source);
      const [sx, sy, sw, sh, dx, dy, dw, dh] =
        n.length === 8 ? n : [0, 0, from.width, from.height, n[0], n[1], n[2] ?? from.width, n[3] ?? from.height];
      const to = bufferOf(canvas);
      const [a, b, c, d, e, f] = ctx.matrix;
      for (let y = 0; y < dh; y++) {
        for (let x = 0; x < dw; x++) {
          // Turned by quarters: where the middle of this pixel lands.
          const tx = Math.floor(a * (dx + x + 0.5) + c * (dy + y + 0.5) + e);
          const ty = Math.floor(b * (dx + x + 0.5) + d * (dy + y + 0.5) + f);
          if (tx < 0 || ty < 0 || tx >= to.width || ty >= to.height) continue;
          // The mean of every source pixel under it.
          const x0 = Math.floor(sx + (x * sw) / dw), x1 = Math.max(x0 + 1, Math.ceil(sx + ((x + 1) * sw) / dw));
          const y0 = Math.floor(sy + (y * sh) / dh), y1 = Math.max(y0 + 1, Math.ceil(sy + ((y + 1) * sh) / dh));
          const sum = [0, 0, 0, 0];
          let count = 0;
          for (let yy = y0; yy < Math.min(y1, from.height); yy++) {
            for (let xx = x0; xx < Math.min(x1, from.width); xx++) {
              const i = (yy * from.width + xx) * 4;
              const alpha = from.data[i + 3];
              for (let k = 0; k < 3; k++) sum[k] += from.data[i + k] * alpha;
              sum[3] += alpha;
              count++;
            }
          }
          if (!count || !sum[3]) continue;
          blend(to.data, (ty * to.width + tx) * 4, [sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3], sum[3] / count], ctx.globalCompositeOperation);
        }
      }
    },
  };
  return ctx;
}

/** Gives every canvas real pixels until `vi.restoreAllMocks()`. */
export function usePixelCanvas(): void {
  const contexts = new WeakMap<HTMLCanvasElement, ReturnType<typeof context>>();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    if (!contexts.has(this)) contexts.set(this, context(this));
    return contexts.get(this)!;
  } as never);
}

/** A picture made by giving the colour of each pixel. */
export function picture(width: number, height: number, colour: (x: number, y: number) => number[]): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const { data } = bufferOf(canvas);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [r, g, b, a = 255] = colour(x, y);
      data.set([r, g, b, a], (y * width + x) * 4);
    }
  return canvas;
}
