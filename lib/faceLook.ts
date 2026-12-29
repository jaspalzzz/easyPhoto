/**
 * What a face looks like in a photo: nearly black, blurred, or with the eyes covered.
 * Used by the passport makers and by the photo checker, so both say the same.
 */
import type { DetectionResult } from "@/lib/faceDetection";

/** Width at which every face is looked at, so that one limit fits all photo sizes. */
const LOOK_PX = 128;

/**
 * Limits on what `readFace` measures, set on 23 photos of light and dark skin and on
 * copies of them made darker and softer (30 Dec 2026). The good ones had bright parts
 * of 155 to 255 and edges of 0.19 to 0.51. At 30% of the light the brightest parts were
 * 46 to 76; with a blur of 2% of the face width the edges were 0.03 to 0.05.
 */
const DARK_BRIGHT_PARTS = 65;
const DARK_BRIGHTEST = 90;
const BLURRED_EDGES = 0.055;

/**
 * Brightness around each eye against the cheek or nose below it, whichever is lighter: a
 * beard or a smile can shade the cheek. Bare eyes gave 0.66 and more on light and dark
 * skin, also behind thick black frames, and dark glasses 0.05 to 0.54. Lenses one can see
 * the eyes through reached 0.81 and are not found (21 photos and copies with four kinds of
 * glasses drawn on, 30 Dec 2026).
 */
const COVERED_EYE = 0.55;

const greyOf = (data: Uint8ClampedArray, pixels: number) => {
  const grey = new Float32Array(pixels);
  for (let i = 0; i < pixels; i += 1) grey[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  return grey;
};
const at = (sorted: Float32Array, share: number) => sorted[Math.floor(share * (sorted.length - 1))];

/**
 * Light and sharpness of a face, from its own pixels. Dark skin is not a dark photo, so
 * only the brightest parts count: in enough light the forehead, nose and eyes shine.
 */
export function readFace(data: Uint8ClampedArray, w: number, h: number): { dark: boolean; blurred: boolean } {
  const grey = greyOf(data, w * h);
  const sorted = grey.slice().sort();
  const contrast = at(sorted, 0.98) - at(sorted, 0.02);
  const edges = new Float32Array((w - 2) * (h - 2));
  for (let y = 1, k = 0; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1, k += 1) {
      const i = y * w + x;
      edges[k] = Math.abs(4 * grey[i] - grey[i - 1] - grey[i + 1] - grey[i - w] - grey[i + w]);
    }
  }
  return {
    dark: at(sorted, 0.9) < DARK_BRIGHT_PARTS && at(sorted, 0.98) < DARK_BRIGHTEST,
    blurred: contrast > 0 && at(edges.sort(), 0.98) / contrast < BLURRED_EDGES,
  };
}

type Spot = { x: number; y: number };

/**
 * Whether both eyes are much darker than the skin below them, as behind dark glasses.
 * Both, because light from one side can leave one eye in the shade.
 */
export function eyesCovered(data: Uint8ClampedArray, w: number, h: number, eyes: [Spot, Spot]): boolean {
  const grey = greyOf(data, w * h);
  const apart = Math.hypot(eyes[1].x - eyes[0].x, eyes[1].y - eyes[0].y);
  const patch = (cx: number, cy: number, halfW: number, halfH: number, share: number): number | null => {
    const values: number[] = [];
    for (let y = Math.max(0, Math.round(cy - halfH)); y <= Math.min(h - 1, cy + halfH); y += 1) {
      for (let x = Math.max(0, Math.round(cx - halfW)); x <= Math.min(w - 1, cx + halfW); x += 1) values.push(grey[y * w + x]);
    }
    return values.length ? at(Float32Array.from(values).sort(), share) : null;
  };
  const nose = patch((eyes[0].x + eyes[1].x) / 2, (eyes[0].y + eyes[1].y) / 2 + 0.6 * apart, 0.15 * apart, 0.12 * apart, 0.5);
  return eyes.every(({ x, y }) => {
    // The bright quarter of the patch: skin and the white of the eye, not the pupil or a frame.
    const eye = patch(x, y + 0.02 * apart, 0.24 * apart, 0.16 * apart, 0.75);
    const cheek = patch(x, y + 0.62 * apart, 0.18 * apart, 0.12 * apart, 0.5);
    const skin = Math.max(cheek ?? 0, nose ?? 0);
    return eye !== null && skin > 0 && eye / skin < COVERED_EYE;
  });
}

export interface FaceLook {
  dark: boolean;
  blurred: boolean;
  eyesCovered: boolean;
  /** Width of the face in the photo: a very small one is soft for lack of pixels. */
  widthPx: number;
}

/** Looks at the face that was found. Null when it can't be read. */
export function lookAtFace(
  image: HTMLImageElement | HTMLCanvasElement,
  size: { width: number; height: number },
  face: DetectionResult,
): FaceLook | null {
  const left = Math.max(0, face.faceXSpan.min);
  const top = Math.max(0, face.faceYSpan.min);
  const width = Math.min(size.width, face.faceXSpan.max) - left;
  const height = Math.min(size.height, face.faceYSpan.max) - top;
  if (width < 1 || height < 1) return null;
  const look = document.createElement("canvas");
  look.width = LOOK_PX;
  look.height = Math.max(3, Math.round((LOOK_PX * height) / width));
  const ctx = look.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, left, top, width, height, 0, 0, look.width, look.height);
  const { data } = ctx.getImageData(0, 0, look.width, look.height);
  const inLook = (eye: Spot) => ({ x: ((eye.x - left) * look.width) / width, y: ((eye.y - top) * look.height) / height });
  return {
    ...readFace(data, look.width, look.height),
    eyesCovered: eyesCovered(data, look.width, look.height, [inLook(face.leftEyeCenter), inLook(face.rightEyeCenter)]),
    widthPx: width,
  };
}
