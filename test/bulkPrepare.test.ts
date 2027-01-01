import { beforeEach, describe, expect, it, vi } from "vitest";

const imageToCanvas = vi.hoisted(() => vi.fn());
const canvasToBlob = vi.hoisted(() => vi.fn());
const compressToCap = vi.hoisted(() => vi.fn());
const pdfOutput = vi.hoisted(() => vi.fn());

const measureFace = vi.hoisted(() => vi.fn());
vi.mock("@/lib/measureFace", () => ({ measureFace }));
vi.mock("@/lib/heic", () => ({ ensureDecodable: vi.fn(async (file: File) => file) }));
vi.mock("@/lib/pipeline", () => ({
  loadImageFromFile: vi.fn(async () => ({ image: { tag: "loaded" }, size: { width: 40, height: 30 }, url: "blob:x" })),
}));
vi.mock("@/lib/compress", async (orig) => ({ ...(await orig<object>()), compressToCap }));
vi.mock("jspdf", () => ({
  jsPDF: class {
    addPage() {}
    addImage() {}
    output() { return pdfOutput(); }
  },
}));
vi.mock("@/lib/imaging", () => ({
  imageToCanvas,
  canvasToBlob,
  cropAndResizeToExact: vi.fn(),
  drawPart: vi.fn(() => ({})),
  padToExact: vi.fn(),
  picaResizeTo: vi.fn(),
  pngUnderKb: vi.fn(),
}));

import { cropAndResizeToExact, drawPart, padToExact, picaResizeTo } from "@/lib/imaging";
import { ensureDecodable } from "@/lib/heic";
import { CONNECTION_LOST } from "@/lib/loadError";
import { loadImageFromFile } from "@/lib/pipeline";
import { buildPdf, oneAtATime, processFiles, stopAfterFailuresInARow } from "@/lib/bulkProcess";
import { BULK_PROBLEMS, DEFAULT_BULK_SETTINGS, type BulkSettings } from "@/lib/bulk";
import { readJpegDensityDpi, setJpegDensityDpi } from "@/lib/jpegDensity";

const png: BulkSettings = { ...DEFAULT_BULK_SETTINGS, format: "png" };
const file = (name: string) => new File([new Uint8Array(4)], name, { type: "image/jpeg" });

beforeEach(() => {
  vi.clearAllMocks();
  measureFace.mockReset().mockResolvedValue({ state: "unavailable" });
  if (!URL.createObjectURL) URL.createObjectURL = vi.fn(() => "blob:thumb");
  if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn();
  imageToCanvas.mockImplementation((_src: unknown, width: number, height: number) => ({ width, height }));
  canvasToBlob.mockResolvedValue(new Blob(["png"], { type: "image/png" }));
  compressToCap.mockImplementation(async (c: { width: number; height: number }) => ({
    blob: new Blob(["jpg"], { type: "image/jpeg" }), width: c.width, height: c.height, underCap: true, qualityReduced: false,
  }));
  // Always too big, so buildPdf runs every size attempt.
  pdfOutput.mockReturnValue(new Blob([new Uint8Array(500 * 1024)], { type: "application/pdf" }));
});

describe("a part of the tool that didn't load", () => {
  const lost = () => Object.assign(new Error("Loading chunk 7 failed."), { name: "ChunkLoadError" });
  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));

  it.each([
    ["the size finder", () => compressToCap.mockRejectedValueOnce(lost())],
    ["the iPhone photo converter", () => vi.mocked(ensureDecodable).mockRejectedValueOnce(new Error("Couldn't load the HEIC converter — your connection may be offline or blocked."))],
  ])("%s: the photo isn't called unreadable", async (_, fail) => {
    fail();
    const [first, second] = await processFiles([file("a.jpg"), file("b.jpg")], { ...DEFAULT_BULK_SETTINGS, maxKb: 50 }, () => {});
    expect(first).toMatchObject({ ok: false, problem: CONNECTION_LOST });
    expect(second.ok).toBe(true);
  });

  it("makes no PDF without that page", async () => {
    compressToCap.mockResolvedValueOnce({ blob: new Blob(["jpg"]), width: 40, height: 30, underCap: true, qualityReduced: false }).mockRejectedValueOnce(lost());
    const made = await buildPdf([file("a.jpg"), file("b.jpg")], { ...DEFAULT_BULK_SETTINGS, output: "pdf", maxKb: 100 }, () => {});
    expect(made).toMatchObject({ blob: null, ok: false, problem: CONNECTION_LOST, skipped: [] });
  });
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

  it("scales a large photo down before the cut-out and says so", async () => {
    const prepare = vi.fn<NonNullable<Parameters<typeof processFiles>[4]>>(async () => document.createElement("canvas"));
    const [result] = await processFiles([file("big.jpg")], png, () => {}, undefined, prepare, 20);
    expect(prepare.mock.calls[0][2]).toEqual({ width: 20, height: 15 });
    expect(result.shrunkFrom).toEqual({ width: 40, height: 30 });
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

describe("buildPdf with a prepare step", () => {
  const pdf: BulkSettings = { ...DEFAULT_BULK_SETTINGS, output: "pdf", format: "jpeg", maxKb: 100 };

  it("removes each background once, not once per size attempt", async () => {
    const prepare = vi.fn(async () => document.createElement("canvas"));
    const made = await buildPdf([file("a.jpg"), file("b.jpg")], pdf, () => {}, undefined, prepare);
    expect(prepare).toHaveBeenCalledTimes(2);
    expect(pdfOutput.mock.calls.length).toBeGreaterThan(1);
    expect(made.prepareFailed).toEqual([]);
  });

  it("names the cut-out as the reason when every photo fails it", async () => {
    const prepare = vi.fn(async () => { throw new Error("model failed"); });
    const made = await buildPdf([file("a.jpg"), file("b.jpg")], pdf, () => {}, undefined, prepare);
    expect(made.blob).toBeNull();
    expect(made.problem).toBe(BULK_PROBLEMS.backgroundFailedAll);
    expect(made.prepareFailed).toEqual(["a.jpg", "b.jpg"]);
  });

  it("lists photos left out by the cut-out and still makes the PDF", async () => {
    let call = 0;
    const prepare = vi.fn(async () => {
      call += 1;
      if (call === 1) throw new Error("hard photo");
      return document.createElement("canvas");
    });
    const made = await buildPdf([file("a.jpg"), file("b.jpg")], { ...pdf, maxKb: null }, () => {}, undefined, prepare);
    expect(made.blob).not.toBeNull();
    expect(made.pages).toBe(1);
    expect(made.prepareFailed).toEqual(["a.jpg"]);
  });
});

describe("oneAtATime", () => {
  const args = [{} as CanvasImageSource, file("a.jpg"), { width: 1, height: 1 }] as const;

  it("does not start a photo while a timed-out one is still working", async () => {
    vi.useFakeTimers();
    try {
      let finishFirst: (c: HTMLCanvasElement) => void = () => {};
      const started: number[] = [];
      let n = 0;
      const prepare = vi.fn(() => {
        n += 1;
        started.push(n);
        return n === 1
          ? new Promise<HTMLCanvasElement>((resolve) => { finishFirst = resolve; })
          : Promise.resolve(document.createElement("canvas"));
      });
      const wrapped = oneAtATime(prepare, 1000, 60_000);
      const first = wrapped(...args);
      const firstFailed = expect(first).rejects.toThrow();
      await vi.advanceTimersByTimeAsync(1000);
      await firstFailed;
      const second = wrapped(...args);
      await vi.advanceTimersByTimeAsync(5000);
      expect(started).toEqual([1]);
      finishFirst(document.createElement("canvas"));
      await expect(second).resolves.toBeDefined();
      expect(started).toEqual([1, 2]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("stops waiting for a stuck call after the cap", async () => {
    vi.useFakeTimers();
    try {
      let n = 0;
      const prepare = vi.fn(() => {
        n += 1;
        return n === 1 ? new Promise<HTMLCanvasElement>(() => {}) : Promise.resolve(document.createElement("canvas"));
      });
      const wrapped = oneAtATime(prepare, 1000, 3000);
      const first = wrapped(...args).catch(() => "timed out");
      await vi.advanceTimersByTimeAsync(1000);
      expect(await first).toBe("timed out");
      const second = wrapped(...args);
      await vi.advanceTimersByTimeAsync(3000);
      await expect(second).resolves.toBeDefined();
      expect(prepare).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("buildPdf sharpness", () => {
  it("reports the least sharp page, so a fitted but unreadable PDF can be flagged", async () => {
    // 150 pixels across an A4 page's 190 mm is about 20 dots per inch.
    compressToCap.mockImplementation(async () => ({
      blob: new Blob(["jpg"], { type: "image/jpeg" }), width: 150, height: 200, underCap: true, qualityReduced: false,
    }));
    pdfOutput.mockReturnValue(new Blob([new Uint8Array(40 * 1024)], { type: "application/pdf" }));
    const made = await buildPdf([file("a.jpg")], { ...DEFAULT_BULK_SETTINGS, output: "pdf", format: "jpeg", maxKb: 50 }, () => {});
    expect(made.lowestDpi).toBeGreaterThan(15);
    expect(made.lowestDpi).toBeLessThan(25);
  });
});

// "Fit inside" used the signature framer, whose 4% margin put a white border
// around photos that already had the asked shape.
describe('"Fit inside" exact pixels', () => {
  it("fills the frame, and keeps a PNG's empty space see-through", async () => {
    const inside: BulkSettings = { ...png, frame: { kind: "pixels", width: 400, height: 300, fit: "pad" } };
    vi.mocked(padToExact).mockResolvedValue({ width: 400, height: 300 } as HTMLCanvasElement);
    await processFiles([file("a.png")], inside, () => {});
    expect(padToExact).toHaveBeenCalledWith(expect.anything(), 400, 300, "");
    await processFiles([file("a.png")], { ...inside, format: "jpeg" }, () => {});
    expect(padToExact).toHaveBeenLastCalledWith(expect.anything(), 400, 300, "#ffffff");
  });
});

/** jsdom's Blob has no arrayBuffer(); the browser's does. */
function withArrayBuffer() {
  Blob.prototype.arrayBuffer ??= function (this: Blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(this);
    });
  };
}

// The option said "Leave as is" and dropped it (30 Dec 2026).
describe("a photo's own DPI", () => {
  const jpg = { ...DEFAULT_BULK_SETTINGS, maxKb: 50 };
  const bytes = (dpi?: number) => {
    const plain = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    return dpi ? setJpegDensityDpi(plain, dpi) : plain;
  };
  const photo = (dpi?: number) => new File([bytes(dpi) as BlobPart], "a.jpg", { type: "image/jpeg" });
  beforeEach(withArrayBuffer);

  it("is kept, photo by photo, unless one is chosen", async () => {
    await processFiles([photo(300), photo(96), photo()], jpg, () => {});
    expect(compressToCap.mock.calls.map((c) => c[2].densityDpi)).toEqual([300, 96, undefined]);
    compressToCap.mockClear();
    await processFiles([photo(300)], { ...jpg, dpi: 200 }, () => {});
    expect(compressToCap.mock.calls[0][2].densityDpi).toBe(200);
  });

  it("is kept when only the format changes", async () => {
    canvasToBlob.mockResolvedValue(new Blob([bytes() as BlobPart], { type: "image/jpeg" }));
    const [made] = await processFiles([photo(300)], DEFAULT_BULK_SETTINGS, () => {});
    expect(readJpegDensityDpi(new Uint8Array(await made.blob!.arrayBuffer()))?.x).toBe(300);
  });
});

// Many photos made to 200 × 230 px: a phone portrait came out cut across the eyebrows, as "Done".
describe("photos cut to a width and height", () => {
  const cut = async (from: { width: number; height: number }, to: { width: number; height: number }) => {
    const frame = { width: 200, height: 230 } as HTMLCanvasElement;
    vi.mocked(loadImageFromFile).mockResolvedValueOnce({ image: document.createElement("img"), size: from, url: "blob:x" });
    vi.mocked(picaResizeTo).mockResolvedValueOnce(frame);
    vi.mocked(cropAndResizeToExact).mockResolvedValueOnce(frame);
    const [made] = await processFiles([file("a.jpg")], { ...DEFAULT_BULK_SETTINGS, maxKb: 50, frame: { kind: "pixels", ...to, fit: "crop" } }, () => {});
    return { made, part: vi.mocked(drawPart).mock.calls.at(-1)?.[1] };
  };

  it("lose what is under the heads of a tall photo first, and say that edges went", async () => {
    // Cut from the middle it started at 339 px: the eyebrows.
    const { made, part } = await cut({ width: 1080, height: 1920 }, { width: 200, height: 230 });
    expect(part).toEqual({ x: 0, y: 64, width: 1080, height: 1242 });
    // A full-height selfie: its chin is at 1580 px.
    expect((await cut({ width: 1080, height: 2400 }, { width: 200, height: 230 })).part).toMatchObject({ y: 390, height: 1242 });
    expect((await cut({ width: 1500, height: 2000 }, { width: 200, height: 230 })).part).toMatchObject({ y: 0, height: 1725 });
    expect(made).toMatchObject({ ok: true, cropped: true });
  });

  const face = (top: number, left = 300) => ({ state: "measured", faces: 1, coverage: 0.1, cut: false, head: { left, right: left + 300, top, bottom: top + 400 } });
  const tall = { width: 1080, height: 1920 };
  const portrait = { width: 200, height: 230 };

  // Someone low in the picture was cut at the mouth, and someone to one side cut away.
  it("are cut round the head when there is one, wherever it is", async () => {
    measureFace.mockResolvedValue(face(1200));
    const low = (await cut(tall, portrait)).part!;
    expect(low.y).toBeLessThan(1200);
    expect(low.y + low.height).toBeGreaterThanOrEqual(1600);
    measureFace.mockResolvedValue(face(300, 1900));
    const right = (await cut({ width: 2400, height: 1080 }, portrait)).part!;
    expect(right.x).toBeLessThan(1900);
    expect(right.x + right.width).toBeGreaterThanOrEqual(2200);
    expect(right.width / right.height).toBeCloseTo(200 / 230, 2);
  });

  it("don't wait for the face finder again once it can't be used, nor for a signature", async () => {
    vi.mocked(loadImageFromFile).mockResolvedValue({ image: document.createElement("img"), size: tall, url: "blob:x" });
    vi.mocked(picaResizeTo).mockImplementation(async () => ({ ...portrait }) as HTMLCanvasElement);
    const settings = (to: object): BulkSettings => ({ ...DEFAULT_BULK_SETTINGS, frame: { kind: "pixels", ...portrait, ...to, fit: "crop" } });
    const photos = ["a.jpg", "b.jpg", "c.jpg"].map(file);
    await processFiles(photos, settings({}), () => {});
    expect(measureFace).toHaveBeenCalledTimes(1);
    measureFace.mockClear();
    await processFiles(photos, settings({ height: 60 }), () => {});
    expect(measureFace).not.toHaveBeenCalled();
  });

  it("are looked at once each for a PDF that is built several times", async () => {
    vi.mocked(loadImageFromFile).mockResolvedValue({ image: document.createElement("img"), size: tall, url: "blob:x" });
    vi.mocked(picaResizeTo).mockImplementation(async () => ({ ...portrait }) as HTMLCanvasElement);
    measureFace.mockResolvedValue(face(200));
    const pdf: BulkSettings = { ...DEFAULT_BULK_SETTINGS, output: "pdf", maxKb: 100, frame: { kind: "pixels", ...portrait, fit: "crop" } };
    await buildPdf([file("a.jpg"), file("b.jpg")], pdf, () => {});
    expect(pdfOutput.mock.calls.length).toBeGreaterThan(1);
    expect(measureFace).toHaveBeenCalledTimes(2);
  });

  it("lose both sides equally when the photo is wide, and both edges for a signature's shape", async () => {
    expect((await cut({ width: 1600, height: 1000 }, { width: 200, height: 250 })).part).toEqual({ x: 400, y: 0, width: 800, height: 1000 });
    expect((await cut({ width: 700, height: 1000 }, { width: 140, height: 60 })).part).toEqual({ x: 0, y: 350, width: 700, height: 300 });
  });

  it("aren't called cut when they had the shape already", async () => {
    const { made, part } = await cut({ width: 2000, height: 2300 }, { width: 200, height: 230 });
    expect(part).toBeUndefined();
    expect(made.cropped).toBe(false);
  });
});

// /convert/: "Each at least 50 KB" alone gave a 7 KB file marked Ready.
describe("a minimum without a maximum", () => {
  const jpg = (size: number) => { const b = new Uint8Array(size); b.set([0xff, 0xd8]); b.set([0xff, 0xd9], size - 2); return new Blob([b], { type: "image/jpeg" }); };
  const convert = async (atUsual: number, atBest: number) => {
    canvasToBlob.mockImplementation(async (_c: unknown, _type: string, quality?: number) => jpg(quality === 1 ? atBest : atUsual));
    return (await processFiles([file("a.jpg")], { ...DEFAULT_BULK_SETTINGS, minKb: 50 }, () => {}))[0];
  };
  beforeEach(withArrayBuffer);

  it("is met, with more quality where that is enough", async () => {
    expect((await convert(7_000, 20_000)).bytes).toBeGreaterThanOrEqual(50 * 1024);
    expect((await convert(30_000, 70_000)).bytes).toBe(70_000);
    expect((await convert(60_000, 90_000)).bytes).toBe(60_000);
  });
});
