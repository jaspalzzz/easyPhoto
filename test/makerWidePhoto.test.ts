/**
 * The passport makers said "No face detected" for a clear wide phone photo with the person
 * to one side, and gave a photo that lies on its side a green tick (30 Dec 2026).
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ detect: vi.fn(), head: vi.fn(), sizes: [] as { width: number; height: number }[] }));
vi.mock("@/lib/faceDetection", async (orig) => ({ ...(await orig<object>()), detectFace: h.detect, disposeLandmarker: async () => {} }));
vi.mock("@/lib/headBox", () => ({ findHead: h.head }));
vi.mock("@/lib/heic", () => ({ ensureDecodable: async (file: File) => file }));
vi.mock("@/lib/segmentation", () => ({ cutOut: async () => { throw new Error("not needed here"); }, findCrownY: () => null, compositeFull: vi.fn() }));
vi.mock("@/lib/plainBackground", () => ({ cutPlainBackground: () => null }));
vi.mock("@/lib/pipeline", () => {
  const preset = async () => ({ canvas: {}, result: { crop: {}, output: {}, dpi: 300, achieved: {}, warnings: [] } });
  return {
    loadImageFromFile: async (file: File) => ({ image: {}, size: h.sizes.shift(), url: `blob:${file.name}` }),
    canvasToObjectURL: async () => "blob:y",
    buildPreset: preset,
    buildPresetFromCrop: preset,
  };
});

import { NoFaceError } from "@/lib/faceDetection";
import { COUNTRY_SPECS } from "@/lib/countrySpecs";
import { useToolStore } from "@/store/useToolStore";

const drawImage = vi.fn();
const face = {
  crownY: 200, chinY: 700, eyeCenterY: 450, faceCenterX: 500, faceCount: 1, rollDeg: 1, crownIsEstimated: true,
  faceXSpan: { min: 350, max: 650 }, faceYSpan: { min: 300, max: 675 },
  leftEyeCenter: { x: 440, y: 450 }, rightEyeCenter: { x: 560, y: 450 },
};
const run = () => useToolStore.getState().processFile(new File(["x"], "me.jpg", { type: "image/jpeg" }));

beforeEach(() => {
  drawImage.mockReset();
  h.detect.mockReset().mockRejectedValueOnce(new NoFaceError("No face detected.")).mockResolvedValue(face);
  h.head.mockReset().mockResolvedValue({ state: "found", head: { left: 2700, right: 3100, top: 300, bottom: 900 } });
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage })) as never;
  HTMLCanvasElement.prototype.toBlob = function (done) { done(new Blob(["part"])); };
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  useToolStore.getState().setSpec(COUNTRY_SPECS.india!);
});
afterEach(() => useToolStore.getState().reset());

it("looks again at the square that holds the head, and makes the photo from it", async () => {
  h.sizes = [{ width: 3500, height: 2000 }, { width: 2000, height: 2000 }];
  await run();
  // Round the head, as far as the photo goes.
  expect(drawImage.mock.calls[0].slice(1, 5)).toEqual([1500, 0, 2000, 2000]);
  expect(useToolStore.getState()).toMatchObject({ status: "ready", error: null, sourceSize: { width: 2000, height: 2000 }, sourceUrl: "blob:me-cropped.png" });
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:me.jpg");
});

it.each([
  ["there is no head there either", { width: 3500, height: 2000 }, { state: "missing" }],
  ["the photo is about as wide as it is high", { width: 1200, height: 1000 }, undefined],
])("still says no face was found when %s", async (_, size, look) => {
  h.sizes = [size];
  if (look) h.head.mockResolvedValue(look);
  await run();
  expect(useToolStore.getState()).toMatchObject({ status: "error", errorKind: "no-face", sourceUrl: "blob:me.jpg" });
  expect(h.head).toHaveBeenCalledTimes(look ? 1 : 0);
});

it("shows nothing instead of the let-go picture while the photo opens again", async () => {
  h.detect.mockReset().mockResolvedValue(face);
  h.sizes = [{ width: 900, height: 1000 }, { width: 900, height: 1000 }];
  await run();
  expect(useToolStore.getState().sourceUrl).toBe("blob:me.jpg");
  const again = run();
  expect(useToolStore.getState()).toMatchObject({ status: "loading", sourceUrl: null });
  await again;
});
