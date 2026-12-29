/**
 * The passport makers' main Download follows the finished photo. It was 1.5 to 2.5 phone
 * screens below it (29 Dec 2026). Only a real warning about the photo comes before it.
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));

import { ExportPanel } from "@/components/tool/ExportPanel";
import { COUNTRY_SPECS } from "@/lib/countrySpecs";

const order = async (warnings: string[]) => {
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const canvas = Object.assign(document.createElement("canvas"), { width: 413, height: 531 });
  const preset = { canvas, dpi: 300, previewUrl: "", result: { output: { width: 413, height: 531 }, warnings, achieved: {} } } as never;
  await act(async () => root.render(
    <ExportPanel spec={COUNTRY_SPECS.india} print={preset} digital={preset} check={<p id="check">checked</p>} />,
  ));
  const button = box.querySelector("#digital-jpg-download-btn")!;
  const before = !!(box.querySelector("#check")!.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING);
  act(() => root.unmount());
  return before ? "check first" : "download first";
};

it("puts Download first, unless the photo itself has a warning", async () => {
  expect(await order([])).toBe("download first");
  expect(await order(["This print-size file (413×531 px) is smaller than the minimum."])).toBe("download first");
  expect(await order(["The face is too small in the frame."])).toBe("check first");
});
