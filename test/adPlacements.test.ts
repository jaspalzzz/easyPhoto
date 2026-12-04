/**
 * Ad positions out of the dead zones (owner, 4 Dec 2026: "we are showing ads
 * only on bottom that is dead zone"). Measured on phones before the change:
 * the blog list's only in-page ad was 10 screens down, the exam lists' 3
 * screens down, Exam Kit's content ad 10.5 screens down, and the passport page
 * had no ad for its first 3.3 screens. AdSense's first days agreed: Tool-Content
 * (bottom of tool pages) 7% viewable, Hub-Feed 25%, Tool-Top 88%.
 */
import * as fs from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(p, "utf8");

describe("ads out of the dead zones", () => {
  it("puts the blog list's ad in the guide grid: after two guides on phones, four on desktop", () => {
    const explorer = read("components/blog/BlogExplorer.tsx");
    expect(explorer).toMatch(/const IN_FEED_AD_AFTER_PHONE = 2;/);
    expect(explorer).toMatch(/const IN_FEED_AD_AFTER_DESKTOP = 4;/);
    expect(explorer).toMatch(
      /\{i === IN_FEED_AD_AFTER_PHONE && \(\s*<AdSlot placement="hub" className="[^"]*sm:col-span-2 lg:hidden"/,
    );
    expect(explorer).toMatch(
      /\{i === IN_FEED_AD_AFTER_DESKTOP && \(\s*<AdSlot placement="hub" className="[^"]*hidden sm:col-span-2 lg:block"/,
    );
    // Not at the foot of the page any more.
    expect(read("app/blog/page.tsx")).not.toContain("<AdSlot");
  });

  it("puts the blog list's sidebar ad at the top of the sidebar, not sticky (owner, 4 Dec)", () => {
    const explorer = read("components/blog/BlogExplorer.tsx");
    const sidebar = explorer.slice(explorer.indexOf('<aside className="flex flex-col gap-5">'));
    const ad = sidebar.indexOf('<AdSlot placement="hub-side"');
    expect(ad).toBeGreaterThan(0);
    // Before the tools card and the popular searches.
    expect(ad).toBeLessThan(sidebar.indexOf("Need to create your photo?"));
    expect(ad).toBeLessThan(sidebar.indexOf("popularSearches.map"));
    // Its wrapper is not sticky, so it never covers the cards below it.
    expect(sidebar.slice(0, ad)).not.toMatch(/className="[^"]*\bsticky\b/);
  });

  it("puts each exam list's ad after its first group, not at the end", () => {
    for (const file of ["app/exam-requirements/page.tsx", "app/exam-photo-size/page.tsx"]) {
      const page = read(file);
      expect(page.match(/<AdSlot/g), file).toHaveLength(1);
      expect(page, file).toMatch(/\{i === 0 && <AdSlot placement="hub"/);
      expect(page.indexOf("grouped.map((group, i)"), file).toBeLessThan(page.indexOf("<AdSlot"));
    }
  });

  it("puts Exam Kit's content ad between the first two groups of its exam picker", () => {
    const tool = read("components/tools/ExamPackageTool.tsx");
    expect(tool.match(/<AdSlot/g)).toHaveLength(1);
    expect(tool).toMatch(/\{groupIndex === 1 && <AdSlot placement="tool-content" \/>\}/);
    // Only in the exam-picking step, never beside the upload or result.
    const picker = tool.slice(tool.indexOf('{step === "exam" && ('), tool.indexOf("{/* Spec banner"));
    expect(picker).toContain('<AdSlot placement="tool-content"');
    // The page does not add a second one after its guide.
    expect(read("app/tools/exam-package/page.tsx")).toMatch(/\binlineContentAd\b/);
    expect(read("components/tools/ToolPage.tsx")).toContain(
      '{!inlineContentAd && <AdSlot placement="tool-content" />}',
    );
  });
});
