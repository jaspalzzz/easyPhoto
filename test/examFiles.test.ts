/**
 * The Exam Kit ignored published side ranges and still said the files were
 * fine: UPSC signatures of 1292 × 2083 px (350–500 allowed), OCI photos of
 * 1333 px (900 at most). It also kept grey phone-photo paper, and left out the
 * DPI (tool test of 29 Dec 2026).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ compress: vi.fn(), ink: vi.fn() }));
vi.mock("@/lib/compress", () => ({ compressToCap: h.compress }));
vi.mock("@/lib/signatureUpload", () => ({ signatureInk: h.ink }));
vi.mock("@/lib/imaging", async (orig) => ({
  ...(await orig<object>()),
  fitToExactFrame: async (_: unknown, w: number, hh: number) => sheet(w, hh),
  picaResizeTo: async (_: unknown, w: number, hh: number) => sheet(Math.round(w), Math.round(hh)),
}));

import { makeExamPhoto, makeExamSignature } from "@/lib/examFiles";
import { PORTAL_PRESETS } from "@/lib/portalPresets";

const sheet = (width: number, height: number) => Object.assign(document.createElement("canvas"), { width, height });

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect() {}, drawImage() {},
    getImageData: (_x: number, _y: number, w: number, hh: number) => ({ data: new Uint8ClampedArray(w * hh * 4), width: w, height: hh }),
  } as never);
  h.ink.mockReset().mockImplementation(async (c: HTMLCanvasElement) => ({ canvas: c, faint: false }));
  h.compress.mockReset().mockImplementation(async (c: HTMLCanvasElement, kb: number) => ({
    blob: new Blob([new Uint8Array(kb * 900)]), width: c.width, height: c.height, underCap: true,
  }));
});

describe("files the Exam Kit makes", () => {
  it.each(["upsc", "nda", "cds"])("%s signature: each side 350–500 px, whatever its shape", async (id) => {
    const spec = PORTAL_PRESETS[id];
    for (const [w, hh] of [[1292, 2083], [1217, 284], [560, 74]]) {
      const made = await makeExamSignature(sheet(w, hh), spec);
      expect(Math.min(made.width, made.height)).toBeGreaterThanOrEqual(spec.sigSidePx!.min);
      expect(Math.max(made.width, made.height)).toBeLessThanOrEqual(spec.sigSidePx!.max);
      expect(made.compliant).toBe(true);
      expect(made.stacked).toBe(0);
    }
  });

  it("OCI photo: no side over 900 px, and compression keeps it over 200", async () => {
    const { photoSidePx: sides } = PORTAL_PRESETS.oci;
    const made = await makeExamPhoto(sheet(3000, 4000), PORTAL_PRESETS.oci);
    expect(Math.max(made.width, made.height)).toBeLessThanOrEqual(sides!.max);
    const { minScale } = h.compress.mock.calls[0][2];
    expect(Math.min(made.width, made.height) * minScale).toBeGreaterThanOrEqual(sides!.min);
  });

  it("isn't called fine when the finished file is outside the range", async () => {
    h.compress.mockImplementation(async () => ({ blob: new Blob([new Uint8Array(30_000)]), width: 1333, height: 1333, underCap: true }));
    expect((await makeExamPhoto(sheet(1333, 1333), PORTAL_PRESETS.oci)).compliant).toBe(false);
  });

  it("states the DPI the exam asks for on the signature", async () => {
    await makeExamSignature(sheet(600, 250), PORTAL_PRESETS.ibps);
    expect(h.compress.mock.calls[0][2].densityDpi).toBe(PORTAL_PRESETS.ibps.dpi);
    expect(PORTAL_PRESETS.ibps.dpi).toBeGreaterThan(0);
  });

  it("tells what the visitor should know about a signature", async () => {
    // A signature sheet photographed sideways became an upright squiggle in a wide box.
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue({
      fillRect() {}, drawImage() {},
      getImageData: (_x: number, _y: number, w: number, hh: number) => ({ data: new Uint8ClampedArray(w * hh * 4).fill(255), width: w, height: hh }),
    } as never);
    h.ink.mockImplementation(async (c: HTMLCanvasElement) => ({ canvas: c, faint: false, colour: "blue", looksLikePhoto: true }));
    expect(await makeExamSignature(sheet(200, 600), PORTAL_PRESETS.ibps)).toMatchObject({ tall: true, inkColour: "blue", looksLikePhoto: true });
    expect((await makeExamSignature(sheet(600, 200), PORTAL_PRESETS.ibps)).tall).toBe(false);
    // Three signatures one below another are tall by rule.
    expect((await makeExamSignature(sheet(200, 600), PORTAL_PRESETS.upsc)).tall).toBe(false);
  });

  it("can make the ink black, at the signature's own DPI", async () => {
    await makeExamSignature(sheet(600, 250), PORTAL_PRESETS.pan, { dpi: 600, blackInk: true });
    expect(h.ink.mock.calls[0][2]).toEqual({ inkColor: "black" });
    expect(h.compress.mock.calls[0][2].densityDpi).toBe(600);
  });
});
