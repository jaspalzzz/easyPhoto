import { compressToCap } from "@/lib/compress";
import {
  cropAndResizeToExact,
  cropToAspectRatio,
  drawPart,
  fitToExactFrame,
  flattenForJpeg,
  matchesAspectRatio,
  picaResizeTo,
  pngUnderKb,
  sideRangeScale,
  withinSides,
} from "@/lib/imaging";
import { startingCrop } from "@/lib/photoEdit";
import { padBlobToMin } from "@/lib/padBytes";
import { photoShape } from "@/lib/examPackage";
import type { CropRect } from "@/lib/faceCoverage";
import type { InkColour } from "@/lib/inkColour";
import type { PortalSpec } from "@/lib/portalPresets";
import {
  alphaRowHits,
  countStackedSignatures,
  padCanvas,
  padToAspect,
  sideRangeFit,
  signatureExportFormat,
  signatureStackParams,
} from "@/lib/signature";
import { signatureInk } from "@/lib/signatureUpload";
import { kbCapBytes, kbFloorBytes } from "@/lib/utils";

/** A photo or signature made to one exam's published file rules. */
export interface ExamFile {
  blob: Blob;
  width: number;
  height: number;
  /** Every published size rule is met: KB band, pixels or shape, and side range. */
  compliant: boolean;
  format: "jpg" | "png";
  /** The cap was only met by lowering quality below the normal floor. */
  qualityReduced?: boolean;
  /** Signatures found one below another, when the exam asks for more than one. */
  stacked?: number;
  /** The ink was pale; it has been made stronger, but may still look light. */
  faint?: boolean;
  /** The colour of the signature's ink; null when it isn't clear. */
  inkColour?: InkColour | null;
  /** The signature shows a person or a thing, not ink on paper. */
  looksLikePhoto?: boolean;
  /** The signature seems to lie on its side. */
  sideways?: boolean;
  /** Something besides the signature is left in it, such as the edge of the paper. */
  strayMarks?: boolean;
}

type Sides = { min: number; max: number };

const withinBand = (bytes: number, maxKb: number, minKb: number | undefined) =>
  bytes <= kbCapBytes(maxKb) && (!minKb || bytes >= kbFloorBytes(minKb));

/** How far compression may shrink the picture without leaving the side range. */
const smallestScale = (canvas: HTMLCanvasElement, sides: Sides | undefined, otherwise: number) =>
  sides ? Math.min(1, sides.min / Math.min(canvas.width, canvas.height)) : otherwise;

/** What is known about the face in a photo that was cut to an exam's shape. */
export type FaceInCut =
  /** The photo already had the shape, so nothing was cut. */
  | "uncut"
  | "found"
  /** Looked, and found no single face, or one that doesn't fit in the shape whole. */
  | "missing"
  /** Couldn't look, or not in time. */
  | "unchecked";

/** Whether the face is looked for before this photo is cut. */
export const looksForFace = (spec: PortalSpec, size: { width: number; height: number }) => {
  const aspect = photoShape(spec);
  return !!aspect && (!!spec.photoFrameHead || !!startingCrop(size, aspect));
};

/**
 * The photo in the exam's shape, cut round the head as on the exam's own page: head and
 * shoulders where the exam's page frames it so, otherwise as much of the photo as the shape
 * allows. Without a head to go by the photo is unchanged, `cut` is null, and `face` says so:
 * tell the visitor to check the picture.
 */
export async function cutExamPhoto(
  source: HTMLCanvasElement,
  spec: PortalSpec,
  signal?: AbortSignal,
): Promise<{ canvas: HTMLCanvasElement; face: FaceInCut; cut: CropRect | null }> {
  const aspect = photoShape(spec);
  if (!aspect || !looksForFace(spec, source)) return { canvas: source, face: "uncut", cut: null };
  try {
    const { cutRoundHead, findHead } = await import("@/lib/headBox");
    const size = { width: source.width, height: source.height };
    const look = await findHead(source, size, { signal });
    if (look.state !== "found") return { canvas: source, face: look.state, cut: null };
    const cut = cutRoundHead(look.head, size, aspect, spec.photoFrameHead);
    if (!cut) return { canvas: source, face: "missing", cut: null };
    return { canvas: drawPart(source, cut, ""), face: "found", cut };
  } catch (err) {
    console.warn("[exam-kit] could not find the head", err);
    return { canvas: source, face: "unchecked", cut: null };
  }
}

export async function makeExamPhoto(source: HTMLCanvasElement, spec: PortalSpec): Promise<ExamFile> {
  const frame =
    spec.photoWidthPx && spec.photoHeightPx ? { width: spec.photoWidthPx, height: spec.photoHeightPx } : undefined;
  const aspect = !frame && spec.photoAspectRatio && spec.photoAspectRatio > 0 ? spec.photoAspectRatio : undefined;
  const sides = frame ? undefined : spec.photoSidePx;

  let canvas = frame
    ? await cropAndResizeToExact(source, frame.width, frame.height, "#ffffff")
    : aspect
      ? cropToAspectRatio(source, aspect, "#ffffff")
      : source;
  if (sides) {
    const scale = sideRangeScale(canvas.width, canvas.height, sides.min, sides.max);
    if (scale !== 1) canvas = await picaResizeTo(canvas, canvas.width * scale, canvas.height * scale);
  }

  const res = await compressToCap(canvas, spec.photoLimitKb, {
    // Let dimensions shrink to reach a tight KB cap, matching the standalone
    // resizers. Without it, a portal with no fixed pixel size (SSC, UPSC, RRB)
    // can only drop quality, which bottoms out above a tight cap like SSC's
    // 50 KB and blocks the workflow at "Next". A published size is a floor.
    minScale: frame ? 1 : smallestScale(canvas, sides, 0.1),
    minDimensions: frame,
    // Portals reject files below the band's floor too — pad up to it.
    minKb: spec.photoMinKb,
    densityDpi: spec.dpi,
    // A fixed pixel frame can't shrink to reach the cap (e.g. Driving
    // Licence 420×525 ≤ 20 KB), so only there may quality drop further.
    allowLowQualityFallback: !!frame,
  });
  return {
    blob: res.blob,
    width: res.width,
    height: res.height,
    format: "jpg",
    qualityReduced: res.qualityReduced,
    compliant:
      withinBand(res.blob.size, spec.photoLimitKb, spec.photoMinKb) &&
      (!frame || (res.width === frame.width && res.height === frame.height)) &&
      (!aspect || matchesAspectRatio(res.width, res.height, aspect)) &&
      withinSides(res.width, res.height, sides),
  };
}

/** Cleans the paper off a signature photo or scan, trims it, and makes the exam's file. */
export async function makeExamSignature(
  source: HTMLCanvasElement,
  spec: PortalSpec,
  {
    dpi = spec.dpi,
    blackInk = false,
  }: {
    /** The signature's own DPI, when it isn't the photo's. */
    dpi?: number;
    /** The form takes a black-and-white signature: make the ink black. */
    blackInk?: boolean;
  } = {},
): Promise<ExamFile> {
  const limitKb = spec.sigLimitKb!;
  const copies = spec.sigCopies ?? 1;
  const frame =
    spec.sigWidthPx && spec.sigHeightPx ? { width: spec.sigWidthPx, height: spec.sigHeightPx } : undefined;
  const sides = frame ? undefined : spec.sigSidePx;
  const jpeg = signatureExportFormat(spec) === "jpeg";

  const {
    canvas: ink,
    faint,
    colour,
    looksLikePhoto,
    sideways,
    strayMarks,
  } = await signatureInk(source, source, blackInk ? { inkColor: "black" } : undefined, copies);
  // On the see-through ink, before white paper is put under it.
  const stacked =
    copies > 1 ? countStackedSignatures(alphaRowHits(ink), signatureStackParams(ink.width, ink.height)) : undefined;

  let canvas = ink;
  if (frame) {
    canvas = await fitToExactFrame(ink, frame.width, frame.height, jpeg ? "#ffffff" : undefined);
  } else {
    // Margins only, so no stroke is cut.
    if (spec.sigAspectRatio) canvas = padToAspect(canvas, spec.sigAspectRatio);
    const fit = sides && sideRangeFit(canvas.width, canvas.height, sides.min, sides.max);
    if (fit) canvas = await picaResizeTo(fit.pad ? padCanvas(canvas, fit.pad) : canvas, fit.width, fit.height);
  }

  let blob: Blob;
  let size: { width: number; height: number };
  const minScale = frame ? 1 : smallestScale(canvas, sides, 0.05);
  if (jpeg) {
    const res = await compressToCap(frame ? canvas : flattenForJpeg(canvas), limitKb, {
      minScale,
      minDimensions: frame,
      minKb: spec.sigMinKb,
      maxQuality: 1,
      densityDpi: dpi,
    });
    blob = res.blob;
    size = res;
  } else {
    const res = await pngUnderKb(canvas, limitKb, minScale);
    const floor = spec.sigMinKb ? kbFloorBytes(spec.sigMinKb) : 0;
    blob = res.underCap && res.blob.size < floor ? await padBlobToMin(res.blob, floor) : res.blob;
    size = res.canvas;
  }
  const { width, height } = size;
  return {
    blob,
    width,
    height,
    format: jpeg ? "jpg" : "png",
    stacked,
    faint,
    // A sheet that counts right lies right.
    sideways: sideways && stacked !== copies,
    looksLikePhoto,
    strayMarks,
    inkColour: blackInk ? null : colour,
    compliant:
      withinBand(blob.size, limitKb, spec.sigMinKb) &&
      (!frame || (width === frame.width && height === frame.height)) &&
      withinSides(width, height, sides),
  };
}
