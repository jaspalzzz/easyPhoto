import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/site/SupportInline", () => ({ SupportInline: () => null }));

const h = vi.hoisted(() => ({ find: vi.fn(), white: vi.fn(), compress: vi.fn() }));
vi.mock("@/lib/measureFace", () => ({ measureFace: h.find }));
vi.mock("@/lib/photoEdit", async (orig) => ({ ...(await orig<object>()), withWhiteBackground: h.white }));
vi.mock("@/lib/compress", async (orig) => ({ ...(await orig<object>()), compressToCap: h.compress }));
vi.mock("@/lib/imaging", async (orig) => ({
  ...(await orig<object>()),
  cropAndResizeToExact: vi.fn(async () => document.createElement("canvas")),
}));
vi.mock("@/lib/useMinWidth", () => ({ useMinWidth: () => true }));
vi.mock("@/components/tools/ImageToolShell", () => ({
  PreviewFrame: ({ children }: { children: React.ReactNode }) => <div data-testid="preview-frame">{children}</div>,
}));

import { WorkflowNextSteps } from "@/components/site/WorkflowNextSteps";
import { ResizeKbBody } from "@/components/tools/ResizeKbBody";
import type { ToolSource } from "@/components/tools/ImageToolShell";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

const flush = async () => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
};

function makeSource(): ToolSource {
  const img = new Image();
  return {
    image: img,
    size: { width: 1000, height: 1400 },
    url: "blob:original",
    thumbUrl: "data:image/jpeg;base64,thumb",
    file: new File(["x"], "portrait.jpg", { type: "image/jpeg" }),
    pickedAt: 0,
  };
}

beforeEach(() => {
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  URL.createObjectURL = vi.fn(() => "blob:result");
  URL.revokeObjectURL = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    imageSmoothingQuality: "high",
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/jpeg;base64,preview");
  h.find.mockReset();
  h.white.mockReset();
  h.compress.mockReset();
  h.compress.mockResolvedValue({
    blob: new Blob(["ok"], { type: "image/jpeg" }),
    bytes: 42_000,
    width: 413,
    height: 531,
    quality: 0.9,
    scale: 1,
    underCap: true,
    qualityReduced: false,
  });
});

afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.restoreAllMocks();
});

describe("WorkflowNextSteps grid columns", () => {
  const step = (slug: string) => ({
    slug,
    label: `Step ${slug}`,
    hint: "Helpful hint",
    icon: <span />,
  });

  it("uses a single column when only one step is visible (no narrow 3-column squeeze)", async () => {
    await act(async () => {
      root.render(
        <WorkflowNextSteps
          getBlob={async () => new Blob()}
          filename="photo.jpg"
          assetKind="photo"
          steps={[step("photo-with-name-date")]}
        />,
      );
    });
    const grid = box.querySelector(".grid");
    expect(grid).not.toBeNull();
    expect(grid?.className).not.toContain("sm:grid-cols-3");
    expect(grid?.className).not.toContain("sm:grid-cols-2");
  });

  it("keeps 2 columns for two steps and 3 columns for three steps", async () => {
    await act(async () => {
      root.render(
        <WorkflowNextSteps
          getBlob={async () => new Blob()}
          filename="photo.jpg"
          assetKind="photo"
          steps={[step("photo-with-name-date"), step("compliance-checker")]}
        />,
      );
    });
    expect(box.querySelector(".grid")?.className).toContain("sm:grid-cols-2");

    await act(async () => {
      root.render(
        <WorkflowNextSteps
          getBlob={async () => new Blob()}
          filename="photo.jpg"
          assetKind="photo"
          steps={[step("photo-with-name-date"), step("compliance-checker"), step("resize-kb")]}
        />,
      );
    });
    expect(box.querySelector(".grid")?.className).toContain("sm:grid-cols-3");
  });
});

describe("ResizeKbBody preview frames and scanning progress", () => {
  it("shows the scanning overlay on the After frame during face framing and background removal, then clears it when done", async () => {
    let resolveFind!: (v: unknown) => void;
    let resolveWhite!: (v: HTMLCanvasElement) => void;
    h.find.mockReturnValue(new Promise((r) => { resolveFind = r; }));
    h.white.mockReturnValue(new Promise((r) => { resolveWhite = r; }));

    const source = makeSource();
    await act(async () => {
      root.render(
        <ResizeKbBody
          source={source}
          defaultKb={100}
          toolName="form-photo"
          requiredWidth={413}
          requiredHeight={531}
          requiredAspectRatio={35 / 45}
          photoEdit
          frameHead
          autoMake
          actionLabel="Make my photo"
        />,
      );
    });
    await flush();

    const frames = () => box.querySelectorAll('[data-testid="preview-frame"]');
    const afterFrame = () => frames()[1];

    // Phase 1: finding the face — After frame shows scanning animation.
    expect(afterFrame()?.querySelector(".ep-scan-sweep")).not.toBeNull();
    expect(afterFrame()?.querySelector('[aria-busy="true"]')).not.toBeNull();

    // Phase 2: face found -> initial result arrives on original background, whitening starts.
    // Even though `result` is already shown in After, the scan overlay stays visible while whitening runs.
    await act(async () => {
      resolveFind({ state: "measured", faces: 1, head: { x: 250, y: 200, width: 500, height: 600 } });
    });
    await flush();

    expect(afterFrame()?.querySelector('img[alt="Compressed result"]')).not.toBeNull();
    expect(afterFrame()?.querySelector(".ep-scan-sweep")).not.toBeNull();

    // Phase 3: white background finishes and final compression completes -> scan overlay clears.
    const whiteCanvas = document.createElement("canvas");
    whiteCanvas.width = 1000;
    whiteCanvas.height = 1400;
    await act(async () => {
      resolveWhite(whiteCanvas);
    });
    await flush();

    expect(afterFrame()?.querySelector(".ep-scan-sweep")).toBeNull();
    expect(afterFrame()?.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it("uses proportionate aspect-ratio frames instead of fixed h-80 boxes", async () => {
    h.find.mockResolvedValue({ state: "unavailable" });
    h.white.mockResolvedValue(document.createElement("canvas"));

    await act(async () => {
      root.render(
        <ResizeKbBody
          source={makeSource()}
          defaultKb={100}
          toolName="form-photo"
          requiredWidth={413}
          requiredHeight={531}
          requiredAspectRatio={35 / 45}
          photoEdit
          frameHead
          autoMake
        />,
      );
    });
    await flush();

    const frames = box.querySelectorAll('[data-testid="preview-frame"]');
    expect(frames).toHaveLength(2);
    for (const frame of frames) {
      const boxEl = frame.firstElementChild as HTMLElement | null;
      expect(boxEl?.className).toContain("aspect-[4/5]");
      expect(boxEl?.className).not.toContain("h-80");
      const img = frame.querySelector("img");
      expect(img?.className).not.toContain("h-80");
    }
  });
});
