/**
 * Shrink a PDF by re-encoding only the photos inside it. Typed text, fonts and
 * page layout stay exactly as they are, so text remains sharp and selectable.
 * Returns null when that can't reach the target (lib/pdfCompress.ts then turns
 * the pages into images).
 */
import type { PDFDocument, PDFRef } from "pdf-lib";

export interface ReencodedImage {
  bytes: Uint8Array;
  width: number;
  height: number;
}

/**
 * Index of the first (sharpest) level that fits, or -1. Sizes fall along the
 * ladder, so a binary search needs ~4 encodes instead of one per level.
 */
export async function firstFitting(
  count: number,
  fits: (index: number) => Promise<boolean>,
): Promise<number> {
  let lo = 0;
  let hi = count - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (await fits(mid)) {
      found = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  return found;
}

/** Re-encode one JPEG with its long side at most `maxSide` px. Null if it can't be read. */
export type ReencodeJpeg = (
  jpeg: Uint8Array,
  maxSide: number,
  quality: number,
) => Promise<ReencodedImage | null>;

export interface ImageLevel {
  dpi: number;
  quality: number;
}

interface Photo {
  ref: PDFRef;
  bytes: Uint8Array;
  width: number;
  height: number;
}

/**
 * EXIF (APP1) removed: PDF viewers ignore the rotation flag but a browser
 * applies it on decode, which would turn the picture on the page.
 */
export function stripExif(jpeg: Uint8Array): Uint8Array {
  const keep: Uint8Array[] = [jpeg.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= jpeg.length && jpeg[i] === 0xff) {
    const marker = jpeg[i + 1];
    if (marker === 0xda) break; // image data starts
    const end = i + 2 + ((jpeg[i + 2] << 8) | jpeg[i + 3]);
    if (marker !== 0xe1) keep.push(jpeg.subarray(i, end));
    i = end;
  }
  keep.push(jpeg.subarray(i));
  const out = new Uint8Array(keep.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of keep) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** The RGB/grey JPEGs that can be swapped safely, and streams stored uncompressed. */
async function findPhotos(doc: PDFDocument): Promise<Photo[]> {
  const { PDFName, PDFRawStream, PDFArray, PDFNumber, PDFRef: Ref, PDFStream } = await import("pdf-lib");
  const ctx = doc.context;
  const objects = ctx.enumerateIndirectObjects();
  // A soft mask must stay greyscale, so it is never re-encoded.
  const masks = new Set<unknown>();
  for (const [, obj] of objects) {
    if (!(obj instanceof PDFStream)) continue;
    for (const key of ["SMask", "Mask"]) {
      const mask = obj.dict.get(PDFName.of(key));
      if (mask instanceof Ref) masks.add(mask);
    }
  }

  const isPlainColour = (space: unknown): boolean => {
    const value = space instanceof Ref ? ctx.lookup(space) : space;
    if (value instanceof PDFName) return value === PDFName.of("DeviceRGB") || value === PDFName.of("DeviceGray");
    if (!(value instanceof PDFArray)) return false;
    const kind = value.lookup(0);
    if (kind === PDFName.of("CalRGB") || kind === PDFName.of("CalGray")) return true;
    if (kind !== PDFName.of("ICCBased")) return false;
    const profile = value.lookup(1);
    const n = profile instanceof PDFStream ? profile.dict.lookup(PDFName.of("N")) : null;
    return n instanceof PDFNumber && (n.asNumber() === 1 || n.asNumber() === 3);
  };

  const photos: Photo[] = [];
  for (const [ref, obj] of objects) {
    if (!(obj instanceof PDFRawStream) || masks.has(ref)) continue;
    const get = (key: string) => obj.dict.lookup(PDFName.of(key));
    if (get("Subtype") !== PDFName.of("Image")) continue;
    let filter = get("Filter");
    if (filter instanceof PDFArray && filter.size() === 1) filter = filter.lookup(0);
    if (filter !== PDFName.of("DCTDecode")) continue;
    // Colour-key masks and remapped values depend on exact pixels.
    // A matte soft mask only works at the picture's own size.
    const softMask = get("SMask");
    if (softMask instanceof PDFStream && softMask.dict.has(PDFName.of("Matte"))) continue;
    if (get("Decode") || get("Mask") instanceof PDFArray || !isPlainColour(get("ColorSpace"))) continue;
    const width = get("Width");
    const height = get("Height");
    if (!(width instanceof PDFNumber) || !(height instanceof PDFNumber)) continue;
    photos.push({
      ref,
      bytes: obj.contents,
      width: width.asNumber(),
      height: height.asNumber(),
    });
  }
  return photos;
}

/** Deflate streams a PDF writer stored raw. Lossless. */
async function deflateRawStreams(doc: PDFDocument): Promise<void> {
  const { PDFName, PDFRawStream } = await import("pdf-lib");
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream) || obj.dict.has(PDFName.of("Filter"))) continue;
    const packed = doc.context.flateStream(obj.contents);
    if (packed.contents.length >= obj.contents.length) continue;
    for (const [key, value] of obj.dict.entries()) {
      if (key !== PDFName.of("Length")) packed.dict.set(key, value);
    }
    doc.context.assign(ref, packed);
  }
}

/** A phone-scan page measured in pixels counts as A4. */
const realInches = (longSide: number): number => (longSide > 17 ? 11.7 : longSide);

/** Longest page side in inches. */
function pageInches(doc: PDFDocument): number {
  return realInches(Math.max(...doc.getPages().map((p) => Math.max(p.getWidth(), p.getHeight()))) / 72);
}

/** Pictures that are small on the page start sharper than whole pages do. */
const SMALL_PICTURE_LEVELS: readonly ImageLevel[] = [
  { dpi: 400, quality: 0.72 },
  { dpi: 300, quality: 0.8 },
];

/** Inches each photo takes on the page, for the photos where that could be read. */
async function photoInches(doc: PDFDocument): Promise<ReadonlyMap<PDFRef, number>> {
  const { drawnInches } = await import("./pdfDrawnSize");
  try {
    return await drawnInches(doc, (longSide) => realInches(longSide) / longSide);
  } catch (error) {
    console.warn("[pdf-compress] could not read how large the pictures are on the page", error);
    return new Map();
  }
}

/** True when the PDF carries a filled-in digital signature. */
export async function isDigitallySigned(doc: PDFDocument): Promise<boolean> {
  const { PDFName, PDFDict } = await import("pdf-lib");
  return doc.context.enumerateIndirectObjects().some(
    ([, obj]) =>
      obj instanceof PDFDict &&
      (obj.lookup(PDFName.of("Type")) === PDFName.of("Sig") ||
        (obj.lookup(PDFName.of("FT")) === PDFName.of("Sig") && obj.has(PDFName.of("V")))),
  );
}

export async function shrinkPdfImages(
  doc: PDFDocument,
  targetBytes: number,
  levels: readonly ImageLevel[],
  reencode: ReencodeJpeg,
  onProgress?: (msg: string) => void,
): Promise<Uint8Array | null> {
  const { PDFName, PDFStream } = await import("pdf-lib");
  await deflateRawStreams(doc);
  const plain = await doc.save({ useObjectStreams: true });
  if (plain.length <= targetBytes) return plain;

  const photos = await findPhotos(doc);
  const rest = plain.length - photos.reduce((n, p) => n + p.bytes.length, 0);
  // Everything but the photos must fit, with room for a small rewrite overhead.
  const room = targetBytes - rest - 512 - photos.length * 64;
  if (photos.length === 0 || room <= 0) return null;

  /** The photos at the sharpest level that fits, or null. */
  const fitPhotos = async (
    ladder: readonly ImageLevel[],
    longSide: (photo: Photo, dpi: number) => number,
  ): Promise<Map<Photo, ReencodedImage> | null> => {
    let kept: Map<Photo, ReencodedImage> | null = null;
    await firstFitting(ladder.length, async (i) => {
      onProgress?.("Compressing the pictures…");
      const smaller = new Map<Photo, ReencodedImage>();
      let total = 0;
      for (const photo of photos) {
        const side = Math.max(1, Math.round(longSide(photo, ladder[i].dpi)));
        const next = await reencode(stripExif(photo.bytes), side, ladder[i].quality);
        if (next && next.bytes.length < photo.bytes.length) smaller.set(photo, next);
        total += smaller.get(photo)?.bytes.length ?? photo.bytes.length;
        if (total > room) return false;
      }
      // Sharper than any kept so far: the search only moves up from a fit.
      kept = smaller;
      return true;
    });
    return kept;
  };

  // Every photo as if it filled the page, which is right for a scan.
  const inches = pageInches(doc);
  let fitted = await fitPhotos(levels, (_photo, dpi) => inches * dpi);
  if (!fitted) {
    // A face photo or signature needs only the pixels for the size it is drawn at.
    // Without this a typed form lost all its text to one large photo (30 Dec 2026).
    const drawn = await photoInches(doc);
    if (!photos.some((p) => (drawn.get(p.ref) ?? inches) < inches * 0.9)) return null;
    const most = inches * levels[0].dpi;
    fitted = await fitPhotos([...SMALL_PICTURE_LEVELS, ...levels], (photo, dpi) =>
      Math.min(most, Math.min(drawn.get(photo.ref) ?? inches, inches) * dpi));
  }
  if (!fitted) return null;

  for (const [photo, next] of fitted) {
    const stream = doc.context.stream(next.bytes, {
      Type: "XObject",
      Subtype: "Image",
      Width: next.width,
      Height: next.height,
      ColorSpace: "DeviceRGB",
      BitsPerComponent: 8,
      Filter: "DCTDecode",
    });
    // Everything else stays: cut-out masks and hidden layers decide what shows.
    const original = doc.context.lookup(photo.ref);
    if (original instanceof PDFStream) {
      for (const [key, value] of original.dict.entries()) {
        if (key !== PDFName.of("DecodeParms") && key !== PDFName.of("Alternates") && !stream.dict.has(key)) {
          stream.dict.set(key, value);
        }
      }
    }
    doc.context.assign(photo.ref, stream);
  }
  const out = await doc.save({ useObjectStreams: true });
  return out.length <= targetBytes ? out : null;
}
