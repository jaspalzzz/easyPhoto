import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// /exam-requirements/voter-id/ on laptops: the resizer comes before the banner
// and the spec table. At 1366 × 768 the upload box started at 1035 px, below
// the first screen, with the banner, the jump button and the spec table above
// it (production, 9 Dec 2026). Desktop brings two thirds of the page's
// impressions. Opt-in per exam so each page's effect can be measured
// (docs/plan-500k-2027.md §2a). Only CSS order changes; the HTML order, what
// Google reads, must stay the same.
const page = fs.readFileSync(path.join("app", "exam-requirements", "[exam]", "page.tsx"), "utf8");

describe("exam page: tool first on laptops (opt-in)", () => {
  // One page per release, each measured on its own: voter-id (#239), then
  // driving-licence (resizer at 915 px on laptops, 9 Dec 2026).
  it("turns it on for voter-id and driving-licence only", () => {
    const match = page.match(/const LAPTOP_TOOL_FIRST = new Set\(\[([^\]]*)\]\)/);
    expect(match).not.toBeNull();
    expect(match![1].trim()).toBe('"voter-id", "driving-licence"');
    expect(page).toContain("const laptopToolFirst = LAPTOP_TOOL_FIRST.has(exam);");
  });

  it("puts the banner after the resizer, at least 48 px from its buttons", () => {
    // gap-8 (32 px) + mt-4 (16 px), the same spacing the phone layout uses. Above
    // the jump button on the other pages: gap-8 + mb-4. It was 32 px (29 Dec 2026).
    expect(page).toContain('laptopToolFirst ? "md:order-1 md:!mt-4" : "md:order-first md:!mb-4"');
  });

  it("puts the spec table after the banner and hides the now-redundant jump button", () => {
    expect(page).toMatch(/md:grid-cols-2 max-md:order-2\$\{laptopToolFirst \? " md:order-2" : ""\}/);
    expect(page).toMatch(/max-md:hidden sm:w-auto\$\{laptopToolFirst \? " md:hidden" : ""\}/);
  });

  it("keeps the phone layout and the HTML order unchanged", () => {
    expect(page).toContain("max-md:order-1 max-md:!mt-4");
    const cta = page.indexOf('href="#resizer"');
    const banner = page.lastIndexOf('placement="exam-top"');
    const table = page.indexOf("Photo requirement");
    const resizer = page.indexOf('id="resizer"');
    expect(cta).toBeGreaterThan(0);
    expect(cta).toBeLessThan(banner);
    expect(banner).toBeLessThan(table);
    expect(table).toBeLessThan(resizer);
  });
});

// The same, on the built export (runs after `npm run build`; skipped without it).
const built = (exam: string) => path.join("out", "exam-requirements", exam, "index.html");
const hasBuild = fs.existsSync(built("voter-id"));

describe.skipIf(!hasBuild)("exam page: tool first on laptops, built HTML", () => {
  const html = (exam: string) => fs.readFileSync(built(exam), "utf8");
  const cssDir = path.join("out", "_next", "static", "css");
  const css = hasBuild
    ? fs.readdirSync(cssDir).map((f) => fs.readFileSync(path.join(cssDir, f), "utf8")).join("\n")
    : "";

  it("orders the resizer, banner and spec table on md and up for the opted-in pages", () => {
    for (const exam of ["voter-id", "driving-licence"]) {
      const page = html(exam);
      expect(page).toMatch(/class="grid gap-8 md:grid-cols-2 max-md:order-2 md:order-2"/);
      expect(page).toMatch(/class="[^"]*max-md:hidden sm:w-auto md:hidden"/);
    }
  });

  it("leaves other exam pages' laptop layout alone", () => {
    for (const exam of ["rrb", "pan"]) {
      const page = html(exam);
      expect(page).toMatch(/class="grid gap-8 md:grid-cols-2 max-md:order-2"/);
      expect(page).not.toMatch(/sm:w-auto md:hidden"/);
      expect(page).not.toContain("max-md:order-2 md:order-2");
    }
  });

  it("ships the CSS rules the classes need", () => {
    for (const cls of ["md\\:order-1", "md\\:order-2", "md\\:hidden", "md\\:\\!mt-4"]) {
      expect(css).toContain(`.${cls}`);
    }
  });
});
