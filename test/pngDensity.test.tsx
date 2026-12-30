/**
 * The print PNG states its size. Without it a 2x2 inch photo opened at 72 dpi, 21 cm wide,
 * under a file name that says 300dpi (30 Dec 2026).
 */
import { Blob as NodeBlob } from "node:buffer";
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const saved = vi.hoisted(() => [] as Blob[]);
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));
vi.mock("@/lib/download", () => ({ downloadBlob: (blob: Blob) => saved.push(blob), shareFile: vi.fn() }));

import { ExportPanel } from "@/components/tool/ExportPanel";
import { COUNTRY_SPECS } from "@/lib/countrySpecs";
import { setPngDensityDpi } from "@/lib/pngDensity";

const PNG = Uint8Array.from(
  Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAAAAABX3VL4AAAADklEQVR4nGM8wcDEwAAAA/oAzIAKlEUAAAAASUVORK5CYII=", "base64"),
);
/** 300 dpi = 11811 pixels per metre; the checksum is Python zlib's. */
const PHYS_300 = "000000097048597300002e2300002e230178a53f76";
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const AFTER_HEADER = 33;

it("states the dpi right after the header and leaves every other byte as it was", () => {
  const out = setPngDensityDpi(PNG, 300);
  expect(hex(out.subarray(AFTER_HEADER, AFTER_HEADER + 21))).toBe(PHYS_300);
  expect(hex(out.subarray(0, AFTER_HEADER)) + hex(out.subarray(AFTER_HEADER + 21))).toBe(hex(PNG));
});

it("replaces a resolution that was there instead of adding a second", () => {
  expect(setPngDensityDpi(PNG, 96)).toHaveLength(PNG.length + 21);
  expect(hex(setPngDensityDpi(setPngDensityDpi(PNG, 96), 300))).toBe(hex(setPngDensityDpi(PNG, 300)));
});

it("gives back what it can't read: another type, a cut-off file, no dpi", () => {
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
  const short = PNG.subarray(0, 50);
  expect(setPngDensityDpi(jpeg, 300)).toBe(jpeg);
  expect(setPngDensityDpi(short, 300)).toBe(short);
  expect(setPngDensityDpi(PNG, 0)).toBe(PNG);
});

it("the maker's print PNG carries it", async () => {
  vi.stubGlobal("Blob", NodeBlob); // the test browser's own can't be read back
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  HTMLCanvasElement.prototype.toBlob = function (done) { done(new Blob([PNG], { type: "image/png" })); };
  const canvas = Object.assign(document.createElement("canvas"), { width: 602, height: 602 });
  const preset = { canvas, dpi: 300, previewUrl: "", result: { output: { width: 602, height: 602 }, warnings: [], achieved: {} } } as never;
  const box = document.createElement("div");
  const root = createRoot(box);
  await act(async () => root.render(<ExportPanel spec={COUNTRY_SPECS.us!} print={preset} digital={preset} check={null} />));
  await act(async () => {
    box.querySelector<HTMLButtonElement>("#print-png-download-btn")!.click();
    await new Promise((r) => setTimeout(r, 20));
  });
  expect(hex(new Uint8Array(await saved[0].arrayBuffer()))).toContain(PHYS_300);
  act(() => root.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
