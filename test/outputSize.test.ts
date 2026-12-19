import { describe, expect, it } from "vitest";
import { EMPTY_OUTPUT_SIZE, changesShape, parseOutputSize } from "@/lib/outputSize";

const photo = { width: 3000, height: 4000 };
const parse = (patch: object) => parseOutputSize({ ...EMPTY_OUTPUT_SIZE, ...patch }, photo);

describe("parseOutputSize", () => {
  it("keeps the photo's own size when nothing is typed", () => {
    expect(parse({})).toEqual({ px: null, dpi: undefined, error: null });
  });
  it("takes pixels as typed", () => {
    expect(parse({ width: "350", height: " 450 " }).px).toEqual({ width: 350, height: 450 });
  });
  it.each([
    ["cm", "3.5", "4.5", "200", 276, 354],
    ["cm", "3.5", "4.5", "", 276, 354],
    ["mm", "35", "45", "300", 413, 531],
    ["in", "2", "2", "300", 600, 600],
  ])("turns %s into pixels (%s × %s at %s DPI)", (unit, width, height, dpi, w, h) => {
    const out = parse({ unit, width, height, dpi });
    expect(out.px).toEqual({ width: w, height: h });
    expect(out.dpi).toBe(Number(dpi) || 200);
  });
  it("works out a missing side from the photo's shape", () => {
    expect(parse({ width: "600" }).px).toEqual({ width: 600, height: 800 });
    expect(parse({ height: "800" }).px).toEqual({ width: 600, height: 800 });
  });
  it("sets the DPI alone", () => {
    expect(parse({ dpi: "300" })).toEqual({ px: null, dpi: 300, error: null });
  });
  it("reads a decimal comma", () => {
    expect(parse({ unit: "cm", width: "3,5", height: "4,5" }).px).toEqual({ width: 276, height: 354 });
  });
  it("puts what was typed into words, with the DPI used and whether we chose it", () => {
    expect(parse({ unit: "cm", width: "3.5", height: "4.5" })).toMatchObject({ asked: "3.5 × 4.5 cm at 200 DPI", dpiAssumed: true });
    expect(parse({ unit: "cm", width: "3.5", height: "4.5", dpi: "300" })).toMatchObject({ asked: "3.5 × 4.5 cm at 300 DPI", dpiAssumed: false });
    expect(parse({ width: "350" })).toMatchObject({ asked: "350 px wide", dpiAssumed: false, bothSides: false });
  });
  it("does not call rounding a change of shape", () => {
    const phone = { width: 3024, height: 4032 };
    expect(changesShape(phone, { width: 350, height: 467 })).toBe(false);
    expect(changesShape(phone, { width: 350, height: 350 })).toBe(true);
    expect(changesShape(phone, { width: 350, height: 450 })).toBe(true);
  });
  it.each([{ width: "abc" }, { width: "0" }, { width: "-5" }, { height: "1e9" }, { width: "10", height: "10" }, { width: "9000" }, { dpi: "20" }, { dpi: "72.5" }])(
    "refuses %j", (patch) => {
      const out = parse(patch);
      expect(out.error).toBeTruthy();
      expect(out.px).toBeNull();
    });
});
