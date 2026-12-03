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
  it("puts a 160×600 unit on each side of the column on wide screens", () => {
    process.env.NEXT_PUBLIC_ADSENSE_PREVIEW = "true";
    const html = renderToStaticMarkup(<SideAdFrame width="3xl">{page}</SideAdFrame>);
    expect(html.match(/h-\[600px\] w-\[160px\]/g)).toHaveLength(2);
    expect(html.indexOf("Page-Side")).toBeLessThan(html.indexOf("Tool"));
    expect(html.lastIndexOf("Page-Side")).toBeGreaterThan(html.indexOf("Tool"));
    // Hidden until the screen holds the column, both units and their gaps.
    expect(html).toContain("min-[1200px]:flex");
    expect(html).toContain("hidden w-[160px]");
  });

  it("uses a breakpoint wide enough for each column width", () => {
    process.env.NEXT_PUBLIC_ADSENSE_PREVIEW = "true";
    const at = (width: "2xl" | "3xl" | "4xl" | "5xl") =>
      renderToStaticMarkup(<SideAdFrame width={width}>{page}</SideAdFrame>);
    // column + 2 × (160 + 24) must fit: 672→1040, 768→1136, 896→1264, 1024→1392.
    expect(at("2xl")).toContain("min-[1100px]:flex");
    expect(at("3xl")).toContain("min-[1200px]:flex");
    expect(at("4xl")).toContain("min-[1280px]:flex");
    expect(at("5xl")).toContain("min-[1440px]:flex");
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
