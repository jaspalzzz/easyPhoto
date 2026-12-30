import type { CropRect } from "@/lib/headPositioning";

const FAILED = "Couldn't prepare the crop. Try another photo.";

/**
 * The boxed part of a photo as a photo of its own, for a second look at a face that was
 * too small in the whole picture. Only the makers' pages need it, so it stays out of the
 * tool store, which the passport and visa pages load too.
 */
export async function cropToFile(
  image: CanvasImageSource,
  size: { width: number; height: number },
  crop: CropRect,
  name = "photo",
): Promise<File> {
  // The crop box can report a side slightly past the photo's own.
  const sx = Math.max(0, Math.min(crop.sx, size.width - 1));
  const sy = Math.max(0, Math.min(crop.sy, size.height - 1));
  const sw = Math.max(1, Math.min(crop.sw, size.width - sx));
  const sh = Math.max(1, Math.min(crop.sh, size.height - sy));

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(sw);
  canvas.height = Math.round(sh);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(FAILED);
  ctx.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error(FAILED);
  return new File([blob], `${name.replace(/\.[^.]+$/, "")}-cropped.png`, { type: "image/png" });
}
