/**
 * On a phone the result lands below the preview, out of sight: the owner,
 * testing the 24 Dec release on an iPhone, had to scroll to find the download
 * button (12 Dec 2026). The tool brings it into view and focuses it.
 */
import * as React from "react";
import fs from "node:fs";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { compress } = vi.hoisted(() => ({ compress: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));
vi.mock("@/lib/compress", async (orig) => ({ ...(await orig<object>()), compressToCap: compress }));
vi.mock("@/lib/imaging", async (orig) => ({ ...(await orig<object>()), imageToCanvas: vi.fn(() => ({ width: 9, height: 9 })) }));
vi.mock("@/components/tools/ImageToolShell", () => {
  const source = { image: {}, size: { width: 90, height: 90 }, url: "blob:x", file: new File([], "a.jpg") };
  return { PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>, ImageToolShell: ({ children }: { children: (s: unknown) => React.ReactNode }) => <>{children(source)}</> };
});
vi.mock("@/components/tools/FaceCoverageCheck", () => ({
  FaceCoverageCheck: ({ onFinding, onCropChange }: {
    onFinding: (line: object) => void;
    onCropChange: (c: object) => void;
  }) => {
    React.useEffect(() => onFinding({ label: "Face size", value: "about 6%", ok: false }), [onFinding]);
    return <button onClick={() => onCropChange({ x: 0, y: 0, width: 5, height: 5 })}>Crop closer</button>;
  },
}));

import { ResizeKbTool } from "@/components/tools/ResizeKbTool";
import { preloadResizeKbBody } from "@/components/tools/LazyResizeKbBody";

const done = {
  blob: new Blob(["x"]), bytes: 50_000, width: 9, height: 9, quality: 0.9, scale: 1, underCap: true, qualityReduced: false,
};
const scrolled: { el: Element; opts?: boolean | ScrollIntoViewOptions }[] = [];
let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const tap = (name: string) =>
  act(async () => { [...box.querySelectorAll("button")].find((b) => b.textContent?.includes(name))!.click(); });

beforeAll(preloadResizeKbBody);
beforeEach(async () => {
  compress.mockReset();
  URL.createObjectURL = vi.fn(() => "blob:r");
  URL.revokeObjectURL = vi.fn();
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element, opts?: boolean | ScrollIntoViewOptions) {
    scrolled.push({ el: this, opts });
  };
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
  HTMLCanvasElement.prototype.toDataURL = vi.fn(() => "data:,");
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  await act(async () => root.render(<ResizeKbTool defaultKb={200} faceCoverage={{ min: 0.75, authority: "UPSC" }} requirementLabel="UPSC" />));
  await tick();
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
});

describe("ResizeKbTool once the result is in", () => {
  it("brings the download button into view and focuses it", async () => {
    compress.mockResolvedValue(done);
    await tap("Compress to size");
    await tick();
    const download = [...box.querySelectorAll("button")].find((b) => b.textContent?.includes("Download JPG"))!;
    expect(scrolled.map((s) => s.el)).toContain(download.parentElement);
    expect(scrolled.at(-1)!.opts).toMatchObject({ block: "nearest" });
    expect(document.activeElement).toBe(download);
  });

  it("keeps the button clear of the anchor ad and the header", () => {
    const src = fs.readFileSync("components/tools/ResizeKbBody.tsx", "utf8");
    expect(src).toMatch(/const DOWNLOAD_ROW = "[^"]*\bscroll-mb-40\b[^"]*\bscroll-mt-20\b/);
    expect(src).toContain("<div ref={downloadRow} className={DOWNLOAD_ROW}>");
  });

  it("leaves focus where the visitor moved it while compressing", async () => {
    let finish!: (v: typeof done) => void;
    compress.mockReturnValue(new Promise((r) => (finish = r)));
    await tap("Compress to size");
    const other = box.appendChild(document.createElement("input"));
    other.focus();
    await act(async () => finish(done));
    await tick();
    expect(document.activeElement).toBe(other);
  });

  it("doesn't move the page for a result that was dropped", async () => {
    let finish!: (v: typeof done) => void;
    compress.mockReturnValue(new Promise((r) => (finish = r)));
    await tap("Compress to size");
    await tap("Crop closer");
    await act(async () => finish(done));
    await tick();
    expect(scrolled.filter((s) => s.el.textContent?.includes("Download JPG"))).toHaveLength(0);
  });
});
