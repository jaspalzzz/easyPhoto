/**
 * Side ads standard (owner, 3 Dec 2026): tool, exam and list pages and blog
 * posts carry a 160×600 unit in each side margin on wide screens, like the
 * passport page. Nothing is reserved on a page that shows no ad.
 */
import * as fs from "node:fs";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

let pathname = "/tools/resize-kb/";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

import { SideAdFrame } from "@/components/site/SideAdFrame";

const page = <div className="container max-w-3xl">Tool</div>;

afterEach(() => {
  delete process.env.NEXT_PUBLIC_ADSENSE_PREVIEW;
  pathname = "/tools/resize-kb/";
});

describe("SideAdFrame", () => {
  type Width = "2xl" | "3xl" | "4xl" | "5xl";
  /** Class lists of the frame, the unit before the column and the unit after it. */
  const frameOf = (width: Width) => {
    process.env.NEXT_PUBLIC_ADSENSE_PREVIEW = "true";
    const html = renderToStaticMarkup(<SideAdFrame width={width}>{page}</SideAdFrame>);
    const sides = [...html.matchAll(/<div class="(hidden w-\[160px\][^"]*)"/g)].map((m) => m[1].split(" "));
    const frame = html.match(/^<div class="([^"]*)"/)![1].split(" ");
    return { html, frame, left: sides[0], right: sides[1] };
  };

  it("puts a 160×600 unit on each side of the column on wide screens", () => {
    const { html, left, right } = frameOf("3xl");
    expect(html.match(/h-\[600px\] w-\[160px\]/g)).toHaveLength(2);
    expect(html.indexOf("Page-Side")).toBeLessThan(html.indexOf("Tool"));
    expect(html.lastIndexOf("Page-Side")).toBeGreaterThan(html.indexOf("Tool"));
    // Hidden until the screen holds them.
    expect(left).toContain("hidden");
    expect(right).toContain("hidden");
  });

  it("shows both units only where the column, both units and their gaps fit", () => {
    // column + 2 × (160 + 24) must fit: 672→1040, 768→1136, 896→1264; the 5xl
    // column narrows to 896 below 1440 px.
    expect(frameOf("2xl").left).toContain("min-[1100px]:block");
    expect(frameOf("3xl").left).toContain("min-[1200px]:block");
    expect(frameOf("4xl").left).toContain("min-[1280px]:block");
    expect(frameOf("5xl").left).toContain("min-[1280px]:block");
  });

  it("keeps the right-hand unit on laptops from 1100 px on every page type", () => {
    // 1440×900 or 1280×720 at 125% scaling are 1100–1279 px wide: one unit
    // fits beside a column of at most 896 px (896 + 16 + 160 = 1072).
    for (const width of ["2xl", "3xl", "4xl", "5xl"] as const) {
      const { frame, right } = frameOf(width);
      expect(right, width).toContain("min-[1100px]:block");
      expect(frame, width).toContain("min-[1100px]:flex");
      expect(frame, width).toContain("min-[1100px]:*:mx-0");
    }
    expect(frameOf("5xl").frame).toContain("min-[1100px]:*:max-w-4xl");
  });

  it("narrows 5xl pages to 896 px with 16 px gaps until 1440 px", () => {
    // A 1920×1080 laptop at 150% Windows scaling is 1280 px wide (owner's HP
    // EliteBook, 3 Dec 2026). 896 + 2 × (160 + 16) = 1248 fits beside Windows'
    // 17 px scrollbar; 1024 + 368 does not.
    const { frame } = frameOf("5xl");
    expect(frame).toEqual(
      expect.arrayContaining(["min-[1100px]:gap-4", "min-[1440px]:gap-6", "min-[1440px]:*:max-w-5xl"]),
    );
    expect(frameOf("4xl").frame).toEqual(expect.arrayContaining(["min-[1100px]:gap-4", "min-[1440px]:gap-6"]));
  });

  it("sticks the unit just below the header so all 600 px fit on a short laptop screen", () => {
    // Header is 64 px + a 2 px border; 1366×768 leaves about 640 px of page.
    const { html } = frameOf("3xl");
    expect(html).toContain('class="sticky top-[72px] mt-10"');
    expect(html).not.toContain("top-24");
  });

  it("leaves the page as it was when no ad would show", () => {
    // Ads off (no preview, not enabled): no frame, no reserved columns.
    expect(renderToStaticMarkup(<SideAdFrame width="3xl">{page}</SideAdFrame>)).toBe(
      renderToStaticMarkup(page),
    );
    // An ad-free page, even in a preview build.
    process.env.NEXT_PUBLIC_ADSENSE_PREVIEW = "true";
    pathname = "/tools/background-removal/";
    expect(renderToStaticMarkup(<SideAdFrame width="3xl">{page}</SideAdFrame>)).toBe(
      renderToStaticMarkup(page),
    );
  });
});

describe("side ads standard: which pages use it", () => {
  const read = (p: string) => fs.readFileSync(p, "utf8");

  it("wraps tool pages, exam pages, the lists, blog posts and the passport page", () => {
    for (const file of [
      "components/tools/ToolPage.tsx",
      "app/exam-requirements/[exam]/page.tsx",
      "app/exam-requirements/page.tsx",
      "app/exam-photo-size/page.tsx",
      "app/tools/page.tsx",
      "app/convert/page.tsx",
      "components/site/DocPhotoLanding.tsx",
      "components/blog/BlogPostLayout.tsx",
    ]) {
      expect(read(file), file).toContain("<SideAdFrame");
    }
  });

  it("gives blog posts their own side unit and leaves the blog list its sidebar", () => {
    const post = read("components/blog/BlogPostLayout.tsx");
    expect(post).toMatch(/<SideAdFrame width="2xl" placement="article-side">/);
    // The blog list keeps its own sidebar unit instead.
    expect(read("app/blog/page.tsx")).not.toContain("SideAdFrame");
    expect(read("components/blog/BlogExplorer.tsx")).toContain('placement="hub-side"');
  });

  it("puts an ad on /tools/ between the tool categories and the country makers", () => {
    const hub = read("app/tools/page.tsx");
    const ad = hub.indexOf('placement="tools-hub-mid"');
    expect(ad).toBeGreaterThan(hub.indexOf("LISTED_CATALOG.map"));
    expect(ad).toBeLessThan(hub.indexOf("Western Passport &amp; Visa Photos"));
  });
});
