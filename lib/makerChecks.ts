/**
 * What the passport and visa makers check on a photo besides the head size. Loaded with
 * the first photo, so it isn't in the page's first load.
 */
import type { DetectionResult } from "@/lib/faceDetection";
import type { CountrySpec } from "@/lib/countrySpecs";
import { lookAtFace } from "@/lib/faceLook";
import { cropToFile } from "@/lib/cropToFile";
import { findHead } from "@/lib/headBox";
import { cutSides, HAND_CROP, type CropRect, type FaceMeasurements, type PersonEdges } from "@/lib/headPositioning";

export { turnOn, turnPhoto, turnsToUpright } from "@/lib/uprightTurns";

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

/** A photo longer than this has squares to look at along its long side. */
const LONG_PHOTO = 1.4;

/**
 * For a photo in which no face was found: the square of it that holds the head, as a photo
 * of its own. In a wide phone photo with the person to one side the face is too small to be
 * found at first (30 Dec 2026). Null when there is no head there either.
 */
export async function photoNearFace(
  image: HTMLImageElement,
  size: { width: number; height: number },
  name: string,
): Promise<File | null> {
  const side = Math.min(size.width, size.height);
  if (Math.max(size.width, size.height) < side * LONG_PHOTO) return null;
  const look = await findHead(image, size);
  if (look.state !== "found") return null;
  const { left, right, top, bottom } = look.head;
  const start = (middle: number, whole: number) => Math.min(Math.max(0, middle - side / 2), whole - side);
  const crop = { sx: start((left + right) / 2, size.width), sy: start((top + bottom) / 2, size.height), sw: side, sh: side };
  return cropToFile(image, size, crop, name);
}

/** The same limit as the photo checker: up to here a head counts as straight. */
const MAX_TILT_DEG = 5;
/** On a CV a slight tilt is a natural pose. */
const MAX_TILT_INFORMAL_DEG = 10;
/** A face smaller than this in the photo is soft for lack of pixels, which is said elsewhere. */
const MIN_FACE_PX = 90;

/** What an office could refuse in the photo itself, one plain sentence each. */
export function photoFaults(
  image: HTMLImageElement | HTMLCanvasElement,
  size: { width: number; height: number },
  face: DetectionResult,
  informal = false,
): string[] {
  const faults: string[] = [];
  if (face.faceCount > 1)
    faults.push("There is more than one face in this photo. We used the larger one. Use a photo of one person only.");
  const tilt = Math.abs(face.rollDeg);
  if (tilt > (informal ? MAX_TILT_INFORMAL_DEG : MAX_TILT_DEG))
    faults.push(`The head is tilted by about ${Math.round(tilt)}°. Use a photo with the head straight and the eyes level.`);

  const look = lookAtFace(image, size, face);
  if (!look) return faults;
  if (look.dark) faults.push("The face is very dark. Take the photo again facing a window or a lamp.");
  if (look.blurred && look.widthPx >= MIN_FACE_PX)
    faults.push("The face is blurred. Take the photo again with the phone held still and the face in focus.");
  if (look.eyesCovered)
    faults.push("The eyes look covered or very dark. Take off dark glasses and use a photo where both eyes can be seen.");
  return faults;
}

export const PERSON_CUT_WARNING =
  "A shoulder is cut off in your photo, so there is an empty strip at the side. " +
  "Use a photo that shows both shoulders.";
export const HEAD_CUT_WARNING =
  "The top of the head is cut off in your photo. Use a photo with space above the head.";
const BELOW_PHOTO_WARNING =
  `${HAND_CROP} goes past the bottom of the photo, so there is an empty strip under the shoulders. Move the box up.`;

const HEAD_OUTSIDE_WARNING = `${HAND_CROP} cuts off part of the head. The whole head should be inside the box.`;
/** How far from the middle a face may be, as a share of the width: 45 to 55% in ISO/IEC 19794-5. */
const OFF_CENTRE = 0.05;

/** An empty strip narrower than this share of the picture is not worth a new photo. */
const NARROW_STRIP = 0.03;
/** Share of the height that is not worth a word: a gap under the shoulders, a few hairs outside the box. */
const TOO_LITTLE = 0.01;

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
    const eyesAt = (bottom: number) => Math.round(((bottom - face.eyeCenterY!) / crop.sh) * spec.printMm.height);
    const mm = eyesAt(crop.sy + crop.sh);
    if (mm < rule.min || mm > rule.max) {
      const low = mm < rule.min;
      // Further down there may be no photo left to move the box to.
      const movable = byHand && (!low || eyesAt(photo.height) >= rule.min);
      const fact = `${mm} mm from the bottom, and the rule is ${rule.min} to ${rule.max} mm.`;
      warnings.push(
        movable
          ? `${HAND_CROP} puts the eyes ${fact} Move the box ${low ? "down" : "up"}.`
          : `The eyes are too ${low ? "low" : "high"}: ${fact} Use a photo ` +
              (low ? "that shows more of the shoulders and chest." : "with more space above the head."),
      );
    }
  }
  if (byHand) {
    const spare = crop.sh * TOO_LITTLE;
    if (face.crownY < crop.sy - spare || face.chinY > crop.sy + crop.sh + spare) warnings.push(HEAD_OUTSIDE_WARNING);
    const off = (face.faceCenterX - crop.sx) / crop.sw - 0.5;
    if (Math.abs(off) > OFF_CENTRE) {
      const side = off < 0 ? "left" : "right";
      warnings.push(`${HAND_CROP} has the face too far to the ${side}. Move the box to the ${side}.`);
    }
  }
  if (!edges) return warnings;
  // The hair starts in the photo's first rows: there was more of it.
  if (face.crownY <= photo.height * 0.004 && crop.sy < 0) warnings.push(HEAD_CUT_WARNING);
  const cut = cutSides(crop, edges, photo.width, NARROW_STRIP);
  if (cut.left || cut.right) warnings.push(PERSON_CUT_WARNING);
  if (byHand && crop.sy + crop.sh > photo.height + crop.sh * TOO_LITTLE) warnings.push(BELOW_PHOTO_WARNING);
  return warnings;
}
