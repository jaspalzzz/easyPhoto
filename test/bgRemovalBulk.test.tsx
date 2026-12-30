import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/lib/pipeline", () => ({ loadImageFromFile: vi.fn() }));
vi.mock("@/lib/heic", () => ({ ensureDecodable: vi.fn(async (file: File) => file) }));
// The cut-out model never loads in these tests; only the bulk view's setup is checked.
const cut = vi.hoisted(() => vi.fn());
vi.mock("@/lib/segmentation", () => ({ removeBgSmart: cut }));

import { CutoutDownloadError } from "@/lib/cutoutDownload";
import { BackgroundRemovalTool } from "@/components/tools/BackgroundRemovalTool";

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const image = (name: string) => new File([new Uint8Array(4)], name, { type: "image/jpeg" });

describe("Background removal, several photos", () => {
  it("opens the bulk view set to transparent PNG, without exam presets", async () => {
    act(() => root.render(<BackgroundRemovalTool />));
    const input = container.querySelector("input[type=file]") as HTMLInputElement;
    expect(input.multiple).toBe(true);
    Object.defineProperty(input, "files", { value: [image("shoe.jpg"), image("bag.jpg")], configurable: true });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await vi.waitFor(() => expect(container.querySelector("#bulk-output")).not.toBeNull());
    expect((container.querySelector("#bulk-output") as HTMLSelectElement).value).toBe("png");
    expect(container.querySelector('optgroup[label="Exam and ID forms"]')).toBeNull();
    expect(container.textContent).toContain("Each photo takes a few seconds.");
  });

  it("warns that JPG and PDF turn the removed background white, even for JPG photos", async () => {
    act(() => root.render(<BackgroundRemovalTool />));
    const input = container.querySelector("input[type=file]") as HTMLInputElement;
    Object.defineProperty(input, "files", { value: [image("shoe.jpg"), image("bag.jpg")], configurable: true });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await vi.waitFor(() => expect(container.querySelector("#bulk-output")).not.toBeNull());
    expect(container.querySelector("#bulk-white-note")).toBeNull();
    const output = container.querySelector("#bulk-output") as HTMLSelectElement;
    await act(async () => {
      output.value = "jpeg";
      output.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.querySelector("#bulk-white-note")?.textContent).toContain("turn white");
    expect(output.getAttribute("aria-describedby")).toBe("bulk-white-note");
  });

  it("stops at once on Stop, also while the background tool downloads", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(new Blob(["x"])));
    cut.mockReturnValue(new Promise(() => {})); // a download that goes on and on
    act(() => root.render(<BackgroundRemovalTool />));
    const input = container.querySelector("input[type=file]") as HTMLInputElement;
    Object.defineProperty(input, "files", { value: [image("shoe.jpg"), image("bag.jpg")], configurable: true });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const button = (words: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(words));
    await vi.waitFor(() => expect(button("Make 2")).toBeTruthy());
    await act(async () => { button("Make 2")!.click(); });
    await act(async () => { await vi.waitFor(() => expect(cut).toHaveBeenCalled()); });
    await act(async () => { button("Stop")!.click(); });
    expect(button("Stop")).toBeUndefined();
    expect(button("Make 2")).toBeTruthy();
    expect(container.querySelector('[role="alert"]')).toBeNull();
    vi.restoreAllMocks();
  });

  // Reloading offline shows the browser's error page, and later an empty tool.
  it.each([
    [new CutoutDownloadError(), "You are offline, or the connection dropped. Connect to the internet and press the Make button again. Your photos are still here."],
    [new Error("no WebAssembly"), "Background removal isn't working in this browser right now. Close other tabs and press the Make button again. Your photos are still here."],
  ])("says the photos are still here when it can't start: %s", async (error, words) => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(new Blob(["x"])));
    vi.spyOn(console, "error").mockImplementation(() => {});
    cut.mockRejectedValue(error);
    act(() => root.render(<BackgroundRemovalTool />));
    const input = container.querySelector("input[type=file]") as HTMLInputElement;
    Object.defineProperty(input, "files", { value: [image("shoe.jpg"), image("bag.jpg")], configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    const make = () => [...container.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith("Make 2"));
    await vi.waitFor(() => expect(make()).toBeTruthy());
    await act(async () => { make()!.click(); });
    await vi.waitFor(() => act(async () => expect(container.querySelector('[role="alert"]')?.textContent?.trim()).toBe(words)));
    expect(make()).toBeTruthy();
    vi.restoreAllMocks();
  });
});
