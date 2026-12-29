/**
 * What the passport and visa makers check on a photo besides the head size. Loaded with
 * the first photo, so it isn't in the page's first load.
 */
import type { PersonEdges } from "@/lib/headPositioning";

/** Opaque enough to be the person and not a soft edge. */
const SOLID = 128;

/**
 * From which row down the person reaches the left and right side of their photo. Looks a
 * little inside the side, where a cut-out often fades out. Null when it can't be read.
 */
export function personEdges(cutout: HTMLCanvasElement): PersonEdges | null {
  const { width, height } = cutout;
  const ctx = cutout.getContext("2d");
  if (!ctx) return null;
  const inset = Math.min(width - 1, Math.round(width * 0.004));
  // A few stray pixels are not the person.
  const enough = Math.max(3, Math.round(height * 0.01));
  const from = (x: number): number => {
    const { data } = ctx.getImageData(x, 0, 1, height);
    let run = 0;
    for (let y = 0; y < height; y += 1) {
      run = data[y * 4 + 3] >= SOLID ? run + 1 : 0;
      if (run >= enough) return y - run + 1;
    }
    return Infinity;
  };
  return { left: from(inset), right: from(width - 1 - inset) };
}
