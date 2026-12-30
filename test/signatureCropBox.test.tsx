/**
 * The crop box a visitor starts with has to hold the whole signature. Judged by
 * darkness, it left out thin underlines and the ends of flourishes, and a file
 * downloaded without touching the box was missing them (30 Dec 2026).
 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { picture, usePixelCanvas } from "./helpers/pixelCanvas";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ image: null as unknown, push: vi.fn(), saved: vi.fn(), reads: null as null | (() => Promise<unknown>) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push }), usePathname: () => "/" }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), deviceClass: () => "phone" }));
vi.mock("@/lib/heic", () => ({ ensureDecodable: async (f: File) => f }));
vi.mock("@/lib/download", () => ({ downloadBlob: h.saved }));
vi.mock("@/lib/pipeline", async (original) => ({
  ...(await original<object>()),
  loadImageFromFile: async () => {
    const image = h.image as HTMLCanvasElement;
    return { image, size: { width: image.width, height: image.height }, url: "blob:x" };
  },
}));
vi.mock("@/lib/signatureRead", async (original) => {
  const real = await original<typeof import("@/lib/signatureRead")>();
  return { ...real, readSignature: vi.fn(real.readSignature) };
});

import { readSignature } from "@/lib/signatureRead";
import { SignatureManualCropTool } from "@/components/tools/SignatureManualCropTool";
import { consumeWorkflowPayload } from "@/lib/workflowHandoff";
import { siteAnswers } from "./helpers/siteAnswers";

const W = 500;
const H = 300;
/** A name from x = 100 to 300, y = 90 to 150, and a thin underline from 100 to 420 at y = 200. */
const signed = (name: number, line: number) =>
  picture(W, H, (x, y) => {
    const inName = x >= 100 && x < 300 && Math.abs(y - 120 - 26 * Math.sin(x / 11)) < 4;
    const inLine = x >= 100 && x < 420 && y >= 200 && y < 202;
    const v = (inName ? name : inLine ? line : 205) + ((x * 7 + y * 13) % 5) - 2;
    return [v, v, v];
  });

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let encoded: HTMLCanvasElement[];

beforeEach(() => {
  siteAnswers();
  vi.mocked(readSignature).mockClear();
  h.push.mockReset();
  h.saved.mockReset();
  encoded = [];
  usePixelCanvas();
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, cb: BlobCallback) {
    encoded.push(this);
    cb(new Blob(["x"], { type: "image/png" }));
  });
  Element.prototype.scrollIntoView = () => {};
  URL.createObjectURL = () => "blob:result";
  URL.revokeObjectURL = () => {};
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.restoreAllMocks();
});

const button = (words: string) => [...box.querySelectorAll("button")].find((b) => b.textContent!.includes(words))!;
const press = (words: string) => act(async () => button(words).click());
async function choose(image: HTMLCanvasElement) {
  h.image = image;
  await act(async () => root.render(<SignatureManualCropTool />));
  const input = box.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { value: [new File(["x"], "s.jpg", { type: "image/jpeg" })], configurable: true });
  await act(async () => void input.dispatchEvent(new Event("change", { bubbles: true })));
}
const ready = () => vi.waitFor(() => expect(button("Download PNG").disabled).toBe(false), { timeout: 10_000 });
/** Rows and columns with ink, in the picture last made into a file. */
function ink(limit: number) {
  const c = encoded.at(-1)!;
  const { data } = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
  const at = (x: number, y: number) => data[(y * c.width + x) * 4 + 3] > 20 && data[(y * c.width + x) * 4] < limit;
  const columns = Array.from({ length: c.width }, (_, x) => x).filter((x) => Array.from({ length: c.height }, (_, y) => y).some((y) => at(x, y)));
  const rows = Array.from({ length: c.height }, (_, y) => y).filter((y) => Array.from({ length: c.width }, (_, x) => x).some((x) => at(x, y)));
  return { width: columns.at(-1)! - columns[0], height: rows.at(-1)! - rows[0] };
}

it("holds the whole signature, its thin underline too, with some paper around it", async () => {
  await choose(signed(60, 90));
  await ready();
  await press("Download PNG");
  expect(h.saved).toHaveBeenCalledTimes(1);
  const file = encoded.at(-1)!;
  expect(ink(185).width).toBeGreaterThanOrEqual(318);
  expect(ink(185).height).toBeGreaterThan(105);
  expect(file.width).toBeGreaterThan(330);
  expect(file.width).toBeLessThan(380);
});

it("keeps pale ink when the paper is made white", async () => {
  await choose(signed(155, 205));
  await ready();
  await press("White");
  await press("Download PNG");
  expect(ink(220).width).toBeGreaterThan(190);
});

it("leaves a box the visitor set while it was still looking", async () => {
  await choose(signed(60, 150));
  // The search has not come back yet.
  await press("Whole image");
  await act(async () => new Promise((r) => setTimeout(r, 1500)));
  await press("Download PNG");
  expect(encoded.at(-1)!.width).toBe(W);
  await press("Auto-detect");
  await vi.waitFor(async () => {
    await press("Download PNG");
    expect(encoded.at(-1)!.width).toBeLessThan(380);
  });
});

it("shows that it is looking, and goes on after a tap on the picture", async () => {
  await choose(signed(60, 90));
  expect(readSignature).not.toHaveBeenCalled();
  expect(box.textContent).toContain("Processing signature…");
  const canvas = box.querySelector("canvas")!;
  canvas.setPointerCapture = () => {};
  const tap = (type: string) => act(async () => void canvas.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: 5, clientY: 5 })));
  await tap("pointerdown");
  await tap("pointerup");
  await ready();
  expect(box.textContent).not.toContain("Processing signature…");
  await press("Download PNG");
  expect(encoded.at(-1)!.width).toBeGreaterThan(330);
});

it("still finds the signature when that part of the tool can't be loaded", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(readSignature).mockImplementationOnce(() => { throw new Error("Loading chunk 5 failed."); });
  await choose(signed(40, 60));
  await ready();
  await press("Download PNG");
  expect(ink(185).width).toBeGreaterThan(195);
  expect(encoded.at(-1)!.width).toBeLessThan(W);
});

it("says so when a file can't be made, instead of doing nothing", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await choose(signed(60, 150));
  await ready();
  vi.mocked(readSignature).mockImplementation(() => { throw new Error("Loading chunk 5 failed."); });
  await press("White");
  await press("Download PNG");
  expect(box.querySelector('[role="alert"]')!.textContent).toContain("Check your connection");
  expect(h.saved).not.toHaveBeenCalled();
});

it("gives no blank file when there is no ink in the box", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await choose(signed(205, 205));
  await ready();
  expect(box.textContent).toContain("Couldn't auto-detect the ink");
  await press("White");
  await press("Download PNG");
  expect(box.querySelector('[role="alert"]')!.textContent).toContain("Couldn't find a signature");
  expect(h.saved).not.toHaveBeenCalled();
});

it("hands the cropped signature on to the signature resizer", async () => {
  await choose(signed(60, 150));
  await ready();
  await press("Resize Signature");
  await vi.waitFor(() => expect(h.push).toHaveBeenCalledWith("/tools/signature-resize/"));
  expect(consumeWorkflowPayload(["signature"])).toMatchObject({ filename: "signature-cropped.png" });
});
