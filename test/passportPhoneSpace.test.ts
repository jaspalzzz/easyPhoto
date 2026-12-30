/**
 * /passport-photo/ on a phone 390 px wide and 844 px high: the ad at the bottom of the screen
 * starts at 784 px, and the upload button ended at 794 px, partly under it (measured
 * 30 Dec 2026). The space between the parts above the button is what can give way.
 */
import fs from "node:fs";
import { expect, it } from "vitest";

const page = fs.readFileSync("components/site/DocPhotoLanding.tsx", "utf8");
const card = fs.readFileSync("components/site/HeroStarter.tsx", "utf8");
// Tailwind: 1 unit = 4 px.
const saved = (source: string, line: RegExp) => {
  const [, normal, phone] = source.match(line) ?? [];
  return phone === undefined ? 0 : (Number(normal) - Number(phone)) * 4;
};

it("saves enough space above the upload button to clear the ad", () => {
  const total =
    2 * saved(card, /border-b border-hairline px-5 py-(\d+) max-sm:py-(\d+)/) +
    saved(card, /mt-(\d+) flex flex-wrap gap-1\.5 max-sm:mt-(\d+)/) +
    saved(card, /"px-5 py-(\d+) max-sm:pt-(\d+)/) +
    saved(card, /"mt-(\d+) focus:outline-none max-sm:mt-(\d+)/) +
    -4 * Number(page.match(/max-sm:(-)mb-(\d+) lg:col-start-1/)?.slice(1).join("") ?? 0);
  // 10 px were covered; Google's own ad can be somewhat taller than the 60 px measured with.
  expect(total).toBeGreaterThanOrEqual(30);
});
