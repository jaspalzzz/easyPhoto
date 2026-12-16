import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// /tools/sign-image/: the upload box comes first on screen. With the guide row
// above the tool it sat at 793 px on a 390 × 844 phone (under the anchor ad)
// and its label at 659 px on a 1366 × 640 laptop (9 Dec 2026). Only the
// visual order changes: the HTML keeps the guide row before the tool.
const page = fs.readFileSync(path.join("app", "tools", "sign-image", "page.tsx"), "utf8");
const built = path.join("out", "tools", "sign-image", "index.html");

describe("sign-image: upload box first", () => {
  it("shows the tool before the guide row and the top banner on phones", () => {
    expect(page).toMatch(/<ToolPage[^>]*\bphoneToolFirst\b/s);
    expect(page).toContain('className="support order-2 mt-5 flex');
    expect(page).toMatch(/<div className="order-1">\s*<SignImageTool \/>/);
  });

  it("keeps the HTML order: guide row, then the tool", () => {
    expect(page.indexOf('className="support')).toBeLessThan(page.indexOf("<SignImageTool />"));
  });

  it("keeps the result ad 48 px from the guide links", () => {
    expect(page).toContain('<AdSlot placement="tool-result" className="!mt-12" />');
  });

  it.skipIf(!fs.existsSync(built))("built page: same text order, new visual order", () => {
    const html = fs.readFileSync(built, "utf8");
    const row = html.indexOf("Want the steps first?");
    const box = html.indexOf("Select photo or document image");
    expect(row).toBeGreaterThan(0);
    expect(row).toBeLessThan(box);
    expect(html).toContain("support order-2 mt-5");
  });
});
