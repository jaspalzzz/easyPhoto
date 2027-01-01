/**
 * What a photo sent as a signature really shows: ink on paper, paper with the
 * table round it, or a picture of something else. Works on a small copy, on
 * plain pixel arrays, so it costs a few milliseconds on a cheap phone.
 */

import { SIGNATURE_PAPER_FLOOR_SHARE, whitenedPaperCopy, type FlattenOptions } from "@/lib/paperFlatten";
import { signatureStackParams, stackedBands } from "@/lib/signature";

const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Longest side of the small copy the scene is read from. */
export const SCENE_SIDE = 480;

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** The colour of the paper: the middle colour of the brightest pixels. */
export function paperColour(pixels: Uint8ClampedArray): Rgb {
  const counts = new Uint32Array(256);
  const total = pixels.length / 4;
  for (let i = 0; i < pixels.length; i += 4) counts[luma(pixels[i], pixels[i + 1], pixels[i + 2]) | 0] += 1;
  let bright = 255;
  for (let seen = 0; bright > 0 && seen + counts[bright] < total * 0.05; bright -= 1) seen += counts[bright];
  const rgb = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  let n = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (luma(pixels[i], pixels[i + 1], pixels[i + 2]) < bright * 0.85) continue;
    for (let c = 0; c < 3; c += 1) rgb[c][pixels[i + c]] += 1;
    n += 1;
  }
  const [r, g, b] = rgb.map((h) => {
    let v = 0;
    for (let seen = h[0]; v < 255 && seen < n / 2; ) seen += h[(v += 1)];
    return Math.max(1, v);
  });
  return { r, g, b };
}

/** Sliding-window minimum (or maximum) of a 0/1 mask along both axes; pixels outside count as `outside`. */
function sweep(mask: Uint8Array, w: number, h: number, r: number, keep: 0 | 1, outside: 0 | 1): Uint8Array {
  const pass = (src: Uint8Array, n: number, lines: number, step: number, line: number) => {
    const out = new Uint8Array(src.length);
    for (let l = 0; l < lines; l += 1) {
      const at = (i: number) => (i < 0 || i >= n ? outside : src[l * line + i * step]);
      // How many pixels in the window hold the value that wins (0 when eroding, 1 when growing).
      let hits = 0;
      for (let i = -r; i <= r; i += 1) if (at(i) === keep) hits += 1;
      for (let i = 0; i < n; i += 1) {
        out[l * line + i * step] = hits > 0 ? keep : 1 - keep;
        if (at(i + r + 1) === keep) hits += 1;
        if (at(i - r) === keep) hits -= 1;
      }
    }
    return out;
  };
  return pass(pass(mask, w, h, 1, w), h, w, w, 1);
}

/** The part of `mask` joined to any of the `starts` that lie in it. */
function joinedTo(mask: Uint8Array, w: number, h: number, starts: Iterable<number>): Uint8Array {
  const out = new Uint8Array(mask.length);
  const stack: number[] = [];
  const visit = (p: number) => {
    if (!mask[p] || out[p]) return;
    out[p] = 1;
    stack.push(p);
  };
  for (const p of starts) visit(p);
  while (stack.length) {
    const p = stack.pop()!;
    const x = p % w;
    if (x > 0) visit(p - 1);
    if (x < w - 1) visit(p + 1);
    if (p >= w) visit(p - w);
    if (p < (h - 1) * w) visit(p + w);
  }
  return out;
}

/**
 * How much of the table lies inside the outline drawn tight round the paper, as
 * a share of the paper. A sheet of paper has straight sides, so next to none;
 * the background of a person has a person in the middle of it.
 */
function bitesIntoPaper(table: Uint8Array, w: number, h: number): number {
  // Convex outline of the paper from each row's first and last pixel.
  const pts: Array<[number, number]> = [];
  let paper = 0;
  for (let y = 0; y < h; y += 1) {
    let first = -1;
    let last = -1;
    for (let x = 0; x < w; x += 1) {
      if (table[y * w + x]) continue;
      paper += 1;
      if (first < 0) first = x;
      last = x;
    }
    if (first >= 0) pts.push([first, y], [last + 1, y], [first, y + 1], [last + 1, y + 1]);
  }
  if (!paper) return 1;
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (points: Array<[number, number]>) => {
    const hull: Array<[number, number]> = [];
    for (const p of points) {
      while (hull.length > 1) {
        const [a, b] = [hull[hull.length - 2], hull[hull.length - 1]];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        hull.pop();
      }
      hull.push(p);
    }
    return hull.slice(0, -1);
  };
  const hull = [...half(pts), ...half([...pts].reverse())];
  const area = Math.abs(hull.reduce((sum, [x, y], i) => {
    const [nx, ny] = hull[(i + 1) % hull.length];
    return sum + x * ny - nx * y;
  }, 0)) / 2;
  return Math.max(0, area - paper) / paper;
}

/** Grows back what is left of a mask after thinning it, so only parts 2r+1 pixels thick stay. */
const thicker = (mask: Uint8Array, w: number, h: number, r: number, outside: 0 | 1) =>
  sweep(sweep(mask, w, h, r, 0, outside), w, h, r, 1, 0);

/**
 * Only the parts of a mask at least 2r+1 pixels thick. At the picture's edge a
 * part may go on outside it, so there less will do. That lets a line drawn
 * along the edge pass, see {@link partsWithCore}.
 */
function solidParts(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const W = w + 2 * r;
  const H = h + 2 * r;
  const wide = new Uint8Array(W * H).fill(1);
  for (let y = 0; y < h; y += 1) wide.set(mask.subarray(y * w, (y + 1) * w), (y + r) * W + r);
  const solid = thicker(wide, W, H, r, 1);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) out.set(solid.subarray((y + r) * W + r, (y + r) * W + r + w), y * w);
  return out;
}

/** The parts of `solid` that are thicker inside the picture than a pen or marker line is. */
function partsWithCore(solid: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const core = thicker(solid, w, h, Math.round(r * 0.65), 0);
  return joinedTo(solid, w, h, positions(core));
}

function* positions(mask: Uint8Array): Generator<number> {
  for (let p = 0; p < mask.length; p += 1) if (mask[p]) yield p;
}

/** The largest piece of `mask` that holds together. */
function largestPart(mask: Uint8Array, w: number, h: number): Uint8Array {
  const left = Uint8Array.from(mask);
  let best: Uint8Array = left;
  let most = 0;
  for (let p = 0; p < left.length; p += 1) {
    if (!left[p]) continue;
    const part = joinedTo(left, w, h, [p]);
    let size = 0;
    for (let q = p; q < part.length; q += 1) {
      if (!part[q]) continue;
      left[q] = 0;
      size += 1;
    }
    if (size > most) {
      most = size;
      best = part;
    }
  }
  return best;
}

const flip = (mask: Uint8Array) => mask.map((v) => 1 - v);
const share = (mask: Uint8Array) => mask.reduce((n, v) => n + v, 0) / mask.length;
/** The value a `part` (0 to 1) of the way up the sorted list. */
const at = (values: number[], part: number) => values.sort((a, b) => a - b)[Math.floor(values.length * part)] ?? 0;

/** Parts at least this much of the longest side thick are too thick for a pen or marker line. */
const SOLID_RADIUS = 0.018;
const solidRadius = (w: number, h: number) => Math.max(3, Math.round(SOLID_RADIUS * Math.max(w, h)));

export interface SignatureScene {
  /**
   * "photo": a person or a thing, not ink on paper.
   * "table": paper, and the table it lies on shows past its edge.
   * "paper": anything else, also when it isn't clear.
   */
  kind: "paper" | "table" | "photo";
  paper: Rgb;
  /** For "table": 1 where the table is, width × height of the small copy. */
  table?: { mask: Uint8Array; width: number; height: number };
  /** How light the darkest large shadow is, as a share of the paper; unset without one. */
  shadow?: number;
}

/**
 * Reads a small RGBA copy (no empty pixels) of the photo. "table" and "photo"
 * are said only when it is clear, because the table is then taken out and the
 * visitor is told: a stroke that runs off the picture is never thick enough,
 * and a shadow has the paper's own colour and a soft edge.
 */
export function readScene(pixels: Uint8ClampedArray, w: number, h: number): SignatureScene {
  const paper = paperColour(pixels);
  const paperLight = luma(paper.r, paper.g, paper.b);
  const total = w * h;
  /** Lightness and strength of colour, both compared with the paper. */
  const light = new Float32Array(total);
  const tint = new Float32Array(total);
  /** Brown is above 0 and blue below it, however thin the colour; black and grey are near 0. */
  const cast = new Float32Array(total);
  const other = new Uint8Array(total);
  for (let p = 0, i = 0; p < total; p += 1, i += 4) {
    const r = pixels[i] / paper.r;
    const g = pixels[i + 1] / paper.g;
    const b = pixels[i + 2] / paper.b;
    light[p] = luma(pixels[i], pixels[i + 1], pixels[i + 2]) / paperLight;
    tint[p] = (Math.max(r, g, b) + 0.04) / (Math.min(r, g, b) + 0.04);
    cast[p] = (r - b) / Math.max(0.05, 1 - Math.min(r, g, b));
    if (light[p] < 0.5 || tint[p] > 1.35) other[p] = 1;
  }
  const r = solidRadius(w, h);
  const edged = solidParts(other, w, h, r);
  const solid = partsWithCore(edged, w, h, r);

  // Beyond any straight edge of a sheet lies a corner of the picture.
  const corners = [0, w - 1, (h - 1) * w, total - 1];
  let surround = joinedTo(solid, w, h, corners);
  if (!share(surround)) {
    const sliver = joinedTo(edged, w, h, corners);
    if (isSliver(sliver, other, cast, w, h)) surround = sliver;
  }
  // Bright grain in the wood leaves holes: only the biggest piece is the sheet.
  const table = share(surround) >= 0.003 ? flip(largestPart(flip(surround), w, h)) : null;
  if (table && isTable(table, light, tint, w, h)) {
    return { kind: "table", paper, table: { mask: table, width: w, height: h } };
  }

  const lights: number[] = [];
  const tints: number[] = [];
  for (let p = 0; p < total; p += 1) {
    if (!solid[p]) continue;
    lights.push(light[p]);
    tints.push(tint[p]);
  }
  // Hair, skin and clothes differ a lot; a shadow, a finger or a thumb print does not.
  const dark = at(lights, 0.1);
  const photo = lights.length >= total * 0.15 && at(lights, 0.9) - dark >= 0.3;
  if (photo) return { kind: "photo", paper };
  // Ink is darker than this, and a table or a finger has a colour of its own.
  const shadow = lights.length >= total * 0.01 && dark >= 0.25 && at(tints, 0.5) < 1.2;
  return shadow ? { kind: "paper", paper, shadow: dark } : { kind: "paper", paper };
}

/**
 * A narrow strip of table along a whole side. A line under a tightly cropped
 * signature looks just like it, but has the colour of the other ink.
 */
function isSliver(strip: Uint8Array, other: Uint8Array, cast: Float32Array, w: number, h: number): boolean {
  const along = (n: number, at: (i: number) => number) => {
    let hits = 0;
    for (let i = 0; i < n; i += 1) hits += strip[at(i)];
    return hits >= n * 0.97;
  };
  const wholeSide =
    along(w, (x) => x) || along(w, (x) => (h - 1) * w + x) || along(h, (y) => y * w) || along(h, (y) => y * w + w - 1);
  if (!wholeSide) return false;
  const inStrip: number[] = [];
  const inInk: number[] = [];
  for (let p = 0; p < other.length; p += 1) if (other[p]) (strip[p] ? inStrip : inInk).push(cast[p]);
  return inInk.length > 0 && Math.abs(at(inStrip, 0.5) - at(inInk, 0.5)) >= 0.2;
}

function isTable(table: Uint8Array, light: Float32Array, tint: Float32Array, w: number, h: number): boolean {
  if (bitesIntoPaper(table, w, h) > 0.06) return false;
  const lights: number[] = [];
  const tints: number[] = [];
  /** How far the brightness jumps right at the edge. */
  const steps: number[] = [];
  const near = 4;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const p = y * w + x;
      if (!table[p]) continue;
      lights.push(light[p]);
      tints.push(tint[p]);
      const inside =
        (x === 0 || table[p - 1]) && (x === w - 1 || table[p + 1]) && (y === 0 || table[p - w]) && (y === h - 1 || table[p + w]);
      if (inside) continue;
      let low = Infinity;
      let high = 0;
      for (let yy = Math.max(0, y - near); yy <= Math.min(h - 1, y + near); yy += 1) {
        for (let xx = Math.max(0, x - near); xx <= Math.min(w - 1, x + near); xx += 1) {
          const v = light[yy * w + xx];
          if (v < low) low = v;
          if (v > high) high = v;
        }
      }
      steps.push(high - low);
    }
  }
  const shade = at(lights, 0.5);
  // A shadow fades in at its edge.
  if (at(steps, 0.5) < 0.85 * (1 - shade)) return false;
  if (at(tints, 0.5) >= 1.35 || shade < 0.3) return true;
  // A grey desk, or a hard shadow on the paper: then there may be ink in it.
  // The sheet's own shadow lies right beside it, so that strip doesn't count.
  const inner = sweep(table, w, h, 10, 0, 1);
  let marks = 0;
  for (let p = 0; p < inner.length; p += 1) if (inner[p] && light[p] < shade * 0.8) marks += 1;
  return marks <= lights.length * 0.002;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Steepest slope of a side of the sheet: a photo held about 7 degrees off. */
const SLANT = 0.12;
/** Thickest a line is taken to be, soft edge included, in px of the small copy. */
const LINE_PX = 5;

/**
 * How much clear paper lies on the inner side of a straight line along one side of a
 * picture, up to `most` px; 0 without such a line. Letters stand close to the line
 * under a name, and a straight stroke of a letter has the rest of the letter beside it.
 * `inked` takes how far in from that side, and how far along it.
 */
function clearBesideLine(
  inked: (inward: number, along: number) => boolean,
  depth: number,
  length: number,
  most: number,
): number {
  const middle = (length - 1) / 2;
  const samples = Math.ceil(length / 2);
  let best = 0;
  for (let slope = -SLANT; slope <= SLANT + 0.001; slope += 0.01) {
    for (let start = 0; start <= depth / 4; start += 1) {
      const line = (along: number) => Math.round(start + slope * (along - middle));
      let misses = 0;
      for (let a = 0; a < length && misses <= samples / 4; a += 2) {
        const inward = line(a);
        if (!inked(inward, a) && !inked(inward - 1, a) && !inked(inward + 1, a)) misses += 1;
      }
      if (misses > samples / 4) continue;
      const gaps: number[] = [];
      // Its ends don't count: there the next side of the sheet comes in.
      for (let a = Math.round(length / 10); a < length * 0.9; a += 2) {
        let gap = LINE_PX;
        while (gap < most && !inked(line(a) + gap, a)) gap += 1;
        gaps.push(gap === LINE_PX ? 0 : gap);
      }
      best = Math.max(best, at(gaps, 0.05));
    }
  }
  return best;
}

/**
 * Whether the edge of the sheet, or a printed box, was read as ink: lines along two
 * neighbouring sides of the part kept, or one right across the photo and far from
 * the name. Any other single line is the visitor's own, under or over the name.
 */
function hasSheetEdges(ink: ArrayLike<number>, w: number, h: number, box: Box): boolean {
  const left = Math.max(0, Math.floor(box.x));
  const top = Math.max(0, Math.floor(box.y));
  const right = Math.min(w, Math.ceil(box.x + box.width)) - 1;
  const bottom = Math.min(h, Math.ceil(box.y + box.height)) - 1;
  const width = right - left + 1;
  const height = bottom - top + 1;
  const long = Math.max(w, h);
  // A side this short may be the height of a letter.
  if (Math.min(width, height) < 0.15 * long) return false;
  const far = Math.round(0.1 * long);
  const inked = (x: number, y: number) => x >= left && x <= right && y >= top && y <= bottom && !!ink[y * w + x];
  const level = Math.max(
    clearBesideLine((inward, along) => inked(left + along, top + inward), height, width, far),
    clearBesideLine((inward, along) => inked(left + along, bottom - inward), height, width, far),
  );
  const upright = Math.max(
    clearBesideLine((inward, along) => inked(left + inward, top + along), width, height, far),
    clearBesideLine((inward, along) => inked(right - inward, top + along), width, height, far),
  );
  return (
    Math.min(level, upright) >= 0.025 * long ||
    (level >= far && width >= w - 2) ||
    (upright >= far && height >= h - 2)
  );
}

/**
 * Whether strips of the table run along two or more sides of the photo. A sheet that
 * fills the photo, turned a few degrees, leaves a thin wedge at each corner: too thin to
 * be told from a pen line as the table, and no straight line either. A stroke that runs
 * off the photo covers little of a side, and has the rest of the name close beside it.
 * `partCut`: some of the table was found and taken out, so one side is enough.
 */
function hasTableStrips(ink: ArrayLike<number>, w: number, h: number, box: Box, partCut: boolean): boolean {
  const long = Math.max(w, h);
  // Cut to the name, its own strokes and the line under it lie along the sides.
  if (Math.min(w, h) < 0.5 * long) return false;
  const left = Math.max(0, Math.floor(box.x));
  const top = Math.max(0, Math.floor(box.y));
  const right = Math.min(w, Math.ceil(box.x + box.width));
  const bottom = Math.min(h, Math.ceil(box.y + box.height));
  const clear = Math.ceil(0.05 * long);
  const deepest = Math.ceil(0.12 * long);
  const inked = (x: number, y: number) => x >= left && x < right && y >= top && y < bottom && !!ink[y * w + x];
  /** The longest strip along a side with clear paper beside it, as a share of that side. */
  const strip = (from: number, to: number, at: (inward: number, along: number) => boolean) => {
    let longest = 0;
    let start = -1;
    let last = -1;
    for (let along = from; along < to; along += 1) {
      if (!at(0, along) && !at(1, along) && !at(2, along)) continue;
      let gap = 0;
      for (let inward = 1; inward < deepest + clear && gap < clear; inward += 1) gap = at(inward, along) ? 0 : gap + 1;
      if (gap < clear) continue;
      // The grain of the wood leaves small holes.
      if (start < 0 || along - last > 5) start = along;
      last = along;
      longest = Math.max(longest, last - start + 1);
    }
    return longest / (to - from);
  };
  const sides = [
    strip(left, right, (inward, along) => inked(along, inward)),
    strip(left, right, (inward, along) => inked(along, h - 1 - inward)),
    strip(top, bottom, (inward, along) => inked(inward, along)),
    strip(top, bottom, (inward, along) => inked(w - 1 - inward, along)),
  ];
  return sides.filter((length) => length >= 0.25).length >= (partCut ? 1 : 2);
}

/**
 * Whether more than a signature is left in the finished picture: a thick dark
 * patch at the photo's edge, marks all along three sides of it, such as a
 * patterned cloth, strips of the table, or the edges of the sheet. `alpha` is
 * the cleaned ink on a small copy, `box` the part kept, `partCut` as for
 * {@link hasTableStrips}.
 */
export function strayMarks(
  alpha: Uint8Array,
  w: number,
  h: number,
  box: Box,
  partCut = false,
): boolean {
  const ink = alpha.map((v) => (v > 128 ? 1 : 0));
  const kept = new Uint8Array(ink.length);
  for (let y = Math.max(0, Math.floor(box.y)); y < Math.min(h, box.y + box.height); y += 1) {
    for (let x = Math.max(0, Math.floor(box.x)); x < Math.min(w, box.x + box.width); x += 1) kept[y * w + x] = 1;
  }
  const row = (y: number) => Array.from({ length: w }, (_, x) => y * w + x);
  const column = (x: number) => Array.from({ length: h }, (_, y) => y * w + x);
  const sides = [row(0), row(h - 1), column(0), column(w - 1)];
  // A photo cropped close to the signature has a stroke or two on every side as well.
  const crowded = (side: number[]) => {
    const inked = side.map((p) => alpha[p] > 40 && !!kept[p]);
    const crossings = inked.filter((v, i) => v && !inked[i - 1]).length;
    return crossings >= 4 || inked.filter(Boolean).length >= side.length * 0.6;
  };
  if (sides.filter(crowded).length >= 3) return true;
  // The shadow at a sheet's edge can be fainter than ink.
  const pale = alpha.map((v) => (v > 60 ? 1 : 0));
  if (hasTableStrips(pale, w, h, box, partCut) || hasSheetEdges(pale, w, h, box)) return true;
  const r = solidRadius(w, h);
  const patch = joinedTo(partsWithCore(solidParts(ink, w, h, r), w, h, r), w, h, sides.flat());
  return share(patch.map((v, p) => v & kept[p])) >= 0.005;
}

/**
 * Whether a cleaned, trimmed signature seems to lie on its side: much taller than
 * wide, and not because several lines were written one below another. Of those
 * even the tallest is a good deal wider than tall. A name on its side also falls
 * into parts, at each gap between its words or letters, but the longest word, or
 * the widest letter, is about as tall as the name is wide, or taller.
 */
export function liesOnSide(alpha: ArrayLike<number>, w: number, h: number): boolean {
  const { minInk, minGap } = signatureStackParams(w, h);
  const parts: Array<{ top: number; bottom: number; left: number; right: number }> = [];
  for (let y = 0; y < h; y += 1) {
    let count = 0;
    let left = w;
    let right = 0;
    for (let x = 0; x < w; x += 1) {
      if (alpha[y * w + x] <= 16) continue;
      count += 1;
      if (x < left) left = x;
      right = x;
    }
    if (count <= minInk) continue;
    const last = parts[parts.length - 1];
    if (last && y - last.bottom - 1 < minGap) {
      last.bottom = y;
      last.left = Math.min(last.left, left);
      last.right = Math.max(last.right, right);
    } else {
      parts.push({ top: y, bottom: y, left, right });
    }
  }
  if (!parts.length) return false;
  const tall = (part: (typeof parts)[number]) => part.bottom - part.top + 1;
  const wide = (part: (typeof parts)[number]) => part.right - part.left + 1;
  const all = {
    top: parts[0].top,
    bottom: parts[parts.length - 1].bottom,
    left: Math.min(...parts.map((part) => part.left)),
    right: Math.max(...parts.map((part) => part.right)),
  };
  const tallest = parts.reduce((most, part) => (tall(part) > tall(most) ? part : most));
  return tall(all) > wide(all) * 1.4 && tall(tallest) > wide(tallest) * 0.75;
}

/**
 * Whether a sheet with `copies` signatures one below another lies on its side: they are
 * counted across it instead, and each is longer than it is thick. Three names side by
 * side are counted across too, but those are upright, and not what the exam asks for.
 * So are the three words of a name written three times with no clear space between.
 */
export function sheetLiesOnSide(alpha: ArrayLike<number>, w: number, h: number, copies: number): boolean {
  const rows = new Uint32Array(h);
  const columns = new Uint32Array(w);
  for (let y = 0, p = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1, p += 1) {
      if (alpha[p] <= 16) continue;
      rows[y] += 1;
      columns[x] += 1;
    }
  }
  const down = stackedBands(rows, signatureStackParams(w, h));
  const across = stackedBands(columns, signatureStackParams(h, w));
  if (down.length === copies || across.length !== copies) return false;
  if (Math.max(...across) >= Math.max(...down)) return false;
  // One name signed again and again is about as thick each time; its words differ in length.
  if (Math.max(...across) > 1.5 * Math.min(...across)) return false;
  // Wider apart than a line is high: more than the space between two words.
  const apart = (w - across.reduce((sum, thick) => sum + thick, 0)) / (copies - 1);
  return apart > (1.3 * Math.max(...down)) / copies || !hasEvenLines(rows, copies);
}

/** Whether `count` lines of writing at even distances show in the ink per row, though they touch. */
function hasEvenLines(rows: ArrayLike<number>, count: number): boolean {
  const n = rows.length;
  const reach = Math.round(n * 0.01);
  const ink = Array.from(rows, (_, y) => {
    let sum = 0;
    for (let i = Math.max(0, y - reach); i <= Math.min(n - 1, y + reach); i += 1) sum += rows[i];
    return sum;
  });
  const most = Math.max(...ink);
  for (let part = 0.1; part <= 0.7; part += 0.05) {
    const lines: Array<{ start: number; end: number }> = [];
    let start = -1;
    for (let y = 0; y <= n; y += 1) {
      const inked = y < n && ink[y] > part * most;
      if (inked && start < 0) start = y;
      if (inked || start < 0) continue;
      if (y - start >= 0.03 * n) lines.push({ start, end: y });
      start = -1;
    }
    if (lines.length !== count) continue;
    const thick = lines.map((line) => line.end - line.start);
    const apart = lines.slice(1).map((line, i) => (line.start + line.end - lines[i].start - lines[i].end) / 2);
    if (Math.max(...thick) < 1.6 * Math.min(...thick) && Math.max(...apart) < 1.3 * Math.min(...apart)) return true;
  }
  return false;
}

// ---- Canvas side ----

/** Size of the small copy of a `width` × `height` picture. */
export function sceneSize(width: number, height: number): { width: number; height: number } {
  const k = Math.min(1, SCENE_SIDE / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

function smallCopy(image: CanvasImageSource, width: number, height: number, onWhite: boolean): ImageData {
  const size = sceneSize(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Could not acquire 2D canvas context.");
  if (onWhite) {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, size.width, size.height);
  }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, size.width, size.height);
  return ctx.getImageData(0, 0, size.width, size.height);
}

/** {@link readScene} for a loaded picture. */
export function sceneOf(image: CanvasImageSource, size: { width: number; height: number }): SignatureScene {
  const small = smallCopy(image, size.width, size.height, true);
  return readScene(small.data, small.width, small.height);
}

/** A white-paper copy of the photo, without the table and without its shadows. */
export function whitenScene(
  image: HTMLImageElement | HTMLCanvasElement,
  size: { width: number; height: number },
  scene: SignatureScene,
  opts: FlattenOptions = {},
): HTMLCanvasElement {
  // The floor keeps thick ink from passing for paper. Under a shadow darker
  // than that floor the paper itself stayed grey, as a block in the signature.
  const copy = whitenedPaperCopy(image, size.width, size.height, {
    ...opts,
    ...(scene.shadow && { paperFloorShare: Math.min(SIGNATURE_PAPER_FLOOR_SHARE, scene.shadow * 0.8) }),
  });
  if (scene.table) whitenTable(copy, scene.table);
  return copy;
}

/** Paints the table white on a white-paper copy of the photo, so that only the sheet is read for ink. */
function whitenTable(canvas: HTMLCanvasElement, table: NonNullable<SignatureScene["table"]>): void {
  const { width: w, height: h } = table;
  // A little wider, for the sheet's own dark edge.
  const mask = sweep(table.mask, w, h, 2, 1, 0);
  // Where the table runs out along the picture's side it leaves a sliver.
  const along = sweep(table.mask, w, h, 12, 1, 0);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (along[y * w + x] && (x < 2 || y < 2 || x >= w - 2 || y >= h - 2)) mask[y * w + x] = 1;
    }
  }
  const cover = document.createElement("canvas");
  cover.width = w;
  cover.height = h;
  const cctx = cover.getContext("2d");
  const ctx = canvas.getContext("2d");
  if (!cctx || !ctx) throw new Error("Could not acquire 2D canvas context.");
  const white = cctx.createImageData(w, h);
  for (let p = 0; p < mask.length; p += 1) white.data.fill(255, p * 4, p * 4 + (mask[p] ? 4 : 3));
  cctx.putImageData(white, 0, 0);
  ctx.drawImage(cover, 0, 0, canvas.width, canvas.height);
}

/** How strong the ink is at each pixel of a small copy. */
function smallAlpha(ink: HTMLCanvasElement): { alpha: Uint8Array; width: number; height: number } {
  const { data, width, height } = smallCopy(ink, ink.width, ink.height, false);
  const alpha = new Uint8Array(width * height);
  for (let p = 0; p < alpha.length; p += 1) alpha[p] = data[p * 4 + 3];
  return { alpha, width, height };
}

/** {@link liesOnSide} for a cleaned, trimmed signature, or {@link sheetLiesOnSide} for a sheet of several. */
export function isSideways(ink: HTMLCanvasElement, copies = 1): boolean {
  if (copies > 1) {
    const { alpha, width, height } = smallAlpha(ink);
    return sheetLiesOnSide(alpha, width, height, copies);
  }
  if (ink.height <= ink.width) return false;
  const { alpha, width, height } = smallAlpha(ink);
  return liesOnSide(alpha, width, height);
}

/** {@link strayMarks} for a cleaned signature; `box` is the part kept, in its own pixels. */
export function hasStrayMarks(ink: HTMLCanvasElement, box: Box, partCut = false): boolean {
  const { alpha, width, height } = smallAlpha(ink);
  const k = width / ink.width;
  return strayMarks(alpha, width, height, {
    x: box.x * k,
    y: box.y * k,
    width: box.width * k,
    height: box.height * k,
  }, partCut);
}
