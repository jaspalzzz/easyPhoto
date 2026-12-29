/**
 * Photos that end close below the chin or at a shoulder, such as a studio 35x45 photo.
 * The US maker put the eyes at 22 to 27 mm with a green tick, where the rule is 28 to
 * 35 mm, and called good studio photos "too close to the photo edges" (30 Dec 2026).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("pica", () => ({ default: () => ({ resize: async () => undefined }) }));

import {
  computeCrop,
  HEAD_CUT_WARNING,
  needsNewPhoto,
  PERSON_CUT_WARNING,
  type CropResult,
  type FaceMeasurements,
} from "@/lib/headPositioning";
import { buildPresetFromCrop } from "@/lib/pipeline";
import { personEdges } from "@/lib/makerChecks";
import { COUNTRY_SPECS, renderSpec } from "@/lib/countrySpecs";

const us = COUNTRY_SPECS.us!;
const FREE = { left: Infinity, right: Infinity };
/** A 1000 px head, with the eyes in its middle, in the centre of the photo. */
const face = (width: number): FaceMeasurements => ({ crownY: 100, chinY: 1100, eyeCenterY: 600, faceCenterX: width / 2 });
const mm = ({ crop }: CropResult, f: FaceMeasurements, height: number) => ({
  head: ((f.chinY - f.crownY) / crop.sh) * height,
  eyes: ((crop.sy + crop.sh - f.eyeCenterY!) / crop.sh) * height,
});

describe("a US photo that ends close below the chin", () => {
  it("gets a larger head, inside the rule, that lifts the eyes into the rule", () => {
    const photo = { width: 2400, height: 600 + 880 };
    const result = computeCrop(face(photo.width), us, { source: photo, plainBackground: true, personEdges: FREE });
    const got = mm(result, face(photo.width), 51);
    expect(got.eyes).toBeGreaterThanOrEqual(28.5);
    expect(got.head).toBeLessThanOrEqual(34);
    expect(result.warnings).toEqual([]);
    expect(result.achieved.headPercentOfFrame).toBeCloseTo((got.head / 51) * 100, 0);
  });

  it("is told so when no allowed head size can do that", () => {
    const photo = { width: 2400, height: 600 + 720 };
    const result = computeCrop(face(photo.width), us, { source: photo, plainBackground: true, personEdges: FREE });
    expect(mm(result, face(photo.width), 51).head).toBeLessThanOrEqual(34);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatch(/^The eyes are too low: 2\d mm from the bottom, and the rule is 28 to 35 mm\./);
    expect(needsNewPhoto(result.warnings[0])).toBe(true);
  });

  it("leaves a photo with room as it was: the middle of both rules", () => {
    const photo = { width: 2400, height: 3000 };
    const f = { ...face(photo.width), crownY: 600, chinY: 1600, eyeCenterY: 1100 };
    const got = mm(computeCrop(f, us, { source: photo, plainBackground: true, personEdges: FREE }), f, 51);
    expect(got.head).toBeCloseTo(30, 0);
    expect(got.eyes).toBeCloseTo(31.5, 0);
  });
});

describe("a frame wider than the photo", () => {
  const photo = { width: 1500, height: 3000 };

  it("is fine where only plain background is added", () => {
    const { crop, warnings } = computeCrop(face(photo.width), us, { source: photo, plainBackground: true, personEdges: FREE });
    expect(crop.sx).toBeLessThan(0);
    expect(warnings).toEqual([]);
  });

  it("says so where the shoulders end in a straight cut", () => {
    const narrow = { width: 1300, height: 3000 };
    const { warnings } = computeCrop(face(narrow.width), us, { source: narrow, plainBackground: true, personEdges: { left: 1200, right: 1200 } });
    expect(warnings).toEqual([PERSON_CUT_WARNING]);
  });

  it("closes a small gap beside the shoulders with a larger head", () => {
    const narrow = { width: 1600, height: 3000 };
    const { crop, warnings } = computeCrop(face(narrow.width), us, { source: narrow, plainBackground: true, personEdges: { left: 1200, right: 1200 } });
    expect(crop.sx).toBeGreaterThanOrEqual(-1);
    expect(crop.sx + crop.sw).toBeLessThanOrEqual(narrow.width + 1);
    expect(warnings).toEqual([]);
  });

  it("says that hair was cut off at the top", () => {
    const { warnings } = computeCrop({ ...face(3000), crownY: 0 }, us, { source: { width: 3000, height: 3000 }, plainBackground: true, personEdges: FREE });
    expect(warnings).toEqual([HEAD_CUT_WARNING]);
  });
});

it("keeps the head inside every country's own range, however short or narrow the photo", () => {
  for (const [id, country] of Object.entries(COUNTRY_SPECS)) {
    const spec = renderSpec(country);
    for (const below of [150, 400, 900]) for (const width of [900, 1300, 2400]) {
      const f = face(width);
      const result = computeCrop(f, spec, { source: { width, height: f.chinY + below }, plainBackground: true, personEdges: { left: 1150, right: 1150 } });
      const { head } = mm(result, f, spec.printMm.height);
      expect(head, id).toBeGreaterThanOrEqual(spec.headHeightMm.min - 0.05);
      expect(head, id).toBeLessThanOrEqual(spec.headHeightMm.max + 0.05);
      if (spec.headPercentOfFrame) expect(result.achieved.headPercentOfFrame, id).toBeLessThanOrEqual(spec.headPercentOfFrame.max + 0.5);
    }
  }
});

it("a frame set by hand is told which way to move it", async () => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage() {}, fillRect() {}, save() {}, restore() {} } as never);
  const f = face(2400);
  const build = async (sy: number) =>
    (await buildPresetFromCrop(document.createElement("canvas"), { width: 2400, height: 3000 }, { sx: 350, sy, sw: 1700, sh: 1700 }, f, us, 300)).result.warnings;
  expect(await build(-50)).toEqual([]);
  const low = await build(-400);
  expect(low).toEqual(["Your crop puts the eyes 21 mm from the bottom, and the rule is 28 to 35 mm. Move the box down."]);
  expect(needsNewPhoto(low[0])).toBe(false);
});

it("finds the row from which the person reaches each side, and passes over stray pixels", () => {
  const cutout = Object.assign(document.createElement("canvas"), { width: 500, height: 400 });
  // Left: a speck at row 40, the shoulder from row 300. Right: nothing.
  cutout.getContext = (() => ({
    getImageData: (x: number, _y: number, w: number, h: number) => ({
      data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => (i % 4 === 3 && x < 250 && (i >> 2 === 40 || i >> 2 >= 300) ? 255 : 0)),
    }),
  })) as never;
  expect(personEdges(cutout)).toEqual({ left: 300, right: Infinity });
});
