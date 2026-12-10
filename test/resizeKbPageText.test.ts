/**
 * /tools/resize-kb/: what the page says about sizes and bulk matches the tool.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { PHOTO_RESIZE_FAQ } from "@/lib/faqs";
import { EMPTY_OUTPUT_SIZE, parseOutputSize } from "@/lib/outputSize";

const read = (file: string) => fs.readFileSync(file, "utf8").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
const page = read("app/tools/resize-kb/page.tsx");
const tool = read("components/tools/ResizeKbTool.tsx");
const bulk = read("components/tools/BulkTool.tsx");

describe("resize-kb page text", () => {
  it("names the buttons and choices by the labels the tools use", () => {
    expect(page).toContain("tap Set pixels, cm or DPI");
    expect(tool).toContain('"Set pixels, cm or DPI"');
    expect(page).toContain("choose One PDF under Save as");
    expect(bulk).toContain(">One PDF (");
    expect(bulk).toContain(">Save as</label>");
  });

  it("doesn't promise the KB limit, which a typed pixel size can break", () => {
    expect(page).not.toContain("The file stays under the limit");
    expect(page).toContain("A large pixel size may not fit a small KB limit");
  });

  it("warns that bulk crops from the centre and checks no faces", () => {
    expect(page).toContain("cropped from the centre unless you choose Fit inside");
    expect(bulk).toContain("Fit inside (adds");
    expect(bulk).toContain("Each under (KB)");
  });

  it("gives the pixels the tool makes for 3.5 × 4.5 cm", () => {
    const px = (dpi: string) =>
      parseOutputSize({ ...EMPTY_OUTPUT_SIZE, unit: "cm", width: "3.5", height: "4.5", dpi }, { width: 3000, height: 4000 }).px!;
    const at = (dpi: string) => `${px(dpi).width} × ${px(dpi).height}`;
    expect(px("")).toEqual(px("200"));
    expect(page).toContain(`${at("200")} pixels at 200 DPI, but ${at("300")} at 300 DPI`);
  });

  it("no longer sends people elsewhere to set pixels", () => {
    const answer = PHOTO_RESIZE_FAQ.find((f) => f.q.includes("KB and by pixels"))!.a;
    expect(answer).toContain("set both here");
    expect(answer).not.toContain("Exam Application Kit");
  });
});
