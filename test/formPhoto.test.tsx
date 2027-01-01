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
  const source = { image: {}, size: { width: 1000, height: 1400 }, url: "blob:x", file: new File([], "a.jpg"), pickedAt: 0 };
  return {
    PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    ImageToolShell: ({ children }: { children: (s: unknown) => React.ReactNode }) => <>{children(source)}</>,
  };
});

import { ResizeKbTool } from "@/components/tools/ResizeKbTool";
import { preloadResizeKbBody } from "@/components/tools/LazyResizeKbBody";
import { PortalResizer } from "@/components/tools/PortalResizer";
import { HeroStarter } from "@/components/site/HeroStarter";
import { siteAnswers } from "./helpers/siteAnswers";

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
  siteAnswers();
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

  it("brings a photo that came from another tool onto the screen, and nothing else", async () => {
    // "Your photo is ready" stood 180 px below a small phone's screen (30 Dec 2026).
    const shown: string[] = [];
    Element.prototype.scrollIntoView = function () { shown.push(this.textContent!); };
    act(() => root.unmount());
    root = createRoot(box);
    await act(async () => root.render(<HeroStarter kind="passport" />));
    expect(shown).toEqual([]);
    act(() => root.unmount());
    useToolStore.setState({ pendingFile: new File(["x"], "me.jpg") });
    root = createRoot(box);
    await act(async () => root.render(<HeroStarter kind="passport" />));
    expect(shown.join()).toContain("Continue with this photo");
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
    // Not while the photo opens: the tool would push the line off the screen (28 Dec 2026).
    expect(button("India passport photo maker")).toBeUndefined();
    await tap("form tool"); // opened, and reports its photo
    await tap("India passport photo maker");
    expect(push).toHaveBeenCalledWith("/india-passport-photo-maker/");
    expect(pending()?.name).toBe("second.jpg");
  });

  it("keeps the photo when the tool can't load", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.resetModules();
    vi.doMock("@/components/tools/FormPhotoTool", () => { throw new Error("ChunkLoadError"); });
    await tap("add photo");
    expect(box.querySelector('[role="alert"]')!.textContent).toContain("This isn't a problem with your file.");
    vi.resetModules();
    vi.doMock("@/components/tools/FormPhotoTool", () => ({ FormPhotoTool: FakeTool }));
    await tap("Continue with this photo");
    await vi.waitFor(() => expect(button("form tool")).toBeDefined()); // slower on a busy computer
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
    const held = () => box.querySelector('[tabindex="-1"]')!.className.includes("min-h-[150vh]");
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
    expect(box.textContent).toContain("couldn't find one full, clear face");
    expect(receipt()).toContain("no single face found");
    await tap("Adjust crop");
    await tap("use this crop");
    await tap("Make my photo");
    expect(box.textContent).not.toMatch(/couldn't find one|no single face/);
  });

  it("stays neutral when it couldn't look", async () => {
    h.find.mockResolvedValue({ state: "unavailable" });
    await make();
    expect(box.textContent).not.toContain("couldn't find one");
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
  /** Download and everything that must be known about the file. */
  const readyStep = () => button("Download JPG")!.closest<HTMLElement>(".scroll-mb-40.space-y-3")!;
  const open = async () => {
    await act(async () =>
      root.render(
        <ResizeKbTool requiredWidth={413} requiredHeight={531} requiredAspectRatio={35 / 45} defaultKb={100} quickSizes photoEdit frameHead autoMake actionLabel="Make my photo" />,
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

  // A press before the face was found cut the person to the edge (30 Dec 2026).
  it.each([["50 KB", 50], ["Make my photo", 100]] as const)("a press on %s waits for the face, and makes one photo", async (name, kb) => {
    let found!: (f: unknown) => void;
    h.find.mockReturnValue(new Promise((r) => { found = r; }));
    h.white.mockReturnValue(new Promise(() => {}));
    await open();
    await tap(name);
    expect(h.compress).not.toHaveBeenCalled();
    expect(box.textContent).toContain("Finding your face…");
    await act(async () => found(face));
    await settle();
    expect(h.compress).toHaveBeenCalledTimes(1);
    expect(h.compress.mock.calls[0][1]).toBe(kb);
    expect(box.textContent).not.toContain("Crop to the face");
    expect(button("Download JPG")!.disabled).toBe(false);
    // Asked for with a tap, so it is brought onto the screen.
    expect(vi.mocked(Element.prototype.scrollIntoView)).toHaveBeenCalledWith(expect.objectContaining({ behavior: expect.any(String) }));
  });

  it("waits seven seconds after a press, and the late face can be used while the background is made", async () => {
    let found!: (f: unknown) => void;
    h.find.mockReturnValue(new Promise((r) => { found = r; }));
    h.white.mockReturnValue(new Promise(() => {}));
    await open();
    vi.useFakeTimers();
    try {
      await act(async () => button("50 KB")!.click());
      await act(async () => { await vi.advanceTimersByTimeAsync(7_100); });
    } finally {
      vi.useRealTimers();
    }
    await settle();
    expect(h.compress).toHaveBeenCalledTimes(1);
    expect(button("Cancel")).toBeDefined(); // the background is being made
    await act(async () => found(face));
    await settle();
    expect(button("Crop to the face")!.disabled).toBe(false);
    button("Crop to the face")!.focus();
    await tap("Crop to the face");
    expect(h.compress).toHaveBeenCalledTimes(2);
    expect(h.compress.mock.calls[1][1]).toBe(50);
    // The button pressed is gone: the keyboard goes on from the new file.
    expect(document.activeElement).toBe(button("Download JPG"));
  });

  it("has a photo to download while the background is made, and says what it waits for", async () => {
    h.white.mockReturnValue(new Promise(() => {}));
    await open();
    expect(h.compress).toHaveBeenCalledTimes(1);
    expect(button("Download JPG")).toBeDefined();
    expect(button("Make my photo")!.disabled).toBe(false);
    // By Download, with its Cancel: further down it was below the screen, and the
    // finished photo replaced the file without a word (strict review, 28 Dec 2026).
    const wait = button("Cancel")!.parentElement!;
    expect(wait.textContent).toContain("Making the background white…");
    expect(wait.textContent).toContain("You can download your photo now, on its own background");
    expect(readyStep().contains(wait)).toBe(true);
  });

  it("leaves the white background to the button when the phone is saving data", async () => {
    Object.defineProperty(navigator, "connection", { value: { saveData: true }, configurable: true });
    try {
      await open();
      expect(h.white).not.toHaveBeenCalled();
      expect(h.compress).toHaveBeenCalledTimes(1);
      expect(box.textContent).toContain("Use Wi-Fi if you can");
      expect(button("Make background white")).toBeDefined();
    } finally {
      delete (navigator as { connection?: unknown }).connection;
    }
  });

  it("keeps Download on the screen until the visitor touches the page, and never moves it after", async () => {
    let found!: (f: unknown) => void;
    h.find.mockReturnValue(new Promise((r) => { found = r; }));
    await open();
    const scrolls = vi.mocked(Element.prototype.scrollIntoView);
    expect(scrolls).toHaveBeenCalled();
    expect(new Set(scrolls.mock.contexts)).toEqual(new Set([readyStep()]));
    scrolls.mockClear();
    window.dispatchEvent(new Event("touchstart"));
    await act(async () => found(face));
    await settle();
    expect(h.compress).toHaveBeenCalledTimes(2);
    expect(scrolls).not.toHaveBeenCalled();
    expect(document.activeElement?.tagName).not.toBe("BUTTON");
    await tap("Make my photo");
    expect(scrolls).toHaveBeenCalled();
  });

  // 28 Dec 2026: Download was 2,216 px down a 390 px phone, under the crop, the
  // background, the sizes and the checks, for a photo that needed none of them.
  const order = (...found: Element[]) =>
    found.every((el, i) => i === 0 || !!(found[i - 1].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING));

  it("puts Download right under the photo, once, and keeps its place while the photo is made", async () => {
    let found!: (f: unknown) => void;
    h.find.mockReturnValue(new Promise((r) => { found = r; }));
    await open();
    const downloads = () => [...box.querySelectorAll("button")].filter((b) => b.textContent?.includes("Download JPG"));
    expect(downloads()).toHaveLength(1);
    expect(downloads()[0].disabled).toBe(true);
    await act(async () => found(face));
    await settle();
    expect(downloads()).toHaveLength(1);
    expect(downloads()[0].disabled).toBe(false);
    const photo = [...box.querySelectorAll("img")].at(-1)!;
    expect(order(photo, downloads()[0], button("Adjust crop")!, button("Make my photo")!)).toBe(true);
  });

  it("says it couldn't find the face by Download, once, without pushing the button away", async () => {
    h.find.mockResolvedValue({ state: "measured", faces: 0 });
    await open();
    const notes = [...box.querySelectorAll('p[role="status"]')].filter((p) => p.textContent?.includes("one full, clear face"));
    expect(notes).toHaveLength(1);
    expect(readyStep().contains(notes[0])).toBe(true);
    expect(order(button("Download JPG")!, notes[0])).toBe(true);
  });

  it("says a file is over the size by Download, and brings the photo, Download and the words up", async () => {
    await open();
    h.compress.mockResolvedValue({
      blob: new Blob(["x"]), bytes: 34_950, width: 413, height: 531, quality: 0.4, scale: 1, underCap: false, qualityReduced: false,
    });
    const scrolls = vi.mocked(Element.prototype.scrollIntoView);
    scrolls.mockClear();
    window.dispatchEvent(new Event("pointerdown"));
    await tap("Make my photo");
    expect(readyStep().textContent).toMatch(/Over \d+ KB: 34\.13 KB is the smallest/);
    expect(scrolls.mock.contexts.at(-1)).toBe(readyStep());
    expect(scrolls.mock.calls.at(-1)![0]).toMatchObject({ block: "end" });
    // Said once, not again beside the checks.
    expect(box.textContent!.match(/is the smallest it can go/g)).toHaveLength(1);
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
