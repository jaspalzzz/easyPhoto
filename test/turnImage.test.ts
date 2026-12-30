import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { nextTurn, turnImage, type QuarterTurns } from "@/lib/turnImage";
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
