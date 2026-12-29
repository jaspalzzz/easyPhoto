import { describe, expect, it } from "vitest";
import {
  BULK_PROBLEMS,
  DEFAULT_BULK_SETTINGS,
  effectiveDpi,
  framePixels,
  outputNames,
  pdfPageBudgetKb,
  prescaleForCap,
  physicalToPixels,
  sanitizeBaseName,
  stemOf,
  summarize,
  validateBulkSettings,
  type BulkItemResult,
  type BulkSettings,
} from "@/lib/bulk";

const settings = (patch: Partial<BulkSettings>): BulkSettings => ({ ...DEFAULT_BULK_SETTINGS, ...patch });

describe("physicalToPixels", () => {
  it("converts a printed size at a DPI to whole pixels", () => {
    // 3.5 × 4.5 cm at 200 DPI: the common Indian form photo.
    expect(physicalToPixels(3.5, "cm", 200)).toBe(276);
    expect(physicalToPixels(4.5, "cm", 200)).toBe(354);
    expect(physicalToPixels(35, "mm", 300)).toBe(413);
    expect(physicalToPixels(0.001, "cm", 72)).toBe(1);
  });

  it("frames a physical size and reports its DPI to write", () => {
    const s = settings({ frame: { kind: "physical", width: 3.5, height: 4.5, unit: "cm", dpi: 200, fit: "crop" } });
    expect(framePixels(s.frame)).toEqual({ width: 276, height: 354 });
    expect(effectiveDpi(s)).toBe(200);
    expect(effectiveDpi({ ...s, dpi: 300 })).toBe(300);
    expect(framePixels({ kind: "original" })).toBeNull();
    expect(effectiveDpi(DEFAULT_BULK_SETTINGS)).toBeNull();
  });
});

describe("validateBulkSettings", () => {
  it("accepts the defaults and a typical exam band", () => {
    expect(validateBulkSettings(DEFAULT_BULK_SETTINGS)).toEqual([]);
    expect(
      validateBulkSettings(
        settings({ frame: { kind: "pixels", width: 140, height: 60, fit: "pad" }, maxKb: 20, minKb: 10, dpi: 200 }),
      ),
    ).toEqual([]);
  });

  it("rejects impossible sizes, bands and options the format can't carry", () => {
    expect(validateBulkSettings(settings({ frame: { kind: "pixels", width: 0, height: 60, fit: "crop" } }))).toHaveLength(1);
    expect(validateBulkSettings(settings({ frame: { kind: "pixels", width: 20_000, height: 60, fit: "crop" } }))).toHaveLength(1);
    expect(
      validateBulkSettings(settings({ frame: { kind: "physical", width: 90, height: 90, unit: "cm", dpi: 1200, fit: "crop" } })),
    ).toEqual(["That size at that DPI is too large to make. Lower the DPI or the size."]);
    expect(validateBulkSettings(settings({ maxKb: 20, minKb: 20 }))).toEqual(["The minimum must be smaller than the maximum."]);
    expect(validateBulkSettings(settings({ maxKb: 2.5 }))).toHaveLength(1);
    expect(validateBulkSettings(settings({ format: "png", minKb: 10 }))).toEqual(["A minimum size works for JPG files only."]);
    expect(validateBulkSettings(settings({ format: "webp", dpi: 200 }))).toEqual(["DPI can be written into JPG files only."]);
    expect(validateBulkSettings(settings({ output: "pdf", minKb: 10 }))).toHaveLength(1);
    expect(validateBulkSettings(settings({ naming: { kind: "numbered", base: "///" } }))).toHaveLength(1);
  });
});

describe("file names", () => {
  it("strips path parts and unsafe characters but keeps any script", () => {
    expect(sanitizeBaseName("../../etc/passwd")).toBe("etc-passwd");
    expect(sanitizeBaseName('a<b>c:"d|e?*')).toBe("a-b-c-d-e");
    expect(sanitizeBaseName("फोटो राम")).toBe("फोटो राम");
    expect(sanitizeBaseName("x".repeat(80))).toHaveLength(60);
    expect(stemOf("IMG_2041.HEIC")).toBe("IMG_2041");
    expect(stemOf(".jpg")).toBe("image");
  });

  it("keeps original names, changes the extension and never repeats a name", () => {
    expect(outputNames(["a.png", "b.jpeg", "A.jpg", "a.webp"], { kind: "original" }, "jpg")).toEqual([
      "a.jpg",
      "b.jpg",
      "A (2).jpg",
      "a (3).jpg",
    ]);
  });

  it("numbers files with at least two digits, padded to the count", () => {
    const three = outputNames(["x.jpg", "y.jpg", "z.jpg"], { kind: "numbered", base: "photo" }, "png");
    expect(three).toEqual(["photo-01.png", "photo-02.png", "photo-03.png"]);
    const many = outputNames(Array.from({ length: 120 }, () => "x.jpg"), { kind: "numbered", base: "photo" }, "jpg");
    expect(many[0]).toBe("photo-001.jpg");
    expect(many[119]).toBe("photo-120.jpg");
    expect(new Set(many).size).toBe(120);
  });
});

describe("pdfPageBudgetKb", () => {
  it("shares the limit between pages after the PDF's own overhead", () => {
    expect(pdfPageBudgetKb(200, 4)).toBe(49);
    expect(pdfPageBudgetKb(200, 4, 0.85)).toBe(41);
    expect(pdfPageBudgetKb(200, 4) * 4 + 1 + 4 * 0.4).toBeLessThanOrEqual(200);
    expect(pdfPageBudgetKb(5, 100)).toBe(1);
  });
});

describe("prescaleForCap", () => {
  it("never shrinks an image that could fit, and shrinks a 12 MP photo for a 50 KB cap", () => {
    expect(prescaleForCap(800, 1000, 50)).toBe(1);
    const s = prescaleForCap(3000, 4000, 50);
    expect(s).toBeLessThan(1);
    // The start size holds exactly the most pixels a 50 KB file could have at 0.25 bpp.
    expect(Math.round(3000 * s * 4000 * s)).toBe(1_600_000);
  });
});

describe("summarize", () => {
  it("counts passes and fails and adds up the ready files (what the ZIP holds)", () => {
    const row = (ok: boolean, bytes: number, made = true): BulkItemResult => ({
      index: 0,
      sourceName: "a.jpg",
      outputName: "a.jpg",
      blob: made ? new Blob([new Uint8Array(bytes)]) : null,
      bytes,
      width: 1,
      height: 1,
      ok,
      problem: ok ? null : "x",
      qualityReduced: false,
      shrunkFrom: null, cropped: false,
      thumbUrl: null,
    });
    expect(summarize([row(true, 100), row(false, 50), row(false, 999, false)])).toEqual({
      total: 3,
      passed: 1,
      failed: 2,
      bytes: 100,
    });
  });
});

describe("shrunk note", () => {
  const from = { width: 6000, height: 4000 };
  it("tells only a phone to use a computer", () => {
    expect(BULK_PROBLEMS.shrunk(from, true)).toMatch(/use a computer/);
    expect(BULK_PROBLEMS.shrunk(from, false)).not.toMatch(/computer/);
  });
  it("names the original size", () => {
    expect(BULK_PROBLEMS.shrunk(from, false)).toContain("6000×4000px");
    expect(BULK_PROBLEMS.shrunkForCutout(from, 2000)).toBe(
      "Made smaller from 6000×4000px to 2000px on the long side before removing the background.",
    );
  });
});

describe("a minimum right under the maximum", () => {
  // No file is at least 49 KB counted in 1024s and at most 50 counted in 1000s: it used to
  // run, and call every photo too blurry to fit.
  it("is refused with the maximum that works", () => {
    expect(validateBulkSettings(settings({ minKb: 49, maxKb: 50 }))).toEqual(["For a 49 KB minimum, set the maximum to 51 KB or more."]);
    expect(validateBulkSettings(settings({ minKb: 49, maxKb: 51 }))).toEqual([]);
  });
});
