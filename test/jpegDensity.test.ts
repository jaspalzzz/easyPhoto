/**
 * A camera's JPEG states its resolution twice. The DPI tool changed only the
 * first one, so a phone photo "tagged 200 DPI" still said 72 to any reader that
 * believes the camera block (the Mac's own does).
 */
import { describe, expect, it } from "vitest";
import { readJpegDensityDpi, setJpegDensityDpi } from "@/lib/jpegDensity";

const JFIF_72 = [0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 2, 1, 0, 72, 0, 72, 0, 0];

/** A JPEG with a camera block that states `value` per `unit` (2 inch, 3 cm). */
function cameraJpeg({ little = true, value = 72, unit = 2, jfif = [] as number[] } = {}): Uint8Array {
  const tiff = new DataView(new ArrayBuffer(8 + 2 + 3 * 12 + 4 + 16));
  tiff.setUint16(0, little ? 0x4949 : 0x4d4d);
  tiff.setUint16(2, 42, little);
  tiff.setUint32(4, 8, little);
  tiff.setUint16(8, 3, little);
  const entry = (i: number, tag: number, type: number) => {
    tiff.setUint16(10 + i * 12, tag, little);
    tiff.setUint16(12 + i * 12, type, little);
    tiff.setUint32(14 + i * 12, 1, little);
    return 18 + i * 12;
  };
  tiff.setUint32(entry(0, 0x011a, 5), 50, little);
  tiff.setUint32(entry(1, 0x011b, 5), 58, little);
  tiff.setUint16(entry(2, 0x0128, 3), unit, little);
  for (const offset of [50, 58]) {
    tiff.setUint32(offset, value * 10, little);
    tiff.setUint32(offset + 4, 10, little);
  }
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...new Uint8Array(tiff.buffer)];
  return new Uint8Array([0xff, 0xd8, ...jfif, 0xff, 0xe1, 0, body.length + 2, ...body, 0xff, 0xda, 1, 2, 3]);
}
/** The same file with its first header taken out, so only the camera block can answer. */
const cameraBlockOnly = (b: Uint8Array) => new Uint8Array([0xff, 0xd8, ...b.slice(20)]);

describe("DPI of a camera photo", () => {
  for (const little of [true, false]) {
    it(`changes both places (${little ? "little" : "big"}-endian)`, () => {
      const out = setJpegDensityDpi(cameraJpeg({ little }), 200);
      expect(readJpegDensityDpi(out)).toEqual({ x: 200, y: 200, units: 1 });
      expect(readJpegDensityDpi(cameraBlockOnly(out))).toEqual({ x: 200, y: 200, units: 1 });
    });
  }

  it("changes a block that counts per centimetre, next to an existing header", () => {
    const out = setJpegDensityDpi(cameraJpeg({ value: 28, unit: 3, jfif: JFIF_72 }), 300);
    expect(readJpegDensityDpi(cameraBlockOnly(out))).toEqual({ x: 300, y: 300, units: 1 });
  });

  it("reads the camera block when there is nothing else, or nothing real", () => {
    expect(readJpegDensityDpi(cameraJpeg())).toEqual({ x: 72, y: 72, units: 1 });
    const noUnit = JFIF_72.map((b, i) => (i === 11 ? 0 : b));
    expect(readJpegDensityDpi(cameraJpeg({ value: 180, jfif: noUnit }))).toEqual({ x: 180, y: 180, units: 1 });
  });

  it("leaves the rest of the file alone, and the file passed in", () => {
    const src = cameraJpeg();
    const copy = src.slice();
    const out = setJpegDensityDpi(src, 200);
    expect(src).toEqual(copy);
    expect(out.length).toBe(src.length + 18);
    expect([...out.slice(-5)]).toEqual([0xff, 0xda, 1, 2, 3]);
  });

  it("survives a damaged block", () => {
    for (let cut = 4; cut < 70; cut += 1) {
      const broken = cameraJpeg().slice(0, cut);
      expect(() => setJpegDensityDpi(broken, 200)).not.toThrow();
      expect(() => readJpegDensityDpi(broken)).not.toThrow();
    }
    const wild = cameraJpeg();
    wild.fill(0xff, 16, 40);
    expect(() => setJpegDensityDpi(wild, 200)).not.toThrow();
  });
});
