import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { nextTurn, turnImage, turnsToUpright, type QuarterTurns } from "@/lib/turnImage";
import { picture, usePixelCanvas } from "./helpers/pixelCanvas";

beforeEach(usePixelCanvas);
afterEach(() => vi.restoreAllMocks());

// 3 wide, 2 high; the red value names the pixel:  1 2 3 / 4 5 6
const rows = (c: HTMLCanvasElement) => {
  const { data, width, height } = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
  return Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => data[(y * width + x) * 4]));
};

it.each<[QuarterTurns, number[][]]>([
  [0, [[1, 2, 3], [4, 5, 6]]],
  [1, [[4, 1], [5, 2], [6, 3]]],
  [2, [[6, 5, 4], [3, 2, 1]]],
  [3, [[3, 6], [2, 5], [1, 4]]],
])("turns %i quarters to the right without losing a pixel", (turns, want) => {
  const source = picture(3, 2, (x, y) => [y * 3 + x + 1, 0, 0]);
  expect(rows(turnImage(source, { width: 3, height: 2 }, turns))).toEqual(want);
});

it("is back where it started after four turns", () => {
  expect([0, 1, 2, 3].map((t) => nextTurn(t as QuarterTurns))).toEqual([1, 2, 3, 0]);
});

/** A face lying on its side: the eyes are nearer the hair than the chin. */
const lying = (eyesX: number, rollDeg: number) => ({ rollDeg, leftEyeCenter: { x: eyesX }, rightEyeCenter: { x: eyesX }, faceXSpan: { min: 100, max: 500 } });

it("knows which way to turn a head that lies on its side, and leaves a tilted one", () => {
  // Hair at the left: one turn to the right brings it up. At the right: three.
  expect(turnsToUpright(lying(240, 89))).toBe(1);
  expect(turnsToUpright(lying(240, -88))).toBe(1);
  expect(turnsToUpright(lying(360, 89))).toBe(3);
  expect(turnsToUpright(lying(240, 20))).toBe(0);
});
