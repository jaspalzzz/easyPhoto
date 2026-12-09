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
    expect(toolPage).toContain('phoneToolFirst ? "mt-6 max-md:order-1" : "mt-6"');
  });

  it("keeps the HTML order: banner before the tool", () => {
    const banner = toolPage.indexOf('placement="tool-top"');
    const children = toolPage.indexOf("{children}");
    expect(banner).toBeGreaterThan(0);
    expect(banner).toBeLessThan(children);
  });

  // Opt-in one page at a time, each measured on its own (docs/plan-500k-2027.md
  // §2a): photo-with-name-date (#237), photo-signature-merge (9 Dec 2026, with
  // the merge tool's own result-first change; ships in the release after
  // photo-with-name-date's).
  it("is on only for the pages being measured", () => {
    const optedIn = toolPages("app").filter((p) => /<ToolPage[^>]*\bphoneToolFirst\b/s.test(read(p)));
    expect(optedIn.sort()).toEqual(
      [
        path.join("app", "tools", "photo-signature-merge", "page.tsx"),
        path.join("app", "tools", "photo-with-name-date", "page.tsx"),
      ].sort(),
    );
  });
});
