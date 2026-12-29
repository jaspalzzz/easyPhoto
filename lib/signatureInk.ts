import { getContentBBox, signatureTrimAttach, whiteToTransparent, type TransparentOptions } from "@/lib/signature";
import type { FlattenOptions } from "@/lib/paperFlatten";

/**
 * Pale pencil or thin ballpoint is only a little darker than its paper, and
 * the usual cuts made it vanish without a word. When they leave weak ink, the
 * picture is done again with these, which keep more. Not from the start: on
 * ruled paper they keep the lines too.
 */
export const KEEP_PALE_INK: FlattenOptions = { whitePoint: 0.9, inkPoint: 0.7 };
const PALE_CUT = { threshold: 240, softness: 80 };
/** Ink below this (0–255) is weak: kept more carefully, then strengthened to it. */
const SOLID_ALPHA = 230;
/** Below this it was hard to read before strengthening, so the person is told. */
export const FAINT_ALPHA = 130;

/** Above this share of half-faded ink, thin strokes were cut through. */
const THIN_SHARE = 0.08;
/** Missing strokes are worth a word when they come to this share of the ink. */
const LOST_SHARE = 0.15;

/**
 * How solid the darker part of the ink is (the 80th percentile of its alpha, 0
 * with no ink), and the share of it that has faded.
 */
export function inkStrength(pixels: Uint8ClampedArray): { strength: number; faded: number } {
  const counts = new Uint32Array(256);
  let total = 0;
  let faded = 0;
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] <= 16) continue;
    counts[pixels[i]] += 1;
    total += 1;
    if (pixels[i] <= 200) faded += 1;
  }
  for (let a = 255, seen = 0; a > 16 && total > 0; a -= 1) {
    seen += counts[a];
    if (seen >= total * 0.2) return { strength: a, faded: faded / total };
  }
  return { strength: 0, faded: 0 };
}

const pixelsOf = (ink: HTMLCanvasElement) => ink.getContext("2d")!.getImageData(0, 0, ink.width, ink.height).data;

/** How to cut pale ink out of its own, more careful, white-paper copy. */
export interface PaleInk {
  paper: HTMLCanvasElement;
  cut: { threshold: number; softness: number; inkContrast?: number };
  /** Strength before it was made stronger. */
  strength: number;
}

/** What the usual cut did to the ink. */
export interface InkReading {
  /** How to cut it again so that it stays whole; null when the usual cut will do. */
  pale: PaleInk | null;
  /** Thin strokes were cut through, and the careful cut would bring the paper back too. */
  strokesLost: boolean;
}

/**
 * Looks at the ink the usual cut left. Weak ink, and thin strokes cut through,
 * are cut again from `whitenPaper`'s more careful white-paper copy.
 */
export function readInk(
  usualCut: HTMLCanvasElement,
  whitenPaper: (opts: FlattenOptions) => HTMLCanvasElement,
): InkReading {
  const usual = pixelsOf(usualCut);
  const { strength: usualStrength, faded } = inkStrength(usual);
  const solid = usualStrength >= SOLID_ALPHA;
  if (solid && faded < THIN_SHARE) return { pale: null, strokesLost: false };

  const paper = whitenPaper(KEEP_PALE_INK);
  const careful = whiteToTransparent(paper, PALE_CUT);
  if (solid) {
    const { kept, clean } = compareCuts(usualCut, usual, careful);
    if (clean) return { pale: { paper, cut: PALE_CUT, strength: usualStrength }, strokesLost: false };
    return { pale: null, strokesLost: kept >= LOST_SHARE };
  }
  const { strength } = inkStrength(pixelsOf(careful));
  const contrast = strength > 0 && strength < SOLID_ALPHA ? { inkContrast: Math.min(3, SOLID_ALPHA / strength) } : {};
  return { pale: { paper, cut: { ...PALE_CUT, ...contrast }, strength }, strokesLost: false };
}

/**
 * Whether the careful cut brought back the signature's own strokes (`kept`, as
 * a share of its ink) and nothing else (`clean`). On ruled, stained or shadowed
 * paper it brings those back too, over far more of the picture.
 */
function compareCuts(
  usualCut: HTMLCanvasElement,
  usual: Uint8ClampedArray,
  careful: HTMLCanvasElement,
): { kept: number; clean: boolean } {
  const { width, height } = usualCut;
  const trim = signatureTrimAttach(width, height);
  const before = getContentBBox(usualCut, trim);
  const after = getContentBBox(careful, trim);
  if (!before || !after) return { kept: 0, clean: false };
  const pixels = pixelsOf(careful);
  let ink = 0;
  let back = 0;
  let outside = 0;
  for (let y = 0, i = 3; y < height; y += 1) {
    const inRow = y >= before.y && y < before.y + before.height;
    const nearRow = y >= after.y && y < after.y + after.height;
    for (let x = 0; x < width; x += 1, i += 4) {
      if (usual[i] > 16) ink += 1;
      if (pixels[i] <= 100) continue;
      if (inRow && usual[i] <= 40 && x >= before.x && x < before.x + before.width) back += 1;
      if (!nearRow || x < after.x || x >= after.x + after.width) outside += 1;
    }
  }
  const grew = (a: number, b: number, most: number) => a <= b * most + 8;
  return {
    kept: back / Math.max(1, ink),
    clean:
      grew(after.width, before.width, 1.25) &&
      grew(after.height, before.height, 1.5) &&
      outside <= ink * 0.05 &&
      back <= ink,
  };
}

/** Cut pale ink out, keeping the colour and thickness asked for. */
export function cutPaleInk(pale: PaleInk, opts: TransparentOptions = {}): HTMLCanvasElement {
  return whiteToTransparent(pale.paper, {
    ...opts,
    ...pale.cut,
    inkContrast: Math.max(opts.inkContrast ?? 1, pale.cut.inkContrast ?? 1),
  });
}
