/**
 * The exam pages' own photo step: a photo cut without the face being found never gets a
 * green tick, and nobody waits long for the face finder (30 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const env = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean };
env.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  measure: vi.fn(),
  compress: vi.fn(),
  exact: vi.fn(),
  loadFinder: vi.fn(async () => {}),
  behind: vi.fn(),
  size: { width: 1080, height: 1920 },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));
vi.mock("@/lib/measureFace", () => ({ measureFace: h.measure }));
vi.mock("@/lib/faceDetection", () => ({ loadFaceFinder: h.loadFinder }));
vi.mock("@/lib/photoCheck", () => ({ lookBehind: h.behind }));
vi.mock("@/lib/compress", async (orig) => ({ ...(await orig<object>()), compressToCap: h.compress }));
vi.mock("@/lib/download", () => ({ downloadBlob: vi.fn(), shareFile: vi.fn() }));
vi.mock("@/lib/imaging", async (orig) => ({
  ...(await orig<object>()),
  imageToCanvas: vi.fn(() => document.createElement("canvas")),
  cropToAspectRatio: vi.fn((c: unknown) => c),
  cropAndResizeToExact: h.exact,
}));
vi.mock("@/components/tools/SignatureWorkflowTool", () => ({ SignatureWorkflowTool: () => <p>signature step</p> }));
vi.mock("@/components/tools/ImageToolShell", () => {
  const source = { image: {}, get size() { return h.size; }, url: "blob:x", file: new File(["x"], "a.jpg"), pickedAt: 0 };
  return {
    PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    ImageToolShell: ({ children }: { children: (s: unknown) => React.ReactNode }) => <>{children(source)}</>,
  };
});

import { PortalResizer } from "@/components/tools/PortalResizer";
import { downloadBlob } from "@/lib/download";
import { kitWork } from "@/lib/kitWork";
import { preloadResizeKbBody } from "@/components/tools/LazyResizeKbBody";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let drawImage: ReturnType<typeof vi.fn>;
const button = (name: string) => [...box.querySelectorAll("button")].find((b) => b.textContent?.includes(name));
const settle = (ms = 40) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const tap = async (name: string) => { await act(async () => button(name)!.click()); await settle(); };
const open = async (exam = "ibps") => {
  await act(async () => root.render(<PortalResizer portalId={exam} compact />));
  await settle();
};
const face = (head: object) => ({ state: "measured", faces: 1, coverage: 0.1, cut: false, head });
const text = () => box.textContent!;

beforeAll(preloadResizeKbBody);
beforeEach(() => {
  h.size = { width: 1080, height: 1920 };
  h.measure.mockReset().mockResolvedValue({ state: "noFace" });
  h.loadFinder.mockClear();
  h.behind.mockReset().mockResolvedValue("white");
  vi.clearAllMocks();
  h.exact.mockReset().mockImplementation(async (_: unknown, width: number, height: number) => ({ width, height }));
  h.compress.mockReset().mockImplementation(async (c: { width: number; height: number }) => ({
    blob: new Blob(["x"]), bytes: 30_000, width: c.width, height: c.height, quality: 0.9, scale: 1, underCap: true, qualityReduced: false,
  }));
  drawImage = vi.fn();
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage })) as never;
  HTMLCanvasElement.prototype.toDataURL = vi.fn(() => "data:,");
  Element.prototype.scrollIntoView = vi.fn();
  URL.createObjectURL = vi.fn(() => "blob:r");
  URL.revokeObjectURL = vi.fn();
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
  vi.spyOn(console, "warn").mockImplementation(() => {});
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// The Voter ID page asks for white and passed a photo taken in a library (30 Dec 2026).
describe("the background the form names", () => {
  const make = async (exam: string) => {
    h.measure.mockResolvedValue(face({ left: 300, right: 700, top: 200, bottom: 760 }));
    await open(exam);
    await tap("Compress to size");
    await settle();
  };

  it("is looked at in the finished file, and a white one keeps the green line", async () => {
    await make("voter-id");
    expect(h.behind).toHaveBeenCalledWith(expect.any(Blob));
    expect(text()).toContain("✓ looks white (needs white)");
    expect(text()).toContain("No detectable issues found.");
  });

  it.each([
    ["other", "✗ looks dark or coloured (needs white)"],
    [null, "– not checked (needs white)"],
  ])("gives no all-clear when it looks %s", async (look, line) => {
    h.behind.mockResolvedValue(look);
    await make("voter-id");
    expect(text()).toContain(line);
    expect(text()).not.toContain("No detectable issues found.");
  });

  it("gives none while it is still being looked at, or when that can't load", async () => {
    let fail!: (e: Error) => void;
    h.behind.mockReturnValue(new Promise((_, reject) => { fail = reject; }));
    await make("voter-id");
    expect(text()).toContain("– still checking…");
    expect(text()).not.toContain("No detectable issues found.");
    await act(async () => fail(new Error("offline")));
    await settle();
    expect(text()).toContain("– not checked (needs white)");
  });

  it.each(["ibps", "pan"])("is not spoken of for %s, whose form names none", async (exam) => {
    await make(exam);
    expect(text()).not.toContain("Background");
    expect(h.behind).not.toHaveBeenCalled();
  });
});

describe("a photo cut to the exam's shape", () => {
  it("has the green line when the head was found and kept", async () => {
    h.measure.mockResolvedValue(face({ left: 300, right: 700, top: 200, bottom: 760 }));
    await open();
    await tap("Compress to size");
    expect(text()).toContain("No measurable issues detected for IBPS");
    expect(text()).not.toContain("press Adjust crop");
  });

  it.each([
    ["no face in it", { state: "noFace" }, "We couldn't find one full, clear face."],
    ["no way to look", { state: "unavailable" }, "We couldn't check your face."],
  ])("asks for a look instead, with %s", async (_, found, words) => {
    h.measure.mockResolvedValue(found);
    await open();
    await tap("Compress to size");
    expect(text()).not.toContain("No measurable issues");
    expect(text()).toContain(`${words} If your whole head isn't in the picture, press Adjust crop.`);
    // Before Download, so nobody saves the file without seeing it.
    expect(text().indexOf(words)).toBeLessThan(text().indexOf("Download JPG"));
  });

  it("waits seven seconds for the face at most, then offers a crop to a face found later", async () => {
    let found!: (v: unknown) => void;
    h.measure.mockReturnValue(new Promise((r) => { found = r; }));
    await open();
    vi.useFakeTimers();
    await act(async () => button("Compress to size")!.click());
    expect(text()).toContain("Finding your face…");
    await act(async () => { await vi.advanceTimersByTimeAsync(7_100); });
    vi.useRealTimers();
    await settle();
    expect(h.compress).toHaveBeenCalledTimes(1);
    expect(text()).toContain("We couldn't check your face.");
    // In the lower part of the photo: the first cut has lost it.
    await act(async () => found(face({ left: 300, right: 700, top: 1300, bottom: 1860 })));
    await settle();
    expect(h.compress).toHaveBeenCalledTimes(1);
    await tap("Crop to the face");
    expect(h.compress).toHaveBeenCalledTimes(2);
    const [, , y, , height] = drawImage.mock.calls.at(-1)!;
    expect(y).toBeLessThanOrEqual(1300);
    expect(y + height).toBeGreaterThanOrEqual(1860);
    expect(text()).toContain("No measurable issues");
  });

  // Every press after a lost connection gave the middle of the photo, a wall (30 Dec 2026).
  it("looks for the face again on the next press, when it couldn't look before", async () => {
    h.measure.mockResolvedValue({ state: "unavailable" });
    await open();
    await tap("Compress to size");
    expect(text()).toContain("We couldn't check your face.");
    const looks = h.measure.mock.calls.length;
    let found!: (v: unknown) => void;
    h.measure.mockReturnValue(new Promise((r) => { found = r; }));
    await tap("Compress to size");
    expect(h.measure.mock.calls.length).toBe(looks + 1);
    expect(text()).toContain("Finding your face…");
    expect(button("Download JPG")).toBeUndefined();
    await act(async () => found(face({ left: 300, right: 700, top: 1300, bottom: 1860 })));
    await settle();
    expect(h.compress).toHaveBeenCalledTimes(2);
    const [, , y, , height] = drawImage.mock.calls.at(-1)!;
    expect(y + height).toBeGreaterThanOrEqual(1860);
    expect(text()).toContain("No measurable issues");
  });

  it("makes the photo all the same when it still can't look, one search for each press", async () => {
    h.measure.mockResolvedValue({ state: "unavailable" });
    await open();
    await tap("Compress to size");
    const looks = h.measure.mock.calls.length;
    await tap("Compress to size");
    expect(h.measure.mock.calls.length).toBe(looks + 1);
    expect(h.compress).toHaveBeenCalledTimes(2);
    expect(button("Download JPG")).toBeDefined();
  });

  // Seen on a slow run: the photo was framed, with "couldn't check" beside it.
  it("believes a face found just as the seven seconds end", async () => {
    let found!: (v: unknown) => void;
    h.measure.mockReturnValue(new Promise((r) => { found = r; }));
    await open();
    vi.useFakeTimers();
    await act(async () => button("Compress to size")!.click());
    // Both in one go, as when the look itself holds the page up.
    await act(async () => {
      found(face({ left: 300, right: 700, top: 200, bottom: 760 }));
      await vi.advanceTimersByTimeAsync(7_100);
    });
    vi.useRealTimers();
    await settle();
    expect(h.compress).toHaveBeenCalledTimes(1);
    expect(text()).toContain("No measurable issues");
    expect(text()).not.toContain("We couldn't check");
  });

  // The search moved the crop between the end of the wait and the start of the file, which was
  // then dropped as out of date: 5 presses in 41 did nothing (PAN page, 30 Dec 2026).
  it("still makes the file when the face turns up while it is about to start", async () => {
    let found!: (v: unknown) => void;
    h.measure.mockReturnValue(new Promise((r) => { found = r; }));
    const make = h.compress.getMockImplementation()!;
    h.compress.mockImplementation(async (c: object) => {
      // Long enough for the page to change meanwhile, as the real work is.
      for (let turn = 0; turn < 2; turn++) await new Promise((r) => setImmediate(r));
      return make(c);
    });
    await open();
    // Without act(), effects run after the page has changed, as in a browser.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    env.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      button("Compress to size")!.click();
      await vi.waitFor(() => expect(text()).toContain("Finding your face…"));
      const waitOver = new MutationObserver(() => found(face({ left: 300, right: 700, top: 1300, bottom: 1860 })));
      waitOver.observe(box, { childList: true, subtree: true, characterData: true, attributes: true });
      vi.advanceTimersByTime(7_100);
      await vi.waitFor(() => expect(button("Download JPG")).toBeDefined());
      waitOver.disconnect();
    } finally {
      env.IS_REACT_ACT_ENVIRONMENT = true;
    }
  });

  it("finds a small face in a sideways photo on the driving licence page too", async () => {
    h.size = { width: 2400, height: 1080 };
    // Seen only in the last square, which starts at x = 1320.
    h.measure
      .mockResolvedValueOnce({ state: "noFace" })
      .mockResolvedValueOnce({ state: "noFace" })
      .mockResolvedValueOnce({ state: "noFace" })
      .mockResolvedValue(face({ left: 500, right: 700, top: 300, bottom: 580 }));
    await open("driving-licence");
    await tap("Compress to size");
    expect(text()).not.toContain("couldn't find one full, clear face");
    const [, x, , w] = drawImage.mock.calls.at(-1)!;
    expect(x).toBeGreaterThan(1320);
    expect(x + w).toBeLessThanOrEqual(2400);
  });
});

describe("a document on a photo's page", () => {
  const card = { left: 500, right: 800, top: 1200, bottom: 1700 };
  beforeEach(() => { h.size = { width: 4000, height: 3000 }; });

  // A visitor's Aadhaar card came back with both sides cut off and a green tick (29 Dec 2026).
  it.each([
    ["the small face printed on it", face(card)],
    ["no face", { state: "noFace" }],
    ["no way to look", { state: "unavailable" }],
  ])("is offered whole, with %s", async (_, found) => {
    h.measure.mockResolvedValue(found);
    await open("voter-id");
    expect(text()).toContain("If this is an ID card or another document");
    await tap("Compress to size");
    // Before Download, or the cut file is saved first.
    expect(text().match(/If this is an ID card/g)).toHaveLength(1);
    expect(text().indexOf("If this is an ID card")).toBeLessThan(text().indexOf("Download JPG"));
    const { imageToCanvas, cropToAspectRatio } = await import("@/lib/imaging");
    vi.mocked(cropToAspectRatio).mockClear();
    await tap("Keep it whole, under 2000 KB");
    // Made at once, from the whole picture, with only the size limit.
    expect(vi.mocked(imageToCanvas).mock.calls.at(-1)!.slice(1, 3)).toEqual([4000, 3000]);
    expect(cropToAspectRatio).not.toHaveBeenCalled();
    expect(h.compress.mock.calls.at(-1)!.slice(1, 2)).toEqual([2000]);
    expect(h.compress.mock.calls.at(-1)![2]).toMatchObject({ minScale: 0.1, minKb: undefined, densityDpi: undefined });
    expect(text()).toContain("Kept whole: nothing is cut off.");
    // The checks are for a photo; this is not one.
    expect(text()).not.toContain("Voter ID");
    expect(button("Download JPG")).toBeDefined();
  });

  it("is offered when the card fills the picture, with a larger face", async () => {
    h.size = { width: 2000, height: 1260 };
    h.measure.mockResolvedValue(face({ left: 250, right: 530, top: 380, bottom: 777 }));
    await open("voter-id");
    expect(button("Keep it whole")).toBeDefined();
  });

  it("can go back to a photo", async () => {
    await open("voter-id");
    await tap("Keep it whole");
    await tap("It's a photo");
    expect(button("Download JPG")).toBeUndefined();
    expect(button("Adjust crop")!.className).toContain("whitespace-normal");
    // The button just pressed is gone; the keyboard is on the next one to press.
    expect(document.activeElement).toBe(button("Compress to size"));
    await tap("Compress to size");
    expect(text()).toContain("Voter ID");
    expect(text()).toContain("If this is an ID card");
  });

  it.each([
    ["a person in a sideways photo", { width: 4000, height: 3000 }, { left: 1500, right: 2400, top: 600, bottom: 1700 }],
    // Measured on a real one: the head was 0.31 of the height.
    ["a person sitting in a 16:9 photo", { width: 1920, height: 1080 }, { left: 200, right: 450, top: 150, bottom: 485 }],
    ["an upright photo", { width: 3000, height: 4000 }, card],
  ])("isn't offered for %s", async (_, size, head) => {
    h.size = size;
    h.measure.mockResolvedValue(face(head));
    await open("voter-id");
    expect(text()).not.toContain("ID card");
  });
});

describe("a finished exam photo", () => {
  // A typed 2 MB passed as "needs 20–2000 KB" under the exam's name (30 Dec 2026).
  it.each([
    ["ibps", "2 MB", 62_000, "60.55 KB (needs 20–50 KB)", false],
    ["ibps", "30", 29_000, "28.32 KB (needs 20–50 KB)", true],
    ["gpsc", "40", 38_000, "37.11 KB (needs ≤ 15 KB)", false],
  ])("is judged by the limit of %s, not by the typed %s", async (exam, typed, bytes, line, ok) => {
    h.measure.mockResolvedValue(face({ left: 300, right: 700, top: 200, bottom: 760 }));
    const make = h.compress.getMockImplementation()!;
    h.compress.mockImplementation(async (c: object) => ({ ...(await make(c)), bytes }));
    await open(exam);
    const input = box.querySelector<HTMLInputElement>('input[aria-label="Target size in KB"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, typed);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await tap("Compress to size");
    expect(text()).toContain(line);
    expect(text().includes("No measurable issues")).toBe(ok);
  });

  const saved = async () => { await tap("Download JPG"); return vi.mocked(downloadBlob).mock.calls.at(-1)![1]; };

  it("is saved under the exam's name, or the authority's own", async () => {
    await open("ibps");
    await tap("Compress to size");
    expect(await saved()).toBe("ibps-photo.jpg");
    await open("upsc");
    await tap("Compress to size");
    expect(await saved()).toBe("photo.jpg");
  });

  it("leads to the signature step on the same page, brought into view", async () => {
    await open("ibps");
    expect(button("Make your signature here")).toBeUndefined();
    await tap("Compress to size");
    vi.mocked(Element.prototype.scrollIntoView).mockClear();
    // At 200% text its longest word needs a line of its own, under the icon.
    expect(button("Make your signature here")!.className).toContain("flex-wrap");
    await tap("Make your signature here");
    expect(text()).toContain("signature step");
    const shown = vi.mocked(Element.prototype.scrollIntoView).mock.instances.at(-1) as unknown as HTMLElement;
    expect(shown.textContent).toContain("signature step");
    expect(document.activeElement).toBe(shown);
    // The Exam Kit was only sent the signature, and asked for the photo again.
    expect(kitWork()).toMatchObject({ examId: "ibps", onAltRoute: false });
    expect(kitWork()?.photo?.file.name).toBe("ibps-photo.jpg");
  });

  it("keeps the photo as chosen where the other agency's sizes are used", async () => {
    await open("pan");
    await tap("UTIITSL");
    await tap("Compress to size");
    await tap("Make your signature here");
    expect(kitWork()).toMatchObject({ examId: "pan", onAltRoute: true });
    expect(kitWork()?.photo?.file.name).toBe("a.jpg");
  });

  it("has no signature step where the form asks for none", async () => {
    await open("voter-id");
    await tap("Compress to size");
    expect(button("Download JPG")).toBeDefined();
    expect(button("Make your signature here")).toBeUndefined();
  });
});

describe("loading the face finder", () => {
  it("starts with the tap that opens the picker, once, and only where the photo is cut", async () => {
    await open();
    expect(h.loadFinder).not.toHaveBeenCalled();
    await tap("Adjust crop");
    await settle();
    expect(h.loadFinder).toHaveBeenCalledTimes(1);
    h.loadFinder.mockClear();
    await open("cuet");
    await act(async () => box.querySelector("button")!.click());
    await settle();
    expect(h.loadFinder).not.toHaveBeenCalled();
  });
});
