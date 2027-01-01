/**
 * The resume photo page judged a CV photo as a passport application, and a photo lying on
 * its side got a green tick with no way to turn it (30 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));

const h = vi.hoisted(() => ({ measured: 0, turned: [] as { original: File; turns: number }[], open: [] as boolean[] }));
vi.mock("@/lib/uprightTurns", async (orig) => ({
  ...(await orig<object>()),
  turnsToUpright: async () => h.measured,
  turnPhoto: async (t: { original: File; turns: number }, open?: object) => {
    h.turned.push(t);
    h.open.push(!!open);
    return new File(["turned"], t.original.name, { type: "image/jpeg" });
  },
}));

import { PhotoTool } from "@/components/tool/PhotoTool";
import { COUNTRY_SPECS } from "@/lib/countrySpecs";
import type { QuarterTurns } from "@/lib/turnImage";
import { useToolStore } from "@/store/useToolStore";

const photo = new File(["x"], "me.jpg");
const processFile = vi.fn<(photo: File) => Promise<void>>(async () => {});
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });
const press = async (words: string) => {
  await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === words)!.click());
  await settle();
};
const show = async (informal: boolean, turns: QuarterTurns) => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 413, height: 531 });
  const result = { crop: { sx: 0, sy: 0, sw: 100, sh: 100 }, output: { width: 413, height: 531 }, warnings: [], achieved: { headPercentOfFrame: 82, upscale: 1 } };
  const preset = { canvas, dpi: 300, previewUrl: "blob:p", result } as never;
  await act(async () => root.render(<PhotoTool spec={{ ...COUNTRY_SPECS.india!, informal }} />));
  await act(async () => useToolStore.setState({
    status: "ready", print: preset, digital: preset, segmented: true, processFile,
    sourceImage: {} as HTMLImageElement, sourceSize: { width: 600, height: 400 }, sourceFile: photo, turns,
  }));
};
// Loaded with the first photo, so it is there by the time of a tap.
beforeAll(async () => { await import("@/lib/makerChecks"); });
beforeEach(() => {
  processFile.mockClear();
  h.turned.length = 0;
  h.open.length = 0;
  h.measured = 0;
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage() {} })) as never;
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
  await show(true, 0);
  expect(host.textContent).toContain("Photo check");
  expect(host.textContent).not.toMatch(/authorit|Pre-submission|official portal/i);
  await show(false, 0);
  expect(host.textContent).toMatch(/Pre-submission photo check.*authority's decision/);
});

it("turns a photo that lies on its side, and makes it again", async () => {
  await show(false, 1);
  expect(host.textContent).toContain("Is your photo sideways?");
  // Nothing measures right on its side.
  expect(host.textContent).not.toMatch(/Head height|look good/);
  await press("Turn it");
  expect(h.turned).toMatchObject([{ original: photo, turns: 1 }]);
  expect(processFile.mock.calls[0][0]).toMatchObject({ name: "me.jpg", type: "image/jpeg" });
});

it("says at once that it is working: a large photo takes seconds to turn", async () => {
  await show(false, 1);
  await act(async () => {
    [...host.querySelectorAll("button")].find((b) => b.textContent === "Turn it")!.click();
    expect(useToolStore.getState().status).toBe("loading");
  });
  // On the screen before the work that holds the page (a second or more, 30 Dec 2026).
  expect(h.turned).toHaveLength(0);
  await settle();
  expect(h.turned).toHaveLength(1);
});

/** The turned photo has been made, and looks upright to the finder. */
const looksUpright = () => act(async () => useToolStore.setState({ status: "ready", turns: 0, sourceFile: processFile.mock.calls.at(-1)![0] }));

it("keeps a way to turn it on, from the photo as it was chosen", async () => {
  // The finder can be wrong, and an upside-down photo had no way back (30 Dec 2026).
  await show(false, 1);
  await press("Turn it");
  await looksUpright();
  expect(host.textContent).toContain("Still not upright?");
  await press("Turn again");
  await looksUpright();
  await press("Turn again");
  expect(h.turned.map((t) => t.turns)).toEqual([1, 3, 0]);
  expect(h.turned.every((t) => t.original === photo)).toBe(true);
  // The page has the chosen photo open for the first turn only: later it shows the turned one.
  expect(h.open).toEqual([true, false, false]);
});

it("asks nothing about a photo nobody turned", async () => {
  await show(false, 0);
  expect(host.textContent).not.toMatch(/upright|sideways/);
});

it("offers to turn a photo in which no face was found, the way that is measured", async () => {
  await show(false, 0);
  await act(async () => useToolStore.setState({ status: "error", errorKind: "no-face", error: "No face detected.", sourceUrl: "blob:s" }));
  expect(host.textContent).toContain("Is your photo sideways?");
  h.measured = 3;
  await press("Turn it");
  expect(h.turned).toMatchObject([{ original: photo, turns: 3 }]);
});

it("leaves a photo chosen meanwhile alone", async () => {
  await show(false, 1);
  await act(async () => {
    [...host.querySelectorAll("button")].find((b) => b.textContent === "Turn it")!.click();
    useToolStore.setState({ sourceFile: new File(["y"], "another.jpg") });
  });
  await settle();
  expect(processFile).not.toHaveBeenCalled();
});
