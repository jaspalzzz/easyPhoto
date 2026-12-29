/** Blue ink went to exams that take black only, without a word. */
import { describe, expect, it } from "vitest";
import { allowedInk, inkColour } from "@/lib/inkColour";
import { PORTAL_PRESETS } from "@/lib/portalPresets";

/** Cleaned ink: `n` solid pixels of a colour, their faded rim, and empty paper. */
const ink = (rgb: number[], n = 500) =>
  new Uint8ClampedArray([...Array(n).fill([...rgb, 255]), ...Array(n).fill([200, 200, 230, 120]), ...Array(n * 5).fill([255, 255, 255, 0])].flat());

describe("the colour of a signature's ink", () => {
  it.each([
    ["black", [30, 30, 32]],
    ["black", [14, 12, 12]],
    ["blue", [50, 69, 149]],
    ["blue", [30, 42, 118]],
    ["blue", [70, 120, 240]],
    ["red", [200, 40, 50]],
    ["green", [35, 135, 65]],
    ["purple", [95, 50, 165]],
  ])("reads %s from %j", (name, rgb) => {
    expect(inkColour(ink(rgb))).toBe(name);
  });

  it.each([
    ["pencil", [140, 140, 144]],
    ["blue-black", [36, 40, 72]],
  ])("doesn't guess at %s", (_, rgb) => {
    expect(inkColour(ink(rgb))).toBeNull();
  });

  it("goes by the ink against its paper, so a yellow lamp turns nothing brown", () => {
    const lamp = { r: 240, g: 205, b: 150 };
    const light = 0.299 * lamp.r + 0.587 * lamp.g + 0.114 * lamp.b;
    // As the cleaner leaves it: divided by the paper's brightness alone.
    const under = (rgb: number[]) => rgb.map((v, i) => Math.min(255, (v * [lamp.r, lamp.g, lamp.b][i]) / light));
    expect(inkColour(ink(under([60, 60, 60])), lamp)).toBe("black");
    expect(inkColour(ink(under([40, 60, 150])), lamp)).toBe("blue");
  });

  it("says nothing from a few specks or an empty picture", () => {
    expect(inkColour(ink([40, 60, 160], 20))).toBeNull();
    expect(inkColour(new Uint8ClampedArray(400))).toBeNull();
  });
});

it("knows what each exam allows, from the exam's own words", () => {
  const rules = Object.values(PORTAL_PRESETS).filter((p) => p.signatureInk);
  const by = (want: string) => rules.filter((p) => allowedInk(p.signatureInk)?.join() === want).map((p) => p.id).sort();
  // A new sentence that is read wrongly shows up here.
  expect(by("black")).toEqual([
    "airforce-agniveer", "cds", "driving-licence", "fci", "ibps", "irdai", "lic", "nabard", "nda", "niacl", "rrb", "sbi", "up-police", "upsc",
  ]);
  expect(by("black,blue")).toEqual(["ccc-nielit", "tnpsc"]);
  expect(by("black").length + by("black,blue").length).toBe(rules.length);
  expect(allowedInk(undefined)).toBeNull();
});
