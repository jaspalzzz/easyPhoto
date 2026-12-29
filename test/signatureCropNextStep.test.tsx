/**
 * The next step under Signature Crop is loaded with the first photo, to keep the
 * page light. A connection lost by then must not take the crop tool with it.
 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { picture, usePixelCanvas } from "./helpers/pixelCanvas";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const saved = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/" }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), deviceClass: () => "phone" }));
vi.mock("@/lib/heic", () => ({ ensureDecodable: async (f: File) => f }));
vi.mock("@/lib/download", () => ({ downloadBlob: saved }));
vi.mock("@/lib/pipeline", async (original) => ({
  ...(await original<object>()),
  loadImageFromFile: async () => ({
    image: picture(500, 300, (x, y) => (x >= 100 && x < 300 && Math.abs(y - 120 - 26 * Math.sin(x / 11)) < 4 ? [50, 50, 50] : [205, 205, 205])),
    size: { width: 500, height: 300 },
    url: "blob:x",
  }),
}));
vi.mock("@/components/site/WorkflowNextSteps", () => {
  throw new Error("Loading chunk 7 failed.");
});

it("still saves the crop when the next step can't be loaded", async () => {
  const { SignatureManualCropTool } = await import("@/components/tools/SignatureManualCropTool");
  vi.spyOn(console, "error").mockImplementation(() => {});
  usePixelCanvas();
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(new Blob(["x"], { type: "image/png" })));
  Element.prototype.scrollIntoView = () => {};
  URL.createObjectURL = () => "blob:result";
  URL.revokeObjectURL = () => {};
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  await act(async () => root.render(<SignatureManualCropTool />));
  const input = box.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { value: [new File(["x"], "s.jpg", { type: "image/jpeg" })] });
  await act(async () => void input.dispatchEvent(new Event("change", { bubbles: true })));
  const download = () => [...box.querySelectorAll("button")].find((b) => b.textContent!.includes("Download PNG"))!;
  await vi.waitFor(() => expect(download().disabled).toBe(false), { timeout: 10_000 });
  await act(async () => download().click());
  expect(saved).toHaveBeenCalledTimes(1);
  act(() => root.unmount());
});
