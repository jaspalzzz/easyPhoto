import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// ResizeKbTool (/tools/resize-kb/ and every exam page's photo resizer): the
// page doesn't move when the compressed photo arrives. The single preview
// split into Before / After halves whose narrower images came out shorter, so
// everything below jumped up (layout shift 0.259 at 390 x 844 and 0.18 on
// laptops, /exam-requirements/driving-licence/, 9 Dec 2026), and the result
// block landing under the button pushed the page again (0.184 on UPSC).
const src = fs.readFileSync(path.join("components", "tools", "ResizeKbBody.tsx"), "utf8");
const constant = (name: string) => src.match(new RegExp(`const ${name} = "([^"]+)"`))?.[1].split(" ") ?? [];

describe("ResizeKbTool: the result doesn't move the page", () => {
  it("phones: one full-width preview of fixed height, the result shown in it", () => {
    // Short enough that the photo and the button under it share a phone screen (28 Dec 2026).
    expect(constant("PHONE_PREVIEW_BOX")).toEqual(expect.arrayContaining(["aspect-[4/5]", "max-h-52", "w-full"]));
    expect(constant("PHONE_PREVIEW_IMG")).toEqual(expect.arrayContaining(["h-full", "w-full", "object-contain"]));
    expect(src).toContain("const smUp = useMinWidth(640);");
    expect(src).toMatch(/\{!smUp \? \(/);
    expect(src).toContain('src={result && phoneView === "after" ? result.url : before.url}');
    // Before / After switch sits on the label line, which has the same height either way.
    expect(src).toContain('<div className="mb-1 flex h-10 items-center justify-center gap-2">');
    expect(src).toContain("aria-pressed={phoneView === v}");
  });

  it("wider screens: Before and After side by side from the start, in fixed-height boxes", () => {
    expect(constant("PREVIEW_BOX")).toEqual(expect.arrayContaining(["aspect-[4/5]", "max-h-64", "w-full"]));
    expect(constant("PREVIEW_IMG")).toEqual(expect.arrayContaining(["h-full", "w-full", "object-contain"]));
    expect(src).toMatch(/\) : \(\s*<div className="grid grid-cols-2 gap-3">/);
    expect(src).not.toContain('result ? "grid grid-cols-2 gap-3" : undefined');
    expect(src).not.toContain('className="max-h-[320px] w-auto rounded-md"');
  });

  it("holds the result's space from the tap on Compress", () => {
    expect(src).toMatch(/\{\(busy \|\| held \|\| result\) && \(\s*<div className="min-h-\[470px\] sm:min-h-\[384px\]">/);
  });

  it("keeps the Compress button's width while it runs, with a named spinner", () => {
    expect(src).toContain('<span className={busy || held ? "invisible" : undefined}>{actionLabel}</span>');
    expect(src).toMatch(/animate-spin" strokeWidth=\{1\.75\} role="img" aria-label="Compressing"/);
  });
});
