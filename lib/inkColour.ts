/**
 * The colour of a signature's ink. Many exams take black ink only, and a
 * visitor who signed in blue finds out from the refusal.
 */

export type InkColour = "black" | "blue" | "red" | "green" | "purple";

export interface PaperColour {
  r: number;
  g: number;
  b: number;
}

/** Fewer solid ink pixels than this say nothing about the pen. */
const MIN_PIXELS = 60;
/** Reading every pixel of a 12 MP photo tells no more than this many. */
const MAX_SAMPLES = 200_000;

/**
 * Reads cleaned ink: RGBA pixels where alpha says how much ink there is (what
 * whiteToTransparent leaves). `paper` is the colour the paper had in the photo:
 * under a yellow lamp black ink looks brown, and so does the paper. Null when
 * it isn't clear, such as pencil, blue-black ink or very little ink.
 */
export function inkColour(pixels: Uint8ClampedArray, paper: PaperColour = { r: 255, g: 255, b: 255 }): InkColour | null {
  const step = Math.max(1, Math.floor(pixels.length / 4 / MAX_SAMPLES)) * 4;
  const counts = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  let n = 0;
  for (let i = 0; i < pixels.length; i += step) {
    // The faded rim of a stroke is half paper.
    if (pixels[i + 3] < 230) continue;
    for (let c = 0; c < 3; c += 1) counts[c][pixels[i + c]] += 1;
    n += 1;
  }
  if (n * step < MIN_PIXELS * 4) return null;
  const middle = counts.map((h) => {
    let v = 0;
    for (let seen = h[0]; v < 255 && seen < n / 2; ) seen += h[(v += 1)];
    return v;
  });
  // Cleaning made the paper white by its brightness alone; take out what is left of its colour.
  const paperLight = 0.299 * paper.r + 0.587 * paper.g + 0.114 * paper.b;
  const [r, g, b] = [paper.r, paper.g, paper.b].map((p, c) => ((middle[c] / 255) * paperLight) / Math.max(1, p));

  const least = Math.min(r, g, b);
  const colour = (Math.max(r, g, b) - least) / Math.max(0.05, 1 - least);
  if (colour < 0.12) return 0.299 * r + 0.587 * g + 0.114 * b < 0.45 ? "black" : null;
  if (colour < 0.27) return null;
  if (b >= r && b >= g) return r > g * 1.25 ? "purple" : "blue";
  return r > g ? "red" : "green";
}

/** {@link inkColour} for a cleaned signature on a canvas. */
export function inkColourOf(ink: HTMLCanvasElement, paper?: PaperColour): InkColour | null {
  const ctx = ink.getContext("2d");
  return ctx ? inkColour(ctx.getImageData(0, 0, ink.width, ink.height).data, paper) : null;
}

/** The ink an exam allows, from its own words (`signatureInk`); null when it doesn't say. */
export function allowedInk(signatureInk: string | undefined): InkColour[] | null {
  const allowed = (["black", "blue"] as const).filter((c) => new RegExp(`\\b${c}\\b`, "i").test(signatureInk ?? ""));
  return allowed.length ? allowed : null;
}
