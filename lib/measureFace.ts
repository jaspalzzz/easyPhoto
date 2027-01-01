import { estimateHeadBox, headCoverage, headIsCut, type Box, type FaceFinding } from "@/lib/faceCoverage";
import { loadFaceDetection } from "@/lib/loadFaceDetection";

/** A face finding that keeps the head box, for planning a closer crop. */
export type MeasuredFace =
  | { state: "noFace" }
  | { state: "unavailable" }
  | (Extract<FaceFinding, { state: "measured" }> & { head: Box });

/** Runs the on-device face detector. Never throws: "unavailable" when it can't run. */
export async function measureFace(
  image: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  size: { width: number; height: number },
  /** See detectFace. */
  secondLook = true,
): Promise<MeasuredFace> {
  try {
    const { detectFace, NoFaceError } = await loadFaceDetection();
    try {
      const face = await detectFace(image, size, 1, secondLook);
      const head = estimateHeadBox({ xSpan: face.faceXSpan, ySpan: face.faceYSpan });
      return {
        state: "measured",
        head,
        coverage: headCoverage(head, size.width, size.height),
        cut: headIsCut(head, size.width),
        faces: face.faceCount,
      };
    } catch (err) {
      if (err instanceof NoFaceError) return { state: "noFace" };
      throw err;
    }
  } catch (err) {
    // Offline or an unsupported device: the check is optional.
    console.warn("[face] could not check the face size", err);
    return { state: "unavailable" };
  }
}
