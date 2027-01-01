/**
 * Brightness and then contrast, moved within a fifth of a second: the first value was
 * dropped, and Download stayed grey until the slider was moved again (30 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));

import { PhotoTool } from "@/components/tool/PhotoTool";
import { COUNTRY_SPECS } from "@/lib/countrySpecs";
import { useToolStore } from "@/store/useToolStore";

afterEach(() => vi.useRealTimers());

it("keeps both values, and Download comes back", async () => {
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
  URL.revokeObjectURL = vi.fn();
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const canvas = Object.assign(document.createElement("canvas"), { width: 600, height: 600 });
  const preset = { canvas, dpi: 300, previewUrl: "blob:p", result: { crop: { sx: 0, sy: 0, sw: 600, sh: 600 }, output: { width: 600, height: 600 }, dpi: 300, warnings: [], achieved: { headPercentOfFrame: 60, upscale: 1 } } } as never;
  await act(async () => root.render(<PhotoTool spec={COUNTRY_SPECS.us!} />));
  await act(async () => useToolStore.setState({ status: "ready", print: preset, digital: preset, sourceUrl: "blob:s" }));
  const [brightness, contrast] = host.querySelectorAll<HTMLInputElement>("details input[type=range]");
  const download = host.querySelector<HTMLButtonElement>("#digital-jpg-download-btn")!;
  const move = (slider: HTMLInputElement, value: string) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(slider, value);
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  });

  vi.useFakeTimers();
  await move(brightness, "110");
  await act(async () => vi.advanceTimersByTime(100));
  await move(contrast, "90");
  expect(download.disabled).toBe(true);
  await act(async () => vi.advanceTimersByTime(1000));
  expect(useToolStore.getState()).toMatchObject({ brightness: 110, contrast: 90 });
  expect(download.disabled).toBe(false);
  act(() => root.unmount());
});
