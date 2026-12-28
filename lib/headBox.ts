import { FIND_HEAD_TIMEOUT_MS, type CropRect } from "@/lib/faceCoverage";
import { measureFace } from "@/lib/measureFace";
import { boxAroundHead } from "@/lib/photoEdit";
import { savingData } from "@/lib/savingData";
import { withTimeout } from "@/lib/withTimeout";

/**
 * Finds the one head in a photo, and gives boxAroundHead for it. Null without exactly
 * one, or when the phone is saving data: the face finder is a download of about 15 MB.
 */
export async function headBoxMover(
  image: HTMLImageElement,
  size: { width: number; height: number },
): Promise<((box: CropRect) => CropRect | null) | null> {
  if (savingData()) return null;
  const found = await withTimeout(measureFace(image, size), FIND_HEAD_TIMEOUT_MS);
  if (found.state !== "measured" || found.faces !== 1) return null;
  return (box) => boxAroundHead(found.head, box, size);
}
