import { describe, expect, it } from "vitest";
import * as manyFiles from "@/lib/manyFilesWords";
import * as words from "@/lib/toolWords";

const { faceNotFound, noFaceForForm, outOfDate, ...lines } = words;
const all = [
  ...Object.values(lines),
  ...Object.values(manyFiles),
  faceNotFound(),
  faceNotFound("Turn or Adjust crop"),
  noFaceForForm(),
  noFaceForForm("UPSC"),
  outOfDate("size", 1),
  outOfDate("setting", 3),
];

describe("what the tools say", () => {
  it.each(all)("is plain and promises nothing: %s", (line) => {
    expect(line).toMatch(/^[A-Z].*\.$/);
    expect(line).not.toMatch(/\bAI\b|verified|compliant|guarantee|will be accepted|please/i);
  });

  it("says who may refuse a photo only when told", () => {
    expect(noFaceForForm()).not.toContain("refuse");
    expect(noFaceForForm("UPSC")).toContain("UPSC may refuse this photo.");
  });

  it("speaks of one file or of several", () => {
    expect(outOfDate("size", 1)).toBe("You changed the size, so this file is out of date.");
    expect(outOfDate("setting", 3)).toBe("You changed a setting, so these files are out of date.");
  });
});
