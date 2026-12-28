/**
 * "passport size photo" searchers want a form photo: head and shoulders,
 * 35 x 45 mm. Picking India sent them to the maker for missions abroad, which
 * cropped to the face (80-85% of the frame) and told them they need no photo
 * (10 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { headAndShouldersCrop } from "@/lib/photoEdit";
import { consumeWorkflowPayload } from "@/lib/workflowHandoff";
import { useToolStore } from "@/store/useToolStore";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/components/tool/Uploader", () => ({
  Uploader: ({ onFile, onCameraCancel }: { onFile: (f: File) => void; onCameraCancel?: () => void }) => (
    <>
      <button onClick={() => onFile(new File(["x"], "me.jpg"))}>add photo</button>
      <button onClick={() => onCameraCancel?.()}>back to upload</button>
    </>
  ),
}));
vi.mock("@/components/tools/FormPhotoTool", () => ({ FormPhotoTool: FakeTool }));
function FakeTool({ onPhoto }: { onPhoto?: (f: File) => void }) {
  return <button onClick={() => onPhoto?.(new File(["y"], "second.jpg"))}>form tool</button>;
}

const h = vi.hoisted(() => ({ find: vi.fn(), white: vi.fn(), compress: vi.fn() }));
vi.mock("@/lib/measureFace", () => ({ measureFace: h.find }));
vi.mock("@/lib/photoEdit", async (orig) => ({ ...(await orig<object>()), withWhiteBackground: h.white }));
vi.mock("@/lib/compress", async (orig) => ({ ...(await orig<object>()), compressToCap: h.compress }));
vi.mock("@/lib/imaging", async (orig) => ({
  ...(await orig<object>()),
  cropAndResizeToExact: vi.fn(async () => document.createElement("canvas")),
}));
vi.mock("@/components/tools/PhotoCropPanel", () => ({
  PhotoCropPanel: ({ onApply }: { onApply: (c: object) => void }) => (
    <button onClick={() => onApply({ x: 0, y: 0, width: 700, height: 900 })}>use this crop</button>
  ),
}));
vi.mock("@/components/tools/ImageToolShell", () => {
  const source = { image: {}, size: { width: 1000, height: 1400 }, url: "blob:x", file: new File([], "a.jpg") };
  return {
    PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    ImageToolShell: ({ children }: { children: (s: unknown) => React.ReactNode }) => <>{children(source)}</>,
  };
});

import { ResizeKbTool } from "@/components/tools/ResizeKbTool";
import { preloadResizeKbBody } from "@/components/tools/LazyResizeKbBody";
import { PortalResizer } from "@/components/tools/PortalResizer";
import { HeroStarter } from "@/components/site/HeroStarter";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const button = (name: string) => [...box.querySelectorAll("button")].find((b) => b.textContent?.includes(name));
const tap = async (name: string) => {
  await act(async () => button(name)!.click());
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
};
const pending = () => useToolStore.getState().pendingFile;

beforeAll(preloadResizeKbBody);
beforeEach(async () => {
  push.mockReset();
  useToolStore.setState({ pendingFile: null });
  consumeWorkflowPayload(["photo"]);
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  await act(async () => root.render(<HeroStarter kind="passport" />));
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.restoreAllMocks();
});

describe("the passport page's photo picker", () => {
  it("makes an Indian form photo on the page", async () => {
    await tap("add photo");
    expect(push).not.toHaveBeenCalled();
    expect(button("form tool")).toBeDefined();
    expect(consumeWorkflowPayload(["photo"])?.filename).toBe("me.jpg");
  });

  it("still sends other countries to their maker", async () => {
    await tap("United States");
    await tap("add photo");
    expect(push).toHaveBeenCalledTimes(1);
    expect(pending()?.name).toBe("me.jpg");
    expect(button("form tool")).toBeUndefined();
  });

  it("keeps the latest photo when another country is picked, and can come back", async () => {
    await tap("add photo");
    await tap("form tool");
    await tap("United States");
    expect(pending()?.name).toBe("second.jpg");
    expect(button("form tool")).toBeUndefined();
    await tap("India");
    await tap("Continue with this photo");
    expect(button("form tool")).toBeDefined();
    expect(push).not.toHaveBeenCalled();
  });

  it("links the maker for passports abroad, with the photo", async () => {
    await tap("add photo");
    await tap("India passport photo maker");
    expect(push).toHaveBeenCalledWith("/india-passport-photo-maker/");
    expect(pending()?.name).toBe("me.jpg");
  });

  it("keeps the photo when the tool can't load", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.resetModules();
    vi.doMock("@/components/tools/FormPhotoTool", () => { throw new Error("ChunkLoadError"); });
    await tap("add photo");
    expect(box.querySelector('[role="alert"]')!.textContent).toContain("couldn't open");
    vi.resetModules();
    vi.doMock("@/components/tools/FormPhotoTool", () => ({ FormPhotoTool: FakeTool }));
    await tap("Continue with this photo");
    expect(button("form tool")).toBeDefined();
  });

  it("follows a country picked while the tool is still opening", async () => {
    let open!: () => void;
    const gate = new Promise<void>((done) => { open = done; });
    vi.resetModules();
    vi.doMock("@/components/tools/FormPhotoTool", async () => { await gate; return { FormPhotoTool: FakeTool }; });
    await tap("add photo");
    await tap("United States");
    await act(async () => { open(); await new Promise((r) => setTimeout(r, 30)); });
    expect(button("form tool")).toBeUndefined();
    expect(pending()?.name).toBe("me.jpg");
  });

  it("holds the tool's space from the tap until the photo picker is closed", async () => {
    vi.resetModules();
    vi.doMock("@/components/tools/FormPhotoTool", () => ({ FormPhotoTool: FakeTool }));
    const held = () => box.querySelector('[tabindex="-1"]')!.className.includes("min-h-");
    expect(held()).toBe(false);
    await tap("add photo");
    expect(held()).toBe(true);
    await act(async () => { button("form tool")!.dispatchEvent(new Event("cancel", { bubbles: true })); });
    expect(held()).toBe(false);
  });

  it("leaves no blank gap once the camera is closed or the photo is on the page", async () => {
    vi.resetModules();
    vi.doMock("@/components/tools/FormPhotoTool", () => ({ FormPhotoTool: FakeTool }));
    const held = () => box.querySelector('[tabindex="-1"]')!.className.includes("min-h-[90vh]");
    await act(async () => { box.querySelector<HTMLElement>('[tabindex="-1"]')!.click(); });
    expect(held()).toBe(true);
    await tap("back to upload");
    expect(held()).toBe(false);
    await tap("add photo");
    expect(held()).toBe(true);
    // Its click reports a photo loaded, and isn't a tap on a drop zone.
    await tap("form tool");
    expect(held()).toBe(false);
  });

  it("leaves the page Google reads alone", () => {
    expect(renderToString(<HeroStarter kind="passport" />)).not.toMatch(/Indian passport abroad|couldn/);
  });
});

describe("the head-and-shoulders crop", () => {
  const aspect = 35 / 45;
  const size = { width: 1000, height: 1400 };
  const head = { left: 400, right: 600, top: 300, bottom: 580 };

  it("leaves the head well short of a close-up, in the middle, with space above", () => {
    const c = headAndShouldersCrop(head, size, aspect)!;
    expect(280 / c.height).toBeCloseTo(0.6, 1);
    expect(c.width / c.height).toBeCloseTo(aspect, 2);
    expect(Math.abs(c.x + c.width / 2 - 500)).toBeLessThanOrEqual(1);
    expect(c.y).toBeLessThan(head.top);
  });

  it("stays inside the photo, whole head included", () => {
    for (const h of [
      { left: 0, right: 200, top: 0, bottom: 280 },
      { left: 800, right: 1000, top: 1100, bottom: 1380 },
      { left: 100, right: 900, top: 100, bottom: 1200 },
    ]) {
      const c = headAndShouldersCrop(h, size, aspect)!;
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.y).toBeGreaterThanOrEqual(0);
      expect(c.x + c.width).toBeLessThanOrEqual(1000);
      expect(c.y + c.height).toBeLessThanOrEqual(1400);
      expect(h.left).toBeGreaterThanOrEqual(c.x);
      expect(h.bottom).toBeLessThanOrEqual(c.y + c.height);
    }
  });

  it("gives up when the whole head can't fit", () => {
    expect(headAndShouldersCrop({ left: -50, right: 1050, top: 100, bottom: 1300 }, size, aspect)).toBeNull();
    expect(headAndShouldersCrop({ left: 5, right: 5, top: 0, bottom: 0 }, size, aspect)).toBeNull();
  });
});

describe("what the result admits", () => {
  const head = { left: 400, right: 600, top: 300, bottom: 580 };
  const face = { state: "measured", head, coverage: 0.04, cut: false, faces: 1 };
  const receipt = () => [...box.querySelectorAll('[role="status"]')].map((e) => e.textContent).join(" ");
  const make = async () => {
    await act(async () =>
      root.render(
        <ResizeKbTool requiredWidth={413} requiredHeight={531} requiredAspectRatio={35 / 45} photoEdit frameHead actionLabel="Make my photo" />,
      ),
    );
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    await tap("Make my photo");
  };
  beforeEach(() => {
    act(() => root.unmount());
    root = createRoot(box);
    h.find.mockReset().mockResolvedValue(face);
    h.white.mockReset().mockResolvedValue(document.createElement("canvas"));
    h.compress.mockReset().mockResolvedValue({
      blob: new Blob(["x"]), bytes: 50_000, width: 413, height: 531, quality: 0.9, scale: 1, underCap: true, qualityReduced: false,
    });
    URL.createObjectURL = vi.fn(() => "blob:r");
    URL.revokeObjectURL = vi.fn();
    window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
    Element.prototype.scrollIntoView = vi.fn();
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage() {} })) as never;
    HTMLCanvasElement.prototype.toDataURL = vi.fn(() => "data:,");
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("says the background is unchanged, and offers white, before the download", async () => {
    await make();
    expect(receipt()).not.toContain("No measurable issues");
    expect(box.textContent!.indexOf("Many forms ask for plain white")).toBeLessThan(box.textContent!.indexOf("Download JPG"));
    await tap("Make it white");
    await tap("Make my photo");
    expect(receipt()).toContain("No measurable issues");
    expect(box.textContent).not.toContain("Many forms ask");
  });

  it.each([
    ["no face", { state: "noFace" }],
    ["two faces", { ...face, faces: 2 }],
    ["a head that doesn't fit", { ...face, head: { left: -50, right: 1050, top: 100, bottom: 1300 } }],
  ])("says so for %s, until the person sets the crop", async (_, found) => {
    h.find.mockResolvedValue(found);
    await make();
    expect(box.textContent).toContain("couldn't frame one clear face");
    expect(receipt()).toContain("no single face found");
    await tap("Adjust crop");
    await tap("use this crop");
    await tap("Make my photo");
    expect(box.textContent).not.toMatch(/couldn't frame|no single face/);
  });

  it("stays neutral when it couldn't look", async () => {
    h.find.mockResolvedValue({ state: "unavailable" });
    await make();
    expect(box.textContent).not.toContain("couldn't frame");
    expect(receipt()).toContain("not checked");
  });

  // Sarathi publishes pixels and no ratio: the page showed no crop and saved
  // the middle of the photo, head small and the room behind it (11 Dec 2026).
  it("frames the head on the driving licence page, at Sarathi's pixel shape", async () => {
    const drawImage = vi.fn();
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage })) as never;
    await act(async () => root.render(<PortalResizer portalId="driving-licence" compact />));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(button("Adjust crop")).toBeDefined();
    expect(button("Make background white")).toBeDefined();
    const [, , , w, ht] = drawImage.mock.calls.at(-1)!;
    expect(w / ht).toBeCloseTo(420 / 525, 2);
    expect(280 / ht).toBeCloseTo(0.6, 1);
    await tap("Compress to size");
    expect(box.textContent).toContain("Sarathi asks for a light background");
    expect(box.textContent).not.toContain("Many forms ask");
  });

  it("waits for the tap when the photo isn't made automatically", async () => {
    await act(async () =>
      root.render(<ResizeKbTool requiredWidth={413} requiredHeight={531} requiredAspectRatio={35 / 45} photoEdit frameHead />),
    );
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(h.white).not.toHaveBeenCalled();
    expect(h.compress).not.toHaveBeenCalled();
  });

  it("holds a tap that comes before the face is found, then makes the framed photo", async () => {
    // Driving licence page, 28 Dec 2026: the button is on screen at once, and a tap in
    // the first seconds gave the whole scene with a small head in it.
    let found!: (f: unknown) => void;
    h.find.mockReturnValue(new Promise((r) => { found = r; }));
    const drawn: unknown[][] = [];
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage: (...a: unknown[]) => drawn.push(a) })) as never;
    await act(async () =>
      root.render(<ResizeKbTool requiredWidth={413} requiredHeight={531} requiredAspectRatio={35 / 45} photoEdit frameHead />),
    );
    await tap("Compress to size");
    expect(h.compress).not.toHaveBeenCalled();
    expect(receipt()).toContain("Finding your face");
    const early = drawn.length;
    await act(async () => found(face));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(h.compress).toHaveBeenCalledTimes(1);
    // The crop round the head was drawn after the face came in, and was the one used.
    expect(drawn.length).toBeGreaterThan(early);
    expect(box.textContent).not.toContain("Finding your face");
    expect(button("Download JPG")).toBeDefined();
  });

  it("makes the photo anyway when the face search fails", async () => {
    let fail!: (e: Error) => void;
    h.find.mockReturnValue(new Promise((_, r) => { fail = r; }));
    await act(async () =>
      root.render(<ResizeKbTool requiredWidth={413} requiredHeight={531} requiredAspectRatio={35 / 45} photoEdit frameHead />),
    );
    await tap("Compress to size");
    expect(h.compress).not.toHaveBeenCalled();
    await act(async () => fail(new Error("offline")));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(h.compress).toHaveBeenCalledTimes(1);
  });

  it("brings the white background's wait and Cancel onto the screen with the tap", async () => {
    await act(async () =>
      root.render(<ResizeKbTool requiredWidth={413} requiredHeight={531} requiredAspectRatio={35 / 45} photoEdit frameHead />),
    );
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    h.white.mockReturnValue(new Promise(() => {}));
    const scrolled: Element[] = [];
    Element.prototype.scrollIntoView = vi.fn(function (this: Element) { scrolled.push(this); });
    await tap("Make background white");
    expect(scrolled.at(-1)?.contains(button("Cancel")!)).toBe(true);
  });

  it("still shows the crop under Before when the photo isn't made automatically", async () => {
    await act(async () =>
      root.render(<ResizeKbTool requiredWidth={413} requiredHeight={531} requiredAspectRatio={35 / 45} photoEdit frameHead />),
    );
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(box.querySelector("img")!.getAttribute("alt")).toBe("Your photo, ready to resize");
  });

  it("leaves a page alone that doesn't offer photo editing", async () => {
    await act(async () => root.render(<PortalResizer portalId="cuet" compact />));
    expect(button("Adjust crop")).toBeUndefined();
  });
});

// Owner, 15 Dec 2026: picking India waited for "Make my photo" and a second tap
// for a white background, while the US maker did it all on its own.
describe("the India form photo makes itself", () => {
  const head = { left: 400, right: 600, top: 300, bottom: 580 };
  const face = { state: "measured", head, coverage: 0.04, cut: false, faces: 1 };
  const receipt = () => [...box.querySelectorAll('[role="status"]')].map((e) => e.textContent).join(" ");
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  const open = async () => {
    await act(async () =>
      root.render(
        <ResizeKbTool requiredWidth={413} requiredHeight={531} requiredAspectRatio={35 / 45} photoEdit frameHead autoMake actionLabel="Make my photo" />,
      ),
    );
    await settle();
  };
  beforeEach(() => {
    act(() => root.unmount());
    root = createRoot(box);
    h.find.mockReset().mockResolvedValue(face);
    h.white.mockReset().mockResolvedValue(document.createElement("canvas"));
    h.compress.mockReset().mockResolvedValue({
      blob: new Blob(["x"]), bytes: 50_000, width: 413, height: 531, quality: 0.9, scale: 1, underCap: true, qualityReduced: false,
    });
    URL.createObjectURL = vi.fn(() => "blob:r");
    URL.revokeObjectURL = vi.fn();
    window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
    Element.prototype.scrollIntoView = vi.fn();
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage() {} })) as never;
    HTMLCanvasElement.prototype.toDataURL = vi.fn(() => "data:,");
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("makes the photo at once, then again on white, with no tap", async () => {
    await open();
    expect(h.compress).toHaveBeenCalledTimes(2);
    expect(h.white).toHaveBeenCalledTimes(1);
    expect(button("Download JPG")).toBeDefined();
    expect(receipt()).toContain("No measurable issues");
    expect(box.textContent).not.toContain("Many forms ask");
  });

  it("finds the face first, and runs one model at a time", async () => {
    let found!: (f: unknown) => void;
    h.find.mockReturnValue(new Promise((r) => { found = r; }));
    let whiteDone!: (c: HTMLCanvasElement) => void;
    h.white.mockReturnValue(new Promise((r) => { whiteDone = r; }));
    await open();
    expect(h.compress).not.toHaveBeenCalled();
    expect(h.white).not.toHaveBeenCalled();
    await act(async () => found(face));
    await settle();
    expect(h.compress).toHaveBeenCalledTimes(1);
    expect(h.white).toHaveBeenCalledTimes(1);
    await act(async () => whiteDone(document.createElement("canvas")));
    await settle();
    expect(h.compress).toHaveBeenCalledTimes(2);
  });

  it("has a photo to download while the background is made, and says what it costs", async () => {
    h.white.mockReturnValue(new Promise(() => {}));
    await open();
    expect(h.compress).toHaveBeenCalledTimes(1);
    expect(button("Download JPG")).toBeDefined();
    expect(button("Make my photo")!.disabled).toBe(false);
    expect(box.textContent).toContain("downloads about 100 MB, so use Wi-Fi");
  });

  it("leaves the white background to the button when the phone is saving data", async () => {
    Object.defineProperty(navigator, "connection", { value: { saveData: true }, configurable: true });
    try {
      await open();
      expect(h.white).not.toHaveBeenCalled();
      expect(h.compress).toHaveBeenCalledTimes(1);
      expect(box.textContent).toContain("use Wi-Fi if you can");
      expect(button("Make background white")).toBeDefined();
    } finally {
      delete (navigator as { connection?: unknown }).connection;
    }
  });

  it("doesn't scroll the page or take focus for a photo it made by itself", async () => {
    await open();
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    expect(document.activeElement?.tagName).not.toBe("BUTTON");
    await tap("Make my photo");
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });

  it("still has the photo, on its own background, when white fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.white.mockRejectedValue(new Error("offline"));
    await open();
    expect(h.compress).toHaveBeenCalledTimes(1);
    expect(button("Download JPG")).toBeDefined();
    expect(box.textContent).toContain("Your photo keeps its own background");
    expect(box.textContent).not.toContain("press “Make my photo”");
    expect(receipt()).toContain("as in your photo");
  });

  it("keeps the photo on its own background when the white is cancelled", async () => {
    h.white.mockReturnValue(new Promise(() => {}));
    await open();
    await tap("Cancel");
    expect(h.compress).toHaveBeenCalledTimes(1);
    expect(button("Download JPG")).toBeDefined();
    expect(box.textContent).toContain("Stopped, so your photo keeps its own background");
  });

  it("makes it again after the background or the crop changes", async () => {
    await open();
    await tap("Use original background");
    expect(h.compress).toHaveBeenCalledTimes(3);
    expect(button("Download JPG")).toBeDefined();
    await tap("Adjust crop");
    await tap("use this crop");
    expect(h.compress).toHaveBeenCalledTimes(4);
    expect(h.white).toHaveBeenCalledTimes(1);
  });

  // Before showed the crop on white, so it matched After (owner, 15 Dec 2026).
  it("shows the photo as it was added under Before", async () => {
    await open();
    await tap("Before");
    const img = box.querySelector("img")!;
    expect(img.getAttribute("src")).toBe("blob:x");
    expect(img.getAttribute("alt")).toBe("Original");
  });

  it("doesn't make it twice for one change", async () => {
    await open();
    await settle();
    expect(h.compress).toHaveBeenCalledTimes(2);
    // A tap (a typed KB) makes it once more, and the tool doesn't follow it with its own.
    await tap("Make my photo");
    expect(h.compress).toHaveBeenCalledTimes(3);
    expect(h.white).toHaveBeenCalledTimes(1);
  });
});
