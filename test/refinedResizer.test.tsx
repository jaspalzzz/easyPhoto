import fs from "node:fs";
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ImageToolShell } from "@/components/tools/ImageToolShell";
import { ToolPage } from "@/components/tools/ToolPage";
import { WORKFLOW_GENERIC_IMAGE_KINDS } from "@/lib/workflowHandoff";

/**
 * The KB resizer's page look is opt-in. Every other tool page shares these two
 * components and only the upload box (app/refined/drop.css), and with the prop
 * the words, links and headings must stay the same.
 */
const text = (html: string) =>
  html.replace(/<(svg|script).*?<\/\1>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const all = (html: string, pattern: RegExp) => [...html.matchAll(pattern)].map((match) => match[1]);

describe("ImageToolShell", () => {
  const shell = (props: Partial<React.ComponentProps<typeof ImageToolShell>> = {}) =>
    renderToStaticMarkup(
      <ImageToolShell acceptedWorkflowKinds={WORKFLOW_GENERIC_IMAGE_KINDS} {...props}>
        {() => null}
      </ImageToolShell>
    );

  it("draws no frame round the empty upload box, which is a card already", () => {
    expect(shell()).toContain("rf-drop-card");
    expect(shell()).not.toMatch(/class="[^"]*\bpanel\b/);
    expect(shell()).not.toContain("rf-tray");
  });

  it("puts the same upload box on the navy card, with the page's drawing", () => {
    const refined = shell({ uploaderVariant: "solo", uploaderArt: <svg data-art="" /> });
    expect(refined).toMatch(/^<div class="rf-tray rf-tray-solo">/);
    expect(refined).toContain("data-art");
    expect(text(refined)).toBe(text(shell()));
  });
});

describe("ToolPage", () => {
  const page = (variant?: "refined") =>
    renderToStaticMarkup(
      <ToolPage
        title="Photo Resizer in KB"
        blurb="Shrink a photo."
        slug="resize-kb"
        faqItems={[{ q: "Question?", a: "Answer." }]}
        variant={variant}
      >
        <p>Tool</p>
      </ToolPage>
    );

  it("carries none of the refined look by default", () => {
    expect(page()).not.toContain("rf-");
  });

  it("keeps the words, headings, links and structured data in the refined look", () => {
    const [standard, refined] = [page(), page("refined")];
    expect(refined).toContain("rf-tool-main");
    expect(text(refined)).toBe(text(standard));
    for (const pattern of [/<(h[1-3])\b/g, /href="([^"]*)"/g, /ld\+json">(.*?)<\/script>/g]) {
      expect(all(refined, pattern)).toEqual(all(standard, pattern));
      expect(all(standard, pattern).length).toBeGreaterThan(0);
    }
  });
});

describe("column width", () => {
  // The ads take the column's width, so the redesign may not change it (owner, 6 Dec 2026: 920 px).
  it("stays the other tool pages' column on tablets and SideAdFrame's from 1024 px", () => {
    const css = fs.readFileSync("app/refined/resizer.css", "utf8");
    const widths = [...css.matchAll(/\.rf-tool-main \{[^}]*?max-width: ([^;]+);/g)].map((match) => match[1]);
    expect(widths).toEqual(["48rem", "920px"]);
    expect(fs.readFileSync("components/site/SideAdFrame.tsx", "utf8")).toContain("min(920px,calc(100%-416px))");
  });
});
