import { whiteToTransparent, type TransparentOptions } from "@/lib/signature";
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

/** How solid the darker part of the ink is: the 80th percentile of its alpha, 0 with no ink. */
export function inkStrength(pixels: Uint8ClampedArray): number {
  const counts = new Uint32Array(256);
  let total = 0;
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] <= 16) continue;
    counts[pixels[i]] += 1;
    total += 1;
  }
  for (let a = 255, seen = 0; a > 16 && total > 0; a -= 1) {
    seen += counts[a];
    if (seen >= total * 0.2) return a;
  }
  return 0;
}

const strengthOf = (ink: HTMLCanvasElement) =>
  inkStrength(ink.getContext("2d")!.getImageData(0, 0, ink.width, ink.height).data);

/** How to cut pale ink out of its own, more careful, white-paper copy. */
export interface PaleInk {
  paper: HTMLCanvasElement;
  cut: { threshold: number; softness: number; inkContrast?: number };
  /** Strength before it was made stronger. */
  strength: number;
}

/**
 * Null when the usual cut left solid ink. Otherwise how to cut it again:
 * `whitenPaper` makes a white-paper copy of the same picture.
 */
export function findPaleInk(
  usualCut: HTMLCanvasElement,
  whitenPaper: (opts: FlattenOptions) => HTMLCanvasElement,
): PaleInk | null {
  if (strengthOf(usualCut) >= SOLID_ALPHA) return null;
  const paper = whitenPaper(KEEP_PALE_INK);
  const strength = strengthOf(whiteToTransparent(paper, PALE_CUT));
  return strength > 0 && strength < SOLID_ALPHA
    ? { paper, cut: { ...PALE_CUT, inkContrast: Math.min(3, SOLID_ALPHA / strength) }, strength }
    : { paper, cut: PALE_CUT, strength };
}

/** Cut pale ink out, keeping the colour and thickness asked for. */
export function cutPaleInk(pale: PaleInk, opts: TransparentOptions = {}): HTMLCanvasElement {
  return whiteToTransparent(pale.paper, {
    ...opts,
    ...pale.cut,
    inkContrast: Math.max(opts.inkContrast ?? 1, pale.cut.inkContrast ?? 1),
  });
}
