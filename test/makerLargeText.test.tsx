/** With text at twice its size the words ran out of the makers' Download buttons (30 Dec 2026). */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));

import { ExportPanel } from "@/components/tool/ExportPanel";
import { COUNTRY_SPECS } from "@/lib/countrySpecs";

it.each(["digital-jpg-download-btn", "print-sheet-pdf-download-btn"])("%s grows with its words", async (id) => {
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
  const host = document.createElement("div");
  const root = createRoot(host);
  const canvas = Object.assign(document.createElement("canvas"), { width: 602, height: 602 });
  const preset = { canvas, dpi: 300, previewUrl: "", result: { output: { width: 602, height: 602 }, warnings: [], achieved: {} } } as never;
  await act(async () => root.render(<ExportPanel spec={COUNTRY_SPECS.us!} print={preset} digital={preset} check={null} />));
  const style = [...host.querySelector(`#${id}`)!.classList];
  expect(style).toContain("whitespace-normal");
  expect(style).toContain("h-auto");
  if (id.startsWith("digital")) expect(style).toContain("flex-wrap"); // no room for the icon beside "Download"
  expect(style).not.toContain("whitespace-nowrap");
  act(() => root.unmount());
});
