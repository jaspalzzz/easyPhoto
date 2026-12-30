/**
 * The resume photo page judged a CV photo as a passport application, and a photo lying on
 * its side got a green tick with no way to turn it (30 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));
vi.mock("@/lib/compress", async (orig) => ({ ...(await orig<object>()), encode: async () => new Blob(["turned"], { type: "image/jpeg" }) }));

import { PhotoTool } from "@/components/tool/PhotoTool";
import { COUNTRY_SPECS } from "@/lib/countrySpecs";
import { useToolStore } from "@/store/useToolStore";

const processFile = vi.fn<(photo: File) => Promise<void>>(async () => {});
const setTransform = vi.fn();
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const show = async (informal: boolean, rollDeg: number) => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 413, height: 531 });
  const result = { crop: { sx: 0, sy: 0, sw: 100, sh: 100 }, output: { width: 413, height: 531 }, warnings: [], achieved: { headPercentOfFrame: 82, upscale: 1 } };
  const preset = { canvas, dpi: 300, previewUrl: "blob:p", result } as never;
  await act(async () => root.render(<PhotoTool spec={{ ...COUNTRY_SPECS.india!, informal }} />));
  await act(async () => useToolStore.setState({
    status: "ready", print: preset, digital: preset, segmented: true, processFile,
    sourceImage: {} as HTMLImageElement, sourceSize: { width: 600, height: 400 }, sourceFile: new File(["x"], "me.jpg"),
    measurements: { rollDeg, leftEyeCenter: { x: 240, y: 1 }, rightEyeCenter: { x: 240, y: 2 }, faceXSpan: { min: 100, max: 500 } } as never,
  }));
};
beforeEach(() => {
  processFile.mockClear();
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ setTransform, drawImage() {} })) as never;
  HTMLCanvasElement.prototype.toDataURL = vi.fn(() => "data:,");
  Element.prototype.scrollIntoView = vi.fn();
  URL.revokeObjectURL = vi.fn();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  useToolStore.setState(useToolStore.getInitialState());
});

it("says nothing about offices on a CV photo, and still does on a passport photo", async () => {
  await show(true, 2);
  expect(host.textContent).toContain("Photo check");
  expect(host.textContent).not.toMatch(/authorit|Pre-submission|official portal/i);
  await show(false, 2);
  expect(host.textContent).toMatch(/Pre-submission photo check.*authority's decision/);
});

it("turns a photo that lies on its side, and makes it again", async () => {
  await show(false, 89);
  expect(host.textContent).toContain("Is your photo sideways?");
  // Nothing measures right on its side.
  expect(host.textContent).not.toMatch(/Head height|look good/);
  await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Turn it")!.click());
  expect(setTransform).toHaveBeenCalledWith(0, 1, -1, 0, 400, 0);
  expect(processFile.mock.calls[0][0]).toMatchObject({ name: "me.jpg", type: "image/jpeg" });
});

it("leaves a photo chosen meanwhile alone", async () => {
  await show(false, 89);
  await act(async () => {
    [...host.querySelectorAll("button")].find((b) => b.textContent === "Turn it")!.click();
    useToolStore.setState({ sourceFile: new File(["y"], "another.jpg") });
  });
  expect(processFile).not.toHaveBeenCalled();
});
