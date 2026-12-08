import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Uploader } from "@/components/tool/Uploader";
import { ImageToolShell } from "@/components/tools/ImageToolShell";
import { WORKFLOW_GENERIC_IMAGE_KINDS } from "@/lib/workflowHandoff";
import { validateBulkSettings } from "@/lib/bulk";
import { GENERAL_BULK_PRESETS, examBulkPresets } from "@/lib/bulkPresets";
import { allPortalSpecs, listedPortalSpecs } from "@/lib/specRegistry";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const loadImageFromFile = vi.hoisted(() => vi.fn());
vi.mock("@/lib/pipeline", () => ({ loadImageFromFile }));
vi.mock("@/lib/heic", () => ({ ensureDecodable: vi.fn(async (file: File) => file) }));

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  // jsdom has no object URLs; the shell revokes one when a photo is replaced.
  if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn();
  loadImageFromFile.mockReset();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const image = (name: string, type = "image/jpeg") => new File([new Uint8Array(4)], name, { type });

function choose(input: HTMLInputElement, files: File[]) {
  Object.defineProperty(input, "files", { value: files, configurable: true });
  act(() => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

describe("Uploader with onFiles", () => {
  it("sends two or more images to onFiles and one image to onFile", () => {
    const onFile = vi.fn();
    const onFiles = vi.fn();
    act(() => root.render(<Uploader onFile={onFile} onFiles={onFiles} />));
    const input = container.querySelector("input[type=file]") as HTMLInputElement;
    expect(input.multiple).toBe(true);

    choose(input, [image("a.jpg"), image("notes.txt", "text/plain"), image("b.HEIC", "")]);
    expect(onFiles).toHaveBeenCalledTimes(1);
    expect(onFiles.mock.calls[0][0].map((f: File) => f.name)).toEqual(["a.jpg", "b.HEIC"]);
    expect(onFile).not.toHaveBeenCalled();

    choose(input, [image("only.png", "image/png"), image("x.pdf", "application/pdf")]);
    expect(onFile).toHaveBeenCalledWith(expect.objectContaining({ name: "only.png" }));
    expect(onFiles).toHaveBeenCalledTimes(1);
  });

  it("without onFiles takes one file, as before", () => {
    const onFile = vi.fn();
    act(() => root.render(<Uploader onFile={onFile} />));
    const input = container.querySelector("input[type=file]") as HTMLInputElement;
    expect(input.multiple).toBe(false);
    choose(input, [image("a.jpg"), image("b.jpg")]);
    expect(onFile).toHaveBeenCalledTimes(1);
    expect(onFile).toHaveBeenCalledWith(expect.objectContaining({ name: "a.jpg" }));
  });
});

describe("ImageToolShell bulk", () => {
  it("leaves the static HTML without a multi-file picker", () => {
    const html = renderToStaticMarkup(
      <ImageToolShell acceptedWorkflowKinds={WORKFLOW_GENERIC_IMAGE_KINDS} bulk={() => <p>bulk</p>}>
        {() => null}
      </ImageToolShell>,
    );
    expect(html).not.toContain("multiple");
  });

  it("opens the bulk view for several images and returns to the uploader on exit", () => {
    const bulk = vi.fn((files: File[], exit: () => void) => (
      <button type="button" onClick={exit}>
        bulk {files.length}
      </button>
    ));
    act(() =>
      root.render(
        <ImageToolShell acceptedWorkflowKinds={WORKFLOW_GENERIC_IMAGE_KINDS} bulk={bulk}>
          {() => <p>single</p>}
        </ImageToolShell>,
      ),
    );
    const input = container.querySelector("input[type=file]") as HTMLInputElement;
    expect(input.multiple).toBe(true);
    choose(input, [image("a.jpg"), image("b.jpg"), image("c.jpg")]);
    const button = container.querySelector("button") as HTMLButtonElement;
    expect(button.textContent).toBe("bulk 3");
    expect(container.querySelector("input[type=file]")).toBeNull();
    expect(loadImageFromFile).not.toHaveBeenCalled();
    act(() => button.click());
    expect(container.querySelector("input[type=file]")).not.toBeNull();
  });
});

describe("Add more photos after one photo", () => {
  const loaded = () =>
    loadImageFromFile.mockResolvedValue({ image: document.createElement("img"), size: { width: 10, height: 10 }, url: "blob:x" });
  const addButton = () =>
    [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Add more photos"));

  it("keeps the chosen photo and opens the bulk view with the new ones", async () => {
    loaded();
    const bulk = (files: File[]) => <p id="bulk">{files.map((f) => f.name).join(",")}</p>;
    act(() =>
      root.render(
        <ImageToolShell acceptedWorkflowKinds={WORKFLOW_GENERIC_IMAGE_KINDS} bulk={bulk}>
          {() => <p id="single">single</p>}
        </ImageToolShell>,
      ),
    );
    choose(container.querySelector("input[type=file]") as HTMLInputElement, [image("one.jpg")]);
    await act(async () => {});
    expect(container.querySelector("#single")).not.toBeNull();
    expect(addButton()).toBeDefined();

    const more = container.querySelector('input[aria-label="Add more photos"]') as HTMLInputElement;
    expect(more.multiple).toBe(true);
    choose(more, [image("two.jpg")]);
    expect(container.querySelector("#bulk")?.textContent).toBe("one.jpg,two.jpg");
    expect(container.querySelector("#single")).toBeNull();
  });

  it("is not offered without bulk", async () => {
    loaded();
    act(() =>
      root.render(
        <ImageToolShell acceptedWorkflowKinds={WORKFLOW_GENERIC_IMAGE_KINDS}>
          {() => <p id="single">single</p>}
        </ImageToolShell>,
      ),
    );
    choose(container.querySelector("input[type=file]") as HTMLInputElement, [image("one.jpg")]);
    await act(async () => {});
    expect(container.querySelector("#single")).not.toBeNull();
    expect(addButton()).toBeUndefined();
  });
});

describe("bulk presets", () => {
  it("enforce every shape the record publishes, or are not offered", () => {
    for (const p of examBulkPresets(allPortalSpecs())) {
      const spec = p.spec!;
      if (p.id.endsWith("-photo")) {
        expect(p.settings.frame, p.id).toEqual({ kind: "original" });
        expect(spec.photoWidthPx ?? spec.photoHeightPx ?? spec.photoAspectRatio ?? spec.photoSidePx, p.id).toBeUndefined();
      } else {
        expect(spec.sigSidePx, p.id).toBeUndefined();
        if (spec.sigWidthPx && spec.sigHeightPx) {
          expect(p.settings.frame, p.id).toEqual({ kind: "pixels", width: spec.sigWidthPx, height: spec.sigHeightPx, fit: "pad" });
        } else {
          expect(p.settings.frame, p.id).toEqual({ kind: "original" });
          expect(spec.sigAspectRatio, p.id).toBeUndefined();
        }
      }
    }
  });

  it("are all valid settings", () => {
    for (const preset of [...GENERAL_BULK_PRESETS, ...examBulkPresets(allPortalSpecs())]) {
      expect(validateBulkSettings(preset.settings), preset.id).toEqual([]);
    }
  });

  it("take every exam number from its sourced record and skip live-capture photos", () => {
    const specs = listedPortalSpecs();
    const presets = examBulkPresets(specs);
    expect(presets.length).toBeGreaterThan(0);
    for (const p of presets) {
      const spec = p.spec!;
      const sig = p.id.endsWith("-signature");
      expect(p.settings.maxKb).toBe(sig ? spec.sigLimitKb : spec.photoLimitKb);
      expect(p.settings.minKb).toBe((sig ? spec.sigMinKb : spec.photoMinKb) ?? null);
      expect(p.settings.dpi).toBe(spec.dpi ?? null);
      if (!sig) expect(spec.noPhotoUpload || spec.isLiveCapture).toBeFalsy();
    }
    expect(presets.some((p) => p.id === "rrb-photo")).toBe(false);
    // Shapes bulk can't enforce (ratio, side range, face crop) are not offered.
    for (const id of ["oci-photo", "ssc-signature", "voter-id-photo", "ibps-photo", "pan-photo"]) {
      expect(presets.some((p) => p.id === id), id).toBe(false);
    }
    expect(presets.find((p) => p.id === "rrb-signature")?.settings.frame).toEqual({
      kind: "pixels",
      width: 140,
      height: 60,
      fit: "pad",
    });
  });
});
