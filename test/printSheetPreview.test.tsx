/**
 * The India form photo offered "6 photos on one sheet (PDF)" with no picture
 * of the sheet, while the country makers showed one (owner, 15 Dec 2026).
 * Both now draw it with the same component, from the PDF's own placements.
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { maxCopiesPerSheet } from "@/lib/printSheet";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/passport-photo/" }));
const h = vi.hoisted(() => ({ find: vi.fn(), white: vi.fn(), compress: vi.fn() }));
vi.mock("@/lib/measureFace", () => ({ measureFace: h.find }));
vi.mock("@/lib/photoEdit", async (orig) => ({ ...(await orig<object>()), withWhiteBackground: h.white }));
vi.mock("@/lib/compress", async (orig) => ({ ...(await orig<object>()), compressToCap: h.compress }));
vi.mock("@/lib/imaging", async (orig) => ({
  ...(await orig<object>()),
  cropAndResizeToExact: vi.fn(async () => document.createElement("canvas")),
}));
vi.mock("@/components/tools/ImageToolShell", () => {
  const source = { image: {}, size: { width: 1000, height: 1400 }, url: "blob:x", file: new File([], "a.jpg") };
  return {
    PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    ImageToolShell: ({ children }: { children: (s: unknown) => React.ReactNode }) => <>{children(source)}</>,
  };
});

import { PrintSheetPreview } from "@/components/tool/PrintSheetPreview";
import { FormPhotoTool } from "@/components/tools/FormPhotoTool";
import { preloadResizeKbBody } from "@/components/tools/LazyResizeKbBody";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const tiles = () => [...box.querySelectorAll<HTMLElement>('[role="img"] > div')];
const filled = () => tiles().filter((t) => t.style.backgroundImage);

beforeEach(async () => {
  await preloadResizeKbBody();
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  HTMLCanvasElement.prototype.toDataURL = vi.fn(() => "data:image/jpeg;base64,x");
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage() {} })) as never;
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.restoreAllMocks();
});

describe("the print sheet preview", () => {
  const photoMm = { width: 35, height: 45 };
  const canvas = () => document.createElement("canvas");

  it("draws a full sheet, the same count the PDF holds", async () => {
    await act(async () => root.render(<PrintSheetPreview canvas={canvas()} photoMm={photoMm} paperSize="4x6" label="sheet" />));
    expect(filled()).toHaveLength(maxCopiesPerSheet(photoMm, { paperSize: "4x6" }));
    await act(async () => root.render(<PrintSheetPreview canvas={canvas()} photoMm={photoMm} paperSize="a4" label="sheet" />));
    expect(filled()).toHaveLength(maxCopiesPerSheet(photoMm, { paperSize: "a4" }));
  });

  it("shows unused slots as empty outlines", async () => {
    await act(async () => root.render(<PrintSheetPreview canvas={canvas()} photoMm={photoMm} paperSize="4x6" copies={2} label="sheet" />));
    expect(filled()).toHaveLength(2);
    expect(tiles().length).toBeGreaterThan(2);
  });
});

describe("the India form photo's print copies", () => {
  beforeEach(() => {
    h.find.mockReset().mockResolvedValue({ state: "measured", head: { left: 400, right: 600, top: 300, bottom: 580 }, coverage: 0.04, cut: false, faces: 1 });
    h.white.mockReset().mockResolvedValue(document.createElement("canvas"));
    h.compress.mockReset().mockResolvedValue({
      blob: new Blob(["x"]), bytes: 50_000, width: 413, height: 531, quality: 0.9, scale: 1, underCap: true, qualityReduced: false,
    });
    URL.createObjectURL = vi.fn(() => "blob:r");
    URL.revokeObjectURL = vi.fn();
    window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
    Element.prototype.scrollIntoView = vi.fn();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("shows the sheet before it is downloaded, and follows the paper", async () => {
    await act(async () => root.render(<FormPhotoTool />));
    await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
    const sheet = box.querySelector('[role="img"]');
    expect(sheet?.getAttribute("aria-label")).toBe("Print sheet preview, 4×6 inch photo paper");
    expect(filled()).toHaveLength(6);
    const paper = box.querySelector<HTMLSelectElement>('select[aria-label="Paper size"]')!;
    await act(async () => {
      paper.value = "a4";
      paper.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(filled()).toHaveLength(maxCopiesPerSheet({ width: 35, height: 45 }, { paperSize: "a4" }));
  });
});
