/**
 * How large a photo stays while it is worked on. An iPhone runs out of memory by
 * width × height, so a tall photo isn't cut down for its long side (30 Dec 2026).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { workingScale } from "@/lib/pipeline";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 11; Redmi 9A) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36";
const size = (ua: string, w: number, h: number) => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(ua);
  const s = workingScale(w, h);
  return [Math.round(w * s), Math.round(h * s)];
};
afterEach(() => vi.restoreAllMocks());

describe("workingScale", () => {
  it.each([
    ["a tall photo with few pixels", 1080, 2340, 1080, 2340],
    ["a 12 MP photo, as before", 3024, 4032, 1200, 1600],
    ["the same on its side", 4032, 3024, 1600, 1200],
    ["a square one, as before", 3024, 3024, 1600, 1600],
    ["a 48 MP photo, as before", 6048, 8064, 1200, 1600],
    ["a small one", 900, 1200, 900, 1200],
  ])("iPhone: %s", (_, w, h, dw, dh) => {
    expect(size(IPHONE, w, h)).toEqual([dw, dh]);
  });

  it("an iPhone never holds more than the 1600 × 1600 it always could", () => {
    for (let long = 200; long <= 12000; long += 137)
      for (const ratio of [1, 0.9, 0.75, 0.5625, 0.46, 0.25, 0.1]) {
        const [w, h] = size(IPHONE, Math.round(long * ratio), long);
        expect(w * h).toBeLessThanOrEqual(1600 * 1600 + 2000);
        // Nor is any photo made smaller than it was before.
        expect(Math.max(w, h)).toBeGreaterThanOrEqual(Math.min(long, 1600));
      }
  });

  it("other devices keep their longest side", () => {
    expect(size(ANDROID, 3024, 4032)).toEqual([1875, 2500]);
    expect(size("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130", 6000, 8000)).toEqual([3072, 4096]);
    expect(size(ANDROID, 1080, 2340)).toEqual([1080, 2340]);
  });
});
