/**
 * "Voter ID" on the home page opened the exam page with the upload button
 * behind the 64 px header: a jump to #resizer puts the box's top edge at the
 * top of the window (30 Dec 2026).
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const pages = [
  "app/exam-requirements/[exam]/page.tsx",
  ...readdirSync("components/site/exam").filter((f) => f.endsWith("Guide.tsx")).map((f) => path.join("components/site/exam", f)),
];

it("leaves room for the header above the tool on every exam page", () => {
  const boxes = pages.map((file) => readFileSync(file, "utf8").match(/<section id="resizer" className="([^"]*)"/)?.[1]);
  expect(boxes).toHaveLength(5);
  for (const classes of boxes) expect(classes?.split(" ")).toContain("scroll-mt-20");
});
