/**
 * Print sheet: at 2 x 2 inch a 3:4 portrait was cut from its middle, and six photos were
 * printed without the hair. Download stood 1,900 px down a phone, below every setting
 * (30 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const h = vi.hoisted(() => ({ measure: vi.fn(), size: { width: 900, height: 1200 } }));
vi.mock("next/navigation", () => ({ usePathname: () => "/tools/print-sheet/" }));
vi.mock("@/lib/measureFace", () => ({ measureFace: h.measure }));
vi.mock("@/lib/download", () => ({ downloadBlob: vi.fn(), shareFile: vi.fn() }));
vi.mock("@/lib/jpegDensity", () => ({ setBlobDensityDpi: async (blob: Blob) => blob }));
vi.mock("cropperjs/dist/cropper.css", () => ({}));
const setData = vi.fn();
vi.mock("react-cropper", () => ({
  Cropper: React.forwardRef(function Fake({ ready }: { ready: () => void }, ref) {
    React.useImperativeHandle(ref, () => ({ cropper: { setData } }));
    return <button onClick={ready}>box is ready</button>;
  }),
}));
vi.mock("@/components/tools/ImageToolShell", () => ({
  ImageToolShell: ({ children }: { children: (s: unknown, reset: () => void) => React.ReactNode }) => {
    const [source] = React.useState({ image: { tag: "photo" }, size: h.size, url: "blob:x", file: new File([], "a.jpg"), pickedAt: 0 });
    return <>{children(source, () => {})}</>;
  },
}));

import { PrintSheetTool } from "@/components/tools/PrintSheetTool";

/** The hair starts 40 px from the top of a 900 x 1200 photo. */
const head = { left: 300, right: 600, top: 40, bottom: 420 };
let drawn: number[][];
let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const button = (name: string) => [...box.querySelectorAll("button")].find((b) => b.textContent!.includes(name))!;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 120)); });
const tap = async (name: string) => { await act(async () => button(name).click()); };
const open = async () => { await act(async () => root.render(<PrintSheetTool />)); await settle(); };
/** The part of the photo in the downloaded sheet. */
const downloaded = async () => {
  drawn.length = 0;
  await tap("Download JPG");
  await settle();
  const [sx, sy, sw, sh] = drawn.at(-1)!;
  return { sx, sy, sw, sh };
};

beforeEach(() => {
  h.size = { width: 900, height: 1200 };
  h.measure.mockReset().mockResolvedValue({ state: "measured", faces: 1, coverage: 0.1, cut: false, head });
  drawn = [];
  setData.mockReset();
  HTMLCanvasElement.prototype.getContext = vi.fn(() => new Proxy({ filter: "none" } as Record<string, unknown>, {
    get: (ctx, k) => (k === "drawImage" ? (_: unknown, ...a: number[]) => { if (a.length > 4) drawn.push(a); } : ctx[k as string] ?? (() => {})),
  })) as never;
  HTMLCanvasElement.prototype.toDataURL = vi.fn(() => "data:,");
  HTMLCanvasElement.prototype.toBlob = function (done) { done(new Blob(["x"])); };
  Element.prototype.scrollIntoView = vi.fn();
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
});

it("keeps the whole head when 2 x 2 inch cuts the photo", async () => {
  await open();
  await tap("2 × 2 inch");
  await settle();
  const part = await downloaded();
  expect(part.sw / part.sh).toBeCloseTo(1, 2);
  expect(part.sy).toBeLessThanOrEqual(head.top);
  expect(part.sy + part.sh).toBeGreaterThanOrEqual(head.bottom);
  // The crop box opens on what the sheet shows.
  await tap("Crop photo");
  Element.prototype.scrollIntoView = vi.fn();
  await tap("box is ready");
  // It opens at the top, two phone screens above its button.
  expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  expect(setData).toHaveBeenCalledWith({ x: part.sx, y: part.sy, width: part.sw, height: part.sh });
});

it("gives nothing to download until the head has been looked for", async () => {
  let found!: (f: unknown) => void;
  h.measure.mockReturnValue(new Promise((r) => { found = r; }));
  await open();
  expect(button("Download JPG").disabled).toBe(true);
  expect(button("Download PDF").disabled).toBe(true);
  expect(box.textContent).toContain("Finding your face…");
  await act(async () => found({ state: "noFace" }));
  await settle();
  expect(button("Download JPG").disabled).toBe(false);
  expect(box.textContent).not.toContain("Finding your face…");
  expect(box.textContent).toContain("Check that your whole head shows.");
});

it("doesn't look for a face in a photo that fits already", async () => {
  h.size = { width: 700, height: 900 };
  await open();
  expect(h.measure).not.toHaveBeenCalled();
  expect(await downloaded()).toEqual({ sx: 0, sy: 0, sw: 700, sh: 900 });
});

it("has Download right under the sheet, before the settings", async () => {
  await open();
  expect(button("Download JPG").compareDocumentPosition(button("A4 (210")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
