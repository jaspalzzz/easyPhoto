/**
 * The passport and visa makers when the cut-out is slow or fails. On a weak line
 * they kept the old background, called the photo "ready to use" and listed white
 * as its background (29 Dec 2026).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  dtypes: [] as string[],
  /** What the download of the model does. */
  load: (async () => {}) as () => Promise<void>,
}));
vi.mock("@huggingface/transformers", () => {
  class RawImage {
    constructor(public data: Uint8ClampedArray, public width: number, public height: number, public channels: number) {}
    static fromCanvas() { return new RawImage(new Uint8ClampedArray(4), 1, 1, 4); }
    static fromTensor() { return new RawImage(new Uint8ClampedArray(4).fill(255), 2, 2, 1); }
    async resize(w: number, hh: number) { return new RawImage(new Uint8ClampedArray(w * hh).fill(255), w, hh, 1); }
  }
  return {
    RawImage,
    env: {},
    AutoModel: {
      from_pretrained: async (_id: string, { dtype }: { dtype: string }) => {
        h.dtypes.push(dtype);
        await h.load();
        return async () => ({ output: [{ mul: () => ({ to: () => null }) }] });
      },
    },
    AutoProcessor: { from_pretrained: async () => async () => ({ pixel_values: null }) },
  };
});
vi.mock("@imgly/background-removal", () => ({ removeBackground: async () => { throw new Error("not on this device"); } }));
vi.mock("@/lib/heic", () => ({ ensureDecodable: async (file: File) => file }));
vi.mock("@/lib/faceDetection", () => ({
  detectFace: async () => ({ crownY: 60, chinY: 200, eyeCenterY: 130, faceCenterX: 150, faceXSpan: { min: 100, max: 200 } }),
  disposeLandmarker: async () => {},
  FaceDetectionError: class extends Error {},
  NoFaceError: class extends Error {},
}));
vi.mock("@/lib/pipeline", async (orig) => {
  const preset = async () => ({
    canvas: Object.assign(document.createElement("canvas"), { width: 600, height: 600 }),
    result: { crop: { sx: 0, sy: 0, sw: 300, sh: 300 }, output: { width: 600, height: 600 }, dpi: 300, achieved: { headPercentOfFrame: 60, upscale: 1 }, warnings: [] },
  });
  return {
    ...(await orig<object>()),
    loadImageFromFile: async () => ({ image: {}, size: { width: 300, height: 400 }, url: "blob:own" }),
    canvasToObjectURL: async () => "blob:made",
    buildPreset: preset,
    buildPresetFromCrop: preset,
  };
});

import { COUNTRY_SPECS } from "@/lib/countrySpecs";
import { disposeRMBG } from "@/lib/segmentation";
import { useToolStore } from "@/store/useToolStore";

const photo = () => new File(["x"], "me.jpg", { type: "image/jpeg" });
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130";

beforeEach(() => {
  disposeRMBG(); // every test starts without the model
  h.dtypes.length = 0;
  h.load = async () => {};
  vi.stubGlobal("navigator", { userAgent: WINDOWS, onLine: true });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect() {}, drawImage() {}, putImageData() {},
    getImageData: (_x: number, _y: number, w: number, hh: number) => ({ data: new Uint8ClampedArray(w * hh * 4).fill(90), width: w, height: hh }),
  } as never);
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
  useToolStore.getState().setSpec(COUNTRY_SPECS.us!);
});
afterEach(() => {
  useToolStore.getState().reset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the maker's cut-out", () => {
  it("asks an ordinary laptop for the 44 MB model, not the 176 MB one", async () => {
    await useToolStore.getState().processFile(photo());
    expect(useToolStore.getState().segmented).toBe(true);
    expect(h.dtypes).toEqual(["q8"]);
  });
});
