/**
 * The first cut-out downloads about 45 MB. On a slow phone line that took longer
 * than the 120 s given to download and cut-out together, so a download that was
 * going well ended in an error, or in a passport photo with the old background.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const MB = 1_000_000;
const WEIGHTS = "https://models.easyphoto.in/seg/onnx/model_quantized.onnx";
const ENGINE = "https://cdn.jsdelivr.net/npm/onnxruntime-web/dist/ort.wasm";

const h = vi.hoisted(() => ({
  fetch: null as unknown as typeof fetch,
  dtypes: [] as string[],
  env: {} as { fetch?: typeof fetch; backends?: unknown; __epSegPinned?: boolean },
}));
vi.mock("@huggingface/transformers", () => {
  class RawImage {
    constructor(public data: Uint8ClampedArray, public width: number, public height: number, public channels: number) {}
    static fromTensor() { return new RawImage(new Uint8ClampedArray(4).fill(255), 2, 2, 1); }
    async resize(w: number, hh: number) { return new RawImage(new Uint8ClampedArray(w * hh).fill(255), w, hh, 1); }
  }
  return {
    RawImage,
    env: h.env,
    AutoModel: {
      from_pretrained: async (_id: string, { dtype }: { dtype: string }) => {
        h.dtypes.push(dtype);
        await (await h.env.fetch!(WEIGHTS)).arrayBuffer();
        return async () => ({ output: [{ mul: () => ({ to: () => null }) }] });
      },
    },
    AutoProcessor: { from_pretrained: async () => async () => ({ pixel_values: null }) },
  };
});
vi.mock("@imgly/background-removal", () => ({ removeBackground: vi.fn(async () => { throw new Error("not asked for"); }) }));

/** A line that brings `mbPerSecond`, stops after `stopAt` MB, or is cut there. */
const line = (mbPerSecond: number, { size = 44, stopAt = Infinity, cutAt = Infinity } = {}) => {
  let sent = 0;
  return new Response(
    new ReadableStream<Uint8Array>({
      async pull(c) {
        if (sent >= stopAt) return new Promise(() => {});
        await new Promise((r) => setTimeout(r, 1000));
        if (sent >= cutAt) throw new TypeError("network error");
        c.enqueue(new Uint8Array(Math.min(mbPerSecond, size - sent) * MB));
        sent += mbPerSecond;
        if (sent >= size) c.close();
      },
    }),
    { headers: { "content-length": String(size * MB) } },
  );
};

let segmentation: typeof import("@/lib/segmentation");
let download: typeof import("@/lib/cutoutDownload");
let answer: (url: string) => Promise<Response>;
const asDevice = (userAgent: string) => vi.stubGlobal("navigator", { userAgent, onLine: true });
const ANDROID = "Mozilla/5.0 (Linux; Android 11; Redmi 9A) Chrome/130 Mobile";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130";

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  h.dtypes.length = 0;
  for (const key of Object.keys(h.env)) delete h.env[key as keyof typeof h.env];
  h.env.fetch = ((url: RequestInfo | URL) => answer(String(url))) as typeof fetch;
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage() {}, putImageData() {},
    getImageData: (_x: number, _y: number, w: number, hh: number) => ({ data: new Uint8ClampedArray(w * hh * 4), width: w, height: hh }),
  } as never);
  asDevice(ANDROID);
  segmentation = await import("@/lib/segmentation");
  download = await import("@/lib/cutoutDownload");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const cut = () => {
  const state: { cutout?: unknown; error?: Error } = {};
  segmentation.removeBgSmart({} as HTMLImageElement, new Blob(), { width: 20, height: 20 })
    .then((c) => { state.cutout = c; }, (e) => { state.error = e; });
  return state;
};
const pass = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);

describe("the first download", () => {
  it("may take five minutes on a slow line, and shows how far it is", async () => {
    answer = async () => line(0.15);
    const run = cut();
    await pass(5);
    expect(download.cutoutStage()).toEqual({ at: "downloading", receivedMb: 0, totalMb: 44, slow: false });
    await pass(80);
    expect(download.cutoutStage()).toEqual({ at: "downloading", receivedMb: 12, totalMb: 44, slow: true });
    await pass(120);
    expect(run.error).toBeUndefined();
    await pass(120);
    expect(run.cutout).toBeDefined();
    expect(download.cutoutStage()).toEqual({ at: "working" });
  });

  it("ends 30 seconds after the last data, and trying again starts a new one", async () => {
    answer = async () => line(2, { stopAt: 10 });
    const run = cut();
    await pass(20);
    expect(run.error).toBeUndefined();
    await pass(20);
    expect(run.error).toBeInstanceOf(download.CutoutDownloadError);
    expect(download.cutoutStage()).toEqual({ at: "start" });
    answer = async () => line(10);
    const again = cut();
    await pass(10);
    expect(again.cutout).toBeDefined();
  });

  it("is not followed by a second, larger one when the connection breaks on a laptop", async () => {
    asDevice(WINDOWS);
    answer = async () => line(2, { cutAt: 10 });
    const run = cut();
    await pass(30);
    expect(run.error).toBeInstanceOf(download.CutoutDownloadError);
    expect(h.dtypes).toEqual(["q8"]);
  });

  it.each([["the model", WEIGHTS], ["the engine", ENGINE]])("ends when no host answers for %s, without asking for a second engine", async (_n, silent) => {
    asDevice(WINDOWS);
    h.env.backends = { onnx: { wasm: { wasmPaths: { wasm: ENGINE } } } };
    vi.stubGlobal("caches", { open: async () => ({ match: async () => undefined, put: async () => {} }) });
    h.env.fetch = ((url: RequestInfo | URL, init?: RequestInit) => {
      if (silent === ENGINE ? String(url) !== ENGINE : String(url) === ENGINE) return Promise.resolve(new Response("x"));
      return new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)));
    }) as typeof fetch;
    const run = cut();
    await pass(50);
    expect(run.error).toBeInstanceOf(download.CutoutDownloadError);
  });

  it("works on Try again after the engine's own files could not be fetched", async () => {
    // Started without them, the engine stays broken until the page is loaded again.
    h.env.backends = { onnx: { wasm: { wasmPaths: { wasm: ENGINE } } } };
    const kept = new Map<string, Response>();
    vi.stubGlobal("caches", { open: async () => ({ match: async (u: string) => kept.get(u), put: async (u: string, r: Response) => void kept.set(u, r) }) });
    answer = async (url) => { if (url === ENGINE) throw new TypeError("Failed to fetch"); return line(20); };
    const run = cut();
    await pass(10);
    expect(run.error).toBeInstanceOf(download.CutoutDownloadError);
    expect(h.dtypes).toEqual([]);
    answer = async (url) => (url === ENGINE ? new Response("engine") : line(20));
    const again = cut();
    await pass(10);
    expect(again.cutout).toBeDefined();
    expect(kept.has(ENGINE)).toBe(true);
  });
});

describe("the cut-out itself", () => {
  it("is given up after 120 seconds without a download", async () => {
    const run = vi.fn();
    download.withCutoutLimit(new Promise(() => {})).catch(run);
    await pass(119);
    expect(run).not.toHaveBeenCalled();
    await pass(1);
    expect(run).toHaveBeenCalled();
  });
});

describe("the size of the download", () => {
  it.each([["a phone", ANDROID], ["a laptop without a newer graphics chip", WINDOWS]])("is the small model on %s", async (_n, agent) => {
    asDevice(agent);
    answer = async () => line(44);
    const run = cut();
    await pass(5);
    expect(run.cutout).toBeDefined();
    expect(h.dtypes).toEqual(["q8"]);
  });
});

describe("the words after a failure on a phone that is offline", () => {
  it("name the connection only when a download needed it", () => {
    vi.stubGlobal("navigator", { userAgent: ANDROID, onLine: false });
    expect(segmentation.cutoutFailedWords(new download.CutoutDownloadError())).toContain("You are offline");
    expect(segmentation.cutoutFailedWords(new Error("[model-load] ChunkLoadError: Loading chunk 12 failed."))).toContain("You are offline");
    expect(segmentation.cutoutFailedWords(new Error("Out of memory"))).toBe(segmentation.CUTOUT_FAILED);
  });
});
