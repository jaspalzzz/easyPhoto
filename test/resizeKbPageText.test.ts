/**
 * /tools/resize-kb/: what the page says about sizes and bulk matches the tool.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { PHOTO_RESIZE_FAQ } from "@/lib/faqs";
import { QUICK_SIZES_KB } from "@/components/tools/ResizeKbBody";
import { EMPTY_OUTPUT_SIZE, parseOutputSize } from "@/lib/outputSize";

const read = (file: string) => fs.readFileSync(file, "utf8").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
const page = read("app/tools/resize-kb/page.tsx");
const tool = read("components/tools/ResizeKbBody.tsx");
const simple = read("components/tools/ResizeKbSimple.tsx");
const kbTool = read("components/tools/ResizeKbTool.tsx");
const bulk = read("components/tools/BulkTool.tsx");

describe("resize-kb page text", () => {
  it("names the buttons and choices by the labels the tools use", () => {
    expect(page).toContain("tap Set pixels, cm or DPI");
    expect(tool).toContain('"Set pixels, cm or DPI"');
    expect(page).toContain("choose One PDF under Save as");
    expect(bulk).toContain(">One PDF (");
    expect(bulk).toContain(">Save as</label>");
    expect(page).toContain("in the Target size box");
    for (const source of [tool, bulk]) expect(source).toContain(">Target size (KB)</label>");
    expect(page).toContain("tap Compress to size");
    expect(kbTool).toContain('"Compress to size"');
    expect(bulk).toContain('"Compress to size"');
    expect(page).toContain("tap Download JPG");
    expect(tool).toContain("Download JPG </Button>");
  });

  it("offers to tap the sizes the tool has buttons for", () => {
    expect(page).toContain(`Tap the limit your form gives: ${QUICK_SIZES_KB.slice(0, -1).join(", ")} or ${QUICK_SIZES_KB.at(-1)} KB`);
    expect(bulk).toContain(`FILE_SIZES_KB = [${QUICK_SIZES_KB.join(", ")}]`);
  });

  it("sends people to More options for what sits under it", () => {
    expect(simple).toContain(">More options</span>");
    const single = tool.slice(tool.indexOf("<MoreOptions"), tool.indexOf("</MoreOptions>"));
    for (const part of ["{minimumField}", "{photoEditControls}", "{outputSizeControls}", "{compressButton}"]) {
      expect(single).toContain(part);
    }
    const many = bulk.slice(bulk.indexOf("<MoreOptions"), bulk.indexOf("</MoreOptions>"));
    for (const part of ["{sizeField}", "{outputField}", "{frameFields}"]) expect(many).toContain(part);

    expect(page).toContain("open More options, type the lower one in the Minimum box");
    expect(page).toContain("open More options, tap Set pixels, cm or DPI");
    // The box starts at 200 KB, so leaving the limit out made files a 50 KB form refuses.
    expect(page).toContain("type your form&apos;s KB limit in the Target size box. Then open More options, tap Set pixels");
    expect(page).toContain("Both are under More options when you add one photo. Tap Adjust crop");
    expect(page).toContain("open More options and choose One PDF under Save as");
  });

  it("doesn't promise the KB limit, which a typed pixel size can break", () => {
    expect(page).not.toContain("The file stays under the limit");
    expect(page).toContain("A large pixel size may not fit a small KB limit");
  });

  it("warns that bulk crops from the centre and checks no faces", () => {
    expect(page).toContain("cropped from the centre, which can cut off a head. Choose Fit inside");
    expect(page).toContain("first open More options and fill in Each at least (KB), then tap your size");
    expect(bulk).toContain(">Each at least (KB)</label>");
    expect(bulk).toContain("Fit inside (adds");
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
    expect(answer).toContain("open More options, set the pixels");
    expect(answer).not.toContain("Exam Application Kit");
  });
});
