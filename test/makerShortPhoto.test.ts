/**
 * Photos that end close below the chin or at a shoulder, such as a studio 35x45 photo.
 * The US maker put the eyes at 22 to 27 mm with a green tick, where the rule is 28 to
 * 35 mm, and called good studio photos "too close to the photo edges" (30 Dec 2026).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("pica", () => ({ default: () => ({ resize: async () => undefined }) }));

import {
  computeCrop,
  needsNewPhoto,
  type CropResult,
  type FaceMeasurements,
  type PersonEdges,
} from "@/lib/headPositioning";
import { frameWarnings, HEAD_CUT_WARNING, PERSON_CUT_WARNING, personEdges } from "@/lib/makerChecks";
import { COUNTRY_SPECS, renderSpec } from "@/lib/countrySpecs";
import { useToolStore } from "@/store/useToolStore";

const us = COUNTRY_SPECS.us!;
const FREE = { left: Infinity, right: Infinity };
/** A 1000 px head, with the eyes in its middle, in the centre of the photo. */
const face = (width: number): FaceMeasurements => ({ crownY: 100, chinY: 1100, eyeCenterY: 600, faceCenterX: width / 2 });
/** The maker's automatic crop on a plain background, with all that is said about it. */
const auto = (f: FaceMeasurements, photo: { width: number; height: number }, edges: PersonEdges = FREE): CropResult => {
  const result = computeCrop(f, us, { source: photo, plainBackground: true, personEdges: edges });
  return { ...result, warnings: [...result.warnings, ...frameWarnings(result.crop, f, us, photo, edges, false)] };
};
const mm = ({ crop }: CropResult, f: FaceMeasurements, height: number) => ({
  head: ((f.chinY - f.crownY) / crop.sh) * height,
  eyes: ((crop.sy + crop.sh - f.eyeCenterY!) / crop.sh) * height,
});

describe("a US photo that ends close below the chin", () => {
  it("gets a larger head, inside the rule, that lifts the eyes into the rule", () => {
    const photo = { width: 2400, height: 600 + 880 };
    const result = auto(face(photo.width), photo);
    const got = mm(result, face(photo.width), 51);
    expect(got.eyes).toBeGreaterThanOrEqual(28.5);
    expect(got.head).toBeLessThanOrEqual(34);
    expect(result.warnings).toEqual([]);
    expect(result.achieved.headPercentOfFrame).toBeCloseTo((got.head / 51) * 100, 0);
  });

  it("is told so when no allowed head size can do that", () => {
    const photo = { width: 2400, height: 600 + 720 };
    const result = auto(face(photo.width), photo);
    expect(mm(result, face(photo.width), 51).head).toBeLessThanOrEqual(34);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatch(/^The eyes are too low: 2\d mm from the bottom, and the rule is 28 to 35 mm\./);
    expect(needsNewPhoto(result.warnings[0])).toBe(true);
  });

  it("leaves a photo with room as it was: the middle of both rules", () => {
    const photo = { width: 2400, height: 3000 };
    const f = { ...face(photo.width), crownY: 600, chinY: 1600, eyeCenterY: 1100 };
    const got = mm(auto(f, photo), f, 51);
    expect(got.head).toBeCloseTo(30, 0);
    expect(got.eyes).toBeCloseTo(31.5, 0);
  });
});

describe("a frame wider than the photo", () => {
  const photo = { width: 1500, height: 3000 };

  it("is fine where only plain background is added", () => {
    const { crop, warnings } = auto(face(photo.width), photo);
    expect(crop.sx).toBeLessThan(0);
    expect(warnings).toEqual([]);
  });

  it("says so where the shoulders end in a straight cut", () => {
    const narrow = { width: 1300, height: 3000 };
    const { warnings } = auto(face(narrow.width), narrow, { left: 1200, right: 1200 });
    expect(warnings).toEqual([PERSON_CUT_WARNING]);
  });

  it("lets a narrow strip pass, as beside a good studio photo", () => {
    // UK maker, 30 Dec 2026: 2% on each side, called for a new photo.
    const uk = COUNTRY_SPECS.uk!;
    const beside = (strip: number) =>
      frameWarnings({ sx: -strip * 1000, sy: 0, sw: 1000, sh: 1286 }, face(1000), uk, { width: 1000, height: 1286 }, { left: 1150, right: Infinity }, false);
    expect(beside(0.02)).toEqual([]);
    expect(beside(0.05)).toEqual([PERSON_CUT_WARNING]);
  });

  it("closes a small gap beside the shoulders with a larger head", () => {
    const narrow = { width: 1600, height: 3000 };
    const { crop, warnings } = auto(face(narrow.width), narrow, { left: 1200, right: 1200 });
    expect(crop.sx).toBeGreaterThanOrEqual(-1);
    expect(crop.sx + crop.sw).toBeLessThanOrEqual(narrow.width + 1);
    expect(warnings).toEqual([]);
  });

  it("says that hair was cut off at the top", () => {
    const { warnings } = auto({ ...face(3000), crownY: 0 }, { width: 3000, height: 3000 });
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

it("a frame set by hand is told which way to move it", () => {
  const photo = { width: 2400, height: 3000 };
  const said = (sy: number, edges: PersonEdges | null = FREE) => frameWarnings({ sx: 350, sy, sw: 1700, sh: 1700 }, face(2400), us, photo, edges, true);
  expect(said(-50)).toEqual([]);
  expect(said(-400)).toEqual(["Your crop puts the eyes 21 mm from the bottom, and the rule is 28 to 35 mm. Move the box down."]);
  expect(said(1500).join(" ")).toMatch(/Move the box up.*past the bottom of the photo.*Move the box up/);
  for (const line of [...said(-400), ...said(1500)]) expect(needsNewPhoto(line)).toBe(false);
});

it("a frame set by hand is not sent down where the photo ends", () => {
  // "Move the box down" and, once moved, "past the bottom of the photo, move the box up".
  const photo = { width: 2400, height: 1400 };
  const lines = frameWarnings({ sx: 350, sy: -250, sw: 1700, sh: 1700 }, face(2400), us, photo, FREE, true);
  expect(lines.join(" ")).toMatch(/^The eyes are too low: 26 mm.*Use a photo that shows more of the shoulders and chest\..*Move the box up\.$/);
  expect(lines.join(" ")).not.toContain("Move the box down");
});

it("a frame set by hand that cuts the head or puts it aside is no good framing", () => {
  // India has no eye rule: with the right head size, the check stayed green (30 Dec 2026).
  const india = COUNTRY_SPECS.india!;
  const photo = { width: 2400, height: 3000 };
  const f = face(2400);
  const { crop } = computeCrop(f, india, { source: photo, plainBackground: true, personEdges: FREE });
  const said = (dx: number, dy: number, edges: PersonEdges | null = FREE) =>
    frameWarnings({ ...crop, sx: crop.sx + dx * crop.sw, sy: crop.sy + dy * crop.sh }, f, india, photo, edges, true);
  expect(said(0, 0)).toEqual([]);
  expect(said(0.03, 0.03)).toEqual([]);
  const cut = "Your crop cuts off part of the head. The whole head should be inside the box.";
  expect(said(0, 0.15)).toEqual([cut]);
  expect(said(0, -0.15, null)).toEqual([cut]);
  expect(said(0.1, 0)).toEqual(["Your crop has the face too far to the left. Move the box to the left."]);
  expect(said(-0.1, 0)).toEqual(["Your crop has the face too far to the right. Move the box to the right."]);
  for (const line of [...said(0, 0.15), ...said(0.1, 0)]) expect(needsNewPhoto(line)).toBe(false);
});

it("both downloads of the maker carry what is said about the frame", async () => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage() {}, fillRect() {}, save() {}, restore() {} } as never);
  HTMLCanvasElement.prototype.toBlob = function (done) { done(new Blob(["x"])); };
  URL.createObjectURL = vi.fn(() => "blob:x");
  const photo = { width: 1300, height: 3000 };
  useToolStore.setState({ spec: us, sourceImage: {} as HTMLImageElement, sourceSize: photo, measurements: face(photo.width), cutout: document.createElement("canvas"), personEdges: { left: 1200, right: 1200 } } as never);
  await useToolStore.getState().recomputeAuto();
  const { print, digital } = useToolStore.getState();
  for (const made of [print, digital]) expect(made!.result.warnings).toEqual([PERSON_CUT_WARNING]);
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
