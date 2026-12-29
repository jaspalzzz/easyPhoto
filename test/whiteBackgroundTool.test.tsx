/**
 * "Add White Background" after Remove Background cut the picture out a second
 * time: 8 s for nothing, and old background came back as dirty edges.
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ cut: vi.fn(), clearShare: 0 }));
vi.mock("@/components/tools/ImageToolShell", () => ({
  ImageToolShell: ({ children }: { children: (s: unknown) => React.ReactNode }) => (
    <>{children(SOURCE)}</>
  ),
  PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/site/WorkflowNextSteps", () => ({ WorkflowNextSteps: () => null }));
vi.mock("@/lib/segmentation", async (orig) => ({ ...(await orig<object>()), removeBgSmart: h.cut }));

const SOURCE = { image: {}, file: new File(["x"], "p.png"), size: { width: 100, height: 100 }, url: "blob:p", thumbUrl: "" };
import { WhiteBackgroundTool } from "@/components/tools/WhiteBackgroundTool";
import { CUTOUT_FAILED } from "@/lib/segmentation";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  h.cut.mockReset().mockImplementation(async () => Object.assign(document.createElement("canvas"), { width: 100, height: 100 }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect() {}, drawImage() {},
    getImageData: (_x: number, _y: number, w: number, hh: number) => {
      const data = new Uint8ClampedArray(w * hh * 4).fill(255);
      for (let i = 0; i < w * hh * h.clearShare; i += 1) data[i * 4 + 3] = 0;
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
const open = (clearShare: number) => {
  h.clearShare = clearShare;
  return act(async () => { root.render(<WhiteBackgroundTool />); await new Promise((r) => setTimeout(r, 30)); });
};

describe("WhiteBackgroundTool", () => {
  it("only puts the colour behind a picture that is cut out already", async () => {
    await open(0.4);
    expect(h.cut).not.toHaveBeenCalled();
    expect(box.textContent).toContain("After");
  });

  it("cuts out a photo, also one with see-through corners", async () => {
    await open(0.02);
    expect(h.cut).toHaveBeenCalledTimes(1);
  });

  it("doesn't blame the photo when the engine fails", async () => {
    h.cut.mockRejectedValue(new Error("no backend"));
    await open(0);
    expect(box.textContent).toContain(CUTOUT_FAILED);
    expect(box.textContent).not.toContain("another image");
  });
});
