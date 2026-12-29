import { imageToCanvas } from "@/lib/imaging";

/**
 * Per channel, how far the background may be from the colour. Only a background a
 * program painted is this even: a real wall has shade and noise, and needs the cut-out.
 */
const NEAR = 4;
/** The same beside the person, where a pixel may be a blend. */
const EDGE_NEAR = 12;
/** Thick patches of pale grey joined to the background, over this share of the picture, may be a shadow. */
const SHADOW_SHARE = 0.002;
/** Longest side of the copy the background is judged on. */
const LOOK_PX = 240;
/** A second thing on the background, larger than this share of the picture, needs the cut-out. */
const SPECK_SHARE = 0.0005;

type Rgb = [number, number, number];

const toRgb = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};

const isNear = (data: Uint8ClampedArray, i: number, [r, g, b]: Rgb, by = NEAR) =>
  Math.abs(data[i] - r) <= by && Math.abs(data[i + 1] - g) <= by && Math.abs(data[i + 2] - b) <= by;

/** Grey, and lighter than a mid grey: what a shadow on a plain wall looks like. */
const isPaleGrey = (data: Uint8ClampedArray, i: number) => {
  const high = Math.max(data[i], data[i + 1], data[i + 2]);
  const low = Math.min(data[i], data[i + 1], data[i + 2]);
  return low >= 130 && high - low <= 18;
};

/**
 * The background of a picture that already has a plain one in `colour`, as 1
 * per background pixel. Null unless the colour runs along the whole top and
 * down both sides, and holds one thing only, standing on the bottom edge, with
 * nothing beside it that could be a shadow. When in doubt it is null: the photo
 * is then cut out, as any other.
 */
export function plainBackgroundMask(data: Uint8ClampedArray, w: number, h: number, colour: Rgb): Uint8Array | null {
  const mask = new Uint8Array(w * h);
  const near = (p: number) => isNear(data, p * 4, colour);
  /** Marks everything joined to `start` that `take` accepts, and returns how much and how far down. */
  const seen = new Uint8Array(w * h);
  const spread = (start: number[], take: (p: number) => boolean) => {
    const queue = start.filter((p) => !seen[p] && take(p));
    for (const p of queue) seen[p] = 1;
    let touchesBottom = false;
    for (let k = 0; k < queue.length; k += 1) {
      const p = queue[k];
      const x = p % w;
      if (p >= w * (h - 1)) touchesBottom = true;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
        if (q < 0 || q >= w * h || seen[q] || !take(q)) continue;
        seen[q] = 1;
        queue.push(q);
      }
    }
    return { found: queue, touchesBottom };
  };

  const top = Array.from({ length: w }, (_, x) => x);
  if (!top.every(near)) return null;
  const quarter = Math.floor(h / 4);
  for (let y = 0; y < quarter; y += 1) if (!near(y * w) || !near(y * w + w - 1)) return null;
  const sides = Array.from({ length: h }, (_, y) => [y * w, y * w + w - 1]).flat();
  for (const p of spread([...top, ...sides], near).found) mask[p] = 1;

  const beside: number[] = [];
  for (let p = 0; p < w * h; p += 1) {
    if (!mask[p]) continue;
    for (const q of [p % w ? p - 1 : -1, p % w < w - 1 ? p + 1 : -1, p - w, p + w]) {
      if (q >= 0 && q < w * h && !mask[q]) beside.push(q);
    }
  }
  const shadow = spread(beside, (p) => !mask[p] && isPaleGrey(data, p * 4)).found;
  // The soft edge of hair is pale grey too, but only a pixel or two wide.
  const grey = new Uint8Array(w * h);
  for (const p of shadow) grey[p] = 1;
  const thick = shadow.filter((p) => {
    const x = p % w;
    if (x < 2 || x > w - 3 || p < w * 2 || p >= w * (h - 2)) return false;
    for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) if (!grey[p + dy * w + dx]) return false;
    return true;
  });
  if (thick.length > w * h * SHADOW_SHARE) return null;
  for (const p of shadow) seen[p] = 0;

  let things = 0;
  for (let p = 0; p < w * h; p += 1) {
    if (seen[p] || mask[p]) continue;
    // Bright spots inside the person belong to the person, so take everything left.
    const { found, touchesBottom } = spread([p], (q) => !mask[q]);
    if (found.length < w * h * SPECK_SHARE) continue;
    things += 1;
    if (things > 1 || !touchesBottom) return null;
  }
  return things === 1 ? mask : null;
}

/**
 * A photo that is already on a plain `hex` background, with that background
 * made see-through; null for any other photo. The cut-out tore the hair and
 * put white dots on the face of such photos (29 Dec 2026), for nothing.
 */
export function cutPlainBackground(
  image: HTMLImageElement,
  size: { width: number; height: number },
  hex: string,
): HTMLCanvasElement | null {
  const colour = toRgb(hex);
  const k = Math.min(1, LOOK_PX / Math.max(size.width, size.height));
  const w = Math.max(1, Math.round(size.width * k));
  const h = Math.max(1, Math.round(size.height * k));
  const pixels = (canvas: HTMLCanvasElement) =>
    canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
  const mask = plainBackgroundMask(pixels(imageToCanvas(image, w, h, hex)).data, w, h, colour);
  if (!mask) return null;

  // Away from the person every pixel goes, whatever its noise: left behind, it read as
  // hair, and the head was measured from the top of the photo.
  const inside = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p += 1) {
    const x = p % w;
    inside[p] = 1;
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      const q = p + dy * w + dx;
      if (x + dx >= 0 && x + dx < w && q >= 0 && q < w * h && !mask[q]) inside[p] = 0;
    }
  }

  const canvas = imageToCanvas(image, size.width, size.height);
  const full = pixels(canvas);
  for (let y = 0, i = 0; y < canvas.height; y += 1) {
    const row = Math.min(h - 1, Math.floor((y / canvas.height) * h)) * w;
    for (let x = 0; x < canvas.width; x += 1, i += 4) {
      const p = row + Math.min(w - 1, Math.floor((x / canvas.width) * w));
      if (inside[p] || (mask[p] && isNear(full.data, i, colour, EDGE_NEAR))) full.data[i + 3] = 0;
    }
  }
  canvas.getContext("2d")!.putImageData(full, 0, 0);
  return canvas;
}
