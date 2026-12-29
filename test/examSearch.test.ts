import { expect, it } from "vitest";
import { examMatches } from "@/lib/examSearch";
import { PORTAL_PRESETS } from "@/lib/portalPresets";

const found = (query: string) =>
  Object.values(PORTAL_PRESETS).filter((exam) => examMatches(exam, query)).map((exam) => exam.id);

it.each([
  ["cgl", "ssc"], ["CHSL", "ssc"], ["bank po", "ibps"], ["clerk", "sbi"], ["up police", "up-police"],
  ["railway", "rrb"], ["ibps", "ibps"], ["Driving L", "driving-licence"], ["tet", "ctet"],
])("finds %s", (query, id) => {
  expect(found(query)).toContain(id);
});

it("shows every exam for an empty box, and none for a word nobody uses", () => {
  expect(found("  ")).toHaveLength(Object.keys(PORTAL_PRESETS).length);
  expect(found("zzz")).toEqual([]);
});
