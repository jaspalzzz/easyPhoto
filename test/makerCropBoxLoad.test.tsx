/** The makers fetch the crop box when it is needed. A lost connection must not take the photo along. */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));
vi.mock("@/components/tool/Editor", () => { throw new Error("ChunkLoadError"); });

import { PhotoTool } from "@/components/tool/PhotoTool";
import { COUNTRY_SPECS } from "@/lib/countrySpecs";
import { CONNECTION_LOST } from "@/lib/loadError";
import { useToolStore } from "@/store/useToolStore";

it("goes back to the finished photo and says why, when the crop box can't be fetched", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
  Element.prototype.scrollIntoView = vi.fn();
  URL.revokeObjectURL = vi.fn();
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const canvas = Object.assign(document.createElement("canvas"), { width: 600, height: 600 });
  const result = { crop: { sx: 0, sy: 0, sw: 600, sh: 600 }, output: { width: 600, height: 600 }, dpi: 300, warnings: [], achieved: { headPercentOfFrame: 60, upscale: 1 } };
  const preset = { canvas, dpi: 300, previewUrl: "blob:p", result } as never;
  await act(async () => root.render(<PhotoTool spec={COUNTRY_SPECS.us!} />));
  await act(async () => useToolStore.setState({ status: "ready", print: preset, digital: preset, sourceUrl: "blob:s" }));
  const fineTune = () => [...host.querySelectorAll("button")].find((b) => b.textContent!.trim() === "Fine-tune");
  await act(async () => fineTune()!.click());
  await vi.waitFor(() => act(async () => expect(fineTune()).toBeTruthy()));
  expect(host.querySelector("[role=alert]")!.textContent).toBe(CONNECTION_LOST);
  expect(host.querySelector<HTMLButtonElement>("#digital-jpg-download-btn")!.disabled).toBe(false);
  act(() => root.unmount());
});
