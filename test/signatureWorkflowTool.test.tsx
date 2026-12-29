/**
 * What Resize Signature, Signature Cleaner and Signature Background Remover
 * do with one signature, with the pixel work replaced by stand-ins.
 *
 * The eraser on Resize Signature removed one dot per drag: every dot made the
 * whole signature again, and the "Processing" box took the picture away from
 * under the finger.
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ToolSource } from "@/components/tools/ImageToolShell";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ clean: vi.fn(), source: null as unknown, alpha: 255, crop: null as null | [number, number], exact: vi.fn(), cap: vi.fn() }));
vi.mock("@/components/tools/ImageToolShell", () => ({
  ImageToolShell: ({ children }: { children: (s: unknown) => React.ReactNode }) => <>{children(h.source)}</>,
  PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/site/WorkflowNextSteps", () => ({ WorkflowNextSteps: () => null }));
vi.mock("@/lib/paperFlatten", () => ({ whitenedPaperCopy: () => document.createElement("canvas") }));
vi.mock("@/lib/imaging", async (orig) => ({
  ...(await orig<object>()),
  fitToExactFrame: h.exact,
  pngUnderKb: h.cap,
}));
vi.mock("@/lib/signature", async (orig) => ({
  ...(await orig<object>()),
  whiteToTransparent: h.clean,
  trimToContent: (c: HTMLCanvasElement) => ({
    canvas: h.crop ? Object.assign(document.createElement("canvas"), { width: h.crop[0], height: h.crop[1] }) : c,
    bbox: {},
  }),
  countStackedSignatures: () => 1,
  alphaRowHits: () => [],
}));

import { SignatureWorkflowTool } from "@/components/tools/SignatureWorkflowTool";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const lines: Array<[number, number, number, number]> = [];
const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

beforeEach(() => {
  lines.length = 0;
  h.alpha = 255;
  h.crop = null;
  h.exact.mockReset().mockImplementation(async (_c, width: number, height: number) => Object.assign(document.createElement("canvas"), { width, height }));
  h.cap.mockReset().mockImplementation(async (canvas: HTMLCanvasElement) => ({ canvas, blob: new Blob(["x"]), underCap: true }));
  h.clean.mockReset().mockImplementation(() => Object.assign(document.createElement("canvas"), { width: 400, height: 200 }));
  h.source = { image: {}, size: { width: 400, height: 200 }, url: "blob:s", file: new File(["x"], "s.png") } as unknown as ToolSource;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    let from: [number, number] = [0, 0];
    const full = this.width === 400;
    return new Proxy({
      moveTo(x: number, y: number) { from = [x, y]; },
      lineTo(x: number, y: number) { if (full) lines.push([...from, x, y]); },
      getImageData: (_x: number, _y: number, w: number, hh: number) => ({ data: new Uint8ClampedArray(w * hh * 4).fill(h.alpha), width: w, height: hh }),
    } as Record<string, unknown>, { get: (t, k: string) => t[k] ?? (() => {}), set: () => true });
  } as never);
  HTMLCanvasElement.prototype.toBlob = function (done) { done(new Blob(["x"], { type: "image/png" })); };
  HTMLElement.prototype.scrollIntoView = () => {};
  HTMLCanvasElement.prototype.toDataURL = () => "data:image/png;base64,AA";
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, width: 200, height: 100 } as DOMRect);
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.restoreAllMocks();
});

const show = async (props: object = {}) => {
  await act(async () => root.render(<SignatureWorkflowTool defaultTab="clean" {...props} />));
  await wait(400);
};
const type = (id: string, value: string) =>
  act(async () => {
    const el = box.querySelector<HTMLInputElement>(id)!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
const press = (name: string) =>
  act(async () => [...box.querySelectorAll("button")].find((b) => b.textContent!.trim() === name)!.click());

it("erases the whole drag, keeps the picture while it moves, and makes the signature again once", async () => {
  await show();
  await act(async () => box.querySelector<HTMLButtonElement>("#sig-eraser-toggle")!.click());
  await wait(50);
  const picture = () => box.querySelector<HTMLImageElement>('img[alt="Processed signature preview"]');
  const img = picture()!;
  const before = h.clean.mock.calls.length;
  const mouse = (type: string, x: number, y: number) =>
    act(async () => { img.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y })); });
  await mouse("mousedown", 10, 10);
  await mouse("mousemove", 60, 10);
  await mouse("mousemove", 110, 10);
  await wait(30);
  expect(picture()).toBe(img);
  expect(h.clean.mock.calls.length).toBe(before);
  // Joined up, in the signature's own pixels (the picture is shown at half size).
  expect(lines).toEqual([[20, 20, 20, 20], [20, 20, 120, 20], [120, 20, 220, 20]]);
  await mouse("mouseup", 110, 10);
  await wait(50);
  expect(h.clean.mock.calls.length).toBe(before + 1);
});

// Pencil and thin pale ink came out nearly white, and a blank picture was
// offered as a finished file.
it("cuts pale ink again more carefully, stronger, and says it is faint", async () => {
  h.alpha = 100;
  await show();
  const last = h.clean.mock.calls.at(-1)![1];
  expect(last.threshold).toBe(240);
  expect(last.inkContrast).toBeCloseTo(2.3);
  expect(box.textContent).toContain("Your signature looks faint");
  expect(box.querySelector("#sig-download")).not.toBeNull();
});

it("offers no file when there is no signature", async () => {
  h.alpha = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
  await show();
  expect(box.textContent).toContain("Couldn't find a signature in this image");
  expect(box.querySelector("#sig-download")).toBeNull();
});

it("leaves solid ink to the usual cut", async () => {
  await show();
  expect(h.clean.mock.calls.every((c) => c[1].threshold === 200)).toBe(true);
  expect(box.textContent).not.toContain("looks faint");
});

// "Remove background" also shrank the picture under 20 KB nobody asked for.
it("keeps the full size until a KB size is asked for", async () => {
  await show({ defaultTab: "resize", keepFullSize: true });
  expect(h.cap).not.toHaveBeenCalled();
  expect(box.textContent).toContain("No limit");
  await type("#sig-resize-target-kb", "30");
  await wait(400);
  expect(h.cap).toHaveBeenCalledWith(expect.anything(), 30, expect.any(Number));
  expect(box.textContent).toContain("Under 30 KB");
});

// The photo's shape was used, so a cropped signature got wide white bands.
it("locks the shape of the cropped signature, and goes back to its size when emptied", async () => {
  h.crop = [360, 60];
  await show({ defaultTab: "resize" });
  await press("Exact Dimensions");
  await wait(100);
  await type("#sig-resize-width", "300");
  await wait(500);
  expect(h.exact.mock.calls.at(-1)!.slice(1, 3)).toEqual([300, 50]);
  await type("#sig-resize-width", "");
  await act(async () => box.querySelector("#sig-resize-width")!.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
  await wait(500);
  expect(h.exact.mock.calls.at(-1)!.slice(1, 3)).toEqual([360, 60]);
});

// Taking the picture and Download away for each new setting moved the settings
// 430 px up and back on a phone (29 Dec 2026).
it("keeps the last picture, with Download off, while a new setting is applied", async () => {
  await show({ defaultTab: "resize" });
  const picture = box.querySelector('img[alt="Processed signature preview"]')!;
  const download = () => box.querySelector<HTMLButtonElement>("#sig-download")!;
  expect(download().disabled).toBe(false);

  let finish!: () => void;
  const held = new Promise<void>((r) => { finish = r; });
  h.cap.mockImplementation(async (canvas: HTMLCanvasElement) => { await held; return { canvas, blob: new Blob(["xy"]), underCap: true }; });
  h.exact.mockImplementation(async (_c, width: number, height: number) => { await held; return Object.assign(document.createElement("canvas"), { width, height }); });
  await type("#sig-resize-target-kb", "30");
  // From the first key press: the work itself starts a moment later.
  expect(download().disabled).toBe(true);
  await wait(400);
  expect(box.contains(picture)).toBe(true);
  expect(download().disabled).toBe(true);
  expect(box.textContent).toContain("Processing signature");

  await act(async () => finish());
  await wait(50);
  expect(box.contains(picture)).toBe(true);
  expect(download().disabled).toBe(false);

  // It never comes back between the wait and the work: a press there saved the old file.
  const seen: boolean[] = [];
  const watch = new MutationObserver(() => seen.push(download().disabled));
  watch.observe(box, { subtree: true, attributes: true, childList: true, characterData: true });
  await type("#sig-resize-target-kb", "40");
  await wait(500);
  watch.disconnect();
  expect(seen.indexOf(true)).toBeGreaterThanOrEqual(0);
  expect(seen.join().replace(/^(false,)*/, "")).toMatch(/^(true,)+(false,?)+$/);
  expect(download().disabled).toBe(false);
}, 10_000);

it("switches Download off from the first move of an ink slider too", async () => {
  await show();
  const download = () => box.querySelector<HTMLButtonElement>("#sig-download")!;
  expect(download().disabled).toBe(false);
  await type('input[type="range"][id*="stroke"]', "1");
  expect(download().disabled).toBe(true);
  await wait(500);
  expect(download().disabled).toBe(false);
});
