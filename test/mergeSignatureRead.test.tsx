/**
 * The merged photo and signature, looked at as a picture: the whole signature
 * has to be in it. A pale one lost its second half, and blank paper gave a
 * finished file with an empty space and a Download button (30 Dec 2026).
 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { picture, usePixelCanvas } from "./helpers/pixelCanvas";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const next = vi.hoisted(() => ({ image: null as unknown }));
vi.mock("@/lib/heic", () => ({ ensureDecodable: async (file: File) => file }));
vi.mock("@/lib/pipeline", () => ({
  loadImageFromFile: async () => {
    const image = next.image as HTMLCanvasElement;
    return { image, size: { width: image.width, height: image.height }, url: "blob:image" };
  },
}));
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), deviceClass: () => "mobile" }));
vi.mock("@/components/site/WorkflowNextSteps", () => ({ WorkflowNextSteps: () => null }));
vi.mock("@/lib/signatureUpload", async (original) => {
  const real = await original<typeof import("@/lib/signatureUpload")>();
  return { ...real, signatureInk: vi.fn(real.signatureInk) };
});

import { signatureInk } from "@/lib/signatureUpload";
import { PhotoSignatureMergeTool } from "@/components/tools/PhotoSignatureMergeTool";

const W = 600;
const H = 300;
/** Pen strokes from x = 80 to 520 on paper that gets darker to the right. */
const paper = (ink: number | null) =>
  picture(W, H, (x, y) => {
    const stroke = x >= 80 && x < 520 && Math.abs(y - 150 - 50 * Math.sin(x / 18)) < 6;
    const v = (ink !== null && stroke ? ink : 210 - x / 12) + ((x * 7 + y * 13) % 5) - 2;
    return [v, v, v];
  });

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let made: HTMLCanvasElement[];

beforeEach(() => {
  made = [];
  usePixelCanvas();
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, cb: BlobCallback) {
    made.push(this);
    cb(new Blob(["x"], { type: "image/jpeg" }));
  });
  vi.stubGlobal("createImageBitmap", async () => ({ width: 1, height: 1, close: () => {} }));
  URL.createObjectURL = () => "blob:result";
  URL.revokeObjectURL = () => {};
  Element.prototype.scrollIntoView = () => {};
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  act(() => root.render(<PhotoSignatureMergeTool />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function pick(index: number, image: HTMLCanvasElement) {
  next.image = image;
  const input = container.querySelectorAll('input[type="file"]')[index] as HTMLInputElement;
  Object.defineProperty(input, "files", { value: [new File(["x"], "a.jpg", { type: "image/jpeg" })], configurable: true });
  await act(async () => void input.dispatchEvent(new Event("change", { bubbles: true })));
}

const download = () => [...container.querySelectorAll("button")].find((b) => /Download JPG/.test(b.textContent!));
const alert = () => container.querySelector('[role="alert"]')?.textContent ?? "";

it("keeps a pale signature whole, to its last stroke, and says it is faint", async () => {
  await pick(0, picture(120, 160, () => [90, 120, 200]));
  await pick(1, paper(152));
  await vi.waitFor(() => expect(download()).toBeDefined(), { timeout: 20_000 });
  // The ink under the photo (whose blue is far from grey): as wide for its height as on the paper.
  const merged = made.at(-1)!;
  const { data, width, height } = merged.getContext("2d")!.getImageData(0, 0, merged.width, merged.height);
  const box = { left: width, right: 0, top: height, bottom: 0 };
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i] > 252 || data[i + 2] - data[i] > 30) continue;
      box.left = Math.min(box.left, x);
      box.right = Math.max(box.right, x);
      box.top = Math.min(box.top, y);
      box.bottom = Math.max(box.bottom, y);
    }
  // 440 by 112 on the paper.
  expect((box.right - box.left) / (box.bottom - box.top)).toBeGreaterThan(3.5);
  expect(alert()).toContain("Your signature looks faint.");
}, 30_000);

it("asks for a signature when the paper is blank, and offers no file", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await pick(0, picture(120, 160, () => [90, 120, 200]));
  await pick(1, paper(null));
  await vi.waitFor(() => expect(alert()).toMatch(/signature/i), { timeout: 20_000 });
  expect(download()).toBeUndefined();
}, 30_000);

it("shows that it is merging before the signature is read, which holds a slow phone's page", async () => {
  let draw: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", (done: FrameRequestCallback) => draw.push(done));
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  await pick(0, picture(120, 160, () => [90, 120, 200]));
  vi.mocked(signatureInk).mockClear();
  await pick(1, paper(60));
  await vi.waitFor(() => expect(draw.length).toBeGreaterThan(0));
  await act(async () => void (await new Promise((done) => setTimeout(done, 100))));
  expect(container.textContent).toContain("Merging…");
  expect(signatureInk).not.toHaveBeenCalled();
  await vi.waitFor(() => {
    const now = draw;
    draw = [];
    now.forEach((done) => done(0));
    expect(download()).toBeDefined();
  }, { timeout: 20_000 });
  expect(signatureInk).toHaveBeenCalledTimes(1);
}, 30_000);
