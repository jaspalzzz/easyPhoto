/**
 * JFIF density (DPI) metadata.
 * ----------------------------
 * canvas.toBlob() writes JPEGs with a default/absent pixel density, but some
 * portals mandate a scan DPI (e.g. PAN: 200 DPI). The pixels are what actually
 * matter, yet a portal that *reads* the JFIF header would see the wrong value —
 * so we patch the APP0 JFIF segment's units/density fields (or insert the
 * segment) post-encode. Pure bytes-in/bytes-out; pixels untouched.
 *
 * A camera's own JPEG states its resolution a second time, in its EXIF block,
 * and some readers believe that one, so both are written.
 */

/** True if the buffer starts with the JPEG SOI marker. */
function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8;
}

/** Is there a JFIF APP0 segment immediately after SOI? */
function hasJfifApp0(b: Uint8Array): boolean {
  return (
    b.length >= 11 &&
    b[2] === 0xff &&
    b[3] === 0xe0 &&
    // "JFIF\0"
    b[6] === 0x4a &&
    b[7] === 0x46 &&
    b[8] === 0x49 &&
    b[9] === 0x46 &&
    b[10] === 0x00
  );
}

const EXIF_X_RESOLUTION = 0x011a;
const EXIF_Y_RESOLUTION = 0x011b;
const EXIF_RESOLUTION_UNIT = 0x0128;
const TIFF_SHORT = 3;
const TIFF_RATIONAL = 5;

/** Where a JPEG's EXIF block keeps its resolution: byte offsets into the file. */
interface ExifResolution {
  view: DataView;
  little: boolean;
  /** Offset of the X / Y rational (two 32-bit numbers), or null. */
  x: number | null;
  y: number | null;
  /** Offset of the unit (16-bit: 2 = per inch, 3 = per cm), or null. */
  unit: number | null;
}

/** Find the main image's resolution in the EXIF block; null when there is none or it is damaged. */
function findExifResolution(b: Uint8Array): ExifResolution | null {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let at = 2;
  while (at + 4 <= b.length && b[at] === 0xff) {
    const marker = b[at + 1];
    // The picture data starts here: no more header segments.
    if (marker === 0xda || marker === 0xd9) return null;
    const length = view.getUint16(at + 2);
    const end = at + 2 + length;
    if (length < 2 || end > b.length) return null;
    const isExif =
      marker === 0xe1 && length >= 16 &&
      b[at + 4] === 0x45 && b[at + 5] === 0x78 && b[at + 6] === 0x69 && b[at + 7] === 0x66 && b[at + 8] === 0;
    if (!isExif) {
      at = end;
      continue;
    }
    const tiff = at + 10;
    const little = b[tiff] === 0x49 && b[tiff + 1] === 0x49;
    if (!little && !(b[tiff] === 0x4d && b[tiff + 1] === 0x4d)) return null;
    const ifd = tiff + view.getUint32(tiff + 4, little);
    if (ifd + 2 > end) return null;
    const found: ExifResolution = { view, little, x: null, y: null, unit: null };
    const count = view.getUint16(ifd, little);
    for (let i = 0; i < count; i += 1) {
      const entry = ifd + 2 + i * 12;
      if (entry + 12 > end) break;
      const tag = view.getUint16(entry, little);
      const type = view.getUint16(entry + 2, little);
      if (type === TIFF_RATIONAL && (tag === EXIF_X_RESOLUTION || tag === EXIF_Y_RESOLUTION)) {
        const value = tiff + view.getUint32(entry + 8, little);
        if (value + 8 > end) continue;
        if (tag === EXIF_X_RESOLUTION) found.x = value;
        else found.y = value;
      } else if (type === TIFF_SHORT && tag === EXIF_RESOLUTION_UNIT) {
        found.unit = entry + 8;
      }
    }
    return found;
  }
  return null;
}

/** Make the EXIF block of `out` say `dpi` too. In place; does nothing when it states no resolution. */
function setExifDpi(out: Uint8Array, dpi: number): void {
  const exif = findExifResolution(out);
  if (!exif) return;
  for (const at of [exif.x, exif.y]) {
    if (at === null) continue;
    exif.view.setUint32(at, dpi, exif.little);
    exif.view.setUint32(at + 4, 1, exif.little);
  }
  if (exif.unit !== null) exif.view.setUint16(exif.unit, 2, exif.little);
}

/** The resolution the EXIF block states, in dots per inch; null when it states none. */
function readExifDpi(src: Uint8Array): JpegDensity | null {
  const exif = findExifResolution(src);
  if (!exif || exif.x === null) return null;
  const perCm = exif.unit !== null && exif.view.getUint16(exif.unit, exif.little) === 3;
  const read = (at: number) => {
    const value = exif.view.getUint32(at, exif.little) / exif.view.getUint32(at + 4, exif.little);
    return Math.round(perCm ? value * 2.54 : value);
  };
  const x = read(exif.x);
  const y = exif.y === null ? x : read(exif.y);
  return Number.isFinite(x) && Number.isFinite(y) && x > 0 && y > 0 ? { x, y, units: 1 } : null;
}

/**
 * Return a copy of `src` that declares `dpi` dots-per-inch
 * (both axes). Patches the existing APP0 in place when present; otherwise
 * inserts a standard 18-byte JFIF APP0 right after SOI (where the JFIF spec
 * requires it). Non-JPEG input is returned unchanged.
 */
export function setJpegDensityDpi(src: Uint8Array, dpi: number): Uint8Array {
  if (!isJpeg(src) || dpi <= 0 || dpi > 0xffff) return src;

  if (hasJfifApp0(src)) {
    // APP0 layout: FF E0 len(2) "JFIF\0" ver(2) units(1) Xden(2) Yden(2) ...
    const out = src.slice();
    out[13] = 1; // units: dots per inch
    out[14] = (dpi >> 8) & 0xff;
    out[15] = dpi & 0xff;
    out[16] = (dpi >> 8) & 0xff;
    out[17] = dpi & 0xff;
    setExifDpi(out, dpi);
    return out;
  }

  // Insert a minimal JFIF APP0 (v1.02, no thumbnail) immediately after SOI.
  const seg = new Uint8Array([
    0xff, 0xe0, // APP0
    0x00, 0x10, // length 16 (includes these two bytes)
    0x4a, 0x46, 0x49, 0x46, 0x00, // "JFIF\0"
    0x01, 0x02, // version 1.02
    0x01, // units: dpi
    (dpi >> 8) & 0xff, dpi & 0xff, // X density
    (dpi >> 8) & 0xff, dpi & 0xff, // Y density
    0x00, 0x00, // no thumbnail
  ]);
  const out = new Uint8Array(src.length + seg.length);
  out.set(src.subarray(0, 2), 0);
  out.set(seg, 2);
  out.set(src.subarray(2), 2 + seg.length);
  setExifDpi(out, dpi);
  return out;
}

/** Blob convenience wrapper for JPEG blobs; no-op for other types. */
export async function setBlobDensityDpi(blob: Blob, dpi: number): Promise<Blob> {
  const src: Uint8Array = new Uint8Array(await blob.arrayBuffer());
  const out = setJpegDensityDpi(src, dpi);
  if (out === src) return blob;
  return new Blob([out as BlobPart], { type: blob.type });
}

/** The DPI a JPEG declares. */
export interface JpegDensity {
  /** X density (dots per `unit`). */
  x: number;
  /** Y density (dots per `unit`). */
  y: number;
  /** JFIF units: 0 = aspect-ratio only (no real DPI), 1 = dpi, 2 = dots/cm. */
  units: number;
}

/**
 * Read the density a JPEG declares, normalised to dots-per-inch: the JFIF
 * header, or a camera's EXIF block when the header gives no real DPI.
 * Returns null for non-JPEG input or a JPEG that states neither.
 * When units = 2 (dots/cm) the value is converted to DPI (× 2.54);
 * when units = 0 the density fields are an aspect ratio, not a real DPI,
 * so `units` is surfaced for the caller to label it "not specified".
 */
export function readJpegDensityDpi(src: Uint8Array): JpegDensity | null {
  if (!isJpeg(src)) return null;
  if (!hasJfifApp0(src) || src.length < 18) return readExifDpi(src);
  const units = src[13];
  if (units === 0) {
    const exif = readExifDpi(src);
    if (exif) return exif;
  }
  const xRaw = (src[14] << 8) | src[15];
  const yRaw = (src[16] << 8) | src[17];
  // Normalise dots/cm → dots/inch so callers always reason in DPI.
  const toDpi = (v: number) => (units === 2 ? Math.round(v * 2.54) : v);
  return { x: toDpi(xRaw), y: toDpi(yRaw), units };
}

/** Blob convenience wrapper for reading JPEG density; null for other types. */
export async function readBlobDensityDpi(blob: Blob): Promise<JpegDensity | null> {
  const src = new Uint8Array(await blob.arrayBuffer());
  return readJpegDensityDpi(src);
}

/** The header segments that can state a DPI come first; the rest of the file isn't read. */
const HEADER_BYTES = 256 * 1024;

/**
 * The DPI of the photo as it was chosen, for writing back: drawing on a canvas drops it.
 * Undefined when it states none (0 and 1 are placeholders, not a DPI) or can't be read.
 */
export async function originalDpi(file: Blob): Promise<number | undefined> {
  try {
    const density = await readBlobDensityDpi(file.slice(0, HEADER_BYTES));
    return density && density.units !== 0 && density.x > 1 ? density.x : undefined;
  } catch (error) {
    console.warn("[jpeg-density] could not read the photo's DPI", error);
    return undefined;
  }
}
