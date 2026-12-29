/** On a slow phone a time limit ran out before the drawing, or the change came a frame late, and the work began with nothing on the screen. */
import { afterEach, expect, it, vi } from "vitest";
import { nextPaint } from "@/lib/nextPaint";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("waits for the drawing however long it takes, but not on a page in the background", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  let draw: FrameRequestCallback = () => {};
  vi.stubGlobal("requestAnimationFrame", (done: FrameRequestCallback) => { draw = done; return 1; });
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  const done = vi.fn();
  void nextPaint().then(done);
  await vi.advanceTimersByTimeAsync(5000);
  expect(done).not.toHaveBeenCalled();
  draw(0);
  await vi.advanceTimersByTimeAsync(5000);
  expect(done).not.toHaveBeenCalled();
  draw(0);
  await vi.advanceTimersByTimeAsync(1);
  expect(done).toHaveBeenCalledTimes(1);

  hidden.mockReturnValue(true);
  void nextPaint().then(done);
  await vi.advanceTimersByTimeAsync(1);
  expect(done).toHaveBeenCalledTimes(2);
  vi.unstubAllGlobals();
});
