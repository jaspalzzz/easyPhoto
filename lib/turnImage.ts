/** How many times to turn a picture a quarter to the right. */
export type QuarterTurns = 0 | 1 | 2 | 3;

export const nextTurn = (turns: QuarterTurns): QuarterTurns => ((turns + 1) % 4) as QuarterTurns;

/**
 * A picture turned to the right by quarters, pixel for pixel. Pass the original
 * and the number of turns so far, not the last result: then a picture that is
 * saved and opened again in between loses nothing.
 */
export function turnImage(
  image: CanvasImageSource,
  size: { width: number; height: number },
  turns: QuarterTurns,
): HTMLCanvasElement {
  const { width, height } = size;
  const sideways = turns % 2 === 1;
  const canvas = document.createElement("canvas");
  canvas.width = sideways ? height : width;
  canvas.height = sideways ? width : height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not acquire 2D canvas context.");
  if (turns === 1) ctx.setTransform(0, 1, -1, 0, height, 0);
  if (turns === 2) ctx.setTransform(-1, 0, 0, -1, width, height);
  if (turns === 3) ctx.setTransform(0, -1, 1, 0, 0, width);
  ctx.drawImage(image, 0, 0, width, height);
  return canvas;
}

/** From this tilt on, a photo lies on its side: nobody holds their head like that. */
const SIDEWAYS_DEG = 45;

/** How many turns bring a face that lies on its side upright. The eyes are nearer the hair than the chin. */
export function turnsToUpright(face: {
  rollDeg: number;
  leftEyeCenter: { x: number };
  rightEyeCenter: { x: number };
  faceXSpan: { min: number; max: number };
}): QuarterTurns {
  if (!(Math.abs(face.rollDeg) >= SIDEWAYS_DEG)) return 0;
  const hairIsLeft = face.leftEyeCenter.x + face.rightEyeCenter.x < face.faceXSpan.min + face.faceXSpan.max;
  return hairIsLeft ? 1 : 3;
}
