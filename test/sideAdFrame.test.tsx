/**
 * Side ads layout (owner, 6 Dec 2026): every page with ads has the same
 * 920 px content column and the same side boxes, one in each margin, on every
 * screen from 1024 px. Each ad is exactly 160 × 600, or 300 × 600 on wide
 * screens, holding a Responsive unit (fixed 160 × 600 units filled 12% of
 * requests). Nothing is reserved on a page that shows no ad.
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
  /** The frame's classes, its children's classes, and the page's markup. */
  const frame = (placement?: "page-side" | "passport-side" | "article-side" | "hub-side") => {
    process.env.NEXT_PUBLIC_ADSENSE_PREVIEW = "true";
    const html = renderToStaticMarkup(<SideAdFrame placement={placement}>{page}</SideAdFrame>);
    const classes = (re: RegExp) => [...html.matchAll(re)].map((m) => m[1].split(" "));
    const sides = classes(/<div class="(hidden flex-1[^"]*)"/g);
    const ads = classes(/<div class="(w-\[160px\][^"]*)"/g);
    const column = classes(/<div class="(min-w-0 [^"]*)"/g)[0];
    const outer = html.match(/^<div class="([^"]*)"/)![1].split(" ");
    return { html, outer, sides, ads, column };
  };

  it("puts a side unit on each side of the column, from 1024 px", () => {
    const { html, sides } = frame();
    expect(sides).toHaveLength(2);
    expect(html.indexOf("Page-Side")).toBeLessThan(html.indexOf("Tool"));
    expect(html.lastIndexOf("Page-Side")).toBeGreaterThan(html.indexOf("Tool"));
    for (const side of sides) {
      // Hidden on phones and tablets, shown on every screen from 1024 px.
      expect(side).toEqual(expect.arrayContaining(["hidden", "min-[1024px]:flex"]));
    }
  });

  it("shows each side ad at an exact standard size, centred in its margin", () => {
    const { html, sides, ads } = frame();
    // The margin takes the leftover width and centres the ad, so the space
    // around the ad stays white (owner, 6 Dec 2026, after imageresizer.com).
    for (const side of sides) expect(side).toEqual(expect.arrayContaining(["flex-1", "justify-center", "items-start"]));
    // 160 × 600, or 300 × 600 from 1640 px, keeping 16 px of white either side.
    expect(ads).toHaveLength(2);
    for (const ad of ads) expect(ad).toEqual(expect.arrayContaining(["w-[160px]", "shrink-0", "min-[1640px]:w-[300px]"]));
    // The unit fills the box: 600 px tall, the box's width.
    expect(html.match(/h-\[600px\] w-full/g)).toHaveLength(2);
  });

  it("gives every page the same 920 px column, narrowed only so both ads keep their white space", () => {
    const { outer, column } = frame();
    expect(outer).toEqual(
      expect.arrayContaining(["min-[1024px]:flex", "min-[1024px]:justify-center", "min-[1024px]:gap-4"]),
    );
    // 2 × (16 + 160 + 2 × 16) = 416 px: the gaps, the ads and their white space.
    expect(column).toContain("min-[1024px]:w-[min(920px,calc(100%-416px))]");
    expect(column).toContain("min-[1024px]:shrink-0");
    // The page's own max width and padding give way, so a 3xl tool page and a
    // 5xl list come out the same, with room for the 728 px banner.
    expect(column).toEqual(expect.arrayContaining(["min-[1024px]:*:!max-w-none", "min-[1024px]:*:!px-5"]));
  });

  it("uses the page's own unit in both margins", () => {
    for (const [placement, unit] of [
      ["passport-side", "Passport-Side"],
      ["article-side", "Article-Side"],
      ["hub-side", "Blog-Sidebar"],
    ] as const) {
      expect(frame(placement).html.match(new RegExp(unit, "g")), placement).toHaveLength(2);
    }
  });

  it("sticks the unit just below the header so all 600 px fit on a short laptop screen", () => {
    // Header is 64 px + a 2 px border; 1366×768 leaves about 640 px of page.
    const { html } = frame();
    expect(html).toMatch(/class="[^"]*\bsticky top-\[72px\] mt-10"/);
    expect(html).not.toContain("top-24");
  });

  it("leaves the page as it was when no ad would show", () => {
    // Ads off (no preview, not enabled): no frame, no reserved columns.
    expect(renderToStaticMarkup(<SideAdFrame>{page}</SideAdFrame>)).toBe(renderToStaticMarkup(page));
    // An ad-free page, even in a preview build.
    process.env.NEXT_PUBLIC_ADSENSE_PREVIEW = "true";
    pathname = "/tools/background-removal/";
    expect(renderToStaticMarkup(<SideAdFrame>{page}</SideAdFrame>)).toBe(renderToStaticMarkup(page));
  });
});

describe("side ads standard: which pages use it", () => {
  const read = (p: string) => fs.readFileSync(p, "utf8");

  const FRAMED = [
    "components/tools/ToolPage.tsx",
    "app/exam-requirements/[exam]/page.tsx",
    "app/exam-requirements/page.tsx",
    "app/exam-photo-size/page.tsx",
    "app/tools/page.tsx",
    "app/convert/page.tsx",
    "components/site/DocPhotoLanding.tsx",
    "components/blog/BlogPostLayout.tsx",
    "app/blog/page.tsx",
  ];

  it("wraps tool pages, exam pages, the lists, the blog list, blog posts and the passport page", () => {
    for (const file of FRAMED) expect(read(file), file).toContain("<SideAdFrame");
  });

  it("gives no page a width of its own: one layout for all", () => {
    for (const file of FRAMED) expect(read(file), file).not.toMatch(/<SideAdFrame[^>]*\bwidth=/);
  });

  it("gives blog posts and the blog list their own side units", () => {
    expect(read("components/blog/BlogPostLayout.tsx")).toContain('<SideAdFrame placement="article-side">');
    expect(read("app/blog/page.tsx")).toContain('<SideAdFrame placement="hub-side">');
    // The list's old sidebar unit is gone: its unit is now in the margins.
    expect(read("components/blog/BlogExplorer.tsx")).not.toContain('placement="hub-side"');
  });

  it("puts an ad on /tools/ between the tool categories and the country makers", () => {
    const hub = read("app/tools/page.tsx");
    const ad = hub.indexOf('placement="tools-hub-mid"');
    expect(ad).toBeGreaterThan(hub.indexOf("LISTED_CATALOG.map"));
    expect(ad).toBeLessThan(hub.indexOf("Western Passport &amp; Visa Photos"));
  });
});
