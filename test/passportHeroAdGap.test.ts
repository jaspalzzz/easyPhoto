/**
 * /passport-photo/ on phones and tablets (below lg, 1024 px): the
 * passport-hero ad is followed by the before/after slider, which is a drag
 * control. House rule: at least 48 px of clear space between any ad and a
 * control. Measured 17 Dec 2026 at 390 px: the grid gap alone left 32 px.
 * The space is the grid's row gap plus the ad's own bottom margin below lg.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = fs.readFileSync(path.join("components", "site", "DocPhotoLanding.tsx"), "utf8");

// Tailwind spacing scale: 1 unit = 4 px.
const px = (units: string) => Number(units) * 4;

describe("passport hero ad keeps 48 px from the before/after slider on phones", () => {
  it("adds the grid's row gap and the ad's bottom margin below lg", () => {
    const grid = source.match(/className=\{`grid grid-cols-1 gap-(\d+)\b/);
    expect(grid, "hero grid gap class").not.toBeNull();

    const ad = source.match(/<AdSlot placement="passport-hero" className="([^"]*)"/);
    expect(ad, "passport-hero AdSlot").not.toBeNull();
    const margin = ad![1].match(/max-lg:!mb-(\d+)\b/);

    const clear = px(grid![1]) + (margin ? px(margin[1]) : 0);
    expect(clear).toBeGreaterThanOrEqual(48);
  });

  it("leaves laptops unchanged: no extra margin from lg up", () => {
    const ad = source.match(/<AdSlot placement="passport-hero" className="([^"]*)"/)!;
    expect(ad[1]).toContain("!my-0");
    expect(ad[1]).not.toMatch(/(^|\s)lg:!?m[by]-/);
  });
});
