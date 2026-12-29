/**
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

const h = vi.hoisted(() => ({ clean: vi.fn(), source: null as unknown }));
vi.mock("@/components/tools/ImageToolShell", () => ({
  ImageToolShell: ({ children }: { children: (s: unknown) => React.ReactNode }) => <>{children(h.source)}</>,
  PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/site/WorkflowNextSteps", () => ({ WorkflowNextSteps: () => null }));
vi.mock("@/lib/paperFlatten", () => ({ whitenedPaperCopy: () => document.createElement("canvas") }));
vi.mock("@/lib/signature", async (orig) => ({
  ...(await orig<object>()),
  whiteToTransparent: h.clean,
  trimToContent: (c: HTMLCanvasElement) => c,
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
  h.clean.mockReset().mockImplementation(() => Object.assign(document.createElement("canvas"), { width: 400, height: 200 }));
  h.source = { image: {}, size: { width: 400, height: 200 }, url: "blob:s", file: new File(["x"], "s.png") } as unknown as ToolSource;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    let from: [number, number] = [0, 0];
    const full = this.width === 400;
    return new Proxy({
      moveTo(x: number, y: number) { from = [x, y]; },
      lineTo(x: number, y: number) { if (full) lines.push([...from, x, y]); },
      getImageData: (_x: number, _y: number, w: number, hh: number) => ({ data: new Uint8ClampedArray(w * hh * 4), width: w, height: hh }),
    } as Record<string, unknown>, { get: (t, k: string) => t[k] ?? (() => {}), set: () => true });
  } as never);
  HTMLCanvasElement.prototype.toBlob = function (done) { done(new Blob(["x"], { type: "image/png" })); };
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

it("erases the whole drag, keeps the picture while it moves, and makes the signature again once", async () => {
  await act(async () => root.render(<SignatureWorkflowTool defaultTab="clean" />));
  await wait(400);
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
