/**
 * /tools/photo-with-name-date/: a photo kept whole, and text printed on the
 * photo itself, for people who want a name or date on any photo. Exam and
 * passport sizes keep their crop and white strip.
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  size: { width: 1600, height: 1200 },
  draft: null as { examId: string } | null,
  cropper: { setAspectRatio: vi.fn(), getCroppedCanvas: vi.fn(() => null) },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));
vi.mock("@/lib/workflowHandoff", async (orig) => ({ ...(await orig<object>()), getExamWorkflowDraft: () => h.draft }));
vi.mock("cropperjs/dist/cropper.css", () => ({}));
vi.mock("react-cropper", async () => {
  const R = await import("react");
  return {
    Cropper: R.forwardRef(function FakeCropper({ ready }: { ready: () => void }, ref) {
      R.useImperativeHandle(ref, () => ({ cropper: h.cropper }));
      return R.createElement("button", { onClick: ready }, "cropper ready");
    }),
  };
});
vi.mock("@/components/tools/ImageToolShell", () => ({
  PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  ImageToolShell: ({ children }: { children: (s: unknown) => React.ReactNode }) => (
    <>{children({ image: {}, size: h.size, url: "blob:x", file: new File([], "a.jpg") })}</>
  ),
}));

import { NameDatePhotoTool, drawNameDateStrip } from "@/components/tools/NameDatePhotoTool";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const mount = (props = {}) => act(async () => root.render(<NameDatePhotoTool {...props} />));
const tap = (name: string) =>
  act(async () => [...box.querySelectorAll("button")].find((b) => b.textContent === name)!.click());
const size = () => box.querySelector<HTMLSelectElement>("#name-date-preset")!;
const pick = (id: string) =>
  act(async () => {
    size().value = id;
    size().dispatchEvent(new Event("change", { bubbles: true }));
  });

const download = () => [...box.querySelectorAll("button")].find((b) => b.textContent?.includes("Download"))!;

beforeEach(() => {
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
  vi.clearAllMocks();
  h.size = { width: 1600, height: 1200 };
  h.draft = null;
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
});

describe("which size the tool opens with", () => {
  it("keeps a wide photo whole", async () => {
    await mount();
    expect(size().value).toBe("whole");
    expect(box.textContent).not.toContain("cropper ready");
    expect(download().disabled).toBe(false);
  });

  it("keeps the exam size for an upright photo", async () => {
    h.size = { width: 900, height: 1200 };
    await mount();
    expect(size().value).not.toBe("whole");
    expect(download().disabled).toBe(true);
    await tap("cropper ready");
    expect(download().disabled).toBe(false);
  });

  it("keeps the exam a page or the Exam Kit asked for", async () => {
    await mount({ defaultPresetId: "appsc" });
    expect(size().value).toBe("appsc");
  });

  it("drops the crop box for a whole photo, and waits for it again after", async () => {
    h.size = { width: 900, height: 1200 };
    await mount();
    await tap("cropper ready");
    await pick("whole");
    expect(box.textContent).not.toContain("cropper ready");
    expect(download().disabled).toBe(false);
    await pick("passport-35x45");
    expect(download().disabled).toBe(true);
  });
});

describe("in an Exam Kit visit", () => {
  // The kit crops to its exam's shape: text at the edge of a wide photo was cut
  // off while the kit said "size OK".
  const offered = () => [...size().options].map((o) => o.value);

  it("offers only that exam's size", async () => {
    h.draft = { examId: "kerala-psc" };
    await mount();
    expect(box.textContent).toContain("cropper ready");
    expect(offered()).toEqual(["kerala-psc"]);
    expect(box.textContent).not.toContain("On the photo");
  });

  it("offers no free shape for an exam with no size here", async () => {
    h.draft = { examId: "upsc" };
    await mount();
    expect(box.textContent).toContain("cropper ready");
    expect(offered()).toContain("passport-35x45");
    expect(offered()).not.toContain("whole");
    expect(offered()).not.toContain("custom");
  });
});

describe("where the text goes", () => {
  it("offers the photo itself only when no form sets the size", async () => {
    await mount();
    expect(box.textContent).toContain("On the photo");
    await tap("On the photo");
    expect(box.textContent).toContain("Text Size");
    for (const id of ["appsc", "passport-35x45"]) {
      await pick(id);
      expect(box.textContent).not.toContain("On the photo");
      expect(box.textContent).toContain("White Strip Height");
    }
  });

  const draw = (opts: object, frame = {}) => {
    const ctx = {
      fillRect: vi.fn(), drawImage: vi.fn(), beginPath() {}, moveTo() {}, lineTo() {}, stroke: vi.fn(),
      strokeText: vi.fn(), fillText: vi.fn(), measureText: (t: string) => ({ width: t.length * 10 }),
    };
    const spy = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
    const { canvas, smallestFontPx } = drawNameDateStrip(
      { width: 1600, height: 1200, ...frame } as HTMLCanvasElement,
      { name: "Ravi", date: "10/12/2026", stripHeightPercent: 15, ...opts },
    );
    spy.mockRestore();
    return { canvas, ctx, smallestFontPx };
  };

  it("adds a strip below by default", () => {
    const { canvas, ctx } = draw({});
    expect([canvas.width, canvas.height]).toEqual([1600, 1380]);
    expect(ctx.strokeText).not.toHaveBeenCalled();
  });

  it.each(["left", "center", "right"] as const)("prints on the photo at the %s, inside it, with no strip", (onPhoto) => {
    const { canvas, ctx } = draw({ onPhoto });
    expect([canvas.width, canvas.height]).toEqual([1600, 1200]);
    expect(ctx.drawImage.mock.calls[0].slice(1)).toEqual([0, 0, 1600, 1200]);
    expect(ctx.strokeText).toHaveBeenCalledTimes(2);
    for (const [, x, y] of ctx.fillText.mock.calls) {
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(1600);
      expect(y).toBeGreaterThan(900);
      expect(y).toBeLessThan(1200);
    }
  });

  it("stays on a very long, thin photo", () => {
    const { ctx } = draw({ onPhoto: "right" }, { width: 6000, height: 150 });
    for (const [, , y] of ctx.fillText.mock.calls) {
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(150);
    }
  });

  it("reports the size of its smallest text", () => {
    expect(draw({}).smallestFontPx).toBeGreaterThan(8);
    expect(draw({}, { width: 100, height: 80 }).smallestFontPx).toBeLessThan(8);
    expect(draw({ name: "", date: "" }).smallestFontPx).toBe(Infinity);
  });
});
