/** "A few seconds" stood on the screen for two minutes. The wait now says how far the download is. */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { CutoutProgress } from "@/components/tool/CutoutProgress";
import { SLOW_DOWNLOAD_MS, watchDownload } from "@/lib/cutoutDownload";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.useFakeTimers();
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.useRealTimers();
});

it("tells the size, the progress and that it is still going, in every tool that waits", async () => {
  let send!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start(c) { send = c; } });
  act(() => root.render(<CutoutProgress label="Removing background…" />));
  expect(box.textContent).toContain("The first time, the background tool is downloaded.");
  expect(box.textContent).not.toContain("a few seconds");

  const file = watchDownload(new Response(body, { headers: { "content-length": "44403226" } }), true).arrayBuffer();
  await act(async () => { send.enqueue(new Uint8Array(12_500_000)); await vi.advanceTimersByTimeAsync(10); });
  expect(box.textContent).toContain("Downloading the background tool: 12 of 44 MB.");

  await act(async () => { await vi.advanceTimersByTimeAsync(SLOW_DOWNLOAD_MS); });
  expect(box.textContent).toContain("Still downloading the background tool: 12 of 44 MB.");

  await act(async () => { send.enqueue(new Uint8Array(31_903_226)); send.close(); await vi.advanceTimersByTimeAsync(10); });
  expect((await file).byteLength).toBe(44_403_226);
  expect(box.textContent).toContain("Cutting out your photo now.");
  expect(box.textContent).not.toContain("MB");
});
