/**
 * Face detection — MediaPipe Tasks Vision FaceLandmarker.
 * -------------------------------------------------------
 * Produces the measurements the head-positioning engine needs, in
 * SOURCE-image pixels:
 *   chinY       landmark 152 (chin tip)
 *   eyeCenterY  average Y of the eye corners
 *   faceCenterX midpoint X between the outer eye corners
 *   crownY      FALLBACK estimate extrapolated above the forehead landmark.
 *
 * IMPORTANT: crownY here is the rough landmark fallback documented in
 * headPositioning.ts. The PREFERRED crownY comes from the segmentation alpha
 * mask (Phase 2, lib/segmentation.ts) — landmarks cannot see through hair.
 *
 * Privacy: the FaceLandmarker model + wasm are downloaded once from a CDN.
 * These are ML assets only — NO image bytes ever leave the device. All
 * inference runs locally in the browser.
 */

import type { FaceMeasurements } from "./headPositioning";
import { withTimeout } from "./withTimeout";

import { faceEngineFiles, FACE_MODEL_URL } from "./faceModelAssets";

// MediaPipe FaceLandmarker (468 + iris) indices we rely on.
const IDX = {
  chin: 152,
  foreheadTop: 10, // top of forehead / hairline area
  leftEyeOuter: 33,
  leftEyeInner: 133,
  rightEyeOuter: 263,
  rightEyeInner: 362,
} as const;

export interface Point {
  x: number;
  y: number;
}

export interface DetectionResult extends FaceMeasurements {
  /** Number of faces the model found (we expect exactly 1). */
  faceCount: number;
  /** Horizontal span of the face oval — used by segmentation to find the crown. */
  faceXSpan: { min: number; max: number };
  /** Vertical span of the face landmarks (forehead to chin) — face-coverage estimate. */
  faceYSpan: { min: number; max: number };
  /** True when crownY is a landmark extrapolation, not a measured value. */
  crownIsEstimated: boolean;
  /** Centre of each eye (source-image px) — midpoint of its inner/outer corners. */
  leftEyeCenter: Point;
  rightEyeCenter: Point;
  /**
   * Head roll in degrees: the tilt of the eye line off horizontal. 0 = level.
   * Positive = the image-right eye sits lower (head tilted clockwise). Drives
   * the "eyes level" compliance check and the straighten tool.
   */
  rollDeg: number;
}

/**
 * Upper bound for loading the FaceLandmarker: the wasm runtime (~3 MB) and
 * model (~3.8 MB) downloads plus init. Same 90 s the passport maker always
 * allowed — a cold ~7 MB download still finishes below 1 Mbit/s. Past it the
 * CDN has stalled, and every face tool would otherwise spin forever.
 */
export const FACE_MODEL_LOAD_TIMEOUT_MS = 90_000;

/** Shown when the face model can't be loaded (stall, network error, CDN down). */
export const FACE_MODEL_LOAD_ERROR =
  "The face detection model couldn't be loaded. Check your connection and try again.";

type Delegate = "CPU" | "GPU";

// Lazy singleton so the heavy model only loads once, on first use.
let landmarkerPromise: Promise<unknown> | null = null;
/** What the loaded model runs on, and how many faces it looks for. */
let running: Delegate = "CPU";
let facesSought = 1;

async function createLandmarker(delegates: Delegate[]) {
  const { FilesetResolver, FaceLandmarker } = await import(
    "@mediapipe/tasks-vision"
  );
  // Older devices without WebAssembly SIMD need the slower build of the engine.
  const fileset = faceEngineFiles(await FilesetResolver.isSimdSupported());
  const [delegate, ...others] = delegates;
  // Changing the number later sets the engine up again, which froze a wide photo's page a
  // second time where the GPU is slow (4.6 s, 30 Dec 2026). So the GPU always looks for two.
  const numFaces = delegate === "GPU" ? 2 : 1;
  try {
    const landmarker = await FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate },
      runningMode: "IMAGE",
      numFaces,
    });
    running = delegate;
    facesSought = numFaces;
    return landmarker;
  } catch (e) {
    if (others.length) return createLandmarker(others);
    throw e;
  }
}

/**
 * The one load path every face tool goes through (via detectFace), so the
 * time limit and the failure handling below apply to all of them.
 */
async function getLandmarker(delegates: Delegate[]) {
  if (!landmarkerPromise) {
    const loading = createLandmarker(delegates);
    const bounded: Promise<unknown> = withTimeout(
      loading,
      FACE_MODEL_LOAD_TIMEOUT_MS,
      FACE_MODEL_LOAD_ERROR
    ).catch((e: unknown) => {
      console.warn("Face detection model failed to load.", e);
      // Never cache a failure: one network blip must not break face detection
      // for the rest of the session — the next attempt loads afresh.
      if (landmarkerPromise === bounded) landmarkerPromise = null;
      // A load that finishes after we gave up must not keep its GPU/WASM memory.
      loading.then(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (lm: any) => lm?.close?.(),
        () => {}
      );
      throw new FaceModelLoadError(FACE_MODEL_LOAD_ERROR);
    });
    landmarkerPromise = bounded;
  }
  return landmarkerPromise;
}

/**
 * One look at a time. A second photo chosen during the first one's GPU look used to
 * join that load, and said the model couldn't be loaded where the GPU is unusable.
 */
let lastLook: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const turn = lastLook.then(work);
  lastLook = turn.catch(() => {});
  return turn;
}

/**
 * Free the FaceLandmarker (GPU + WASM memory) and reset the cache. On
 * memory-constrained devices (iPhone), call this right after detection so the
 * heavy segmentation model isn't competing with MediaPipe for the tab's tiny
 * memory budget. The next detect() lazily re-creates it (model is HTTP-cached).
 */
export const disposeLandmarker = (): Promise<void> => inTurn(closeLandmarker);

async function closeLandmarker(): Promise<void> {
  if (!landmarkerPromise) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const lm = (await landmarkerPromise) as any;
    lm?.close?.();
  } catch {
    /* already gone / no close() — ignore */
  } finally {
    landmarkerPromise = null;
  }
}

/** Loads the face finder ahead of the first look. Rejects when it can't. */
export const loadFaceFinder = (): Promise<unknown> => inTurn(() => getLandmarker(["CPU", "GPU"]));

/** Whether the face finder is here, or on its way: a look now doesn't start the download. */
export const faceFinderReady = (): boolean => landmarkerPromise !== null;

/** Longest side the CPU looks at. */
const CPU_LOOK_PX = 384;

/**
 * A smooth small copy for the CPU, which samples a large picture too coarsely: the
 * tilt of a small face came out 3 to 4 degrees off. The answers are shares of the
 * picture, so they fit the original too.
 */
function smallCopy(
  image: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  size: { width: number; height: number },
) {
  const k = CPU_LOOK_PX / Math.max(size.width, size.height);
  if (k >= 1) return image;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(size.width * k));
  canvas.height = Math.max(1, Math.round(size.height * k));
  const ctx = canvas.getContext("2d");
  if (!ctx) return image;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * The faces in a picture. The CPU looks first: for one photo, setting up the GPU
 * froze the page for 6 to 10 s where the GPU is emulated in software, and for longer
 * than the CPU takes even on a real one (366-498 ms against 0-343 ms, 29 Dec 2026).
 * The GPU finds smaller faces, so it gets a second look when the CPU finds none.
 */
async function findFaces(
  image: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  size: { width: number; height: number },
  maxFaces: number,
  delegates: Delegate[] = ["CPU", "GPU"],
): Promise<Array<Array<{ x: number; y: number }>>> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const landmarker = (await getLandmarker(delegates)) as any;
  if (running === "CPU" && facesSought !== maxFaces) {
    await landmarker.setOptions({ numFaces: maxFaces });
    facesSought = maxFaces;
  }
  const faces = landmarker.detect(running === "CPU" ? smallCopy(image, size) : image)?.faceLandmarks ?? [];
  if (faces.length > 0 || running === "GPU" || !delegates.includes("GPU")) return faces;
  await closeLandmarker();
  try {
    return await findFaces(image, size, maxFaces, ["GPU"]);
  } catch (e) {
    // No usable GPU: the CPU's answer stands, and the next photo starts there again.
    console.warn("Second look for a face was not possible.", e);
    return faces;
  }
}

/**
 * Detect a single face and return measurements in source-image pixels.
 * @param image a loaded HTMLImageElement / ImageBitmap / canvas
 * @param size  the natural pixel dimensions of the image
 * @param maxFaces 2 to learn whether someone else is in the picture. The largest face
 *   is the one measured: the person in front, not somebody behind them.
 * @param secondLook false to leave out the GPU's second look, which can hold the page for
 *   seconds when there is no face to find.
 */
export async function detectFace(
  image: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  size: { width: number; height: number },
  maxFaces: 1 | 2 = 1,
  secondLook = true,
): Promise<DetectionResult> {
  const faces = await inTurn(() => findFaces(image, size, maxFaces, secondLook ? undefined : ["CPU"]));
  if (faces.length === 0) {
    throw new NoFaceError(
      "No face detected. If this is a full-body or wide shot, crop in close to your head and shoulders, then retry."
    );
  }

  const height = (f: Point[]) => f[IDX.chin].y - f[IDX.foreheadTop].y;
  const lm = faces.reduce((a, b) => (height(b) > height(a) ? b : a));
  const px = (i: number) => ({ x: lm[i].x * size.width, y: lm[i].y * size.height });

  const chin = px(IDX.chin);
  const lOuter = px(IDX.leftEyeOuter);
  const lInner = px(IDX.leftEyeInner);
  const rOuter = px(IDX.rightEyeOuter);
  const rInner = px(IDX.rightEyeInner);
  const forehead = px(IDX.foreheadTop);

  const eyeCenterY = (lOuter.y + lInner.y + rOuter.y + rInner.y) / 4;
  const faceCenterX = (lOuter.x + rOuter.x) / 2;

  // Per-eye centres (midpoint of each eye's inner+outer corner).
  const lEye = { x: (lOuter.x + lInner.x) / 2, y: (lOuter.y + lInner.y) / 2 };
  const rEye = { x: (rOuter.x + rInner.x) / 2, y: (rOuter.y + rInner.y) / 2 };

  // Roll = tilt of the eye line off horizontal. Order the two eyes by image-x so
  // the sign is stable regardless of MediaPipe's left/right landmark naming.
  const [leftPt, rightPt] = lEye.x <= rEye.x ? [lEye, rEye] : [rEye, lEye];
  const rollDeg = (Math.atan2(rightPt.y - leftPt.y, rightPt.x - leftPt.x) * 180) / Math.PI;

  // Fallback crown estimate: the true top of the head sits above the forehead
  // landmark by roughly the forehead→eye distance. Clamp to image top.
  const foreheadToEye = Math.max(0, eyeCenterY - forehead.y);
  const crownY = Math.max(0, forehead.y - foreheadToEye * 0.9);

  // Horizontal face span from the full landmark set (for Phase 2 crown search).
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of lm) {
    const x = p.x * size.width;
    const y = p.y * size.height;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  return {
    chinY: chin.y,
    eyeCenterY,
    faceCenterX,
    crownY,
    // The GPU may have found one more than was asked for.
    faceCount: Math.min(faces.length, maxFaces),
    faceXSpan: { min: minX, max: maxX },
    faceYSpan: { min: minY, max: maxY },
    crownIsEstimated: true,
    leftEyeCenter: leftPt,
    rightEyeCenter: rightPt,
    rollDeg,
  };
}

export class FaceDetectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FaceDetectionError";
  }
}

/**
 * Raised when the face model couldn't be loaded — it stalled past
 * FACE_MODEL_LOAD_TIMEOUT_MS or its download failed. Not a verdict on the
 * photo: tools must show its message (and offer a retry), never "no face".
 */
export class FaceModelLoadError extends FaceDetectionError {
  constructor(message: string) {
    super(message);
    this.name = "FaceModelLoadError";
  }
}

/**
 * Raised specifically when the model finds zero faces (distinct from a
 * model-load failure, FaceModelLoadError). Lets the UI
 * offer a crop-and-retry recovery path instead of a generic dead-end — a
 * full-body or wide shot often just needs the head cropped in closer.
 */
export class NoFaceError extends FaceDetectionError {
  constructor(message: string) {
    super(message);
    this.name = "NoFaceError";
  }
}
