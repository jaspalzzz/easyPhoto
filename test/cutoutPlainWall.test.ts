/**
 * A photo on a perfectly even wall came back with patches of the wall around the
 * hair and holes in the face: the small cut-out model misreads a surface that is
 * exactly one colour (30 Dec 2026). It now reads such a photo with light grain on it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const seen = vi.hoisted(() => ({ pixels: null as Uint8ClampedArray | null }));
vi.mock("@huggingface/transformers", () => {
  class RawImage {
    constructor(public data: Uint8ClampedArray, public width: number, public height: number, public channels: number) {}
    static fromCanvas(canvas: HTMLCanvasElement) {
      return new RawImage(canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, 4);
    }
    static fromTensor() { return new RawImage(new Uint8ClampedArray(4).fill(255), 2, 2, 1); }
    async resize(w: number, h: number) { return new RawImage(new Uint8ClampedArray(w * h).fill(255), w, h, 1); }
  }
  const tensor = { mul: () => ({ to: () => null }) };
  return {
    RawImage,
    env: { fetch: async () => new Response("engine") },
    AutoModel: { from_pretrained: async () => async () => ({ output: [tensor] }) },
    AutoProcessor: { from_pretrained: async () => async (image: RawImage) => { seen.pixels = image.data; return { pixel_values: null }; } },
  };
});

vi.mock("@/lib/matteSpecks", async (original) => {
  const real = await original<typeof import("@/lib/matteSpecks")>();
  return { ...real, removeMatteSpecks: vi.fn(real.removeMatteSpecks) };
});

import { removeBgWebGPU } from "@/lib/segmentation";
import { grainPlainWall, removeMatteSpecks } from "@/lib/matteSpecks";

const SIZE = 256;
/** What the picture shows at x, y, both from 0 to 1. */
type Scene = (x: number, y: number) => [number, number, number];
const isPerson = (x: number, y: number) => y > 0.2 && Math.abs(x - 0.5) < 0.25;
const onWall = (wall: [number, number, number]): Scene => (x, y) => (isPerson(x, y) ? [90 + (Math.floor(y * 90) % 2) * 60, 60, 50] : wall);
/** Shelves behind the person: something in every part of the picture. */
const inRoom: Scene = (x, y) => (Math.floor(x * 90) + Math.floor(y * 90)) % 2 ? [200, 150, 90] : [60, 50, 40];
const draw = (scene: Scene, w: number, h: number) => {
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let i = 0; i < w * h; i += 1) data.set(scene((i % w) / w, Math.floor(i / w) / h), i * 4);
  return data;
};
/** Neighbouring wall pixels that are exactly alike, as a share, along the top. */
const evenness = (data: Uint8ClampedArray) => {
  let same = 0;
  for (let i = 1; i < SIZE * 20; i += 1) if (data[i * 4] === data[i * 4 - 4]) same += 1;
  return same / (SIZE * 20);
};

let scene: Scene;
let finished: Uint8ClampedArray | null;
beforeEach(() => {
  finished = null;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage() {},
    getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: draw(scene, w, h), width: w, height: h }),
    putImageData: (image: ImageData) => { finished = image.data; },
  } as never);
});
afterEach(() => { vi.restoreAllMocks(); });

const run = async (dtype: string) => {
  await removeBgWebGPU({} as HTMLImageElement, { width: 100, height: 120 }, { device: "wasm", dtype, inputSize: SIZE });
  return seen.pixels!;
};

describe("what the small model reads", () => {
  it.each([["white", [255, 255, 255]], ["blue", [30, 80, 190]], ["light blue", [164, 200, 225]], ["navy", [15, 35, 90]], ["maroon", [90, 15, 25]]] as const)(
    "is never a perfectly even %s wall",
    async (_name, wall) => {
      scene = onWall([...wall]);
      expect(evenness(await run("q8"))).toBeLessThan(0.3);
    },
  );

  it("changes nothing in the visitor's own photo", async () => {
    scene = onWall([255, 255, 255]);
    await run("q8");
    expect(finished).toEqual(draw(scene, 100, 120));
  });

  it("does not reach the look at the holes in the mask, which goes by the photo's own colours", async () => {
    scene = onWall([255, 255, 255]);
    await run("q8");
    expect(vi.mocked(removeMatteSpecks).mock.lastCall![3]).toEqual(draw(scene, SIZE, SIZE));
  });

  it("is the same every time, so the same photo gives the same file", async () => {
    scene = onWall([30, 80, 190]);
    const first = [...(await run("q8"))];
    expect([...(await run("q8"))]).toEqual(first);
  });

  it("is a photo in a room just as it is, and the full model reads every photo as it is", async () => {
    scene = inRoom;
    expect(await run("q8")).toEqual(draw(scene, SIZE, SIZE));
    scene = onWall([255, 255, 255]);
    expect(await run("fp16")).toEqual(draw(scene, SIZE, SIZE));
  });
});

describe("grainPlainWall", () => {
  it("leaves nearly black walls alone: grain there cost black hair", () => {
    const dark = draw(onWall([50, 48, 48]), SIZE, SIZE);
    expect(grainPlainWall(dark.slice(), SIZE, SIZE)).toBe(false);
  });

  it("keeps every pixel close to its own colour", () => {
    const before = draw(onWall([255, 255, 255]), SIZE, SIZE);
    const after = before.slice();
    expect(grainPlainWall(after, SIZE, SIZE)).toBe(true);
    let most = 0;
    for (let i = 0; i < before.length; i += 1) most = Math.max(most, Math.abs(before[i] - after[i]));
    expect(most).toBeLessThanOrEqual(20);
  });
});
