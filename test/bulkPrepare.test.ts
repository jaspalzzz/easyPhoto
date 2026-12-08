import { beforeEach, describe, expect, it, vi } from "vitest";

const imageToCanvas = vi.hoisted(() => vi.fn());
const canvasToBlob = vi.hoisted(() => vi.fn());

vi.mock("@/lib/heic", () => ({ ensureDecodable: vi.fn(async (file: File) => file) }));
vi.mock("@/lib/pipeline", () => ({
  loadImageFromFile: vi.fn(async () => ({ image: { tag: "loaded" }, size: { width: 40, height: 30 }, url: "blob:x" })),
}));
vi.mock("@/lib/imaging", () => ({
  imageToCanvas,
  canvasToBlob,
  cropAndResizeToExact: vi.fn(),
  fitToExactFrame: vi.fn(),
  picaResizeTo: vi.fn(),
  pngUnderKb: vi.fn(),
}));

import { processFiles, stopAfterFailuresInARow } from "@/lib/bulkProcess";
import { BULK_PROBLEMS, DEFAULT_BULK_SETTINGS, type BulkSettings } from "@/lib/bulk";

const png: BulkSettings = { ...DEFAULT_BULK_SETTINGS, format: "png" };
const file = (name: string) => new File([new Uint8Array(4)], name, { type: "image/jpeg" });

beforeEach(() => {
  vi.clearAllMocks();
  if (!URL.createObjectURL) URL.createObjectURL = vi.fn(() => "blob:thumb");
  if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn();
  imageToCanvas.mockImplementation((_src: unknown, width: number, height: number) => ({ width, height }));
  canvasToBlob.mockResolvedValue(new Blob(["png"], { type: "image/png" }));
});

describe("processFiles with a prepare step (bulk background removal)", () => {
  it("frames the prepared image, not the original", async () => {
    const cutout = document.createElement("canvas");
    const prepare = vi.fn(async () => cutout);
    const [result] = await processFiles([file("shoe.jpg")], png, () => {}, undefined, prepare);
    expect(prepare).toHaveBeenCalledWith({ tag: "loaded" }, expect.any(File), { width: 40, height: 30 });
    expect(imageToCanvas.mock.calls[0][0]).toBe(cutout);
    expect(result.ok).toBe(true);
  });

  it("names a failed cut-out instead of calling the file unreadable", async () => {
    const prepare = vi.fn(async () => {
      throw new Error("model failed");
    });
    const [result] = await processFiles([file("shoe.jpg")], png, () => {}, undefined, prepare);
    expect(result.ok).toBe(false);
    expect(result.problem).toBe(BULK_PROBLEMS.backgroundFailed);
  });

  it("keeps calling unreadable files unreadable", async () => {
    const { loadImageFromFile } = await import("@/lib/pipeline");
    vi.mocked(loadImageFromFile).mockRejectedValueOnce(new Error("decode"));
    const prepare = vi.fn();
    const [result] = await processFiles([file("broken.jpg")], png, () => {}, undefined, prepare);
    expect(result.problem).toBe(BULK_PROBLEMS.unreadable);
    expect(prepare).not.toHaveBeenCalled();
  });

  it("frees the prepared copy's pixels after framing", async () => {
    const cutout = document.createElement("canvas");
    cutout.width = 40;
    await processFiles([file("shoe.jpg")], png, () => {}, undefined, async () => cutout);
    expect(cutout.width).toBe(0);
  });
});

describe("stopAfterFailuresInARow", () => {
  const args = [{} as CanvasImageSource, file("a.jpg"), { width: 1, height: 1 }] as const;

  it("stops once after the set number of failures in a row", async () => {
    const onStop = vi.fn();
    const wrapped = stopAfterFailuresInARow(async () => { throw new Error("no model"); }, 3, onStop);
    for (let i = 0; i < 4; i++) await expect(wrapped(...args)).rejects.toThrow("no model");
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it("does not stop when failures are broken up by successes", async () => {
    const onStop = vi.fn();
    let call = 0;
    const canvas = document.createElement("canvas");
    const wrapped = stopAfterFailuresInARow(async () => {
      call += 1;
      if (call % 3 === 0) return canvas;
      throw new Error("hard photo");
    }, 3, onStop);
    for (let i = 0; i < 9; i++) await wrapped(...args).catch(() => {});
    expect(onStop).not.toHaveBeenCalled();
  });
});
