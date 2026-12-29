/**
 * The small cut-out model (phones without a newer graphics chip) leaves specks
 * of a plain wall around the person and pinholes in dark hair.
 */
import { describe, expect, it } from "vitest";
import { removeMatteSpecks } from "@/lib/matteSpecks";

const SIZE = 200;
const box = (mask: Uint8Array, x: number, y: number, w: number, h: number, value: number) => {
  for (let j = y; j < y + h; j += 1) mask.fill(value, j * SIZE + x, j * SIZE + x + w);
};
const at = (mask: Uint8Array, x: number, y: number) => mask[y * SIZE + x];
/** A person: a 100 × 120 block at (50, 80), down to the lower edge. */
const person = () => {
  const mask = new Uint8Array(SIZE * SIZE);
  box(mask, 50, 80, 100, 120, 255);
  return mask;
};

describe("removeMatteSpecks", () => {
  it("removes specks of wall, solid or faint", () => {
    const mask = person();
    box(mask, 10, 10, 4, 4, 255);
    box(mask, 180, 30, 6, 3, 90);
    box(mask, 20, 100, 5, 5, 12);
    removeMatteSpecks(mask, SIZE, SIZE);
    expect([...mask]).toEqual([...person()]);
  });

  it("closes pinholes, not the gap between an arm and the body", () => {
    const mask = person();
    box(mask, 80, 100, 1, 2, 0);
    box(mask, 110, 150, 12, 20, 0);
    removeMatteSpecks(mask, SIZE, SIZE);
    expect(at(mask, 80, 100)).toBe(255);
    expect(at(mask, 115, 160)).toBe(0);
  });

  it("keeps soft hair, a second person, and a notch at the picture's edge", () => {
    const mask = person();
    box(mask, 90, 70, 1, 10, 120);
    box(mask, 5, 150, 30, 50, 255);
    box(mask, 100, 199, 1, 1, 0);
    const before = [...mask];
    removeMatteSpecks(mask, SIZE, SIZE);
    expect([...mask]).toEqual(before);
  });

  it("leaves an empty mask empty", () => {
    const mask = new Uint8Array(SIZE * SIZE);
    removeMatteSpecks(mask, SIZE, SIZE);
    expect(mask.some(Boolean)).toBe(false);
  });
});
