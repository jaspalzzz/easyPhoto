/**
 * A photo already on a plain white background came back with torn hair and
 * white dots on the face: it was cut out again for nothing (29 Dec 2026).
 */
import { describe, expect, it } from "vitest";
import { plainBackgroundMask } from "@/lib/plainBackground";

const W = 60;
const H = 80;
type Paint = (x: number, y: number) => number;
/** A grey-scale picture: `paint` gives the brightness of each pixel. */
const picture = (paint: Paint) => {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i += 1) data.set([...Array(3).fill(paint(i % W, Math.floor(i / W))), 255], i * 4);
  return data;
};
const look = (paint: Paint) => plainBackgroundMask(picture(paint), W, H, [255, 255, 255]);
/** Head and shoulders with bright teeth, standing on the bottom edge. */
const person: Paint = (x, y) => {
  if (y > 40 && y < 44 && x > 27 && x < 33) return 255;
  if (y >= 60 || (y > 20 && x > 18 && x < 42)) return 60;
  return 253;
};

describe("plainBackgroundMask", () => {
  it("finds the white around a person and leaves white teeth alone", () => {
    const mask = look(person)!;
    expect(mask[5 * W + 5]).toBe(1);
    expect(mask[42 * W + 30]).toBe(0);
    expect(mask[30 * W + 30]).toBe(0);
  });

  it("wants the cut-out for anything else on the wall, a shaded wall, or another colour", () => {
    expect(look((x, y) => (x > 3 && x < 9 && y > 25 && y < 32 ? 90 : person(x, y)))).toBeNull();
    expect(look((x, y) => (person(x, y) === 253 && x > 45 ? 225 : person(x, y)))).toBeNull();
    expect(plainBackgroundMask(picture(person), W, H, [220, 220, 220])).toBeNull();
    expect(look(() => 255)).toBeNull();
    // A real wall that is only nearly white.
    expect(look((x, y) => (person(x, y) === 253 ? 246 : person(x, y)))).toBeNull();
  });

  it("wants the cut-out for a shadow beside the head, or a grey wall behind the shoulders", () => {
    const shadow: Paint = (x, y) => (person(x, y) === 253 && x >= 42 && x < 48 && y > 24 ? 200 : person(x, y));
    const above: Paint = (x, y) => (person(x, y) === 253 && x > 18 && x < 42 && y > 10 ? 215 : person(x, y));
    const lowerWall: Paint = (x, y) => (person(x, y) === 253 && y > 32 ? 215 : person(x, y));
    for (const paint of [shadow, above, lowerWall]) expect(look(paint)).toBeNull();
  });

  it("does not take the soft edge of the hair for a shadow", () => {
    const soft: Paint = (x, y) => {
      const near = person(x - 1, y) !== 253 || person(x + 1, y) !== 253 || person(x, y + 1) !== 253;
      return person(x, y) === 253 && near ? 170 : person(x, y);
    };
    expect(look(soft)).not.toBeNull();
  });
});
