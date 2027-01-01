/**
 * The upload file stays inside the size range printed on the page. The US page says
 * 54 KB to 10 MB, and a plain photo was saved at 47 KB (30 Dec 2026).
 */
import { Blob as NodeBlob } from "node:buffer";
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const saved = vi.hoisted(() => [] as Blob[]);
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));
vi.mock("@/lib/download", () => ({ downloadBlob: (blob: Blob) => saved.push(blob), shareFile: vi.fn() }));

import { ExportPanel } from "@/components/tool/ExportPanel";
import { COUNTRY_SPECS } from "@/lib/countrySpecs";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  saved.length = 0;
  vi.stubGlobal("Blob", NodeBlob); // the test browser's own can't be read back
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  // A plain photo: 9 KB at any quality.
  HTMLCanvasElement.prototype.toBlob = function (done) {
    done(new Blob([Uint8Array.from([0xff, 0xd8, ...new Array(9000).fill(0), 0xff, 0xd9])], { type: "image/jpeg" }));
  };
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each(["us", "uk", "india", "china"])("%s: a plain photo is raised to the published minimum, and the page gives the range", async (country) => {
  const spec = COUNTRY_SPECS[country]!;
  const canvas = Object.assign(document.createElement("canvas"), { width: 700, height: 900 });
  const preset = { canvas, dpi: 300, previewUrl: "", result: { output: { width: 700, height: 900 }, warnings: [], achieved: {} } } as never;
  await act(async () => root.render(<ExportPanel spec={spec} print={preset} digital={preset} check={null} />));
  await act(async () => {
    box.querySelector<HTMLButtonElement>("#digital-jpg-download-btn")!.click();
    await new Promise((r) => setTimeout(r, 20));
  });
  const { min, max } = spec.digital.fileSizeKb!;
  expect(saved).toHaveLength(1);
  expect(saved[0].size).toBeGreaterThanOrEqual(min! * 1024);
  expect(saved[0].size).toBeLessThanOrEqual(max * 1000);
  if (country === "us") expect(box.textContent!.match(/54 KB – 10 MB/g)).toHaveLength(2);
});
