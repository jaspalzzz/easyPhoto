/**
 * The receipt after resizing must not say "No measurable issues detected"
 * when the face check on the same page failed or never ran (found 10 Dec 2026).
 */
import * as fs from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ComplianceReceipt } from "@/components/site/ComplianceReceipt";
import { faceReceiptCheck } from "@/lib/faceCoverage";

const size = { label: "File size", value: "100 KB", ok: true as const };
// What the visitor sees: the receipt also holds invisible, aria-hidden copies
// of its other headings so its height doesn't change when a check lands.
const html = (face: ReturnType<typeof faceReceiptCheck>) =>
  renderToStaticMarkup(<ComplianceReceipt requirement="UPSC" checks={[size, face]} />).replace(
    /<span aria-hidden="true" class="invisible[^"]*">[^<]*<\/span>/g,
    "",
  );
const measured = { state: "measured", coverage: 0.84, cut: false, faces: 1 } as const;

describe("face check on the receipt", () => {
  it("passes a face that meets the rule", () => {
    const out = html(faceReceiptCheck(measured, 0.75));
    expect(out).toContain("No measurable issues detected for UPSC");
    expect(out).toContain("about 84% of the photo (needs 75% or more)");
  });

  it.each([
    ["too small", { ...measured, coverage: 0.39 }],
    ["cut off", { ...measured, cut: true }],
    ["two faces", { ...measured, faces: 2 }],
    ["no face", { state: "noFace" } as const],
    ["not checked", { state: "unavailable" } as const],
    ["still checking", { state: "checking" } as const],
  ])("never claims a clean pass: %s", (_name, check) => {
    const out = html(faceReceiptCheck(check, 0.75));
    expect(out).not.toContain("No measurable issues");
    expect(out).not.toContain("No detectable issues");
  });

  it("does not round a near miss up to the limit", () => {
    const line = faceReceiptCheck({ ...measured, coverage: 0.749 }, 0.75);
    expect(line.ok).toBe(false);
    expect(line.value).toContain("about 74%");
  });

  it("does not mark an unchecked face as failed", () => {
    expect(faceReceiptCheck({ state: "unavailable" }, 0.75).ok).toBeNull();
  });
});

it("the Exam Kit's file line claims only what it checks", () => {
  // It sits under a receipt that may have failed the photo's face size.
  const kit = fs.readFileSync("components/tools/ExamPackageTool.tsx", "utf8");
  expect(kit).toContain("size OK");
  expect(kit).not.toMatch(/no measurable issue/i);
});
