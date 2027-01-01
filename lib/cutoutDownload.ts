/**
 * The first cut-out on a device downloads its software: about 45 MB, or 90 MB
 * for a newer graphics chip. This keeps count of that download for every tool
 * that cuts out a photo, and tells a slow download from a dead one. The download
 * is shared by all tools, so the count is kept here and not in a component.
 */
import { isConnectionError } from "./loadError";
import { withTimeout } from "./withTimeout";

export type CutoutStage =
  /** Nothing asked for yet, or nothing left to download. */
  | { at: "start" }
  | { at: "downloading"; receivedMb: number; totalMb: number; slow: boolean }
  /** Downloaded on this page; from here on it is work on this device. */
  | { at: "working" };

/** The download could not be finished: the connection is the cause, not the photo or the device. */
export class CutoutDownloadError extends Error {
  constructor(cause?: unknown) {
    super("The background tool could not be downloaded.", { cause });
    this.name = "CutoutDownloadError";
  }
}

/** There is no cut-out because something it needs could not be downloaded. */
export const isLostDownload = (error: unknown) => error instanceof CutoutDownloadError || isConnectionError(error);

/** A download that brings nothing for this long is given up. */
export const DOWNLOAD_STALL_MS = 30_000;
/** After this long the words change, so the visitor knows it has not stopped. */
export const SLOW_DOWNLOAD_MS = 10_000;
/** Longest wait for one cut-out, not counting the download. */
export const CUTOUT_WORK_LIMIT_MS = 120_000;

const MB = 1_000_000;

let stage: CutoutStage = { at: "start" };
/** Downloads under way now. While there is one, the work clock stands still. */
let running = 0;
const listeners = new Set<() => void>();

export const cutoutStage = (): CutoutStage => stage;

export function onCutoutStage(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function show(next: CutoutStage): void {
  stage = next;
  listeners.forEach((listener) => listener());
}

/**
 * Passes a download through, counting it and giving up when it stalls.
 * `showProgress` is for the one big file; the small ones only keep the clock still.
 */
export function watchDownload(response: Response, showProgress: boolean): Response {
  if (!response.ok || !response.body) return response;
  const reader = response.body.getReader();
  const totalMb = Math.round(Number(response.headers.get("content-length") ?? 0) / MB);
  let received = 0;
  let slowTimer: ReturnType<typeof setTimeout> | undefined;
  let slow = false;
  const count = () => {
    const receivedMb = Math.floor(received / MB);
    if (stage.at === "downloading" && stage.receivedMb === receivedMb && stage.slow === slow) return;
    show({ at: "downloading", receivedMb, totalMb, slow });
  };

  running += 1;
  if (showProgress) {
    count();
    slowTimer = setTimeout(() => { slow = true; count(); }, SLOW_DOWNLOAD_MS);
  }
  let open = true;
  const end = (next: CutoutStage) => {
    if (!open) return;
    open = false;
    running -= 1;
    clearTimeout(slowTimer);
    if (showProgress) show(next);
  };

  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await withTimeout(reader.read(), DOWNLOAD_STALL_MS, "The download stalled.");
        if (done) {
          end({ at: "working" });
          controller.close();
          return;
        }
        received += value.byteLength;
        if (showProgress) count();
        controller.enqueue(value);
      } catch (error) {
        end({ at: "start" });
        reader.cancel(error).catch(() => { /* already gone */ });
        controller.error(new CutoutDownloadError(error));
      }
    },
    cancel(reason) {
      end({ at: "start" });
      return reader.cancel(reason);
    },
  });
  return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
}

/**
 * Gives one cut-out CUTOUT_WORK_LIMIT_MS. The clock starts again whenever a
 * download is under way: that has its own limit, and on a slow line it takes
 * longer than any cut-out. Counted in ticks, so a laptop that slept is not late.
 */
export function withCutoutLimit<T>(work: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const tick = 1000;
    let waited = 0;
    const clock = setInterval(() => {
      waited = running > 0 ? 0 : waited + tick;
      if (waited < CUTOUT_WORK_LIMIT_MS) return;
      clearInterval(clock);
      reject(new Error("The cut-out took too long."));
    }, tick);
    work.then(resolve, reject).finally(() => clearInterval(clock));
  });
}
