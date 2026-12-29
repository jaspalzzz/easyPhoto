/**
 * What the passport and visa makers check on a photo besides the head size. Loaded with
 * the first photo, so it isn't in the page's first load.
 */
import type { DetectionResult } from "@/lib/faceDetection";
import type { CountrySpec } from "@/lib/countrySpecs";
import { cutSides, HAND_CROP, type CropRect, type FaceMeasurements, type PersonEdges } from "@/lib/headPositioning";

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

/** The same limit as the photo checker: up to here a head counts as straight. */
const MAX_TILT_DEG = 5;
/** Width at which every face is looked at, so that one limit fits all photo sizes. */
const LOOK_PX = 128;
/** A face smaller than this in the photo is soft for lack of pixels, which is said elsewhere. */
const MIN_FACE_PX = 90;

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
 * Light and sharpness of a face, from its own pixels. Dark skin is not a dark photo, so
 * only the brightest parts count: in enough light the forehead, nose and eyes shine.
 */
export function readFace(data: Uint8ClampedArray, w: number, h: number): { dark: boolean; blurred: boolean } {
  const grey = new Float32Array(w * h);
  for (let i = 0; i < grey.length; i += 1) grey[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  const at = (values: Float32Array, share: number) => values[Math.floor(share * (values.length - 1))];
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

/** What an office could refuse in the photo itself, one plain sentence each. */
export function photoFaults(
  image: HTMLImageElement | HTMLCanvasElement,
  size: { width: number; height: number },
  face: DetectionResult,
): string[] {
  const faults: string[] = [];
  if (face.faceCount > 1)
    faults.push("There is more than one face in this photo. We used the larger one. Use a photo of one person only.");
  const tilt = Math.abs(face.rollDeg);
  if (tilt > MAX_TILT_DEG)
    faults.push(`The head is tilted by about ${Math.round(tilt)}°. Use a photo with the head straight and the eyes level.`);

  const x = Math.max(0, face.faceXSpan.min);
  const y = Math.max(0, face.faceYSpan.min);
  const width = Math.min(size.width, face.faceXSpan.max) - x;
  const height = Math.min(size.height, face.faceYSpan.max) - y;
  if (width < 1 || height < 1) return faults;
  const look = document.createElement("canvas");
  look.width = LOOK_PX;
  look.height = Math.max(3, Math.round((LOOK_PX * height) / width));
  const ctx = look.getContext("2d", { willReadFrequently: true });
  if (!ctx) return faults;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, x, y, width, height, 0, 0, look.width, look.height);
  const { dark, blurred } = readFace(ctx.getImageData(0, 0, look.width, look.height).data, look.width, look.height);
  if (dark) faults.push("The face is very dark. Take the photo again facing a window or a lamp.");
  if (blurred && width >= MIN_FACE_PX)
    faults.push("The face is blurred. Take the photo again with the phone held still and the face in focus.");
  return faults;
}

export const PERSON_CUT_WARNING =
  "Your photo cuts the body off at the side, so there is an empty strip " +
  "beside it. Use a photo that shows both shoulders and some space around them.";
export const HEAD_CUT_WARNING =
  "The top of the head is cut off in your photo. Use a photo with space above the head.";
const BELOW_PHOTO_WARNING =
  `${HAND_CROP} goes past the bottom of the photo, so there is an empty strip under the shoulders. Move the box up.`;

/** An empty strip narrower than this share of the picture is not worth a new photo. */
const NARROW_STRIP = 0.03;
/** Under the shoulders there may be no gap to speak of. */
const GAP_BELOW = 0.01;

/** What is wrong with a frame that a green tick for the head size would hide. */
export function frameWarnings(
  crop: CropRect,
  face: FaceMeasurements,
  spec: CountrySpec,
  photo: { width: number; height: number },
  edges: PersonEdges | null,
  byHand: boolean,
): string[] {
  const warnings: string[] = [];
  const rule = spec.eyeHeightFromBottomMm;
  if (rule && face.eyeCenterY != null) {
    const mm = Math.round(((crop.sy + crop.sh - face.eyeCenterY) / crop.sh) * spec.printMm.height);
    if (mm < rule.min || mm > rule.max) {
      const low = mm < rule.min;
      const fact = `${mm} mm from the bottom, and the rule is ${rule.min} to ${rule.max} mm.`;
      warnings.push(
        byHand
          ? `${HAND_CROP} puts the eyes ${fact} Move the box ${low ? "down" : "up"}.`
          : `The eyes are too ${low ? "low" : "high"}: ${fact} Use a photo ` +
              (low ? "that shows more of the shoulders and chest." : "with more space above the head."),
      );
    }
  }
  if (!edges) return warnings;
  // The hair starts in the photo's first rows: there was more of it.
  if (face.crownY <= photo.height * 0.004 && crop.sy < 0) warnings.push(HEAD_CUT_WARNING);
  const cut = cutSides(crop, edges, photo.width, NARROW_STRIP);
  if (cut.left || cut.right) warnings.push(PERSON_CUT_WARNING);
  if (byHand && crop.sy + crop.sh > photo.height + crop.sh * GAP_BELOW) warnings.push(BELOW_PHOTO_WARNING);
  return warnings;
}
