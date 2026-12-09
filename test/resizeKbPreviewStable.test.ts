import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// ResizeKbTool (/tools/resize-kb/ and every exam page's photo resizer): the
// preview keeps one height before and after "Compress to size". The single
// preview split into Before / After halves whose narrower images came out
// shorter, so everything below jumped up: layout shift 0.259 at 390 x 844 and
// 0.18 on laptops on /exam-requirements/driving-licence/ (9 Dec 2026).
const src = fs.readFileSync(path.join("components", "tools", "ResizeKbTool.tsx"), "utf8");

describe("ResizeKbTool: preview height doesn't change when the result arrives", () => {
  it("gives the preview image a fixed height and fits the photo inside it", () => {
    const m = src.match(/const PREVIEW_IMG = "([^"]+)"/);
    expect(m).not.toBeNull();
    const cls = m![1].split(" ");
    expect(cls).toEqual(expect.arrayContaining(["h-48", "sm:h-80", "object-contain", "max-w-full"]));
    expect(cls.some((c) => c.startsWith("max-h-"))).toBe(false);
  });

  it("uses that box for both the original and the result", () => {
    expect(src.match(/className=\{PREVIEW_IMG\}/g)).toHaveLength(2);
    expect(src).not.toContain('className="max-h-[320px] w-auto rounded-md"');
  });

  it("shows Before / After side by side from the start, with an empty After box", () => {
    expect(src).toContain('<div className="grid grid-cols-2 gap-3">');
    expect(src).not.toContain('result ? "grid grid-cols-2 gap-3" : undefined');
    expect(src).toMatch(/\{result \? \([\s\S]{0,160}alt="Compressed result"[\s\S]{0,120}\) : \([\s\S]{0,80}\$\{PREVIEW_IMG\} flex aspect-\[3\/4\]/);
  });

  it("keeps the Compress button's width while it runs", () => {
    expect(src).toContain('<span className={busy ? "invisible" : undefined}>Compress to size</span>');
  });
});
