import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// /tools/photo-with-name-date/: on phones the tool comes before the top
// banner, so the upload box starts higher (611 px → 467 px at 390 × 844,
// 9 Dec 2026). Opt-in per page; only
// CSS order changes, the HTML order stays banner → tool.
const toolPage = fs.readFileSync(path.join("components", "tools", "ToolPage.tsx"), "utf8");
const read = (p: string) => fs.readFileSync(p, "utf8");

function toolPages(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return toolPages(p);
    return e.name === "page.tsx" && read(p).includes("<ToolPage") ? [p] : [];
  });
}

describe("ToolPage: phoneToolFirst", () => {
  it("moves the top banner after the tool on phones only when opted in", () => {
    expect(toolPage).toContain('phoneToolFirst ? "max-md:flex max-md:flex-col" : undefined');
    expect(toolPage).toContain('"mb-0 mt-6 max-md:order-2 max-md:!mt-12" : "mb-0 mt-6"');
    expect(toolPage).toContain('phoneToolFirst ? "mt-6 max-md:order-1 md:mt-12" : "mt-12"');
  });

  it("starts the tool 48 px below the top banner wherever the banner is above it", () => {
    // mt-12 = 48 px, the house minimum between an ad and a tool control.
    expect(toolPage).not.toMatch(/phoneToolFirst \? "mt-6 max-md:order-1" : "mt-6"/);
    expect(toolPage).toContain('phoneToolFirst ? "mt-6 max-md:order-1 md:mt-12" : "mt-12"');
    expect(toolPage).toContain('phoneToolFirst ? "mt-8 max-md:order-1 md:mt-12" : "mt-12"');
  });

  it("keeps the HTML order: banner before the tool", () => {
    const banner = toolPage.indexOf('placement="tool-top"');
    const children = toolPage.indexOf("{children}");
    expect(banner).toBeGreaterThan(0);
    expect(banner).toBeLessThan(children);
  });

  it("keeps page content between the moved banner and the content ad", () => {
    // resize-kb has no ToolDepth text, so on phones the two ads sat 32 px apart.
    expect(toolPage).toContain("phoneToolFirst && !hasToolDepth(slug) && related.length > 0");
    const related = toolPage.indexOf(">Related tools<");
    const after = toolPage.indexOf("{!inlineContentAd && contentAdAfterRelated && (");
    expect(related).toBeGreaterThan(0);
    expect(after).toBeGreaterThan(related);
    expect(after).toBeLessThan(toolPage.indexOf("<Faq items"));
  });

  // Opt-in one page at a time, each measured on its own (docs/plan-500k-2027.md
  // §2a), one release each: photo-with-name-date (#237), then
  // photo-signature-merge (#241, with the merge tool's result-first change),
  // then sign-image (#243, with its upload-first change), then resize-kb
  // (with its sizes-first change).
  it("is on only for the pages being measured", () => {
    const optedIn = toolPages("app").filter((p) => /<ToolPage[^>]*\bphoneToolFirst\b/s.test(read(p)));
    expect(optedIn.sort()).toEqual(
      [
        path.join("app", "tools", "photo-signature-merge", "page.tsx"),
        path.join("app", "tools", "photo-with-name-date", "page.tsx"),
        path.join("app", "tools", "resize-kb", "page.tsx"),
        path.join("app", "tools", "sign-image", "page.tsx"),
      ].sort(),
    );
  });
});
