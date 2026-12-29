import { FIND_HEAD_TIMEOUT_MS, type Box, type CropRect } from "@/lib/faceCoverage";
import { measureFace } from "@/lib/measureFace";
import { boxAroundHead, fitWithin } from "@/lib/photoEdit";
import { savingData } from "@/lib/savingData";
import { withTimeout } from "@/lib/withTimeout";

type Size = { width: number; height: number };

/** Longest side of the squares looked at in a tall photo. */
const SQUARE_PX = 1024;

/** Longest step between squares, in square sides: a head on one's edge is whole in the next. */
const SQUARE_STEP = 0.625;

/**
 * The one head in a tall photo, or null. The face finder misses a head that is small in
 * the picture (a person standing), so it then looks at squares from the top to the bottom
 * of the photo, where the same head is up to twice as large in view. The largest head
 * found is the person in front, not somebody behind them.
 */
async function findHead(image: HTMLImageElement | HTMLCanvasElement, size: Size): Promise<Box | null> {
  const whole = await measureFace(image, size);
  if (whole.state === "measured") return whole.faces === 1 ? whole.head : null;
  if (whole.state === "unavailable") return null;
  const side = Math.min(size.width, size.height);
  const view = fitWithin({ width: side, height: side }, SQUARE_PX);
  const canvas = document.createElement("canvas");
  canvas.width = view.width;
  canvas.height = view.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const k = side / view.width;
  let largest: Box | null = null;
  const down = size.height - side;
  const steps = Math.max(2, Math.ceil(down / (side * SQUARE_STEP)));
  for (let step = 0; step <= steps; step++) {
    const y = (down * step) / steps;
    // Each look holds the page still: let it answer a tap in between.
    await new Promise((next) => setTimeout(next));
    ctx.drawImage(image, 0, y, side, side, 0, 0, view.width, view.height);
    const part = await measureFace(canvas, view);
    if (part.state !== "measured") continue;
    const { left, right, top, bottom } = part.head;
    // Cut by the square itself: the one above or below has it whole.
    if ((top < 0 && y > 0) || (bottom > view.height && y + side < size.height)) continue;
    if (largest && (bottom - top) * k <= largest.bottom - largest.top) continue;
    largest = { left: left * k, right: right * k, top: y + top * k, bottom: y + bottom * k };
  }
  return largest;
}

/**
 * Finds the one head in a photo, and gives boxAroundHead for it. Null without exactly
 * one, or when the phone is saving data: the face finder is a download of about 15 MB.
 */
export async function headBoxMover(
  image: HTMLImageElement | HTMLCanvasElement,
  size: Size,
  reframe = false,
): Promise<((box: CropRect) => CropRect | null) | null> {
  if (savingData()) return null;
  const head = await withTimeout(findHead(image, size), FIND_HEAD_TIMEOUT_MS);
  return head && ((box) => boxAroundHead(head, box, size, reframe));
}
