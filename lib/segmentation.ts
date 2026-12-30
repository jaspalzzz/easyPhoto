/**
 * Background segmentation — @imgly/background-removal.
 * ---------------------------------------------------
 * Runs an ONNX model fully client-side to cut the person out of the photo.
 * We use the cutout for two things:
 *   1. Background replacement — composite the person over spec.background.hex.
 *   2. crownY — the PREFERRED crown measurement. Landmark models can't see
 *      through hair, but the cutout's alpha mask can: within the head's
 *      horizontal span, the topmost opaque pixel IS the true top of the head.
 *
 * Privacy: the model + wasm download from a CDN (assets only). NO image bytes
 * ever leave the device — inference is local.
 *
 * Lazy-loaded so the (heavy) model never blocks first paint.
 */

import { grainPlainWall, removeMatteSpecks } from "@/lib/matteSpecks";
import { CutoutDownloadError, watchDownload, withCutoutLimit } from "@/lib/cutoutDownload";
import type { EngineLabel } from "@/lib/analytics";
import { isConnectionError } from "@/lib/loadError";
import { withTimeout } from "./withTimeout";

/** What the visitor reads when the cut-out engine gave up. Not "try another image": the photo is not the cause. */
export const CUTOUT_FAILED =
  "Background removal didn't finish. Close other tabs and tap Try again. If it stops again, reload this page. Your photo stays on your device.";
const CONNECTION_DROPPED =
  "The connection dropped. Tap Try again. If it stops again, reload this page. Your photo stays on your device.";
const CUTOUT_OFFLINE =
  "You are offline, and the background tool still has to be downloaded. Connect to the internet and tap Try again. Your photo stays on your device.";

const isLostDownload = (error: unknown) => error instanceof CutoutDownloadError || isConnectionError(error);

/** Why there is no cut-out, for the visitor. The connection is the reason only when something had to be downloaded. */
export const cutoutFailedWords = (error: unknown): string => {
  if (!isLostDownload(error)) return CUTOUT_FAILED;
  return navigator.onLine === false ? CUTOUT_OFFLINE : CONNECTION_DROPPED;
};

let isnetFailures = 0;

/**
 * Remove the background from a source image, returning an RGBA cutout canvas
 * drawn at the SOURCE dimensions (so all coordinates stay in source space,
 * matching the face measurements fed to computeCrop).
 */
export async function removeBg(
  source: Blob,
  size: { width: number; height: number }
): Promise<HTMLCanvasElement> {
  const { removeBackground } = await import("@imgly/background-removal");
  const cutBlob = await removeBackground(source, {
    // @imgly keeps the outcome of its first start for each set of options, also a
    // failed one. After a failure the options differ, so it really starts again.
    fetchArgs: { attempt: isnetFailures },
    // fp16 balances quality vs. speed; default output is a transparent PNG.
    model: "isnet_fp16",
    // Self-hosted on R2 — keeps staticimgly.com out of the CSP and hides the
    // model identity from competitors. Assets live under the seg/imgly/ prefix
    // of the easyphoto-models bucket. Staging helper: scripts/prepare-imgly-folder.mjs
    publicPath: "https://models.easyphoto.in/seg/imgly/",
    output: { format: "image/png" },
  }).catch((e: unknown) => {
    isnetFailures += 1;
    throw e;
  });

  const bitmap = await createImageBitmap(cutBlob);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not acquire 2D canvas context.");
  // Draw scaled to source dims in case the model returned a different size.
  ctx.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close?.();
  // Un-spill old-background colour from the soft hair edge (same finish the RMBG
  // path gets), so the isnet fallback composites cleanly too.
  decontaminateForeground(canvas);
  return canvas;
}

/**
 * Topmost opaque pixel of the cutout within the head's horizontal span = crownY.
 * Requires a small run of opaque pixels per row to ignore stray mask specks.
 *
 * @returns crownY in source pixels, or null if no opaque region is found.
 */
export function findCrownY(
  cutout: HTMLCanvasElement,
  xSpan: { min: number; max: number },
  opts: { alphaThreshold?: number } = {}
): number | null {
  const alphaThreshold = opts.alphaThreshold ?? 128;
  const w = cutout.width;
  const h = cutout.height;
  const ctx = cutout.getContext("2d");
  if (!ctx) return null;

  // Constrain the search to the head's horizontal span (a little padding helps
  // catch hair that flares wider than the face oval).
  const pad = Math.round((xSpan.max - xSpan.min) * 0.1);
  const x0 = Math.max(0, Math.floor(xSpan.min - pad));
  const x1 = Math.min(w - 1, Math.ceil(xSpan.max + pad));
  const spanW = Math.max(1, x1 - x0 + 1);
  // Require ~2% of the span (min 3px) opaque to count as real head, not noise.
  const minRun = Math.max(3, Math.round(spanW * 0.02));

  const { data } = ctx.getImageData(x0, 0, spanW, h);
  for (let y = 0; y < h; y++) {
    let opaque = 0;
    const rowStart = y * spanW * 4;
    for (let i = 0; i < spanW; i++) {
      if (data[rowStart + i * 4 + 3] >= alphaThreshold) {
        if (++opaque >= minRun) return y;
      }
    }
  }
  return null;
}

/**
 * Composite a cutout over the spec background colour at full source dimensions.
 * The result is a fully-opaque image (spec bg behind the person) that the crop
 * + Pica resize then operate on — so the exported photo has the correct,
 * per-country background. NEVER hardcode white here.
 */
export function compositeFull(
  cutout: HTMLCanvasElement,
  hex: string
): HTMLCanvasElement {
  const out = document.createElement("canvas");
  out.width = cutout.width;
  out.height = cutout.height;
  const ctx = out.getContext("2d");
  if (!ctx) throw new Error("Could not acquire 2D canvas context.");
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(cutout, 0, 0);
  return out;
}

/**
 * Foreground decontamination (edge un-spill) — operates on raw RGBA bytes.
 *
 * At a soft hair edge the cutout's colour is α·F + (1−α)·B_old, so the ORIGINAL
 * background colour is baked into every translucent pixel. Composited onto a NEW
 * background it resurfaces as a faint fringe — e.g. warm room light behind grey
 * hair shows up as a brown halo on a white passport. (This is the gap between
 * our output and a studio matte; a better MASK alone can't fix it because the
 * colour, not the alpha, is wrong.)
 *
 * Fix: nudge the COLOUR of translucent edge pixels toward the true foreground
 * colour bled in from the adjacent opaque hair, weighting neighbours by α² so
 * the trusted opaque pixels dominate. Alpha is left untouched, so soft wisps are
 * KEPT — only their contaminated colour is corrected. A few passes cover the
 * thin 1–3px fringe. Near-invisible outermost wisps (α below ~10%) are skipped:
 * they barely contribute to the composite and aren't worth smearing colour into.
 *
 * In-place, allocation-light (one Int32 index of the edge band), so it is safe
 * on the memory-tight mobile cutout path too.
 */
function decontaminateData(
  d: Uint8ClampedArray,
  w: number,
  h: number
): void {
  if (w < 3 || h < 3) return;
  const n = w * h;
  const LOW = 24; // below this α a pixel is ~invisible once composited
  const SOLID = 230; // at/above this α the colour is trusted true foreground
  const PASSES = 3;

  // Index the translucent edge band once (two passes: count, then fill).
  let count = 0;
  for (let i = 0; i < n; i++) {
    const a = d[i * 4 + 3];
    if (a >= LOW && a < SOLID) count++;
  }
  if (!count) return;
  const band = new Int32Array(count);
  let bi = 0;
  for (let i = 0; i < n; i++) {
    const a = d[i * 4 + 3];
    if (a >= LOW && a < SOLID) band[bi++] = i;
  }

  for (let p = 0; p < PASSES; p++) {
    for (let k = 0; k < count; k++) {
      const i = band[k];
      const x = i % w;
      const y = (i - x) / w;
      let sw = 0;
      let sr = 0;
      let sg = 0;
      let sb = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          const j = (ny * w + nx) * 4;
          const an = d[j + 3] / 255;
          const wgt = an * an; // α²: opaque (true-FG) neighbours dominate
          if (wgt <= 0) continue;
          sw += wgt;
          sr += wgt * d[j];
          sg += wgt * d[j + 1];
          sb += wgt * d[j + 2];
        }
      }
      if (sw > 0) {
        const o = i * 4;
        d[o] = sr / sw;
        d[o + 1] = sg / sw;
        d[o + 2] = sb / sw;
      }
    }
  }
}

/**
 * Matte denoise (despeckle) — operates on raw RGBA bytes, ALPHA channel only.
 *
 * The model's matte is copied straight to the output alpha, so any per-pixel
 * speckle the model emits becomes visible grain. On low-contrast cases (grey
 * hair on a light background) the model is uncertain and the matte comes back
 * speckled — isolated pixels whose alpha jumps far from their neighbours. That
 * speckle IS the "noise" at the hair edge.
 *
 * We replace ONLY genuine outliers: a pixel whose alpha differs from its 3×3
 * median by more than OUTLIER is snapped to that median; everything else is left
 * exactly as-is. Crucially this is NOT a blur — consistent soft wisps (alpha
 * close to their neighbours) pass through untouched, and the certain interior
 * (α≈255) and exterior (α≈0) are skipped entirely, so a clean matte is a no-op.
 * That's why it fixes the noisy grey-hair case without degrading the 8 clean
 * ones. Snapshots alpha so the median always reads the ORIGINAL matte.
 */
function denoiseMatteData(d: Uint8ClampedArray, w: number, h: number): void {
  if (w < 3 || h < 3) return;
  const n = w * h;
  const LOW = 12; // ≤ this α is certain background — can't be edge speckle
  const HIGH = 243; // ≥ this α is certain foreground — leave solid hair alone
  const OUTLIER = 64; // α must deviate this far from the local median to count
  // Snapshot the alpha plane: the median must read the original matte, not the
  // partly-despeckled one, or corrections would cascade pixel-to-pixel.
  const a = new Uint8Array(n);
  for (let i = 0; i < n; i++) a[i] = d[i * 4 + 3];
  const m = new Uint8Array(9);
  for (let i = 0; i < n; i++) {
    const av = a[i];
    if (av <= LOW || av >= HIGH) continue; // only the uncertain band can speckle
    const x = i % w;
    const y = (i - x) / w;
    let c = 0;
    for (let dy = -1; dy <= 1; dy++) {
      const ny = y + dy < 0 ? 0 : y + dy >= h ? h - 1 : y + dy;
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx < 0 ? 0 : x + dx >= w ? w - 1 : x + dx;
        m[c++] = a[ny * w + nx];
      }
    }
    // Insertion sort of the 9 samples → median at index 4.
    for (let p = 1; p < 9; p++) {
      const v = m[p];
      let q = p - 1;
      while (q >= 0 && m[q] > v) {
        m[q + 1] = m[q];
        q--;
      }
      m[q + 1] = v;
    }
    const med = m[4];
    if (Math.abs(av - med) > OUTLIER) d[i * 4 + 3] = med;
  }
}

/**
 * Full matte cleanup applied to every cutout before compositing: despeckle the
 * alpha (kill model noise), then un-spill the old background colour from the
 * soft edge. Order matters — denoise the matte first so colour decontamination
 * reads a clean alpha band.
 */
function cleanCutoutData(d: Uint8ClampedArray, w: number, h: number): void {
  denoiseMatteData(d, w, h);
  decontaminateData(d, w, h);
}

/**
 * Canvas wrapper around {@link cleanCutoutData} for cutouts produced outside
 * finishCutout (the isnet/@imgly fallback). Reads the pixels, despeckles +
 * un-spills, writes them back. No-op-safe if the context can't be acquired.
 */
export function decontaminateForeground(cutout: HTMLCanvasElement): void {
  const ctx = cutout.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  const img = ctx.getImageData(0, 0, cutout.width, cutout.height);
  cleanCutoutData(img.data, cutout.width, cutout.height);
  ctx.putImageData(img, 0, 0);
}

// ── Premium matting via RMBG-1.4 (transformers.js) ──────────────────────────
// isnet (onnxruntime WASM) OOMs on mobile, so phones run RMBG-1.4 instead:
// webgpu/fp16 on f16-capable GPUs, otherwise the WASM runtime. Privacy: only
// the model downloads (from Hugging Face); the image never leaves the device.

/**
 * How long the WebGPU adapter probe may take. requestAdapter() normally answers
 * in milliseconds, but can hang on some browser/driver combinations — and every
 * background-removal run awaits this probe before picking an engine. A probe
 * that slow is treated as "no usable WebGPU" (→ the WASM engine).
 */
export const WEBGPU_PROBE_TIMEOUT_MS = 3_000;

/**
 * Whether the WebGPU adapter supports the `shader-f16` feature. fp16 models
 * fail at model-load on adapters without it ("device does not support fp16"),
 * so callers fall back to a WASM path there. Bounded by WEBGPU_PROBE_TIMEOUT_MS.
 */
export async function webgpuSupportsF16(): Promise<boolean> {
  const gpu =
    typeof navigator !== "undefined"
      ? (navigator as Navigator & {
          gpu?: {
            requestAdapter: () => Promise<{
              features?: { has: (f: string) => boolean };
            } | null>;
          };
        }).gpu
      : undefined;
  if (!gpu) return false;
  try {
    const adapter = await withTimeout(
      gpu.requestAdapter(),
      WEBGPU_PROBE_TIMEOUT_MS,
      "WebGPU adapter request timed out."
    );
    return !!adapter?.features?.has("shader-f16");
  } catch {
    return false;
  }
}


// RMBG-1.4 is a CUSTOM architecture: its config.json has no standard model_type,
// so pipeline("image-segmentation", …) and AutoModel auto-resolution both fail
// with "unsupported model type". The supported path is AutoModel +
// AutoProcessor with explicit configs (model_type: "custom" + the processor
// settings RMBG-1.4 expects). We cache model + processor; failures reset so one
// error can't permanently disable the path.

// R2 folder for the self-hosted weights: models.easyphoto.in/<SEG_ID>/onnx/…
// transformers.js stores every file it downloads in the browser Cache API
// ("transformers-cache"), keyed by this URL — even when the bytes came from the
// mirror — and later serves it from there with NO revalidation. So to ship a NEW
// model you MUST cache-bust by changing this id and uploading under the matching
// new R2 folder (e.g. "seg-v2/"). NEVER overwrite the files in place — returning
// users would be pinned to the stale model until their browser evicts it, which a
// Cloudflare purge cannot fix. Bump = clean rollout. (public/_headers does not
// apply to models.easyphoto.in; checked 6 Oct 2026, the host sends no
// Cache-Control and Cloudflare reports cf-cache-status: DYNAMIC, i.e. no edge
// caching.)
const SEG_ID = "seg";

// RMBG-1.4's image preprocessor settings. transformers REQUIRES a
// preprocessor_config.json to exist (a 404 throws, even though we also pass this
// inline to AutoProcessor). We deliberately do NOT host it on R2 — instead the
// fetch wrapper serves it synthetically from here, so there is ZERO Hugging Face
// traffic in normal operation (the model name never leaks) and no extra R2 object
// to keep in sync. The weights take 1024 × 1024 only, whatever canvas they are fed.
const RMBG_PREPROCESSOR = {
  do_normalize: true,
  do_pad: false,
  do_rescale: true,
  do_resize: true,
  image_mean: [0.5, 0.5, 0.5],
  image_std: [1, 1, 1],
  feature_extractor_type: "ImageFeatureExtractor",
  resample: 2,
  rescale_factor: 0.00392156862745098,
  size: { width: 1024, height: 1024 },
};

/**
 * How long the primary model host (models.easyphoto.in) may take to START
 * answering — i.e. send response headers — before we try the mirror. Normally
 * well under a second, even on mobile data. Once headers arrive the download
 * may take as long as it needs, as long as data keeps coming (watchDownload).
 */
export const SEG_PRIMARY_TTFB_MS = 15_000;
/** The same where there is no other place to try: the mirror, and the engine's own files. */
const LAST_HOST_TTFB_MS = 30_000;

/**
 * fetch() that aborts if no response (headers) arrives within `ms`. The
 * caller's own `init.signal` is still honoured, for the whole download.
 */
async function fetchWithFirstByteTimeout(
  fetchFn: typeof fetch,
  url: RequestInfo | URL,
  init: RequestInit | undefined,
  ms: number
): Promise<Response> {
  const controller = new AbortController();
  const callerSignal = init?.signal;
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort(callerSignal.reason);
    else
      callerSignal.addEventListener("abort", () => controller.abort(callerSignal.reason), {
        once: true,
      });
  }
  const timer = setTimeout(
    () => controller.abort(new DOMException("No response from the model host.", "TimeoutError")),
    ms
  );
  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The fetch transformers.js uses for the segmentation model. Requests for
 * `<host>/<SEG_ID>/<file>` are served from our own R2 domain; if it errors,
 * returns a 5xx/missing weight, or doesn't start answering within
 * SEG_PRIMARY_TTFB_MS, the same file comes from the Hugging Face mirror.
 * Every other request (the engine's own files) goes straight to `origFetch`.
 */
export function createSegFetch(origFetch: typeof fetch): typeof fetch {
  const segFile = new RegExp(`/${SEG_ID}/(.+)$`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return async (input: any, init?: any) => {
    const url = typeof input === "string" ? input : input?.url ?? "";
    const m = segFile.exec(url);
    if (m) {
      const file = m[1]; // "onnx/model_quantized.onnx" | "config.json" | …
      // Serve the required preprocessor config from code — never the network —
      // so no Hugging Face request (and no model-name leak) ever fires for it.
      if (file === "preprocessor_config.json") {
        return new Response(JSON.stringify(RMBG_PREPROCESSOR), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      const isWeights = /\.onnx$/i.test(file);
      try {
        const res = await fetchWithFirstByteTimeout(
          origFetch,
          `https://models.easyphoto.in/${SEG_ID}/${file}`,
          init,
          SEG_PRIMARY_TTFB_MS
        );
        if (res.ok) return watchDownload(res, isWeights);
        // 404 on a NON-weight file (e.g. preprocessor_config.json, which we
        // don't host because the config is supplied inline) means "absent on
        // R2", not "R2 down". Return the 404 so transformers uses the inline
        // config — do NOT fall through to Hugging Face, which would leak the
        // model name in the network on every run. Only weights (and server
        // errors) get the reliability mirror below.
        if (res.status === 404 && !isWeights) return res;
      } catch (e) {
        // The caller cancelled: honour that instead of retrying elsewhere.
        if (init?.signal?.aborted) throw e;
        // R2 unreachable or stalled — fall through to the mirror below.
        console.warn("Model host unavailable; using the mirror.", e);
      }
      // Reliability fallback: identical weights, different origin. Only fires
      // if R2 is down (network error / 5xx), stalls before answering, or a
      // weight file is missing; the model name is never in the primary URL.
      // NOTE: keep this mirror in sync with whatever weights SEG_ID points at.
      try {
        const res = await fetchWithFirstByteTimeout(
          origFetch,
          `https://huggingface.co/briaai/RMBG-1.4/resolve/main/${file}`,
          init,
          LAST_HOST_TTFB_MS
        );
        return watchDownload(res, isWeights);
      } catch (e) {
        if (init?.signal?.aborted) throw e;
        throw new CutoutDownloadError(e);
      }
    }
    return watchDownload(await fetchWithFirstByteTimeout(origFetch, input, init, LAST_HOST_TTFB_MS), false);
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let rmbgModelPromise: Promise<any> | null = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let rmbgProcessorPromise: Promise<any> | null = null;
let rmbgModelKey = "";

/**
 * Drop the cached RMBG model/processor so the WASM heap can be reclaimed.
 * The next run re-instantiates from the browser's HTTP cache (no re-download
 * on a warm cache) — a few seconds of setup traded for ~150MB of tab memory,
 * which is the difference between working and crashing on low-RAM iPhones.
 */
export function disposeRMBG(): void {
  const pending = rmbgModelPromise;
  rmbgModelPromise = null;
  rmbgProcessorPromise = null;
  rmbgModelKey = "";
  // Actually release the ORT InferenceSession. With wasm.proxy=true the model
  // lives in a Web Worker, so nulling the JS promise alone leaves the worker's
  // ~150MB WASM heap resident — the OOM guard would silently do nothing. The
  // model's dispose() releases the session (and signals the proxy worker).
  pending
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ?.then((m: any) => m?.dispose?.())
    .catch(() => {
      /* model failed to load or has no dispose(); nothing to release */
    });
}

/** Where transformers.js keeps the files it downloads. */
const TRANSFORMERS_CACHE = "transformers-cache";

/**
 * Puts the engine that runs the model in the cache transformers.js reads, before
 * it starts. If it starts without them it fails for as long as the page is open,
 * and "Try again" could never work, also not once the connection was back.
 */
async function fetchEngine(
  fetchFn: typeof fetch,
  paths: unknown
): Promise<void> {
  if (typeof caches === "undefined" || !paths || typeof paths !== "object") return;
  // Once started, the addresses are blob: ones and there is nothing to do.
  const urls = Object.values(paths).filter((url): url is string => typeof url === "string" && url.startsWith("https:"));
  let cache: Cache;
  try {
    cache = await caches.open(TRANSFORMERS_CACHE);
  } catch {
    return; // No cache in this browser (private window): transformers.js downloads as it goes.
  }
  await Promise.all(urls.map(async (url) => {
    if (await cache.match(url)) return;
    const response = await fetchFn(url);
    if (!response.ok) throw new Error(`${response.status} for ${url}`);
    const file = await response.blob();
    // A full disk is no reason to stop: the file is then downloaded again.
    await cache.put(url, new Response(file, { headers: response.headers })).catch((e) => console.warn("Engine not cached.", e));
  }));
}

/**
 * The script the engine runs in beside the page. The engine asks for it itself,
 * but only after the 44 MB model, and when that one request is lost it never
 * asks again: "Try again" failed until the page was loaded again (30 Dec 2026).
 * So it is fetched before the engine starts, and the engine then finds it in the
 * browser's cache. It has to be transformers.js's own copy, the file the engine asks for.
 */
const engineWorkerUrl = () =>
  new URL(
    "../node_modules/@huggingface/transformers/node_modules/onnxruntime-web/dist/ort.webgpu.bundle.min.mjs",
    import.meta.url
  ).href;
let engineWorkerFetched = false;
async function fetchEngineWorker(fetchFn: typeof fetch): Promise<void> {
  if (engineWorkerFetched) return;
  const response = await fetchFn(engineWorkerUrl());
  if (!response.ok) throw new Error(`${response.status} for the engine's worker`);
  // Read to the end, or the browser keeps only a part of it.
  await response.arrayBuffer();
  engineWorkerFetched = true;
}

async function getRMBG(opts: {
  device: string;
  dtype: string;
  threads?: number;
}) {
  const transformers = await import("@huggingface/transformers");
  const { AutoModel, AutoProcessor } = transformers;
  // Constrain WASM threads BEFORE the session is created. The threaded ORT
  // build allocates a large SharedArrayBuffer; single-thread uses a smaller,
  // growable heap — lower peak memory on constrained phones (iOS).
  if (opts.device === "wasm") {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const wasmEnv = (transformers as any).env?.backends?.onnx?.wasm;
      if (wasmEnv) {
        if (opts.threads) wasmEnv.numThreads = opts.threads;
        // Run ONNX in a Web Worker so inference NEVER blocks the main thread.
        // On low-end phones (iPhone 11, mid Android) a main-thread run froze the
        // whole page — couldn't scroll, the FAQ/footer stopped painting, and it
        // sometimes crashed. With numThreads=1 the heap stays small AND the UI
        // thread stays free. (Was previously false to save memory; the worker
        // copy is cheap next to keeping the page responsive.)
        wasmEnv.proxy = true;
      }
    } catch {
      /* env shape changed; ignore */
    }
  }

  // Self-host the model on our own R2 domain under a NEUTRAL id ("seg"), so the
  // URL (models.easyphoto.in/seg/onnx/model_*.onnx) never reveals "briaai/RMBG-1.4"
  // and we don't depend on huggingface.co.
  // R2 layout: seg/onnx/{model_quantized,model_fp16,model}.onnx + seg/config.json
  //
  // The host is PINNED ONCE and never mutated. transformers builds each file URL
  // lazily from env.remoteHost at fetch time (config.json and model.onnx are
  // separate fetches), so flipping env.remoteHost mid-load — as an inline
  // R2→HF fallback used to — races with an in-flight "seg" load and resolves it
  // against the wrong host, producing bogus `huggingface.co/seg/...` 401s.
  // Instead the reliability fallback (R2 outage → Hugging Face, same weights)
  // lives in a fetch wrapper, so the host stays constant and the name never
  // leaks in the primary URL.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const env = (transformers as any).env;
  if (env && !env.__epSegPinned) {
    env.__epSegPinned = true;
    env.allowRemoteModels = true;
    env.remoteHost = "https://models.easyphoto.in/";
    env.remotePathTemplate = "{model}/"; // {model}=SEG_ID → models.easyphoto.in/<SEG_ID>/<file>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const origFetch: typeof fetch = env.fetch
      ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
        env.fetch.bind(env)
      : // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (globalThis as any).fetch.bind(globalThis);
    env.fetch = createSegFetch(origFetch);
  }

  try {
    await Promise.all([
      fetchEngine(env.fetch, env.backends?.onnx?.wasm?.wasmPaths),
      opts.device === "wasm" && fetchEngineWorker(env.fetch),
    ]);
  } catch (e) {
    throw new CutoutDownloadError(e);
  }

  const modelKey = `${opts.device}:${opts.dtype}:${opts.threads ?? 0}`;
  if (!rmbgModelPromise || rmbgModelKey !== modelKey) {
    rmbgModelKey = modelKey;
    rmbgModelPromise = AutoModel.from_pretrained(SEG_ID, {
      // webgpu (Android) is fast; wasm (iOS, where webgpu OOMs at model-load)
      // is universal. q8 keeps memory low; fp16 balances quality on GPU.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      device: opts.device as any,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      dtype: opts.dtype as any,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      config: { model_type: "custom" } as any,
    }).catch((e: unknown) => {
      rmbgModelPromise = null;
      throw isLostDownload(e) ? new CutoutDownloadError(e) : e;
    });
  }
  if (!rmbgProcessorPromise) {
    // Neutral id; the preprocessor_config.json fetch is served synthetically by
    // the fetch wrapper above (from RMBG_PREPROCESSOR), and we also pass the
    // config inline here — so the processor never reaches the network and no
    // model name leaks regardless of source.
    rmbgProcessorPromise = AutoProcessor.from_pretrained(SEG_ID, {
      // RMBG-1.4 ships no preprocessor recognised by AutoProcessor, so supply it.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      config: RMBG_PREPROCESSOR as any,
    }).catch((e: unknown) => {
      rmbgProcessorPromise = null;
      throw e;
    });
  }
  const [model, processor] = await Promise.all([
    rmbgModelPromise,
    rmbgProcessorPromise,
  ]);
  return { model, processor };
}

/**
 * Premium background matting via WebGPU (RMBG-1.4). Returns an RGBA cutout canvas
 * at SOURCE dimensions (person opaque, background transparent) — same contract
 * as removeBg, so findCrownY/compositeFull are unchanged.
 */
export async function removeBgWebGPU(
  source: CanvasImageSource,
  size: { width: number; height: number },
  opts: {
    device?: string;
    dtype?: string;
    inputSize?: number;
    threads?: number;
  } = {}
): Promise<HTMLCanvasElement> {
  const device = opts.device ?? "webgpu";
  const dtype = opts.dtype ?? "fp16";
  const inputSize = opts.inputSize ?? 1024;

  // TEMP diagnostic: name the exact stage so an on-device failure says where.
  const stage = { at: "model-load" };

  try {
    const { model, processor } = await getRMBG({
      device,
      dtype,
      threads: opts.threads,
    });
    const { RawImage } = await import("@huggingface/transformers");

    // Build the model input at inputSize×inputSize ONLY. The network never sees
    // more than that, so loading a full 12–48MP photo into RawImage is wasted
    // memory (a 12MP photo = ~140MB float heap → OOM/crash on iOS Safari). A
    // small pre-resized canvas cuts that ~98%. We draw the already-decoded
    // source (HTMLImageElement) — no fetch (blob: dies under COEP on Android
    // Chrome) and no createImageBitmap (InvalidStateError on some browsers).
    stage.at = "decode";
    const modelCanvas = document.createElement("canvas");
    modelCanvas.width = inputSize;
    modelCanvas.height = inputSize;
    const mctx = modelCanvas.getContext("2d");
    if (!mctx) throw new Error("Could not acquire 2D canvas context.");
    mctx.drawImage(source, 0, 0, inputSize, inputSize);
    const { data: pixels } = mctx.getImageData(0, 0, inputSize, inputSize);
    // The small model needs help on an even wall. Only its own copy is changed;
    // the photo as it was tells afterwards which holes in the mask are real.
    const photo = dtype === "q8" ? pixels.slice() : undefined;
    if (dtype === "q8") grainPlainWall(pixels, inputSize, inputSize);
    const rawImg = new RawImage(pixels, inputSize, inputSize, 4);

    // Preprocess → infer → model returns a single-channel alpha matte (0..1).
    stage.at = "preprocess";
    const { pixel_values } = await processor(rawImg);
    stage.at = "inference";
    const { output } = await model({ input: pixel_values });
    if (!output) throw new Error("RMBG-1.4 produced no output tensor.");
    stage.at = "compose";
    const matte = RawImage.fromTensor(output[0].mul(255).to("uint8"));
    // The small model leaves specks of wall and pinholes in hair; the full one doesn't.
    if (dtype === "q8") removeMatteSpecks(matte.data as Uint8ClampedArray, matte.width, matte.height, photo);
    const maskImg = await matte.resize(size.width, size.height);
    // Compose at SOURCE resolution from the ORIGINAL image (full RGB quality)
    // with the mask upscaled to match — only here do we touch full dimensions.
    const cutout = await finishCutout(source, maskImg, size);
    // On the memory-tight path (iOS, the only single-thread one) drop the cached
    // model after a successful run: the session's WASM heap is the single biggest
    // allocation in the tab, and the weights re-load from the browser's cache if
    // the user runs again. Other engines keep it (re-runs are common and
    // desktop/Android have headroom).
    if (opts.threads === 1) disposeRMBG();
    return cutout;
  } catch (e) {
    // Also a lost part of the library itself: the next engine would be another large download.
    if (isLostDownload(e)) throw e instanceof CutoutDownloadError ? e : new CutoutDownloadError(e);
    // Tag the failing stage for logs; the store turns this into a graceful
    // fallback (original background + notice), never a hard failure.
    const msg = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    throw new Error(`[${stage.at}] ${msg}`);
  }
}

const IOS = /iPhone|iPad|iPod/i;
const PHONE = /Android|iPhone|iPad|iPod/i;
/** Decides the engine only; what a phone is shown never depends on it. */
const deviceIs = (kind: RegExp) => typeof navigator !== "undefined" && kind.test(navigator.userAgent);

/**
 * Set when the graphics chip gave up. The engine then stays broken until the page
 * is loaded again, and without this it chose the graphics chip again and failed
 * again, so such a phone never got a cut-out (30 Dec 2026). Kept for this tab only.
 */
const GPU_GAVE_UP = "cutout-gpu-gave-up";
const gpuGaveUp = () => {
  try {
    return sessionStorage.getItem(GPU_GAVE_UP) === "1";
  } catch {
    return false; // storage switched off
  }
};
const rememberGpuGaveUp = () => {
  try {
    sessionStorage.setItem(GPU_GAVE_UP, "1");
  } catch {
    /* storage switched off: the graphics chip is tried again after a reload */
  }
};

/** One way to run the cut-out model on this device. */
interface CutoutEngine {
  device: "webgpu" | "wasm";
  dtype: "fp16" | "q8";
  /** Side of the square copy the model reads. It scales that to 1024 itself. */
  inputSize: number;
  threads?: number;
  label: EngineLabel;
}

/**
 * The engines to try on this device, best first. One list for every tool: the
 * passport maker had its own, and gave laptops a 176 MB model where the others
 * used 44 MB for the same picture (compared on 45 photos, 30 Dec 2026).
 *   • iOS               → q8 on one thread; Safari's tab memory is tight. Until
 *                         30 Dec 2026 it read a 256 px copy to save memory. The
 *                         model enlarged that to 1024 anyway, so it only blurred
 *                         the hair edge.
 *   • newer GPU (f16)   → fp16 on the GPU, then q8 if the GPU gives up; after
 *                         that q8 alone for as long as the tab is open.
 *   • everything else   → q8. fp32 ran low-memory Android phones out of memory,
 *                         q8 on webgpu gives a broken mask, and fp32 on webgpu
 *                         crashes GPUs without f16.
 */
async function cutoutEngines(): Promise<CutoutEngine[]> {
  const small: CutoutEngine = { device: "wasm", dtype: "q8", inputSize: 1024, label: "wasm-q8" };
  if (deviceIs(IOS)) return [{ ...small, threads: 1 }];
  if (gpuGaveUp() || !(await webgpuSupportsF16())) return [small];
  const gpu: CutoutEngine = { device: "webgpu", dtype: "fp16", inputSize: 1024, label: "webgpu-fp16" };
  return deviceIs(PHONE) ? [gpu, small] : [{ ...gpu, inputSize: 2048 }, gpu, small];
}

/**
 * Cuts the person or object out of a photo with the best engine this device can
 * run, and says which one it was. Each engine has its own time limit. On a
 * computer @imgly's ISNet is the last resort: another model and another runtime.
 * Phones can't run it, so there the error goes to the caller.
 */
export async function cutOut(
  image: CanvasImageSource,
  blob: Blob,
  size: { width: number; height: number }
): Promise<{ cutout: HTMLCanvasElement; engine: EngineLabel }> {
  let lastErr: unknown;
  for (const { label, ...engine } of await cutoutEngines()) {
    // The small model's turn after a failure: every try on the graphics chip failed.
    if (lastErr && engine.device === "wasm") rememberGpuGaveUp();
    try {
      return { cutout: await withCutoutLimit(removeBgWebGPU(image, size, engine)), engine: label };
    } catch (e) {
      // The connection failed, not the engine: the next one is another download.
      if (e instanceof CutoutDownloadError) throw e;
      lastErr = e;
      console.warn(`Cut-out engine ${label} failed; trying the next one.`, e);
    }
  }
  if (deviceIs(PHONE)) throw lastErr;
  return { cutout: await withCutoutLimit(removeBg(blob, size)), engine: "isnet" };
}

/** Just the cut-out, for tools that don't report the engine. */
export async function removeBgSmart(
  image: CanvasImageSource,
  blob: Blob,
  size: { width: number; height: number }
): Promise<HTMLCanvasElement> {
  return (await cutOut(image, blob, size)).cutout;
}

/** Apply the alpha matte to the source image at the target size. */
async function finishCutout(
  source: CanvasImageSource,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  maskImg: any,
  size: { width: number; height: number }
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not acquire 2D canvas context.");
  ctx.drawImage(source, 0, 0, size.width, size.height);

  const imgData = ctx.getImageData(0, 0, size.width, size.height);
  const d = imgData.data;
  const md: ArrayLike<number> = maskImg.data;
  const ch: number = maskImg.channels || 1;
  const total = size.width * size.height;
  // Apply the matte in ~1M-pixel slices, yielding to the event loop between
  // each. After inference (now off-thread in a worker) this per-pixel pass was
  // the only remaining main-thread step — running it in one burst caused a
  // visible blip at "the moment of output" on fast-GPU phones (Android).
  // Chunking turns a single ~50ms freeze into sub-frame slices the browser can
  // paint between, with negligible added latency.
  // (A de-halo alpha curve was tried here but didn't help: the artifact is the
  // model keeping OPAQUE background near wispy hair, not a soft fringe — an
  // alpha curve can't remove fully-opaque pixels. Reverted to a direct copy.)
  const CHUNK = 1_000_000;
  for (let start = 0; start < total; start += CHUNK) {
    const end = Math.min(total, start + CHUNK);
    for (let i = start; i < end; i++) {
      // Mask value -> alpha (foreground opaque). What was already see-through
      // stays so: its hidden pixels are old background.
      d[i * 4 + 3] = Math.min(d[i * 4 + 3], md[i * ch]);
    }
    if (end < total) await new Promise((r) => setTimeout(r, 0));
  }
  // Clean the matte before compositing: despeckle the model's alpha (kills the
  // grey-hair noise) then un-spill the old background colour from the soft edge.
  // Reuses the buffer we already hold — no extra getImageData on this hot,
  // mobile-shared path.
  cleanCutoutData(d, size.width, size.height);
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

/**
 * Has the background of this picture been removed already? True when a good
 * part of it is fully see-through; a round picture or a soft shadow is not.
 */
export function isAlreadyCutOut(source: CanvasImageSource, size: { width: number; height: number }): boolean {
  const scale = Math.min(1, 200 / Math.max(size.width, size.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(size.width * scale));
  canvas.height = Math.max(1, Math.round(size.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  let clear = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 8) clear += 1;
  if (clear <= (data.length / 4) * 0.05) return false;
  // A round picture has clear corners and the whole room inside: it reaches both
  // sides at head height, where a person who was cut out leaves one of them clear.
  // Looked at just inside the edge, which a circle only touches at its middle.
  const row = Math.floor(canvas.height * 0.4) * canvas.width;
  const inset = Math.round(canvas.width * 0.05);
  return [row + inset, row + canvas.width - 1 - inset].some((p) => data[p * 4 + 3] < 8);
}
