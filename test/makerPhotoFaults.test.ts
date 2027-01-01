/**
 * Faults of the passport and visa makers found by testing every tool on
 * 29 Dec 2026: a solid black block beside a close selfie, a white background
 * turned grey by the brightness slider, and a hand-set crop lost by it.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const resize = vi.hoisted(() => vi.fn());
vi.mock("pica", () => ({ default: () => ({ resize }) }));

import { computeCrop, renderToCanvas, PAST_EDGES_WARNING, type CropResult } from "@/lib/headPositioning";
import { buildPreset } from "@/lib/pipeline";
import { COUNTRY_SPECS } from "@/lib/countrySpecs";
import { useToolStore } from "@/store/useToolStore";

const us = COUNTRY_SPECS.us!;
/** A close selfie: the head fills a 900 × 1200 photo. */
const photo = { width: 900, height: 1200 };
const face = { crownY: 60, chinY: 1000, eyeCenterY: 520, faceCenterX: 500 };

/** Every canvas call in order: what was painted, with which filter on. */
let calls: Array<{ what: string; size: string; filter: string; colour?: string }>;
beforeEach(() => {
  calls = [];
  resize.mockReset().mockResolvedValue(undefined);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    const ctx = { filter: "none", fillStyle: "", imageSmoothingQuality: "" };
    const note = (what: string) => () =>
      void calls.push({ what, size: `${this.width}x${this.height}`, filter: ctx.filter, colour: what === "fill" ? ctx.fillStyle : undefined });
    return Object.assign(ctx, { fillRect: note("fill"), drawImage: note("draw"), save() {}, restore() {} }) as never;
  } as never);
  HTMLCanvasElement.prototype.toBlob = function (done) { done(new Blob(["x"])); };
  URL.createObjectURL = vi.fn(() => `blob:${Math.random()}`);
  URL.revokeObjectURL = vi.fn();
});

describe("a frame larger than the photo", () => {
  it("keeps the head centred on a plain background, with the body at the bottom", () => {
    const { crop, warnings } = computeCrop(face, us, { source: photo, plainBackground: true });
    expect(crop.sw).toBeGreaterThan(photo.width);
    expect(Math.abs(crop.sx + crop.sw / 2 - face.faceCenterX)).toBeLessThanOrEqual(1);
    expect(crop.sy + crop.sh).toBeLessThanOrEqual(photo.height + 1);
    expect(warnings).toContain(PAST_EDGES_WARNING);
  });

  it("holds the whole photo when its own background stays", () => {
    const { crop } = computeCrop(face, us, { source: photo });
    expect(crop.sx).toBeLessThanOrEqual(0);
    expect(crop.sx + crop.sw).toBeGreaterThanOrEqual(photo.width);
    expect(crop.sy + crop.sh).toBeGreaterThanOrEqual(photo.height);
  });

  it("is painted in the country's colour before the photo, never left empty", async () => {
    const { result } = await buildPreset(document.createElement("canvas"), photo, face, us, { source: photo, brightness: 80, plainBackground: true });
    const frame = calls.filter((c) => c.size === `${result.crop.sw}x${result.crop.sh}`);
    expect(frame.map((c) => c.what)).toEqual(["fill", "draw"]);
    expect(frame[0].colour).toBe(us.background.hex);
    // The slider changes the person, not the background.
    expect(frame[0].filter).toBe("none");
    expect(frame[1].filter).toContain("brightness(80%)");
  });

  it("is white in the auto-crop tool", () => {
    const result = { crop: { sx: -10, sy: 0, sw: 100, sh: 100 }, output: { width: 50, height: 50 } } as CropResult;
    renderToCanvas(document.createElement("canvas"), result);
    expect(calls.map((c) => [c.what, c.colour])).toEqual([["fill", "#FFFFFF"], ["draw", undefined]]);
  });
});

describe("in a browser whose canvas has no filter (Safari, every iPhone)", () => {
  /** Runs the maker on a mid-grey photo and returns the pixels that were put back, if any. */
  const lit = async (light: { brightness?: number; contrast?: number }) => {
    let put: number[] | null = null;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({
      fillStyle: "", fillRect() {}, drawImage() {}, save() {}, restore() {},
      getImageData: () => ({ data: new Uint8ClampedArray([100, 160, 240, 255]) }),
      putImageData: (image: ImageData) => { put = [...image.data]; },
    })) as never);
    await buildPreset(document.createElement("canvas"), photo, face, us, { source: photo, ...light });
    return put;
  };

  it("brightness and contrast still change the photo", async () => {
    expect(await lit({ brightness: 120 })).toEqual([120, 192, 255, 255]);
    // Brightness first, then contrast round the middle, as the filter does.
    expect(await lit({ brightness: 80, contrast: 130 })).toEqual([66, 128, 211, 255]);
  });

  it("and leave it alone where they stand at 100%", async () => {
    expect(await lit({})).toBeNull();
  });
});

describe("the maker's sliders", () => {
  const load = () => {
    const size = { width: 2000, height: 2600 };
    const cutout = Object.assign(document.createElement("canvas"), size);
    useToolStore.setState({
      spec: us, sourceImage: {} as HTMLImageElement, sourceSize: size, cutout,
      composite: document.createElement("canvas"), measurements: { crownY: 600, chinY: 1300, eyeCenterY: 950, faceCenterX: 1000 },
      print: null, digital: null, brightness: 100, contrast: 100, manualCrop: null,
    } as never);
  };
  const settled = () => vi.waitFor(() => expect(useToolStore.getState().rebuilding).toBe(false));
  const mine = { sx: 100, sy: 100, sw: 1500, sh: 1500 };

  it("keep the crop set by hand until the automatic one is asked for", async () => {
    load();
    await useToolStore.getState().applyManualCrop(mine);
    useToolStore.getState().setLight(90, 100);
    await settled();
    expect(useToolStore.getState().digital!.result.crop).toEqual(mine);
    await useToolStore.getState().recomputeAuto();
    expect(useToolStore.getState().digital!.result.crop).not.toEqual(mine);
  });

  it("end on the last value, however the runs finish", async () => {
    load();
    let release = () => {};
    resize.mockImplementationOnce(() => new Promise<void>((done) => { release = done; }));
    useToolStore.getState().setLight(80, 100);
    await vi.waitFor(() => expect(resize).toHaveBeenCalledTimes(1));
    useToolStore.getState().setLight(120, 100);
    await settled();
    const last = useToolStore.getState().digital;
    expect(last).not.toBeNull();
    release();
    await new Promise((r) => setTimeout(r, 20));
    expect(useToolStore.getState().digital).toBe(last);
    expect(useToolStore.getState().rebuilding).toBe(false);
  });
});
