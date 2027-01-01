/**
 * No face found: the visitor boxes the head, and the makers look again at that part. The
 * code for it stood in the tool store, and so was downloaded with the passport and visa
 * pages, which never use it.
 */
import { readFileSync } from "node:fs";
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));
const boxed = { sx: -20, sy: 100, sw: 420, sh: 540 };
vi.mock("@/components/tool/LazyEditor", () => ({
  preloadEditor() {},
  LazyEditor: ({ onApply }: { onApply: (crop: typeof boxed) => void }) => <button onClick={() => onApply(boxed)}>Apply</button>,
}));

import { PhotoTool } from "@/components/tool/PhotoTool";
import { COUNTRY_SPECS } from "@/lib/countrySpecs";
import { useToolStore } from "@/store/useToolStore";

const drawImage = vi.fn();
const processFile = vi.fn<(photo: File) => Promise<void>>(async () => {});
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const press = (text: string) =>
  act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent!.includes(text))!.click());

beforeEach(async () => {
  drawImage.mockClear();
  processFile.mockClear();
  Element.prototype.scrollIntoView = vi.fn();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage })) as never;
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(<PhotoTool spec={COUNTRY_SPECS.us!} />));
  await act(async () => useToolStore.setState({
    status: "error", error: "No face detected.", errorKind: "no-face", sourceUrl: "blob:s",
    sourceImage: {} as HTMLImageElement, sourceSize: { width: 390, height: 600 }, sourceFile: new File(["x"], "me.jpg"), processFile,
  }));
  await press("Crop to your face");
});
afterEach(async () => {
  URL.revokeObjectURL = vi.fn();
  await act(async () => root.unmount());
  host.remove();
  useToolStore.setState(useToolStore.getInitialState());
});

it("looks again at the boxed part, held inside the photo", async () => {
  HTMLCanvasElement.prototype.toBlob = function (done) { done(new Blob(["crop"])); };
  await press("Apply");
  expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 100, 390, 500, 0, 0, 390, 500);
  expect(processFile.mock.calls[0][0].name).toBe("me-cropped.png");
});

it("is followed on the screen, as any other photo is", async () => {
  // Download ended at 736 px on a phone 640 px high (30 Dec 2026).
  HTMLCanvasElement.prototype.toBlob = function (done) { done(new Blob(["crop"])); };
  const shown = vi.fn();
  Element.prototype.scrollIntoView = shown;
  const progress = () => act(async () => useToolStore.setState({ status: "detecting" }));
  // The first look, at the whole photo, was followed and found nobody.
  await progress();
  await act(async () => useToolStore.setState({ status: "error" }));
  await press("Crop to your face");
  shown.mockClear();
  await press("Apply");
  await progress();
  expect(shown.mock.contexts.map((el) => (el as Element).textContent).join()).toContain("Detecting face");
});

it("says so when the part can't be made", async () => {
  HTMLCanvasElement.prototype.toBlob = function (done) { done(null); };
  await press("Apply");
  expect(processFile).not.toHaveBeenCalled();
  expect(host.textContent).toContain("Couldn't prepare the crop. Try another photo.");
});

it("is not downloaded with the passport and visa pages", () => {
  for (const file of ["store/useToolStore.ts", "components/site/HeroStarter.tsx"])
    expect(readFileSync(file, "utf8")).not.toMatch(/cropToFile|image\/png/);
});
