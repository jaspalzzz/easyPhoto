/** A file changed after the exam was chosen kept the exam's mark: 40 KB still said "SSC 10–20 KB". */
import { expect, it } from "vitest";
import { outsideExam } from "@/lib/signatureExam";
import { PORTAL_PRESETS } from "@/lib/portalPresets";

const { ssc, rrb, upsc, tgpsc, gpsc } = PORTAL_PRESETS;
const file = { bytes: 19_500, w: 900, h: 300, format: "jpeg" as const };

it("says nothing about a file the exam takes", () => {
  expect(outsideExam(file, ssc)).toBeNull();
  expect(outsideExam({ bytes: 40_000, w: 140, h: 60, format: "jpeg" }, rrb)).toBeNull();
  expect(outsideExam({ bytes: 60_000, w: 400, h: 500, format: "jpeg" }, upsc)).toBeNull();
  expect(outsideExam({ ...file, format: "png" }, tgpsc)).toBeNull();
});

it("names what the exam asks for and the file isn't", () => {
  expect(outsideExam({ ...file, bytes: 39_988 }, ssc)).toBe("10 to 20 KB");
  expect(outsideExam({ ...file, bytes: 9_900 }, ssc)).toBe("10 to 20 KB");
  expect(outsideExam({ ...file, bytes: 15_100 }, gpsc)).toBe("15 KB or less");
  expect(outsideExam({ ...file, format: "png" }, ssc)).toBe("JPG");
  expect(outsideExam({ bytes: 20_000, w: 200, h: 86, format: "png" }, rrb)).toBe("140 × 60 px, 30 to 49 KB, JPG");
  expect(outsideExam({ bytes: 60_000, w: 300, h: 500, format: "jpeg" }, upsc)).toBe("350 to 500 px on each side");
});
