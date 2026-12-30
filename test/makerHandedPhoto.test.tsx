/**
 * A photo picked on the passport page opened the country's page at its top. On a phone the
 * work was out of sight below, for 7 to 15 seconds (30 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));

import { PhotoTool } from "@/components/tool/PhotoTool";
import { COUNTRY_SPECS } from "@/lib/countrySpecs";
import { useToolStore } from "@/store/useToolStore";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const shown: string[] = [];
beforeEach(() => {
  shown.length = 0;
  Element.prototype.scrollIntoView = function () { shown.push(this.textContent!); };
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
  URL.revokeObjectURL = vi.fn();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it("brings the progress of a photo picked on another page onto the screen, once", async () => {
  useToolStore.setState({ pendingFile: new File(["x"], "me.jpg"), processFile: async () => useToolStore.setState({ status: "loading" }) });
  await act(async () => root.render(<PhotoTool spec={COUNTRY_SPECS.us!} />));
  expect(shown).toHaveLength(1);
  expect(shown[0]).toContain("Detecting face");
  await act(async () => useToolStore.setState({ status: "segmenting" }));
  expect(shown).toHaveLength(1);
});

it("leaves the page alone when nothing was picked", async () => {
  await act(async () => root.render(<PhotoTool spec={COUNTRY_SPECS.us!} />));
  expect(shown).toEqual([]);
});
