import { describe, expect, it } from "vitest";
import * as words from "@/lib/toolWords";

const { faceNotFound, noFaceForForm, ...lines } = words;
const all = [
  ...Object.values(lines),
  faceNotFound(),
  faceNotFound("Turn or Adjust crop"),
  noFaceForForm(),
  noFaceForForm("UPSC"),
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
});
