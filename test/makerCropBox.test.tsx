/**
 * Fine-tune in the passport and visa makers. Opening it and pressing Apply without a move cut
 * the hair off a correct photo, the oval was drawn too small for every tall photo, and
 * Download saved the old crop while the new one was on the screen (30 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));

const PHOTO = { width: 1000, height: 1200 };
/** A stand-in for the crop box: 300 x 380 on the screen, and it reports what it was given. */
const box = vi.hoisted(() => ({
  props: {} as Record<string, unknown>,
  data: { x: 0, y: 0, width: 0, height: 0 },
  canvas: null as null | { width: number; left: number; top: number },
  frame: { width: 300, height: 380 },
}));
vi.mock("react-cropper", async () => {
  const { forwardRef, useImperativeHandle, useEffect } = await import("react");
  return {
    Cropper: forwardRef(function Cropper(props: Record<string, unknown>, ref) {
      box.props = props;
      useImperativeHandle(ref, () => ({
        cropper: {
          getImageData: () => ({ naturalWidth: 1000, naturalHeight: 1200 }),
          getContainerData: () => box.frame,
          getCropBoxData: () => ({ top: 10, left: 10, width: 200, height: 200 }),
          setCanvasData: (canvas: typeof box.canvas) => { box.canvas = canvas; },
          setData: (data: typeof box.data) => {
            // Held inside the photo, as the real one does in view mode 1.
            box.data = props.viewMode === 1 ? { x: Math.max(0, data.x), y: Math.max(0, data.y), width: 1000, height: 1000 } : { ...data };
          },
          getData: () => box.data,
        },
      }));
      useEffect(() => (props.ready as () => void)(), []); // eslint-disable-line react-hooks/exhaustive-deps
      return null;
    }),
  };
});

import { PhotoTool } from "@/components/tool/PhotoTool";
import { COUNTRY_SPECS, renderSpec } from "@/lib/countrySpecs";
import { computeCrop, targetHeadMm } from "@/lib/headPositioning";
import { useToolStore } from "@/store/useToolStore";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const applied = vi.fn(async () => {});
const shown = vi.fn();
const button = (text: string) => [...host.querySelectorAll("button")].find((b) => b.textContent!.trim() === text)!;
const press = (text: string) => act(async () => button(text).click());

/** A finished photo, whose automatic crop goes past its top and sides. */
async function finished(country: string, crop = { sx: -150, sy: -100, sw: 1300, sh: 1300 }) {
  const canvas = Object.assign(document.createElement("canvas"), { width: 600, height: 600 });
  const result = { crop, output: { width: 600, height: 600 }, dpi: 300, warnings: [], achieved: { headPercentOfFrame: 60, upscale: 1 } };
  const preset = { canvas, dpi: 300, previewUrl: "blob:p", result } as never;
  await act(async () => root.render(<PhotoTool spec={COUNTRY_SPECS[country]!} />));
  await act(async () => useToolStore.setState({
    status: "ready", print: preset, digital: preset, segmented: true, compositeUrl: "blob:c", sourceUrl: "blob:s", sourceSize: PHOTO, applyManualCrop: applied,
  }));
}
async function openCropBox() {
  await press("Fine-tune");
  await vi.waitFor(() => act(async () => expect(button("Apply crop")).toBeTruthy()));
}

beforeAll(() => import("@/components/tool/Editor"));
beforeEach(() => {
  applied.mockClear();
  shown.mockClear();
  Element.prototype.scrollIntoView = shown;
  box.canvas = null;
  box.frame = { width: 300, height: 380 };
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("the crop box", () => {
  it("comes onto the screen, over a finished photo and over one without a face", async () => {
    // On an iPhone it opened above the screen, behind the header (30 Dec 2026).
    await finished("us");
    await openCropBox();
    expect((shown.mock.contexts.at(-1) as Element).contains(button("Apply crop"))).toBe(true);
    await press("Cancel");
    await act(async () => useToolStore.setState({ status: "error", errorKind: "no-face", error: "No face detected." }));
    shown.mockClear();
    await press("Crop to your face & retry");
    await vi.waitFor(() => act(async () => expect(button("Apply crop")).toBeTruthy()));
    expect((shown.mock.contexts.at(-1) as Element).contains(button("Apply crop"))).toBe(true);
  });

  it("changes nothing when it was only looked at", async () => {
    await finished("us");
    await openCropBox();
    await press("Apply crop");
    expect(applied).not.toHaveBeenCalled();
    expect(button("Apply crop")).toBeUndefined();
    expect(button("Fine-tune")).toBeTruthy();
  });

  it("starts at the crop in use, also past the edge of the photo, all of it on the screen", async () => {
    await finished("us");
    await openCropBox();
    expect(box.data).toEqual({ x: -150, y: -100, width: 1300, height: 1300 });
    const scale = box.canvas!.width / PHOTO.width;
    expect(box.canvas!.left - 150 * scale).toBeGreaterThanOrEqual(0);
    expect(box.canvas!.left + 1150 * scale).toBeLessThanOrEqual(300);
    expect(box.canvas!.top - 100 * scale).toBeGreaterThanOrEqual(0);
    expect(box.canvas!.top + 1200 * scale).toBeLessThanOrEqual(380);
  });

  it("keeps its place in the photo when the phone is turned", async () => {
    await finished("us");
    await openCropBox();
    expect(box.props.responsive).toBe(false); // the library's own answer cut the box off
    box.data = { ...box.data, y: -60 };
    box.frame = { width: 600, height: 180 };
    box.canvas = null;
    await act(async () => {
      window.dispatchEvent(new Event("resize"));
      await new Promise((r) => setTimeout(r, 200));
    });
    expect(box.canvas).not.toBeNull();
    expect(box.data).toEqual({ x: -150, y: -60, width: 1300, height: 1300 });
    const scale = box.canvas!.width / PHOTO.width;
    expect(box.canvas!.top - 60 * scale).toBeGreaterThanOrEqual(0);
    expect(box.canvas!.top + 1240 * scale).toBeLessThanOrEqual(180);
    await press("Apply crop");
    expect(applied).toHaveBeenCalledWith({ sx: -150, sy: -60, sw: 1300, sh: 1300 });
  });

  it("hands over a box that was moved", async () => {
    await finished("us");
    await openCropBox();
    box.data = { ...box.data, y: -60 };
    await press("Apply crop");
    expect(applied).toHaveBeenCalledWith({ sx: -150, sy: -60, sw: 1300, sh: 1300 });
  });

  it("stays inside the photo when the photo keeps its own background", async () => {
    await finished("us", { sx: 0, sy: 0, sw: 900, sh: 900 });
    await act(async () => useToolStore.setState({ compositeUrl: null, segmented: false, segmentationFailed: true }));
    await openCropBox();
    expect(box.props.viewMode).toBe(1);
  });
});

describe("Download while the crop box is open", () => {
  const downloads = () => [...host.querySelectorAll<HTMLButtonElement>("button[id$=download-btn]")];

  it.each(["Cancel", "Apply crop"])("waits, says why, and comes back after %s", async (way) => {
    await finished("us");
    expect(downloads().map((b) => b.disabled)).toEqual([false, false, false, false]);
    await openCropBox();
    expect(downloads().map((b) => b.disabled)).toEqual([true, true, true, true]);
    for (const b of downloads()) expect(document.getElementById(b.getAttribute("aria-describedby")!)!.textContent).toBe("Press Apply crop or Cancel first.");
    expect(host.querySelector("#promo-compress-20kb")).toBeNull(); // it would carry the old crop along
    box.data = { ...box.data, y: 0 };
    await press(way);
    expect(downloads().map((b) => b.disabled)).toEqual([false, false, false, false]);
    expect(host.textContent).not.toContain("Press Apply crop or Cancel first.");
  });

  it("does not open for the next photo", async () => {
    await finished("us");
    await openCropBox();
    await press("New photo");
    await finished("us");
    expect(button("Apply crop")).toBeUndefined();
  });
});

describe("the oval", () => {
  it.each(["us", "india", "uk", "schengen", "uae", "canada"])("%s: is the head as the automatic crop makes it", async (country) => {
    const spec = renderSpec(COUNTRY_SPECS[country]!);
    await finished(country);
    await openCropBox();
    const svg = host.querySelector("svg[viewBox^='0 0 ']:has(ellipse)")!;
    const [, , width, height] = svg.getAttribute("viewBox")!.split(" ").map(Number);
    expect(width / height).toBeCloseTo(spec.printMm.width / spec.printMm.height, 3);

    const oval = svg.querySelector("ellipse")!;
    const [cy, ry] = ["cy", "ry"].map((name) => Number(oval.getAttribute(name)) / height);
    expect(ry * 2).toBeCloseTo(targetHeadMm(spec) / spec.printMm.height, 3);
    const head = { crownY: 2000, chinY: 3000, eyeCenterY: 2500, faceCenterX: 3000 };
    const { crop } = computeCrop(head, spec, { source: { width: 6000, height: 6000 } });
    expect(cy - ry).toBeCloseTo((head.crownY - crop.sy) / crop.sh, 2);
    // A line for the eyes only where the document has a rule for them.
    expect(!!svg.querySelector("line")).toBe(!!spec.eyeHeightFromBottomMm);
    expect(host.textContent!.includes("eyes should be on the line")).toBe(!!spec.eyeHeightFromBottomMm);
  });
});
