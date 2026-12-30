/**
 * Which way up a photo is, and turning it. The makers and the passport size photo load this
 * after a photo is chosen, so it isn't in any page's first load.
 */
import { encode } from "@/lib/compress";
import { detectFace, NoFaceError, type DetectionResult } from "@/lib/faceDetection";
import { loadImageFromFile, type LoadedImage } from "@/lib/pipeline";
import { nextTurn, turnImage, type QuarterTurns } from "@/lib/turnImage";

type Face = Pick<DetectionResult, "rollDeg" | "chinY" | "eyeCenterY" | "faceXSpan" | "faceYSpan">;

/** From this tilt on, a photo lies on its side: nobody holds their head like that. */
const SIDEWAYS_DEG = 45;
/**
 * The finder squeezes a face that doesn't stand upright. Its height over its width was 1.10
 * to 1.27 for nearly every upright face and mostly under 0.95 for one on its side, whose tilt
 * can read as 7 degrees (310 photos in all four directions, Chromium and WebKit, 30 Dec 2026).
 */
const SURELY_UPRIGHT = 1.1;
/** What a degree of tilt takes off that number: a photo on its head reads as more tilted. */
const PER_DEGREE = 0.006;
/** A blurred or squashed upright photo reads low too, so a turned one has to beat it by this. */
const CLEARLY_BETTER = 0.08;
/**
 * And it has to look upright itself. A head tilted 15 to 35 degrees, or a photo stretched wide,
 * was called sideways for a poor face found the other way (21 of 450 altered upright photos,
 * 6 with this; 30 Dec 2026). The right way up reached these numbers in nearly every photo.
 */
const LOOKS_UPRIGHT = { quarter: 1, half: 1.1 };
/**
 * And when the photo's own face is nearly upright in shape, one found the other way that leans
 * just as much proves nothing: a head tilted 17 degrees was called sideways (30 Dec 2026).
 */
const NEARLY_UPRIGHT = 1.05;
const LEANS_DEG = 10;
const CLEARLY_STRAIGHTER_DEG = 5;
/** Longest side of the copies that are looked at. */
const LOOK_PX = 1024;

const shapeOf = (face: Face) =>
  (face.faceYSpan.max - face.faceYSpan.min) / (face.faceXSpan.max - face.faceXSpan.min);
const isLevel = (face: Face) => Math.abs(face.rollDeg) < SIDEWAYS_DEG && face.chinY > (face.eyeCenterY ?? 0);
/** The higher, the more like a face that stands upright. */
const uprightness = (face: Face) => (isLevel(face) ? shapeOf(face) - Math.abs(face.rollDeg) * PER_DEGREE : 0);

/**
 * How many quarter turns bring the head upright: 0 for a photo that is fine as it is. The
 * direction is measured, not guessed: a guess from where the eyes sit saved some photos
 * upside down (30 Dec 2026). `face` is what was found in the photo as it is, null for none.
 */
export async function turnsToUpright(
  image: HTMLImageElement | HTMLCanvasElement,
  size: { width: number; height: number },
  face: Face | null,
): Promise<QuarterTurns> {
  const level = !!face && isLevel(face);
  if (level && shapeOf(face) >= SURELY_UPRIGHT) return 0;
  const k = Math.min(1, LOOK_PX / Math.max(size.width, size.height));
  const small = { width: Math.max(1, Math.round(size.width * k)), height: Math.max(1, Math.round(size.height * k)) };
  const leansTheSame = (seen: Face) => {
    const lean = Math.abs(seen.rollDeg);
    return !!face && level && shapeOf(face) >= NEARLY_UPRIGHT && lean > LEANS_DEG && lean > Math.abs(face.rollDeg) - CLEARLY_STRAIGHTER_DEG;
  };
  let best: QuarterTurns = 0;
  let most = face ? uprightness(face) + CLEARLY_BETTER : 0;
  for (const turns of [1, 3, 2] as const) {
    // A pause for the visitor's taps: the three looks held a slow phone for 0.8 s in one go.
    await new Promise((r) => setTimeout(r, 0));
    const turned = turnImage(image, small, turns);
    const seen = await detectFace(turned, { width: turned.width, height: turned.height }, 2, false).catch((err: unknown) => {
      if (err instanceof NoFaceError) return null;
      throw err;
    });
    const now = seen && !leansTheSame(seen) ? uprightness(seen) : 0;
    if (now <= most || (level && now < (turns === 2 ? LOOKS_UPRIGHT.half : LOOKS_UPRIGHT.quarter))) continue;
    best = turns;
    most = now;
  }
  // On its side for certain, but found in no other direction: the visitor can turn it on.
  return best || (face && !level ? 1 : 0);
}

/** A photo the visitor has turned. Kept as they chose it, so turning it again loses nothing. */
export interface TurnedPhoto {
  original: File;
  turns: QuarterTurns;
  /** How far the next "Turn again" goes. */
  step: 1 | 2;
}

/** The next turn: the measured one, or on through all four directions. */
export function turnOn(turned: TurnedPhoto | null, photo: File, measured: QuarterTurns): TurnedPhoto {
  const { original, turns, step } = turned ?? { original: photo, turns: 0, step: 1 };
  let next: QuarterTurns = turns;
  for (let i = measured || step; i > 0; i -= 1) next = nextTurn(next);
  // The wrong way stands a photo on its head, so half a turn comes first after it.
  return { original, turns: next, step: measured || step === 1 ? 2 : 1 };
}

/**
 * The photo turned, as a file of its own. `open`: the original as the page already has it,
 * for the first turn: opening a 20 MP photo again took a slow phone 2.7 s.
 */
export async function turnPhoto({ original, turns }: TurnedPhoto, open?: Pick<LoadedImage, "image" | "size">): Promise<File> {
  const again = open ? null : await loadImageFromFile(original);
  const { image, size } = open ?? again!;
  try {
    const blob = await encode(turnImage(image, size, turns));
    return new File([blob], original.name, { type: blob.type });
  } finally {
    if (again) URL.revokeObjectURL(again.url);
  }
}
