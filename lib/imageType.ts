/**
 * The picture type a file really holds, read from its first bytes. The name and
 * the browser's type can both be wrong: a PDF or a text file renamed "photo.jpg"
 * is still offered as image/jpeg. Null when the bytes are no picture we know.
 */
export async function realImageType(file: Blob): Promise<string | null> {
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const text = (from: number, to: number) => String.fromCharCode(...b.slice(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && text(1, 4) === "PNG") return "image/png";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  if (text(0, 3) === "GIF") return "image/gif";
  if (text(0, 2) === "BM") return "image/bmp";
  if (text(4, 8) === "ftyp") return /^avi/.test(text(8, 12)) ? "image/avif" : "image/heic";
  return null;
}

/** Said wherever a chosen file turns out not to be a picture. */
export const UNREADABLE_PICTURE =
  "This file can't be opened as a picture. Choose a JPG or PNG file.";
/** The same, when it is so for every file chosen. */
export const NO_READABLE_PICTURE = "None of these files can be opened as a picture. Choose JPG or PNG files.";
