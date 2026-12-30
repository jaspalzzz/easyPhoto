import { FIND_HEAD_TIMEOUT_MS, type Box, type CropRect } from "@/lib/faceCoverage";
import { loadFaceDetection } from "@/lib/loadFaceDetection";
import { measureFace } from "@/lib/measureFace";
import { boxAroundHead, fitWithin, FORM_SPACE_ABOVE, headAndShouldersCrop, startingCrop } from "@/lib/photoEdit";
import { savingData } from "@/lib/savingData";
import { withTimeout } from "@/lib/withTimeout";

type Size = { width: number; height: number };

/** Longest side of the squares looked at in a long photo. */
const SQUARE_PX = 1024;

/** Longest step between squares, in square sides: a head on one's edge is whole in the next. */
const SQUARE_STEP = 0.625;

/**
 * What came of looking for the one head in a photo.
 * "missing": looked everywhere, and there is no single face to be found.
 * "unchecked": couldn't look (saving data, offline) or didn't finish in time.
 */
export type HeadSearch = { state: "found"; head: Box } | { state: "missing" } | { state: "unchecked" };

/**
 * The face finder misses a head that is small in the picture (a person standing, or to one
 * side of a sideways photo), so after the whole photo it looks at squares along its long
 * side, where the same head is larger in view. The largest head found is the person in
 * front, not somebody behind them.
 */
async function lookForHead(
  image: HTMLImageElement | HTMLCanvasElement,
  size: Size,
  stopped: () => boolean,
  secondLook: boolean,
): Promise<HeadSearch> {
  const whole = await measureFace(image, size, secondLook);
  if (whole.state === "measured") return whole.faces === 1 ? { state: "found", head: whole.head } : { state: "missing" };
  if (whole.state === "unavailable") return { state: "unchecked" };
  const side = Math.min(size.width, size.height);
  const rest = Math.max(size.width, size.height) - side;
  if (!rest) return { state: "missing" };
  const wide = size.width > size.height;
  const view = fitWithin({ width: side, height: side }, SQUARE_PX);
  const canvas = document.createElement("canvas");
  canvas.width = view.width;
  canvas.height = view.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { state: "unchecked" };
  const k = side / view.width;
  let largest: Box | null = null;
  let sawAll = true;
  const steps = Math.max(2, Math.ceil(rest / (side * SQUARE_STEP)));
  for (let step = 0; step <= steps; step++) {
    const x = wide ? (rest * step) / steps : 0;
    const y = wide ? 0 : (rest * step) / steps;
    // Each look holds the page still: let it answer a tap in between.
    await new Promise((next) => setTimeout(next));
    if (stopped()) return { state: "unchecked" };
    ctx.drawImage(image, x, y, side, side, 0, 0, view.width, view.height);
    const part = await measureFace(canvas, view, secondLook);
    if (part.state === "unavailable") sawAll = false;
    if (part.state !== "measured") continue;
    const { left, right, top, bottom } = part.head;
    // Cut by the square itself: the one next to it has it whole.
    if ((top < 0 && y > 0) || (bottom > view.height && y + side < size.height)) continue;
    if ((left < 0 && x > 0) || (right > view.width && x + side < size.width)) continue;
    if (largest && (bottom - top) * k <= largest.bottom - largest.top) continue;
    largest = { left: x + left * k, right: x + right * k, top: y + top * k, bottom: y + bottom * k };
  }
  if (largest) return { state: "found", head: largest };
  return { state: sawAll ? "missing" : "unchecked" };
}

/**
 * Finds the one head in a photo. Never throws, and answers within `limitMs`. Doesn't look
 * while the phone is saving data: the face finder is a download of about 15 MB.
 */
export async function findHead(
  image: HTMLImageElement | HTMLCanvasElement,
  size: Size,
  { limitMs = FIND_HEAD_TIMEOUT_MS, signal, secondLook = true }: { limitMs?: number; signal?: AbortSignal; secondLook?: boolean } = {},
): Promise<HeadSearch> {
  if (savingData()) return { state: "unchecked" };
  let over = false;
  try {
    return await withTimeout(lookForHead(image, size, () => over || !!signal?.aborted, secondLook), limitMs);
  } catch (err) {
    console.warn("[head] could not finish looking for the head", err);
    return { state: "unchecked" };
  } finally {
    over = true;
  }
}

/**
 * Fetches the face finder before a photo is in, so that the search is not a wait. Call it
 * when an exam or size that cuts the photo has been chosen, not for people who only read.
 */
export async function preloadFaceFinder(): Promise<void> {
  if (savingData()) return;
  try {
    const { loadFaceFinder } = await loadFaceDetection();
    await loadFaceFinder();
  } catch (err) {
    // The search itself tries again, and says when it couldn't look.
    console.warn("[head] could not preload the face finder", err);
  }
}

/**
 * Where to cut a photo to `aspect` so that the whole head stays in, or null when it can't.
 * With `closeUp`, head and shoulders; otherwise as much of the photo as the shape allows.
 */
export function cutRoundHead(head: Box, size: Size, aspect: number, closeUp = false): CropRect | null {
  if (closeUp) return headAndShouldersCrop(head, size, aspect);
  const box = startingCrop(size, aspect);
  if (!box) return { x: 0, y: 0, ...size };
  // Hair that is already past the edge of the photo can't be kept.
  const inPhoto = {
    left: Math.max(0, head.left),
    right: Math.min(size.width, head.right),
    top: Math.max(0, head.top),
    bottom: Math.min(size.height, head.bottom),
  };
  return boxAroundHead(inPhoto, box, size, true);
}

/** Longest the name and date tool looks: nothing waits for it there until Download is pressed. */
const MOVER_LIMIT_MS = 20_000;

/** With less of the box than this above the head, the measured top may still be under the hair. */
const TOO_CLOSE_ABOVE = 0.05;

/** With less of the box than this under the chin, the neck is cut off. */
const TOO_CLOSE_UNDER = 0.1;

/**
 * Finds the one head in a photo, and gives boxAroundHead for it. Null without exactly one.
 * A box that holds the head with some space above and under it stays where it is.
 * `secondLook`: see detectFace.
 */
export async function headBoxMover(
  image: HTMLImageElement | HTMLCanvasElement,
  size: Size,
  secondLook = true,
): Promise<((box: CropRect) => CropRect | null) | null> {
  const found = await findHead(image, size, { limitMs: MOVER_LIMIT_MS, secondLook });
  if (found.state !== "found") return null;
  const { head } = found;
  return (box) => {
    const above = (head.top - box.y) / box.height;
    const under = (box.y + box.height - head.bottom) / box.height;
    // Only space above can be given to the chin: without any, the box would go the wrong way.
    const chinLow = under < TOO_CLOSE_UNDER && above > FORM_SPACE_ABOVE;
    return boxAroundHead(head, box, size, above < TOO_CLOSE_ABOVE || chinLow);
  };
}
