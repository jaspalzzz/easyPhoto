/**
 * "Add White Background" after Remove Background cut the picture out a second
 * time: 8 s for nothing, and old background came back as dirty edges.
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ cut: vi.fn(), drawnFrom: null as unknown, clear: (() => false) as (x: number, y: number) => boolean, dark: (() => true) as (x: number, y: number) => boolean }));
vi.mock("@/components/tools/ImageToolShell", () => ({
  ImageToolShell: ({ children }: { children: (s: unknown) => React.ReactNode }) => (
    <>{children(SOURCE)}</>
  ),
  PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/site/WorkflowNextSteps", () => ({ WorkflowNextSteps: () => null }));
vi.mock("@/lib/segmentation", async (orig) => {
  const real = await orig<typeof import("@/lib/segmentation")>();
  const compositeFull = (from: HTMLCanvasElement, hex: string) => {
    h.drawnFrom = from;
    return real.compositeFull(from, hex);
  };
  return { ...real, compositeFull, removeBgSmart: h.cut };
});

const SOURCE = { image: {}, file: new File(["x"], "p.png"), size: { width: 100, height: 100 }, url: "blob:p", thumbUrl: "", handedOver: true };
import { WhiteBackgroundTool } from "@/components/tools/WhiteBackgroundTool";
import { CutoutDownloadError } from "@/lib/cutoutDownload";
import { CUTOUT_FAILED } from "@/lib/segmentation";
import "@/lib/plainBackground"; // loaded on demand by the tool; here first, so no test waits for it

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  h.dark = () => true;
  SOURCE.handedOver = true;
  h.cut.mockReset().mockImplementation(async () => Object.assign(document.createElement("canvas"), { width: 100, height: 100 }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect() {}, drawImage() {}, putImageData() {},
    getImageData: (_x: number, _y: number, w: number, hh: number) => {
      const data = new Uint8ClampedArray(w * hh * 4).fill(255);
      for (let i = 0; i < w * hh; i += 1) if (h.dark((i % w) / w, Math.floor(i / w) / hh)) data.fill(40, i * 4, i * 4 + 3);
      for (let i = 0; i < w * hh; i += 1) if (h.clear((i % w) / w, Math.floor(i / w) / hh)) data[i * 4 + 3] = 0;
      return { data, width: w, height: hh };
    },
  } as never);
  HTMLCanvasElement.prototype.toBlob = function (done) { done(new Blob(["x"])); };
  URL.createObjectURL = vi.fn(() => "blob:out");
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(console, "error").mockImplementation(() => {});
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.restoreAllMocks();
});
/** `clear` says which parts are see-through; x and y run from 0 to 1. */
const open = (clear: (x: number, y: number) => boolean) => {
  h.clear = clear;
  return act(async () => { root.render(<WhiteBackgroundTool />); await new Promise((r) => setTimeout(r, 30)); });
};

describe("WhiteBackgroundTool", () => {
  it("only puts the colour behind a picture that is cut out already", async () => {
    await open((x, y) => y < 0.7 && Math.abs(x - 0.5) > 0.25);
    expect(h.cut).not.toHaveBeenCalled();
    expect(box.textContent).toContain("After");
  });

  it("cuts out a photo, also one with see-through corners", async () => {
    await open((x, y) => x + y < 0.15);
    expect(h.cut).toHaveBeenCalledTimes(1);
  });

  it("cuts out the visitor's own see-through files: their room may still be there", async () => {
    SOURCE.handedOver = false;
    await open((x) => x < 0.2 || x > 0.8);
    expect(h.cut).toHaveBeenCalledTimes(1);
  });

  it("cuts out a round profile picture: the room is still inside the circle", async () => {
    await open((x, y) => Math.hypot(x - 0.5, y - 0.5) > 0.5);
    expect(h.cut).toHaveBeenCalledTimes(1);
  });

  it("leaves a photo on white as it is, and cuts it out for another colour", async () => {
    h.dark = (x, y) => y > 0.7 || (y > 0.2 && Math.abs(x - 0.5) < 0.2);
    await open(() => false);
    expect(h.cut).not.toHaveBeenCalled();
    expect(box.textContent).toContain("After");
    await act(async () => {
      box.querySelector<HTMLButtonElement>('button[aria-label*="A4C8E1" i], button[title*="A4C8E1" i]')!.click();
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(h.cut).toHaveBeenCalledTimes(1);
    // Back to white: the photo itself again, not the cut-out with its holes.
    const cutOut = await h.cut.mock.results[0].value;
    expect(h.drawnFrom).toBe(cutOut);
    await act(async () => {
      box.querySelector<HTMLButtonElement>('button[aria-label="#FFFFFF"]')!.click();
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(h.cut).toHaveBeenCalledTimes(1);
    expect(h.drawnFrom).not.toBe(cutOut);
  });

  it("keeps the photo on white and its Download when another colour can't be made", async () => {
    h.dark = (x, y) => y > 0.7 || (y > 0.2 && Math.abs(x - 0.5) < 0.2);
    h.cut.mockRejectedValueOnce(new Error("offline"));
    await open(() => false);
    const pickBlue = () => act(async () => {
      box.querySelector<HTMLButtonElement>('button[aria-label="#A4C8E1"]')!.click();
      await new Promise((r) => setTimeout(r, 30));
    });
    await pickBlue();
    expect(box.querySelector('[role="alert"]')?.textContent).toContain("your photo is still on white");
    expect(box.querySelector("code")?.textContent).toBe("#FFFFFF");
    expect(box.textContent).toContain("Download JPG");
    await pickBlue(); // and picking it again tries again
    expect(box.querySelector('[role="alert"]')).toBeNull();
    expect(box.querySelector("code")?.textContent).toBe("#A4C8E1");
  });

  // It said "tap Try again", and there is no such button beside the colours.
  it.each([
    [new CutoutDownloadError(), "Connect to the internet and choose the colour again."],
    [new Error("out of memory"), "Close other tabs and choose the colour again."],
  ])("names a way on that is there when another colour can't be made: %s", async (error, words) => {
    h.dark = (x, y) => y > 0.7 || (y > 0.2 && Math.abs(x - 0.5) < 0.2);
    h.cut.mockRejectedValueOnce(error);
    await open(() => false);
    await act(async () => {
      box.querySelector<HTMLButtonElement>('button[aria-label="#A4C8E1"]')!.click();
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(box.querySelector('[role="alert"]')?.textContent).toBe(`The colour was not changed: your photo is still on white. ${words}`);
  });

  it("gives the photo on white back at once while another colour is still being made", async () => {
    h.dark = (x, y) => y > 0.7 || (y > 0.2 && Math.abs(x - 0.5) < 0.2);
    let arrive!: (c: HTMLCanvasElement) => void;
    h.cut.mockReturnValueOnce(new Promise((r) => { arrive = r; }));
    await open(() => false);
    await act(async () => { box.querySelector<HTMLButtonElement>('button[aria-label="#A4C8E1"]')!.click(); });
    expect(box.textContent).not.toContain("Download JPG");
    await act(async () => { [...box.querySelectorAll("button")].find((b) => b.textContent === "Keep it white")!.click(); });
    expect(box.textContent).toContain("Download JPG");
    await act(async () => { arrive(document.createElement("canvas")); }); // the cut-out nobody waits for now
    expect(box.querySelector("code")?.textContent).toBe("#FFFFFF");
    expect(box.querySelector('[role="alert"]')).toBeNull();
  });

  it("says so when the finished picture can't be drawn, and tries again", async () => {
    const draw = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (done) { done(null); };
    await open(() => false);
    expect(box.textContent).toContain(CUTOUT_FAILED);
    HTMLCanvasElement.prototype.toBlob = draw;
    await act(async () => {
      [...box.querySelectorAll("button")].find((b) => b.textContent === "Try again")!.click();
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(box.textContent).toContain("After");
  });

  it("doesn't blame the photo when the engine fails", async () => {
    h.cut.mockRejectedValue(new Error("no backend"));
    await open(() => false);
    expect(box.textContent).toContain(CUTOUT_FAILED);
    expect(box.textContent).not.toContain("another image");
  });
});
