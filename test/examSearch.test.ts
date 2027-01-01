import { expect, it } from "vitest";
import { findExams } from "@/lib/examSearch";
import { PORTAL_PRESETS } from "@/lib/portalPresets";
import { readFileSync } from "node:fs";
import { portalCategory } from "@/lib/specRegistry";

const found = (query: string) =>
  findExams(Object.values(PORTAL_PRESETS), query).exams.map((exam) => exam.id);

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

it.each([
  ["neet ug", ["nta"]], ["NEET UG 2027", ["nta"]], ["jee mains", ["nta"]], ["cuet ug", ["cuet"]],
  ["ssc cgl 2026", ["ssc"]], ["voter card", ["voter-id"]], ["learning licence", ["driving-licence"]],
  ["up police constable", ["up-police"]], ["ibps po photo", ["ibps"]], ["ssc gd constable", ["ssc"]],
  ["delhi police constable", ["ssc"]], ["pan card photo size 20 kb", ["pan"]], ["neet application form", ["nta"]],
  ["rajasthan public service commission", ["rpsc"]], ["ssc 2026-27", ["ssc"]], ["agniveer vayu", ["airforce-agniveer"]],
  ["pancard", ["pan"]], ["usa visa", ["ds160"]], ["tnpsc group 4", ["tnpsc"]],
])("%s finds the exam and no other", (query, ids) => {
  expect(found(query)).toEqual(ids);
});

it.each(["neet pg", "neet pg 2026 photo", "cuet pg", "jee advanced", "bihar police", "mp police constable", "rpf", "rpf constable", "uk visa", "photo size 50kb", "photo kam karna"])(
  "doesn't send %s to another exam's sizes",
  (query) => {
    expect(found(query)).toEqual([]);
  },
);

it("shows the exams it can make out of a longer search, and says they are only the closest", () => {
  const all = Object.values(PORTAL_PRESETS);
  const result = findExams(all, "ibps scale two");
  expect(result.exams.map((exam) => exam.id)).toEqual(["ibps"]);
  expect(result.closest).toBe(true);
  expect(findExams(all, "ibps clerk 2026").closest).toBe(false);
});

it("lists every exam in the Kit: UP Police was in no group, so it could not be found", () => {
  const source = readFileSync("components/tools/ExamPackageTool.tsx", "utf8");
  const order = source.match(/CATEGORY_ORDER[^=]*= \[([^\]]*)\]/)![1];
  for (const id of Object.keys(PORTAL_PRESETS)) expect(order).toContain(`"${portalCategory(id)}"`);
});
