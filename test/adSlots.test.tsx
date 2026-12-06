/**
 * Ad positions (owner decision, 2 Dec 2026): one AdSense unit per position,
 * nothing rendered while ads are off, nothing on excluded pages, and the
 * in-article slots placed between sections of a post.
 */
import * as fs from "node:fs";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

let pathname = "/blog/some-post/";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

import { ArticleWithAds } from "@/components/blog/ArticleWithAds";
import { AdSlot, SLOTS, shapeAttributes } from "@/components/site/AdSlot";
import { articleAdAnchors } from "@/lib/articleAds";

function post(sections: number) {
  return (
    <>
      <p>Intro</p>
      {Array.from({ length: sections }, (_, i) => (
        <React.Fragment key={i}>
          <h2>Section {i + 1}</h2>
          <p>Body {i + 1}</p>
        </React.Fragment>
      ))}
    </>
  );
}

/** Flat list (as BlogPostLayout receives it): intro, then h2/p pairs. */
function flatPost(sections: number) {
  const nodes: React.ReactNode[] = [<p key="intro">Intro</p>];
  for (let i = 0; i < sections; i++) {
    nodes.push(<h2 key={`h${i}`}>Section {i + 1}</h2>, <p key={`p${i}`}>Body {i + 1}</p>);
  }
  return <>{nodes}</>;
}

afterEach(() => {
  delete process.env.NEXT_PUBLIC_ADSENSE_PREVIEW;
  delete process.env.NEXT_PUBLIC_ADSENSE_ENABLED;
  pathname = "/blog/some-post/";
});

describe("articleAdAnchors", () => {
  it("places no ad in a post without sections", () => {
    expect(articleAdAnchors([])).toEqual({ top: null, mids: [] });
  });
  it("places only the top ad in a short post", () => {
    expect(articleAdAnchors([1, 3, 5])).toEqual({ top: 1, mids: [] });
  });
  it("places the middle ad before the middle section of a long post", () => {
    expect(articleAdAnchors([1, 3, 5, 7])).toEqual({ top: 1, mids: [5] });
    expect(articleAdAnchors([2, 4, 6, 8, 10])).toEqual({ top: 2, mids: [6] });
  });
  it("spreads more middle ads through longer posts, one per three sections, at most three", () => {
    const sections = (n: number) => Array.from({ length: n }, (_, i) => i * 10);
    // 7 sections: ads before sections 2 and 4 (0-based), evenly spaced.
    expect(articleAdAnchors(sections(7))).toEqual({ top: 0, mids: [20, 40] });
    // 10 sections: three middle ads.
    expect(articleAdAnchors(sections(10))).toEqual({ top: 0, mids: [20, 50, 70] });
    // Never more than three, however long the post.
    expect(articleAdAnchors(sections(20)).mids).toHaveLength(3);
    // Never two ads before the same section, never on top of the first ad.
    for (let n = 1; n <= 20; n++) {
      const { top, mids } = articleAdAnchors(sections(n));
      expect(new Set(mids).size, `n=${n}`).toBe(mids.length);
      expect(mids, `n=${n}`).not.toContain(top);
    }
  });
});

describe("ArticleWithAds", () => {
  it("leaves the prose unchanged while ads are off", () => {
    const content = flatPost(6);
    expect(renderToStaticMarkup(<ArticleWithAds>{content}</ArticleWithAds>)).toBe(
      renderToStaticMarkup(content),
    );
  });

  it("puts the top ad after the intro and the middle ad between sections", () => {
    process.env.NEXT_PUBLIC_ADSENSE_PREVIEW = "true";
    const html = renderToStaticMarkup(<ArticleWithAds>{flatPost(6)}</ArticleWithAds>);
    expect(html.indexOf("<p>Intro</p>")).toBeLessThan(html.indexOf('data-ad-placement="article-top"'));
    expect(html.indexOf('data-ad-placement="article-top"')).toBeLessThan(html.indexOf("Section 1"));
    expect(html.indexOf("Body 3")).toBeLessThan(html.indexOf('data-ad-placement="article-mid"'));
    expect(html.indexOf('data-ad-placement="article-mid"')).toBeLessThan(html.indexOf("Section 4"));
  });

  it("places one Article-Mid unit per middle position in a long post", () => {
    process.env.NEXT_PUBLIC_ADSENSE_PREVIEW = "true";
    const html = renderToStaticMarkup(<ArticleWithAds>{flatPost(10)}</ArticleWithAds>);
    expect(html.match(/data-ad-placement="article-mid"/g)).toHaveLength(3);
    expect(html.match(/data-ad-placement="article-top"/g)).toHaveLength(1);
  });

  it("never places an ad inside a section's own markup", () => {
    process.env.NEXT_PUBLIC_ADSENSE_PREVIEW = "true";
    // Sections wrapped in their own fragments are not top-level h2s: no slot.
    const html = renderToStaticMarkup(<ArticleWithAds>{post(6)}</ArticleWithAds>);
    expect(html).not.toContain("data-ad-placement");
  });
});

describe("AdSlot", () => {
  it("renders nothing while ads are off", () => {
    expect(renderToStaticMarkup(<AdSlot placement="tool-top" />)).toBe("");
  });

  it("renders nothing when ads are on but the position has no ad unit id", () => {
    process.env.NEXT_PUBLIC_ADSENSE_ENABLED = "true";
    expect(renderToStaticMarkup(<AdSlot placement="tool-top" />)).toBe("");
  });

  it("renders nothing on an excluded page, even in the local preview", () => {
    process.env.NEXT_PUBLIC_ADSENSE_PREVIEW = "true";
    pathname = "/privacy/";
    expect(renderToStaticMarkup(<AdSlot placement="tool-top" />)).toBe("");
    pathname = "/visa-photo/";
    expect(renderToStaticMarkup(<AdSlot placement="tool-result" />)).toBe("");
  });

  it("draws every side unit as a 600 px box as wide as its side box", () => {
    // Responsive units since 6 Dec 2026: Google fills any size that fits the
    // box (160 × 600, or 300 × 600 on wide screens; SideAdFrame).
    process.env.NEXT_PUBLIC_ADSENSE_PREVIEW = "true";
    for (const [placement, path] of [
      ["passport-side", "/passport-photo/"],
      ["page-side", "/tools/resize-kb/"],
      ["article-side", "/blog/voter-id-photo-requirements-2026/"],
      ["hub-side", "/blog/"],
    ] as const) {
      pathname = path;
      const html = renderToStaticMarkup(<AdSlot placement={placement} />);
      expect(html, placement).toContain("block h-[600px] w-full");
      expect(html, placement).not.toContain("w-[160px]");
      expect(html, placement).not.toContain("w-[300px]");
    }
  });

  it("sends no size hint with a side unit, so the box decides the size", () => {
    expect(shapeAttributes("side")).toEqual({});
  });

  it("drops the top banner to 468 × 60 where the side ad frame narrows the column", () => {
    // 1024–1209 px: the column is under 768 px (728 + 2 × 20 padding), so 728 px would not fit.
    process.env.NEXT_PUBLIC_ADSENSE_PREVIEW = "true";
    pathname = "/tools/resize-kb/";
    const html = renderToStaticMarkup(<AdSlot placement="tool-top" />);
    expect(html).toContain("md:w-[728px]");
    expect(html).toContain("min-[1024px]:max-[1209px]:w-[468px]");
    expect(html).toContain("min-[1024px]:max-[1209px]:h-[60px]");
  });

  it("draws the passport hero unit as a fixed 300×250 box", () => {
    process.env.NEXT_PUBLIC_ADSENSE_PREVIEW = "true";
    pathname = "/passport-photo/";
    const html = renderToStaticMarkup(<AdSlot placement="passport-hero" />);
    expect(html).toContain("w-[300px]");
    expect(html).toContain("h-[250px]");
  });

  it("labels every ad as an advertisement", () => {
    process.env.NEXT_PUBLIC_ADSENSE_PREVIEW = "true";
    for (const placement of Object.keys(SLOTS) as (keyof typeof SLOTS)[]) {
      expect(renderToStaticMarkup(<AdSlot placement={placement} />)).toContain("Advertisement");
    }
  });
});

describe("ad unit configuration", () => {
  const source = fs.readFileSync("components/site/AdSlot.tsx", "utf8");
  const envNames = [...source.matchAll(/process\.env\.(NEXT_PUBLIC_ADSENSE_SLOT_[A-Z_]+)/g)].map((m) => m[1]);

  it("gives every position its own ad unit", () => {
    expect(envNames).toHaveLength(Object.keys(SLOTS).length);
    expect(new Set(envNames).size).toBe(envNames.length);
  });

  it("documents every ad unit variable in .env.example", () => {
    const example = fs.readFileSync(".env.example", "utf8");
    for (const name of envNames) expect(example).toContain(`${name}=`);
  });
});

describe("tool result ad", () => {
  const pages = fs
    .readdirSync("app/tools", { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(`app/tools/${d.name}/page.tsx`))
    .map((d) => ({ slug: d.name, source: fs.readFileSync(`app/tools/${d.name}/page.tsx`, "utf8") }));

  it("is placed once per tool page: by the page itself only when it says so", () => {
    for (const { slug, source } of pages) {
      const inline = (source.match(/placement="tool-result"/g) || []).length;
      const flagged = /<ToolPage\s+inlineResultAd\b/.test(source);
      expect({ slug, inline }).toEqual({ slug, inline: flagged ? 1 : 0 });
    }
  });
});

describe("ad formats", () => {
  it("uses Google's in-article format between the sections of a post", () => {
    expect(SLOTS["article-top"].shape).toBe("in-article");
    expect(SLOTS["article-mid"].shape).toBe("in-article");
    expect(shapeAttributes("in-article")).toEqual({ "data-ad-layout": "in-article", "data-ad-format": "fluid" });
  });

  it("ends a post with the Multiplex grid", () => {
    expect(shapeAttributes(SLOTS["article-end"].shape)).toEqual({ "data-ad-format": "autorelaxed" });
  });
});
