/**
 * Side ads layout (owner, 6 Dec 2026): every page with ads has the same
 * 920 px content column and the same side boxes, one in each margin, on every
 * screen from 1024 px. Each ad is exactly 160 × 600, or 300 × 600 on wide
 * screens, holding a Responsive unit (fixed 160 × 600 units filled 12% of
 * requests). Nothing is reserved on a page that shows no ad.
 */
import * as fs from "node:fs";
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let pathname = "/tools/resize-kb/";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

import { SideAdFrame } from "@/components/site/SideAdFrame";

const page = <div className="container max-w-3xl">Tool</div>;

/** Pretends the screen is `width` px wide for window.matchMedia. */
function screenWidth(width: number) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: width >= Number(/min-width:\s*(\d+)px/.exec(query)?.[1] ?? Infinity),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

/** Renders in the DOM, as a visitor's browser does after the page loads. */
function renderInBrowser(node: React.ReactNode): string {
  const container = document.createElement("div");
  const root = createRoot(container);
  act(() => root.render(node));
  const html = container.innerHTML;
  act(() => root.unmount());
  return html;
}

afterEach(() => {
  delete process.env.NEXT_PUBLIC_ADSENSE_PREVIEW;
  pathname = "/tools/resize-kb/";
  vi.unstubAllGlobals();
});

describe("SideAdFrame", () => {
  /** The frame's classes, its children's classes, and the page's markup. */
  const frame = (placement?: "page-side" | "passport-side" | "article-side" | "hub-side") => {
    process.env.NEXT_PUBLIC_ADSENSE_PREVIEW = "true";
    screenWidth(1366);
    const html = renderInBrowser(<SideAdFrame placement={placement}>{page}</SideAdFrame>);
    const classes = (re: RegExp) => [...html.matchAll(re)].map((m) => m[1].split(" "));
    const sides = classes(/<div class="(hidden items-start[^"]*)"/g);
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
    // The margin fills its track and centres the ad, so the space around the
    // ad stays white (owner, 6 Dec 2026, after imageresizer.com).
    for (const side of sides) expect(side).toEqual(expect.arrayContaining(["justify-center", "items-start"]));
    // 160 × 600, or 300 × 600 from 1640 px, keeping 16 px of white either side.
    expect(ads).toHaveLength(2);
    for (const ad of ads) expect(ad).toEqual(expect.arrayContaining(["w-[160px]", "shrink-0", "min-[1640px]:w-[300px]"]));
    // The unit fills the box: 600 px tall, the box's width.
    expect(html.match(/h-\[600px\] w-full/g)).toHaveLength(2);
  });

  it("gives every page the same 920 px column, narrowed only so both ads keep their white space", () => {
    const { outer, column } = frame();
    // 2 × (16 + 160 + 2 × 16) = 416 px: the gaps, the ads and their white space.
    expect(outer).toEqual(
      expect.arrayContaining([
        "min-[1024px]:grid",
        "min-[1024px]:grid-cols-[1fr_min(920px,calc(100%-416px))_1fr]",
        "min-[1024px]:gap-4",
      ]),
    );
    // The page's own max width and padding give way, so a 3xl tool page and a
    // 5xl list come out the same, with room for the 728 px banner.
    expect(column).toEqual(expect.arrayContaining(["min-[1024px]:*:!max-w-none", "min-[1024px]:*:!px-5"]));
  });

  it("keeps the column in place before the right margin has arrived", () => {
    // The right margin comes after the whole page in the HTML. On a slow
    // connection the browser paints before it arrives; in the old flex row
    // the left margin then took all the free space and the column jumped
    // left when the right margin came in (1280 px, 6× CPU, 400 kbps: x 416 →
    // 208, layout shift 0.12 in 3 of 6 loads, 9 Dec 2026). The column must
    // sit in a fixed middle track and have no width or flex rule of its own.
    const { outer, column } = frame();
    expect(outer).not.toContain("min-[1024px]:flex");
    expect(outer.find((c) => c.startsWith("min-[1024px]:grid-cols-["))?.match(/_/g)).toHaveLength(2);
    expect(column.filter((c) => /:(w-|shrink|grow|flex|basis)/.test(c))).toEqual([]);
    const sides = frame().sides;
    for (const side of sides) expect(side).not.toContain("flex-1");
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

  it("puts no side unit in the page on phones and tablets, or in the static HTML", () => {
    // AdSense's push({}) fills the first unfilled unit in the page. A hidden
    // left unit took the request of the first ad a phone visitor reaches
    // (passport-hero, article-top, exam-mid, tool-content), which was then
    // never requested (live site, 6 Dec 2026).
    process.env.NEXT_PUBLIC_ADSENSE_PREVIEW = "true";
    for (const width of [390, 768, 1023]) {
      screenWidth(width);
      const html = renderInBrowser(<SideAdFrame>{page}</SideAdFrame>);
      expect(html, `${width} px`).not.toContain("Page-Side");
      expect(html, `${width} px`).not.toContain("Advertisement");
      expect(html, `${width} px`).toContain("Tool");
    }
    // The static HTML holds the frame but no unit, so a phone never gets one.
    const html = renderToStaticMarkup(<SideAdFrame>{page}</SideAdFrame>);
    expect(html).toContain("min-[1024px]:flex");
    expect(html).not.toContain("Page-Side");
    // From 1024 px both units are there.
    screenWidth(1024);
    expect(renderInBrowser(<SideAdFrame>{page}</SideAdFrame>).match(/Page-Side/g)).toHaveLength(2);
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
