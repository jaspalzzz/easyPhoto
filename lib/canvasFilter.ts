/**
 * Brightness, contrast and blur by hand, for browsers whose canvas has no
 * `filter`. Safari, so every iPhone, ignores that setting without a word: the
 * slider moved and the picture and the file stayed as they were (30 Dec 2026).
 * The sums are the ones the filter does in Chrome and Firefox.
 */

export interface Light {
  /** Per cent; 100 leaves the photo as it is. */
  brightness: number;
  contrast: number;
}

/** What brightness, then contrast, make of each of the 256 values. */
export function lightTable({ brightness, contrast }: Light): Uint8ClampedArray {
  const table = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v += 1) {
    const lit = Math.min(255, (v * brightness) / 100);
    table[v] = ((lit - 127.5) * contrast) / 100 + 127.5;
  }
  return table;
}

/** A part of a photo on a canvas of its own, `width` × `height`, with the light changed. */
export function drawLit(
  source: CanvasImageSource,
  part: { sx: number; sy: number; sw: number; sh: number },
  size: { width: number; height: number },
  light: Light,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(size.width));
  canvas.height = Math.max(1, Math.round(size.height));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Could not acquire 2D canvas context.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, part.sx, part.sy, part.sw, part.sh, 0, 0, canvas.width, canvas.height);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = image;
  const table = lightTable(light);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = table[data[i]];
    data[i + 1] = table[data[i + 1]];
    data[i + 2] = table[data[i + 2]];
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** How far one box blur looks back and ahead, in pixels. */
type Box = readonly [back: number, ahead: number];

/** The three box blurs that stand in for a Gaussian one, by the rule of the SVG filter standard. */
function boxesFor(sigma: number): Box[] {
  const size = Math.floor((sigma * 3 * Math.sqrt(2 * Math.PI)) / 4 + 0.5);
  if (size < 2) return [];
  const half = Math.floor(size / 2);
  // An even box has no middle: one leans back, the next ahead, and the last is a pixel wider.
  return size % 2 ? [[half, half], [half, half], [half, half]] : [[half, half - 1], [half - 1, half], [half, half]];
}

/** One box blur along each line of `length` pixels. Outside the picture is empty, as in the browser's own blur. */
function boxBlur(from: Float32Array, to: Float32Array, [back, ahead]: Box, length: number, step: number, lines: number, lineStep: number): void {
  const share = 1 / (back + ahead + 1);
  for (let line = 0; line < lines; line += 1) {
    const start = line * lineStep;
    let sum = 0;
    for (let k = 0; k < Math.min(ahead, length); k += 1) sum += from[start + k * step];
    for (let k = 0; k < length; k += 1) {
      if (k + ahead < length) sum += from[start + (k + ahead) * step];
      if (k > back) sum -= from[start + (k - back - 1) * step];
      to[start + k * step] = sum * share;
    }
  }
}

/** Blurs RGBA pixels in place, as `filter: blur(<sigma>px)` does. */
export function blurPixels(data: Uint8ClampedArray, width: number, height: number, sigma: number): void {
  const boxes = boxesFor(sigma);
  if (!boxes.length) return;
  // Only the ink and the room its blur needs: a signature is a small part of its paper.
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    if (!data[(y * width + x) * 4 + 3]) continue;
    if (x < left) left = x;
    if (x > right) right = x;
    if (y < top) top = y;
    bottom = y;
  }
  if (right < 0) return;
  const reach = boxes.reduce((sum, [back, ahead]) => sum + Math.max(back, ahead), 0);
  left = Math.max(0, left - reach);
  top = Math.max(0, top - reach);
  const w = Math.min(width, right + reach + 1) - left;
  const h = Math.min(height, bottom + reach + 1) - top;

  const plane = (value: (i: number, p: number) => number) => {
    const values = new Float32Array(w * h);
    for (let y = 0, p = 0; y < h; y += 1) {
      for (let x = 0, i = ((top + y) * width + left) * 4; x < w; x += 1, p += 1, i += 4) values[p] = value(i, p);
    }
    return values;
  };
  const spare = new Float32Array(w * h);
  const blur = (values: Float32Array) => {
    for (const box of boxes) {
      boxBlur(values, spare, box, w, 1, h, w);
      boxBlur(spare, values, box, h, w, w, 1);
    }
    return values;
  };
  // Colour counts by how solid it is, or the colour of see-through pixels would run into the ink.
  const alpha = plane((i) => data[i + 3]);
  const colours = [0, 1, 2].map((c) => blur(plane((i, p) => data[i + c] * alpha[p])));
  blur(alpha);
  for (let y = 0, p = 0; y < h; y += 1) {
    for (let x = 0, i = ((top + y) * width + left) * 4; x < w; x += 1, p += 1, i += 4) {
      data[i + 3] = alpha[p];
      if (alpha[p] > 0.01) for (let c = 0; c < 3; c += 1) data[i + c] = colours[c][p] / alpha[p];
    }
  }
}
