/**
 * The print size of a PNG. canvas.toBlob() states none, so a photo shop's program guesses
 * 72 or 96 dpi and a passport photo prints several times too large. A PNG says it in a pHYs
 * chunk: pixels per metre, before the picture data. The pixels stay as they are.
 */
import { crc32, isPng } from "@/lib/padBytes";

const INCH_M = 0.0254;
const SIGNATURE_BYTES = 8;
/** Length, type and checksum around every chunk's data. */
const CHUNK_FRAME_BYTES = 12;
const UNIT_METRE = 1;

/** Every chunk as [type, start, end); null when the file is cut off or damaged. */
function chunks(png: Uint8Array): [string, number, number][] | null {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const found: [string, number, number][] = [];
  for (let at = SIGNATURE_BYTES; at < png.length; ) {
    if (at + CHUNK_FRAME_BYTES > png.length) return null;
    const end = at + CHUNK_FRAME_BYTES + view.getUint32(at);
    if (end > png.length) return null;
    found.push([String.fromCharCode(...png.subarray(at + 4, at + 8)), at, end]);
    at = end;
  }
  return found[0]?.[0] === "IHDR" ? found : null;
}

/** A copy of `png` that states `dpi`, in place of any resolution it stated before. Anything else comes back unchanged. */
export function setPngDensityDpi(png: Uint8Array, dpi: number): Uint8Array {
  const all = dpi > 0 && isPng(png) ? chunks(png) : null;
  if (!all) return png;

  const pHYs = new Uint8Array(CHUNK_FRAME_BYTES + 9);
  const view = new DataView(pHYs.buffer);
  const perMetre = Math.round(dpi / INCH_M);
  view.setUint32(0, 9);
  pHYs.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  view.setUint32(8, perMetre);
  view.setUint32(12, perMetre);
  pHYs[16] = UNIT_METRE;
  view.setUint32(17, crc32(pHYs.subarray(4, 17)));

  const [header, ...rest] = all;
  const kept = rest.filter(([type]) => type !== "pHYs").map(([, start, end]) => png.subarray(start, end));
  const parts = [png.subarray(0, header[2]), pHYs, ...kept];
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** The same for a Blob. */
export async function setPngBlobDensityDpi(blob: Blob, dpi: number): Promise<Blob> {
  const src = new Uint8Array(await blob.arrayBuffer());
  const out = setPngDensityDpi(src, dpi);
  return out === src ? blob : new Blob([out as BlobPart], { type: blob.type });
}
