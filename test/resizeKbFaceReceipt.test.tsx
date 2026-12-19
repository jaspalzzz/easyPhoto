/**
 * ResizeKbTool hands the face finding to its receipt, and drops a compression
 * that finishes after the crop changed: its file would be the uncropped photo
 * under a receipt describing the cropped one (reproduced 10 Dec 2026).
 */
import * as React from "react";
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
  // jsdom has no scrolling; the tool brings the download button into view.
  Element.prototype.scrollIntoView = vi.fn();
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

describe("ResizeKbTool with a face rule", () => {
  it("shows the failed face check on the receipt", async () => {
    compress.mockResolvedValue(done);
    await tap("Compress to size");
    await tick();
    expect(box.textContent).toContain("about 6%");
    expect(box.textContent).not.toContain("No measurable issues");
  });

  it("drops a compression that finishes after the crop changed", async () => {
    let finish!: (r: typeof done) => void;
    compress.mockReturnValue(new Promise((r) => (finish = r)));
    await tap("Compress to size");
    expect(compress).toHaveBeenCalled();
    await tap("Crop closer");
    await act(async () => finish(done));
    await tick();
    expect(box.textContent).not.toContain("Download JPG");
  });
});
