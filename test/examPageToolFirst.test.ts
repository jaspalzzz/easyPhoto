import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Exam pages with the resizer: on phones the upload box comes straight after
// the H1 and the intro (which states the figures); the byline and source line
// follow the tool. On /exam-requirements/pan/ the upload box started at
// 824 px at 390 × 844, below the first screen (9 Dec 2026). Only CSS order changes; the HTML
// order — what Google reads — must stay heading → intro → byline → source →
// tool.
const page = fs.readFileSync(path.join("app", "exam-requirements", "[exam]", "page.tsx"), "utf8");

describe("exam page: tool first on phones", () => {
  it("lets the header's children join a phone-only flex column", () => {
    expect(page).toContain('" max-md:flex max-md:flex-col max-md:gap-6 max-md:space-y-0"');
    expect(page).toContain('" max-md:contents"');
  });

  it("places the byline and source after the resizer on phones, not the intro", () => {
    const header = page.slice(page.indexOf("<header"), page.indexOf("</header>"));
    expect(header.match(/max-md:order-2/g)?.length).toBe(2);
    expect(header).not.toMatch(/text-muted-foreground max-md:order-2">\s*\{spec\.description\}/);
    expect(page).toContain('className="flex flex-col gap-8 max-md:order-1"');
  });

  it("keeps the HTML order: intro, byline and source before the resizer", () => {
    const intro = page.indexOf("{spec.description}");
    const byline = page.indexOf("Reviewed by");
    const source = page.indexOf("<SpecificationProvenance");
    const resizer = page.indexOf('id="resizer"');
    expect(intro).toBeGreaterThan(0);
    expect(intro).toBeLessThan(byline);
    expect(byline).toBeLessThan(source);
    expect(source).toBeLessThan(resizer);
  });

  it("leaves guide pages as they were", () => {
    expect(page).toMatch(/guide \? "" : " max-md:contents"/);
  });
});
