/**
 * "Compress to 20 KB" under a finished passport photo opened an empty tool, and the
 * face-centring check drew its cross beside the face it had measured (29 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ push: vi.fn(), face: vi.fn(), rects: [] as number[][] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push }) }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), deviceClass: () => "desktop" }));
vi.mock("@/lib/compress", async (orig) => ({ ...(await orig<object>()), encode: async () => new Blob(["photo"], { type: "image/jpeg" }) }));
vi.mock("@/lib/jpegDensity", () => ({ setBlobDensityDpi: async (_: Blob, dpi: number) => new Blob([`photo at ${dpi} dpi`]) }));
vi.mock("@/lib/faceDetection", () => ({ detectFace: h.face, FaceModelLoadError: class extends Error {} }));

import { ExportPanel } from "@/components/tool/ExportPanel";
import { FaceCenteringTool } from "@/components/tools/FaceCenteringTool";
import { COUNTRY_SPECS } from "@/lib/countrySpecs";
import { consumeWorkflowPayload, WORKFLOW_GENERIC_IMAGE_KINDS } from "@/lib/workflowHandoff";
import { siteAnswers } from "./helpers/siteAnswers";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  siteAnswers();
  h.rects.length = 0;
  HTMLCanvasElement.prototype.getContext = vi.fn(() => new Proxy({}, {
    get: (_, k) => (k === "strokeRect" ? (...a: number[]) => h.rects.push(a) : vi.fn()),
    set: () => true,
  })) as never;
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("Image", class {
    onload?: () => void;
    naturalWidth = 1000;
    naturalHeight = 1000;
    set src(_: string) { queueMicrotask(() => this.onload?.()); }
  });
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.unstubAllGlobals();
});

it("takes the finished photo along to the size tool, with the DPI it prints at", async () => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 413, height: 531 });
  const preset = { canvas, dpi: 300, previewUrl: "", result: { output: { width: 413, height: 531 }, warnings: [], achieved: {} } } as never;
  await act(async () => root.render(<ExportPanel spec={COUNTRY_SPECS.india} print={preset} digital={preset} check={null} />));
  await act(async () => box.querySelector<HTMLAnchorElement>("#promo-compress-20kb")!.click());
  expect(h.push).toHaveBeenCalledWith("/tools/resize-kb/?target=20");
  // 531 px on 45 mm. It arrived at 72 dpi (30 Dec 2026).
  expect(consumeWorkflowPayload(WORKFLOW_GENERIC_IMAGE_KINDS)?.blob.size).toBe("photo at 300 dpi".length);
});

it("draws the box around the point the score is measured from", async () => {
  h.face.mockResolvedValue({ faceCenterX: 500, crownY: 200, chinY: 800, faceXSpan: { min: 350, max: 650 }, rollDeg: 0 });
  await act(async () => root.render(<FaceCenteringTool />));
  const input = box.querySelector<HTMLInputElement>("input[type=file]")!;
  Object.defineProperty(input, "files", { value: [new File(["x"], "a.jpg", { type: "image/jpeg" })] });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  const [x, , w] = h.rects.at(-1)!;
  expect(x + w / 2).toBe(500);
});
