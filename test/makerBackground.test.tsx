/**
 * The passport and visa makers when the cut-out is slow or fails. On a weak line
 * they kept the old background, called the photo "ready to use" and listed white
 * as its background (29 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  dtypes: [] as string[],
  /** What the download of the model does. */
  load: (async () => {}) as () => Promise<void>,
  /** What the search for the face waits for. */
  look: (async () => {}) as () => Promise<void>,
}));
vi.mock("@huggingface/transformers", () => {
  class RawImage {
    constructor(public data: Uint8ClampedArray, public width: number, public height: number, public channels: number) {}
    static fromCanvas() { return new RawImage(new Uint8ClampedArray(4), 1, 1, 4); }
    static fromTensor() { return new RawImage(new Uint8ClampedArray(4).fill(255), 2, 2, 1); }
    async resize(w: number, hh: number) { return new RawImage(new Uint8ClampedArray(w * hh).fill(255), w, hh, 1); }
  }
  return {
    RawImage,
    env: { fetch: async () => new Response("engine") },
    AutoModel: {
      from_pretrained: async (_id: string, { dtype }: { dtype: string }) => {
        h.dtypes.push(dtype);
        await h.load();
        return async () => ({ output: [{ mul: () => ({ to: () => null }) }] });
      },
    },
    AutoProcessor: { from_pretrained: async () => async () => ({ pixel_values: null }) },
  };
});
vi.mock("@imgly/background-removal", () => ({ removeBackground: async () => { throw new Error("not on this device"); } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));
vi.mock("@/lib/heic", () => ({ ensureDecodable: async (file: File) => file }));
vi.mock("@/lib/faceDetection", () => ({
  detectFace: async () => {
    await h.look();
    return { crownY: 60, chinY: 200, eyeCenterY: 130, faceCenterX: 150, faceXSpan: { min: 100, max: 200 } };
  },
  disposeLandmarker: async () => {},
  FaceDetectionError: class extends Error {},
  NoFaceError: class extends Error {},
}));
vi.mock("@/lib/pipeline", async (orig) => {
  const preset = async () => ({
    canvas: Object.assign(document.createElement("canvas"), { width: 600, height: 600 }),
    result: { crop: { sx: 0, sy: 0, sw: 300, sh: 300 }, output: { width: 600, height: 600 }, dpi: 300, achieved: { headPercentOfFrame: 60, upscale: 1 }, warnings: [] },
  });
  return {
    ...(await orig<object>()),
    loadImageFromFile: async () => ({ image: {}, size: { width: 300, height: 400 }, url: "blob:own" }),
    canvasToObjectURL: async () => "blob:made",
    buildPreset: preset,
    buildPresetFromCrop: preset,
  };
});

import { COUNTRY_SPECS } from "@/lib/countrySpecs";
import { PhotoTool } from "@/components/tool/PhotoTool";
import { disposeRMBG } from "@/lib/segmentation";
import { useToolStore } from "@/store/useToolStore";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const photo = () => new File(["x"], "me.jpg", { type: "image/jpeg" });
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130";

beforeEach(() => {
  disposeRMBG(); // every test starts without the model
  h.dtypes.length = 0;
  h.load = async () => {};
  h.look = async () => {};
  vi.stubGlobal("navigator", { userAgent: WINDOWS, onLine: true });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect() {}, drawImage() {}, putImageData() {},
    getImageData: (_x: number, _y: number, w: number, hh: number) => ({ data: new Uint8ClampedArray(w * hh * 4).fill(90), width: w, height: hh }),
  } as never);
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
  Element.prototype.scrollIntoView = () => {}; // the test browser has none
  useToolStore.getState().setSpec(COUNTRY_SPECS.us!);
});
afterEach(() => {
  useToolStore.getState().reset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the maker's cut-out", () => {
  it("asks an ordinary laptop for the 44 MB model, not the 176 MB one", async () => {
    await useToolStore.getState().processFile(photo());
    expect(useToolStore.getState().segmented).toBe(true);
    expect(h.dtypes).toEqual(["q8"]);
  });
});

describe("a visitor who opens another country while the cut-out downloads", () => {
  const leave = async () => {
    let arrive!: () => void;
    h.load = () => new Promise((r) => { arrive = r; });
    const first = useToolStore.getState().processFile(photo());
    await vi.waitFor(() => expect(h.dtypes).toHaveLength(1));
    useToolStore.getState().reset();
    useToolStore.getState().setSpec(COUNTRY_SPECS.uk!);
    return async () => { arrive(); await first; };
  };

  it("finds the upload box there, also after the download has ended", async () => {
    const finish = await leave();
    await finish();
    expect(useToolStore.getState()).toMatchObject({ status: "idle", segmented: false, cutout: null });
  });

  it("does not get the first photo's cut-out on the next one", async () => {
    const finish = await leave();
    h.look = () => new Promise(() => {}); // the next photo is still being read
    void useToolStore.getState().processFile(new File(["y"], "next.jpg", { type: "image/jpeg" }));
    await vi.waitFor(() => expect(useToolStore.getState().status).toBe("detecting"));
    await finish();
    expect(useToolStore.getState()).toMatchObject({ status: "detecting", sourceFile: { name: "next.jpg" }, cutout: null, print: null });
  });
});

describe("a photo whose background could not be changed", () => {
  let box: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  const spec = COUNTRY_SPECS.us!;
  beforeEach(async () => {
    h.load = async () => { throw new TypeError("Failed to fetch"); };
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
    await act(async () => root.render(<PhotoTool spec={spec} />));
    await act(async () => { await useToolStore.getState().processFile(photo()); });
  });
  afterEach(() => {
    act(() => root.unmount());
    box.remove();
  });
  const alert = () => box.querySelector('[role="alert"]');

  it("says so beside Download, with what the form needs, and never calls it ready", () => {
    expect(box.textContent).not.toMatch(/ready to use|look good/);
    expect(alert()?.textContent).toContain("The background is still the old one");
    expect(alert()?.textContent).toContain(spec.background.description);
    expect(alert()?.parentElement?.querySelector("#digital-jpg-download-btn")).not.toBeNull();
  });

  it("says it in colours that can be read in the dark theme: dark brown on black was not", () => {
    const row = [...box.querySelectorAll("li span")].find((e) => e.textContent?.startsWith("Background not changed"));
    for (const words of [alert(), row]) expect(words?.className).toMatch(/dark:text-amber-200/);
  });

  it("doesn't tick a head height it had to guess, and says what to look at", () => {
    // Hair was cut off under a green "Head height 82.3%" (30 Dec 2026).
    const row = [...box.querySelectorAll("li")].find((li) => li.textContent?.startsWith("Head height"))!;
    expect(row.textContent).toBe("Head height not measured");
    expect(row.querySelector("svg")!.getAttribute("class")).toContain("text-amber");
    expect(alert()?.textContent).toContain("Check that there is space above the hair.");
  });

  it("does not list the colour as the photo's background", () => {
    const row = [...box.querySelectorAll("li")].find((li) => li.textContent?.startsWith("Background"));
    expect(row?.textContent).toContain("not changed");
    expect(row?.textContent).not.toContain(spec.background.hex);
  });

  it("changes it on Try again, with the same photo", async () => {
    h.load = async () => {};
    await act(async () => {
      [...box.querySelectorAll("button")].find((b) => b.textContent?.includes("Try again"))!.click();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(useToolStore.getState().sourceFile?.name).toBe("me.jpg");
    expect(alert()).toBeNull();
    expect(box.textContent).toContain("background replaced");
  });
});
