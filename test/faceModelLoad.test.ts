/**
 * The face model load shared by every face tool (detectFace → getLandmarker)
 * must be bounded and must never cache a failure: a stall ends in
 * FaceModelLoadError, and after any failed load the next call loads afresh.
 *
 * MediaPipe is stubbed — the real one needs WebGL/wasm and CDN downloads.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const vision = vi.hoisted(() => ({
  isSimdSupported: vi.fn(),
  createFromOptions: vi.fn(),
}));
vi.mock("@mediapipe/tasks-vision", () => ({
  FilesetResolver: { isSimdSupported: vision.isSimdSupported },
  FaceLandmarker: { createFromOptions: vision.createFromOptions },
}));

import {
  detectFace,
  disposeLandmarker,
  FaceDetectionError,
  FaceModelLoadError,
  NoFaceError,
  FACE_MODEL_LOAD_ERROR,
  FACE_MODEL_LOAD_TIMEOUT_MS,
} from "@/lib/faceDetection";

const SIZE = { width: 1000, height: 1000 };
const IMAGE = {} as HTMLCanvasElement;

/** A landmarker whose detect() finds one face (all 478 points at the centre). */
function landmarker(faces = 1) {
  const pts = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
  return {
    detect: vi.fn(() => ({ faceLandmarks: Array.from({ length: faces }, () => pts) })),
    close: vi.fn(),
    setOptions: vi.fn(async () => {}),
  };
}

/** Track a promise's outcome without awaiting it (a hang must not hang the test). */
function outcome<T>(p: Promise<T>) {
  const o: { value?: T; error?: Error } = {};
  p.then(
    (v) => (o.value = v),
    (e) => (o.error = e)
  );
  return o;
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vision.isSimdSupported.mockResolvedValue(true);
  await disposeLandmarker();
});

afterEach(() => {
  vision.isSimdSupported.mockReset();
  vision.createFromOptions.mockReset();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("face model load", () => {
  it("gives up with FaceModelLoadError when the model download stalls", async () => {
    vision.createFromOptions.mockReturnValue(new Promise(() => {}));
    const run = outcome(detectFace(IMAGE, SIZE));

    await vi.advanceTimersByTimeAsync(FACE_MODEL_LOAD_TIMEOUT_MS - 1);
    expect(run.error, "must not give up before the limit").toBeUndefined();

    await vi.advanceTimersByTimeAsync(1);
    expect(run.error).toBeInstanceOf(FaceModelLoadError);
    // Still a FaceDetectionError, so the passport maker offers a plain Retry.
    expect(run.error).toBeInstanceOf(FaceDetectionError);
    expect(run.error).not.toBeInstanceOf(NoFaceError);
    expect(run.error?.message).toBe(FACE_MODEL_LOAD_ERROR);
  });

  it("does not cache a failed load: the next call loads afresh and succeeds", async () => {
    vision.isSimdSupported.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(detectFace(IMAGE, SIZE)).rejects.toBeInstanceOf(FaceModelLoadError);

    vision.createFromOptions.mockResolvedValue(landmarker());
    await expect(detectFace(IMAGE, SIZE)).resolves.toMatchObject({ faceCount: 1 });
    expect(vision.isSimdSupported).toHaveBeenCalledTimes(2);
  });

  it("does not cache a timed-out load either", async () => {
    vision.createFromOptions.mockReturnValueOnce(new Promise(() => {}));
    const first = outcome(detectFace(IMAGE, SIZE));
    await vi.advanceTimersByTimeAsync(FACE_MODEL_LOAD_TIMEOUT_MS);
    expect(first.error).toBeInstanceOf(FaceModelLoadError);

    vision.createFromOptions.mockResolvedValue(landmarker());
    await expect(detectFace(IMAGE, SIZE)).resolves.toMatchObject({ faceCount: 1 });
  });

  it("closes a landmarker that finishes loading after the time limit", async () => {
    const late = landmarker();
    let finish: (v: unknown) => void = () => {};
    vision.createFromOptions.mockReturnValueOnce(new Promise((r) => (finish = r)));
    const run = outcome(detectFace(IMAGE, SIZE));
    await vi.advanceTimersByTimeAsync(FACE_MODEL_LOAD_TIMEOUT_MS);
    expect(run.error).toBeInstanceOf(FaceModelLoadError);

    finish(late);
    await vi.advanceTimersByTimeAsync(0);
    expect(late.close).toHaveBeenCalled();
  });

  it("tries the CPU first, then the GPU, and keeps the no-face verdict", async () => {
    vision.createFromOptions
      .mockRejectedValueOnce(new Error("CPU delegate unavailable"))
      .mockResolvedValueOnce(landmarker(0));
    await expect(detectFace(IMAGE, SIZE)).rejects.toBeInstanceOf(NoFaceError);
    // GPU first froze the page for 6 to 10 s on a device without a real one.
    expect(vision.createFromOptions.mock.calls.map(([, o]) => o.baseOptions.delegate)).toEqual(["CPU", "GPU"]);
  });
});

describe("a second look", () => {
  const made = () => vision.createFromOptions.mock.calls.map(([, o]) => o.baseOptions.delegate);

  it("asks the GPU when the CPU finds nobody: it sees smaller faces", async () => {
    const cpu = landmarker(0);
    const gpu = landmarker(2);
    vision.createFromOptions.mockResolvedValueOnce(cpu).mockResolvedValueOnce(gpu);
    expect((await detectFace(IMAGE, SIZE, 2)).faceCount).toBe(2);
    expect(made()).toEqual(["CPU", "GPU"]);
    expect(cpu.close).toHaveBeenCalled();
    expect(vision.createFromOptions.mock.calls[1][1].numFaces).toBe(2);
  });

  it("never sets the GPU up again for another number of faces: that froze the page once more", async () => {
    const gpu = landmarker(2);
    vision.createFromOptions.mockResolvedValueOnce(landmarker(0)).mockResolvedValueOnce(gpu);
    expect((await detectFace(IMAGE, SIZE)).faceCount).toBe(1);
    expect((await detectFace(IMAGE, SIZE, 2)).faceCount).toBe(2);
    expect((await detectFace(IMAGE, SIZE)).faceCount).toBe(1);
    expect(gpu.setOptions).not.toHaveBeenCalled();
  });

  it("leaves the GPU out for a caller that can't have the page held", async () => {
    vision.createFromOptions.mockResolvedValue(landmarker(0));
    await expect(detectFace(IMAGE, SIZE, 1, false)).rejects.toBeInstanceOf(NoFaceError);
    expect(made()).toEqual(["CPU"]);
  });

  it("doesn't start the GPU for a face the CPU has found", async () => {
    vision.createFromOptions.mockResolvedValue(landmarker(1));
    await detectFace(IMAGE, SIZE);
    expect(made()).toEqual(["CPU"]);
  });

  it("says no face, not a failed load, where there is no usable GPU", async () => {
    vision.createFromOptions.mockResolvedValueOnce(landmarker(0)).mockRejectedValue(new Error("no WebGL"));
    await expect(detectFace(IMAGE, SIZE)).rejects.toBeInstanceOf(NoFaceError);
  });
});

describe("how many faces are looked for", () => {
  it("lets a second photo wait its turn while the first tries an unusable GPU", async () => {
    let failGpu = () => {};
    vision.createFromOptions
      .mockResolvedValueOnce(landmarker(0))
      .mockReturnValueOnce(new Promise((_, no) => (failGpu = () => no(new Error("no GPU")))))
      .mockResolvedValueOnce(landmarker(1));
    const first = outcome(detectFace(IMAGE, SIZE));
    await vi.advanceTimersByTimeAsync(1);
    const second = outcome(detectFace(IMAGE, SIZE));
    await vi.advanceTimersByTimeAsync(1);
    failGpu();
    await vi.advanceTimersByTimeAsync(1);
    expect(first.error).toBeInstanceOf(NoFaceError);
    expect(second.error).toBeUndefined();
    expect(second.value).toBeDefined();
  });

  it("measures the larger of two faces, whichever comes first", async () => {
    const at = (x: number, half: number) => Array.from({ length: 478 }, (_, i) => ({ x, y: 0.5 + (i === 152 ? half : i === 10 ? -half : 0) }));
    const lm = landmarker();
    lm.detect.mockReturnValue({ faceLandmarks: [at(0.2, 0.05), at(0.7, 0.2)] });
    vision.createFromOptions.mockResolvedValue(lm);
    expect(await detectFace(IMAGE, SIZE, 2)).toMatchObject({ faceCenterX: 700, chinY: 700, faceCount: 2 });
  });

  it("looks for two only when asked, and goes back to one", async () => {
    const lm = landmarker(2);
    vision.createFromOptions.mockResolvedValue(lm);
    await detectFace(IMAGE, SIZE);
    expect(lm.setOptions).not.toHaveBeenCalled();
    expect((await detectFace(IMAGE, SIZE, 2)).faceCount).toBe(2);
    expect(lm.setOptions).toHaveBeenLastCalledWith({ numFaces: 2 });
    await detectFace(IMAGE, SIZE);
    expect(lm.setOptions).toHaveBeenLastCalledWith({ numFaces: 1 });
  });
});
