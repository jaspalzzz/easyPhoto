/**
 * Makes the Exam Kit's files from what the visitor chose. Loaded with the first file, so
 * the exam list doesn't carry it.
 */
import { photoShape, type KitFile, type KitForm, type KitKind, type KitUpload } from "@/lib/examPackage";
import { cutExamPhoto, looksForFace, makeExamPhoto, makeExamSignature } from "@/lib/examFiles";
import type { Box, CropRect } from "@/lib/faceCoverage";
import { ensureDecodable } from "@/lib/heic";
import { drawPart, imageToCanvas } from "@/lib/imaging";
import { nextPaint } from "@/lib/nextPaint";
import { fitWithin, startingCrop } from "@/lib/photoEdit";
import { loadImageFromFile } from "@/lib/pipeline";
import { turnImage } from "@/lib/turnImage";

/** Longest a face is looked for once the photo is made; nothing waits for it. */
const LATE_FACE_LIMIT_MS = 90_000;
/** Longest side of the picture in the crop box. */
const CROP_VIEW_PX = 1600;

export interface MakeHelpers {
  /** What is happening now, for the visitor. */
  say: (stage: string) => void;
  /** The file is no longer wanted. */
  signal: AbortSignal;
  /** The face wasn't checked in time, and now it has been. */
  onLateFace: (found: Pick<KitFile, "face" | "lateCrop">) => void;
}

/** Whose message is written for the visitor. */
class KitFileError extends Error {
  name = "KitFileError";
}

export async function openPicture(file: File): Promise<NonNullable<KitUpload["picture"]>> {
  const readable = await ensureDecodable(file).catch((err: unknown) => {
    throw new KitFileError(err instanceof Error ? err.message : String(err));
  });
  const { image, size, url } = await loadImageFromFile(readable);
  // The image keeps its own copy of the file.
  URL.revokeObjectURL(url);
  return { image, size };
}

/** The picture the way up the visitor turned it, always from the original. */
function turned({ picture, turns }: KitFile["from"]) {
  if (!turns) return { image: picture.image, size: picture.size };
  const image = turnImage(picture.image, picture.size, turns);
  return { image, size: { width: image.width, height: image.height } };
}

/** Looks for the face again, for a photo that was made without it. */
async function lookLater(
  { image, size }: ReturnType<typeof turned>,
  { spec }: KitForm,
  aspect: number,
  cut: CropRect | null,
  signal: AbortSignal,
): Promise<Pick<KitFile, "face" | "lateCrop"> | null> {
  // The photo is put on the page first.
  await new Promise((next) => setTimeout(next));
  const { cutRoundHead, findHead } = await import("@/lib/headBox");
  const look = await findHead(image, size, { limitMs: LATE_FACE_LIMIT_MS, signal });
  if (look.state === "unchecked") return null;
  if (look.state === "missing") return { face: "missing" };
  const lateCrop = cutRoundHead(look.head, size, aspect, spec.photoFrameHead);
  if (!lateCrop) return { face: "missing" };
  const holdsHead = (c: CropRect, { left, right, top, bottom }: Box) =>
    left >= c.x && right <= c.x + c.width && top >= c.y + c.height * 0.04 && bottom <= c.y + c.height;
  return cut && !spec.photoFrameHead && holdsHead(cut, look.head) ? { face: "found" } : { face: "late", lateCrop };
}

async function makePhoto(form: KitForm, from: KitFile["from"], { say, signal, onLateFace }: MakeHelpers): Promise<KitFile> {
  const { spec } = form;
  const work = turned(from);
  const { image, size } = work;
  const aspect = photoShape(spec);
  let cut = from.crop;
  let face: KitFile["face"] = "chosen";
  let canvas: HTMLCanvasElement;
  if (cut) {
    canvas = drawPart(image, cut);
  } else {
    if (looksForFace(spec, size)) {
      say("Finding your face…");
      await nextPaint();
    }
    const whole = imageToCanvas(image, size.width, size.height, "#ffffff");
    ({ canvas, face, cut } = await cutExamPhoto(whole, spec, signal));
    if (signal.aborted) throw new Error("Another photo is wanted now.");
    // Heads sit high in phone photos, so more is taken off the bottom than off the top.
    if (!cut && aspect) cut = startingCrop(size, aspect);
    if (cut && canvas === whole) canvas = drawPart(whole, cut);
  }
  say("Making your photo…");
  await nextPaint();
  const made = await makeExamPhoto(canvas, spec);
  if (face === "unchecked" && aspect) {
    lookLater(work, form, aspect, cut, signal)
      .then((late) => late && !signal.aborted && onLateFace(late))
      .catch((err: unknown) => console.warn("[exam-kit] could not look for the face later", err));
  }
  return { ...made, kind: "photo", bytes: made.blob.size, from, cut, face };
}

async function makeSignature(form: KitForm, from: KitFile["from"], { say }: MakeHelpers): Promise<KitFile> {
  say("Making your signature…");
  await nextPaint();
  const { image, size } = turned(from);
  const sheet = imageToCanvas(image, size.width, size.height, "#ffffff");
  const made = await makeExamSignature(sheet, form.spec, { dpi: form.signatureDpi, blackInk: form.blackInk });
  const strayMarks = made.strayMarks || from.strayMarks;
  return { ...made, strayMarks, kind: "signature", bytes: made.blob.size, from, cut: null };
}

export async function makeKitFile(kind: KitKind, form: KitForm, upload: KitUpload, helpers: MakeHelpers): Promise<KitFile> {
  const from = { ...upload, picture: upload.picture ?? (await openPicture(upload.file)) };
  return kind === "photo" ? makePhoto(form, from, helpers) : makeSignature(form, from, helpers);
}

const jpegOf = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not encode the picture."))), "image/jpeg", quality),
  );

/** The whole picture for the crop box, as a URL the caller frees. */
export async function cropView(from: KitFile["from"]): Promise<{ url: string; size: { width: number; height: number } }> {
  const { image, size } = turned(from);
  const view = fitWithin(size, CROP_VIEW_PX);
  return { url: URL.createObjectURL(await jpegOf(imageToCanvas(image, view.width, view.height, "#ffffff"), 0.9)), size };
}

/** The upload the way up the visitor turned it, for another tool. */
export async function uprightFile(from: KitFile["from"]): Promise<File> {
  if (!from.turns) return from.file;
  const { image, size } = turned(from);
  const name = from.file.name.replace(/\.\w+$/, "") + ".jpg";
  return new File([await jpegOf(imageToCanvas(image, size.width, size.height, "#ffffff"), 0.95)], name, { type: "image/jpeg" });
}
