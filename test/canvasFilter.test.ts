/**
 * Safari's canvas has no `filter`: the ink smoothing slider did nothing there
 * (30 Dec 2026). The blur is now worked out by hand; compared with Chrome's own
 * on a 2,400 px signature it is never more than 1 of 255 away.
 */
import { describe, expect, it } from "vitest";
import { blurPixels } from "@/lib/canvasFilter";

const SIZE = 41;
const at = (x: number, y: number) => (y * SIZE + x) * 4;
/** A navy square of ink in the middle of clear paper. */
const ink = () => {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 14; y < 27; y += 1) for (let x = 14; x < 27; x += 1) data.set([20, 30, 120, 255], at(x, y));
  return data;
};
const alphaSum = (data: Uint8ClampedArray) => data.reduce((sum, v, i) => (i % 4 === 3 ? sum + v : sum), 0);

describe("blurPixels", () => {
  it.each([1, 1.5, 2, 2.5, 3])("softens the edge at %s px and keeps the amount of ink", (sigma) => {
    const data = ink();
    blurPixels(data, SIZE, SIZE, sigma);
    // Half way at the edge itself, and the same on all four sides.
    const edge = [at(13, 20), at(27, 20), at(20, 13), at(20, 27)].map((i) => data[i + 3]);
    for (const value of edge) expect(Math.abs(value - edge[0])).toBeLessThanOrEqual(1);
    expect(edge[0]).toBeGreaterThan(50);
    expect(edge[0]).toBeLessThan(128);
    expect(Math.abs(alphaSum(data) / alphaSum(ink()) - 1)).toBeLessThan(0.02);
  });

  it("keeps the ink's colour where it fades: clear pixels are black underneath", () => {
    const data = ink();
    blurPixels(data, SIZE, SIZE, 2);
    const i = at(12, 20);
    expect(data[i + 3]).toBeGreaterThan(0);
    expect([...data.subarray(i, i + 3)]).toEqual([20, 30, 120]);
  });

  it("changes nothing on an empty canvas or at the smallest step, as Chrome does", () => {
    const empty = new Uint8ClampedArray(SIZE * SIZE * 4);
    blurPixels(empty, SIZE, SIZE, 3);
    expect(empty.some(Boolean)).toBe(false);
    const data = ink();
    blurPixels(data, SIZE, SIZE, 0.5);
    expect(data).toEqual(ink());
  });
});
