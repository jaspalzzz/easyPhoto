/**
 * AI photo-quality checks — the "is this photo actually usable?" analysis that
 * a file-size/dimension check can't do. Reuses the MediaPipe FaceLandmarker
 * (lib/faceDetection.ts) for face geometry, the face's own pixels for a nearly
 * black, blurred or covered face (lib/faceLook.ts), plus lightweight pixel
 * sampling beside the head for the background and even lighting. Each result
 * carries a concrete fix. 100% in-browser; nothing is uploaded.
 *
 * Honesty: face geometry (present / single / centred / size / in-frame) is
 * reliable. Background + lighting are HEURISTICS and only ever "warn".
 */

import { backgroundCheck, type BackgroundLook } from "./compliance";
import { detectFace, faceFinderReady, type DetectionResult } from "./faceDetection";
import { coveragePercent, estimateHeadBox, headCoverage, headIsCut, type FaceCoverageRule } from "./faceCoverage";
import { lookAtFace } from "./faceLook";

export interface PhotoCheck {
  label: string;
  status: "pass" | "warn" | "fail";
  detail: string;
  /** Concrete next step shown only on warn/fail. */
  fix?: string;
  /** Optional internal tool route that resolves the issue (renders the fix as a link). */
  href?: string;
  /** The head is too small in the photo: a closer crop puts it right. */
  cropCloser?: true;
}

/** Draw onto a small canvas for cheap pixel sampling (keeps mobile memory low). */
function sampleCanvas(
  image: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  size: { width: number; height: number }
): { data: Uint8ClampedArray; w: number; h: number } | null {
  const cap = 320;
  const scale = Math.min(1, cap / Math.max(size.width, size.height));
  const w = Math.max(1, Math.round(size.width * scale));
  const h = Math.max(1, Math.round(size.height * scale));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, w, h);
  return { data: ctx.getImageData(0, 0, w, h).data, w, h };
}

const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/**
 * Most of the background has to look alike: 0.81 and more in 60 photos on white, hair
 * reaching into it included, and at most 0.56 with a shadow over half of it (30 Dec 2026).
 */
const MOST = 0.7;

/**
 * The background as seen on both sides of the head, from the top down to the eyes.
 * Below that are hair and shoulders, which used to count as a dark background.
 */
function readBackground(
  { data, w, h }: NonNullable<ReturnType<typeof sampleCanvas>>,
  size: { width: number },
  face: DetectionResult | null,
): { look: BackgroundLook; oneSideDarker: boolean } {
  const k = w / size.width;
  // Room for hair and ears beside the face.
  const beside = face ? 0.45 * (face.faceXSpan.max - face.faceXSpan.min) : 0;
  const left = face ? (face.faceXSpan.min - beside) * k : w * 0.2;
  const right = face ? (face.faceXSpan.max + beside) * k : w * 0.8;
  // A head that fills the picture, as UPSC and NTA ask, has hair down its sides: only the top
  // corner still shows the wall. White ones were called dark in 10 of 14 photos (30 Dec 2026).
  const leftFull = left < w * 0.06;
  const rightFull = right > w * 0.94;
  const leftEnd = Math.ceil(leftFull ? w * 0.1 : left);
  const rightStart = Math.floor(rightFull ? w * 0.9 : right);
  const top = Math.round(h * 0.02);
  const corner = h * 0.1;
  const bottom = Math.min(h, Math.max(top + 1, Math.round(face?.eyeCenterY != null ? face.eyeCenterY * k : h * 0.4)));

  let white = 0;
  let light = 0;
  const sides: [number[], number[]] = [[], []];
  for (let y = top; y < bottom; y++) {
    for (let x = 0; x < w; x++) {
      if (x >= leftEnd && x < rightStart) continue;
      if (y > corner && (x < leftEnd ? leftFull : rightFull)) continue;
      const i = (y * w + x) * 4;
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
      const bright = (r + g + b) / 3;
      if (bright >= 215 && Math.max(r, g, b) - Math.min(r, g, b) <= 20) white++;
      if (bright >= 185) light++;
      sides[x < leftEnd ? 0 : 1].push(luma(r, g, b));
    }
  }
  const all = sides[0].length + sides[1].length;
  const [onLeft, onRight] = sides.map((values) => values.sort((a, b) => a - b)[values.length >> 1] ?? 0);
  return {
    look: white >= all * MOST ? "white" : light >= all * MOST ? "light" : "other",
    oneSideDarker: Math.abs(onLeft - onRight) > 35,
  };
}

/** Wide enough for the background and the face finder. */
const LOOK_PX = 320;

/**
 * What stands behind the person in a finished file, for its receipt. Null when that can't
 * be told. The face finder is used only when the page has it: it is a large download.
 */
export async function lookBehind(photo: Blob): Promise<BackgroundLook | null> {
  // Opened small, off the page's own thread: a large one held a slow phone for up to 2 s, just
  // as its Download came up (30 Dec 2026).
  const image = await createImageBitmap(photo, { resizeWidth: LOOK_PX, resizeQuality: "high" });
  try {
    const sample = sampleCanvas(image, image);
    if (!sample) return null;
    // Without a face the sides are guessed. White there is white; hair and shoulders are not a colour.
    if (readBackground(sample, image, null).look === "white") return "white";
    const face = faceFinderReady() ? await detectFace(image, image, 1, false).catch(() => null) : null;
    return face && readBackground(sample, image, face).look;
  } finally {
    image.close();
  }
}

/** A finished file measures up to 3 points off what its crop aimed for: ours for NTA, cut at 82%, read 79%. */
const MEASURE_SLACK = 0.03;

/** A face narrower than this has too few pixels to tell blur from size. */
const MIN_FACE_PX = 40;

/** The face finder is a download: without it nothing is known about the face. */
const NOT_LOOKED: PhotoCheck = {
  label: "Face detected",
  status: "warn",
  detail: "The face check couldn't load, so the face was not checked.",
  fix: "Check your connection, then choose the photo again.",
};

export interface PhotoRules {
  /** The background this form asks for, in its own words. */
  background?: string;
  /** A name and date strip fills the bottom, so the head is a smaller share. */
  nameStrip?: boolean;
  /** The share of the photo the face must fill, for a form that publishes one. */
  faceCoverage?: FaceCoverageRule;
}

export async function checkPhotoQuality(
  image: HTMLImageElement | HTMLCanvasElement,
  size: { width: number; height: number },
  { background, nameStrip = false, faceCoverage }: PhotoRules = {}
): Promise<PhotoCheck[]> {
  const checks: PhotoCheck[] = [];

  // ── Face geometry (reliable) ───────────────────────────────────────────
  let det: DetectionResult | null = null;
  let looked = true;
  try {
    det = await detectFace(image, size, 2);
  } catch (e) {
    // By name: a photo is not at fault when the finder could not be loaded.
    looked = !(e instanceof Error && e.name === "FaceModelLoadError");
  }

  if (!looked) {
    checks.push(NOT_LOOKED);
  } else if (!det) {
    checks.push({
      label: "Face detected",
      status: "fail",
      detail: "No clear face was found in the photo.",
      fix: "Use a front-facing photo with your whole head visible and even lighting.",
    });
  } else {
    checks.push({
      label: "Face detected",
      status: "pass",
      detail: "A face was found.",
    });

    checks.push(
      det.faceCount === 1
        ? { label: "One person only", status: "pass", detail: "Only one face was found." }
        : {
            label: "One person only",
            status: "fail",
            detail: "More than one face was found.",
            fix: "Crop the photo so only the applicant is visible.",
          }
    );

    const look = lookAtFace(image, size, det);
    if (look) {
      checks.push(
        look.dark
          ? {
              label: "Face brightness",
              status: "fail",
              detail: "The face is so dark that it is hard to see.",
              fix: "Take the photo again facing a window or a lamp.",
            }
          : { label: "Face brightness", status: "pass", detail: "The face is not too dark." }
      );
      if (look.widthPx >= MIN_FACE_PX) {
        checks.push(
          look.blurred
            ? {
                label: "Sharpness",
                status: "fail",
                detail: "The face is blurred.",
                fix: "Take the photo again with the phone held still and the face in focus.",
              }
            : { label: "Sharpness", status: "pass", detail: "No strong blur on the face." }
        );
      }
      checks.push(
        look.eyesCovered
          ? {
              label: "Dark glasses",
              status: "fail",
              detail: "The eyes look covered or very dark.",
              fix: "Take off dark glasses and use a photo where both eyes can be seen.",
            }
          : { label: "Dark glasses", status: "pass", detail: "None seen over the eyes." }
      );
    }

    const offset = Math.abs(det.faceCenterX / size.width - 0.5);
    checks.push(
      offset <= 0.12
        ? { label: "Head centred", status: "pass", detail: "Your face is horizontally centred." }
        : {
            label: "Head centred",
            status: "warn",
            detail: "Your face looks off to one side.",
            fix: "Re-centre so your face sits in the middle of the frame.",
          }
    );

    const headPct = Math.round(((det.chinY - det.crownY) / size.height) * 100);
    const head = estimateHeadBox({ xSpan: det.faceXSpan, ySpan: det.faceYSpan });
    const share = headCoverage(head, size.width, size.height);
    if (nameStrip) {
      // Our head and eye bands are for a photo without a strip.
    } else if (faceCoverage && share < faceCoverage.min - MEASURE_SLACK && !headIsCut(head, size.width)) {
      // By the form's own rule: a head of half the height passed, and UPSC refuses it (30 Dec 2026).
      checks.push({
        label: "Head size",
        status: "warn",
        detail: `Your face fills about ${coveragePercent(share)} of the photo. ${faceCoverage.authority} asks for ${coveragePercent(faceCoverage.min)} or more.`,
        fix: "Crop closer, with your whole head and both ears still showing.",
        cropCloser: true,
      });
    } else if (headPct < 45) {
      checks.push({
        label: "Head size",
        status: "warn",
        detail: `Your head fills about ${headPct}% of the height — likely too small.`,
        fix: "Move closer or crop tighter so the head fills roughly 60–80%.",
        cropCloser: true,
      });
    } else if (headPct > 92) {
      checks.push({
        label: "Head size",
        status: "warn",
        detail: `Your head fills about ${headPct}% — likely too close / cropped.`,
        fix: "Step back so there's space above your head and around the shoulders.",
      });
    } else {
      checks.push({
        label: "Head size",
        status: "pass",
        detail: `Your head fills about ${headPct}% of the photo.`,
      });
    }

    // Eyes level (ICAO roll) — a tilted head is a common rejection cause and is
    // reliable from landmarks. Within ±5° passes; ±5–10° warns; beyond fails.
    const tilt = Math.abs(det.rollDeg);
    if (tilt <= 5) {
      checks.push({
        label: "Eyes level",
        status: "pass",
        detail: "Your head is straight and your eyes are level.",
      });
    } else {
      checks.push({
        label: "Eyes level",
        status: tilt <= 10 ? "warn" : "fail",
        detail: `Your head is tilted about ${Math.round(tilt)}°.`,
        fix: "Retake the photo with your head level, or rotate it in your phone's photo editor until your eyes are level.",
      });
    }

    // Eye line height — for a correctly framed passport photo the eyes sit in
    // the upper-middle band. Landmark-based but framing-dependent, so warn only.
    if (det.eyeCenterY != null && !nameStrip) {
      const eyeBand = det.eyeCenterY / size.height;
      checks.push(
        eyeBand >= 0.3 && eyeBand <= 0.55
          ? {
              label: "Eye position",
              status: "pass",
              detail: "Your eyes sit in the expected upper-middle band.",
            }
          : {
              label: "Eye position",
              status: "warn",
              detail:
                eyeBand < 0.3
                  ? "Your eyes sit high in the frame."
                  : "Your eyes sit low in the frame.",
              fix: "Re-crop so your eyes fall in the upper-middle third of the photo.",
            }
      );
    }

    const topMargin = det.crownY / size.height;
    const cutSides = det.faceXSpan.min < 2 || det.faceXSpan.max > size.width - 2;
    const cutBottom = det.chinY > size.height - 2;
    checks.push(
      topMargin < 0.03 || cutSides || cutBottom
        ? {
            label: "Whole head visible",
            status: "warn",
            detail: "Your head may be touching or cut off at an edge.",
            fix: "Leave a small margin above the head and on both sides of the face.",
          }
        : {
            label: "Whole head visible",
            status: "pass",
            detail: "Your head and a margin are inside the frame.",
          }
    );
  }

  // ── Background + lighting (heuristic — warn only) ──────────────────────
  const sample = sampleCanvas(image, size);
  if (sample) {
    const { look, oneSideDarker } = readBackground(sample, size, det);
    checks.push({
      ...backgroundCheck(look, background),
      fix: /not white|colour/i.test(background ?? "")
        ? "Use a plain wall in the colour the form asks for."
        : "Use a plain white wall behind you — or use the white-background tool.",
    });
    if (oneSideDarker) {
      checks.push({
        label: "Even lighting",
        status: "warn",
        detail: "One side of the background is darker — there may be a shadow.",
        fix: "Light yourself evenly from the front so the background has no shadow.",
      });
    } else {
      checks.push({
        label: "Even lighting",
        status: "pass",
        detail: "Lighting across the background looks even.",
      });
    }
  }

  return checks;
}
