/**
 * The photo check says what is wrong with the photo, and nothing else. Every good UK, India
 * and baby photo got an amber note about the print file instead of the green line, and the
 * white background sample looked like an empty tick box (30 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));
vi.mock("pica", () => ({ default: () => ({ resize: async () => undefined }) }));

import { CompliancePanel, PhotoWarnings } from "@/components/tool/CompliancePanel";
import { ExportPanel } from "@/components/tool/ExportPanel";
import { COUNTRY_SPECS } from "@/lib/countrySpecs";
import { computeCrop, isPrintSizeNote } from "@/lib/headPositioning";

const roots: ReturnType<typeof createRoot>[] = [];
afterEach(() => act(() => roots.splice(0).forEach((root) => root.unmount())));
const render = async (node: React.ReactNode) => {
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
  const box = document.createElement("div");
  const root = createRoot(box);
  roots.push(root);
  await act(async () => root.render(node));
  return box;
};
const india = COUNTRY_SPECS.india!;
const good = computeCrop({ crownY: 1000, chinY: 2200, eyeCenterY: 1600, faceCenterX: 2000 }, india, { source: { width: 4000, height: 5000 } });

it("a good photo gets the green line; the print file's size is a note in the Print box", async () => {
  const note = good.warnings.find(isPrintSizeNote)!;
  expect(good.warnings).toEqual([note]);
  const check = <CompliancePanel spec={india} result={good} />;
  const panel = await render(check);
  expect(panel.textContent).toContain("look good.");
  expect(panel.textContent).not.toContain(note);

  const canvas = Object.assign(document.createElement("canvas"), { width: 413, height: 531 });
  const preset = { canvas, dpi: 300, previewUrl: "", result: good } as never;
  const all = await render(<ExportPanel spec={india} print={preset} digital={preset} check={check} />);
  const line = [...all.querySelectorAll("p")].filter((p) => p.textContent === note);
  expect(line).toHaveLength(1);
  expect(line[0].parentElement!.querySelector("#print-jpg-download-btn")).not.toBeNull();
});

it("ticks a background that was replaced, in words and not in a colour code", async () => {
  const rows = [...(await render(<CompliancePanel spec={india} result={good} />)).querySelectorAll("li")];
  const row = rows.find((li) => li.textContent!.startsWith("Background"))!;
  expect(row.querySelector("svg")!.getAttribute("class")).toBe(rows[0].querySelector("svg")!.getAttribute("class"));
  expect(row.textContent).toBe("Background: Plain white");
});

it("a warning stands right above Download, where a phone opens, and the list below it", async () => {
  const bad = { ...good, warnings: ["The face is blurred. Take the photo again."] };
  const canvas = Object.assign(document.createElement("canvas"), { width: 413, height: 531 });
  const preset = { canvas, dpi: 300, previewUrl: "", result: bad } as never;
  const all = await render(<ExportPanel spec={india} print={preset} digital={preset} warnings={<PhotoWarnings result={bad} />} check={<CompliancePanel spec={india} result={bad} />} />);
  expect(all.textContent).toMatch(/^\s*Retake recommended\s*The face is blurred\. Take the photo again\.\s*Download.*Pre-submission photo check/s);
});
