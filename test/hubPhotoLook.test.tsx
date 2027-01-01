/**
 * The passport page's own photo tool said "No detectable issues found" for dark glasses,
 * two people, a nearly black face and a head on its side, while the country makers warned
 * about the same photos (30 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }), usePathname: () => "/passport-photo/" }));
const h = vi.hoisted(() => ({ detect: vi.fn(), saving: false, encoding: undefined as undefined | Promise<void>, turned: null as null | { name: string; kind: string }, chosen: { tag: "the photo as chosen" }, opened: [] as File[], asked: [] as number[], headCut: false }));
vi.mock("@/lib/faceDetection", async (orig) => ({ ...(await orig<object>()), detectFace: h.detect }));
vi.mock("@/lib/pipeline", async (orig) => ({
  ...(await orig<object>()),
  loadImageFromFile: async (file: File) => { h.opened.push(file); return { image: {}, size: { width: 1000, height: 1400 }, url: "blob:o" }; },
}));
vi.mock("@/lib/savingData", () => ({ savingData: () => h.saving }));
vi.mock("@/lib/measureFace", () => ({
  measureFace: async () => ({ state: "measured", head: h.headCut ? { left: 200, right: 800, top: -120, bottom: 700 } : { left: 400, right: 600, top: 300, bottom: 580 }, coverage: 0.04, cut: false, faces: 1 }),
}));
vi.mock("@/lib/photoEdit", async (orig) => ({ ...(await orig<object>()), withWhiteBackground: async () => document.createElement("canvas") }));
vi.mock("@/lib/compress", async (orig) => ({
  ...(await orig<object>()),
  encode: async () => { await h.encoding; return new Blob(["turned"], { type: "image/jpeg" }); },
  compressToCap: async (_: unknown, kb: number) => { h.asked.push(kb); return { blob: new Blob(["x"]), bytes: 50_000, width: 413, height: 531, quality: 0.9, scale: 1, underCap: true, qualityReduced: false }; },
}));
vi.mock("@/lib/imaging", async (orig) => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 413, height: 531 });
  return { ...(await orig<object>()), cropAndResizeToExact: async () => canvas };
});
vi.mock("@/lib/workflowHandoff", async (orig) => ({
  ...(await orig<object>()),
  setWorkflowPayload: (_: Blob, name: string, { kind }: { kind: string }) => { h.turned = { name, kind }; },
}));
vi.mock("@/components/tools/PhotoCropPanel", () => ({
  PhotoCropPanel: ({ onApply }: { onApply: (r: object) => void }) => (
    <button onClick={() => onApply({ x: 0, y: 0, width: 350, height: 450 })}>use this crop</button>
  ),
}));
vi.mock("@/components/tools/ImageToolShell", () => {
  const source = { image: h.chosen, size: { width: 1000, height: 1400 }, url: "blob:x", file: new File([], "a.jpg"), pickedAt: 0 };
  return {
    PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    // As the real one: the photo is there once it has been opened.
    ImageToolShell: ({ children }: { children: (s: unknown) => React.ReactNode }) => {
      const [open, setOpen] = React.useState(false);
      React.useEffect(() => { const t = setTimeout(() => setOpen(true), 5); return () => clearTimeout(t); }, []);
      return <>{open && children(source)}</>;
    },
  };
});

import { FormPhotoTool } from "@/components/tools/FormPhotoTool";
import { preloadResizeKbBody } from "@/components/tools/LazyResizeKbBody";
import { cropAndResizeToExact } from "@/lib/imaging";
import { NoFaceError } from "@/lib/faceDetection";

const face = (over = {}) => ({
  faceCount: 1, rollDeg: 1, crownY: 300, chinY: 580, eyeCenterY: 440, faceCenterX: 500,
  faceXSpan: { min: 420, max: 580 }, faceYSpan: { min: 340, max: 580 },
  leftEyeCenter: { x: 460, y: 440 }, rightEyeCenter: { x: 540, y: 440 }, ...over,
});
const lying = face({ rollDeg: 89 });

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let finished: () => unknown;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });
const tap = async (name: string) => {
  await act(async () => [...box.querySelectorAll("button")].find((b) => b.textContent!.includes(name))!.click());
  await settle();
};
/** Without the hidden lines that keep the box's height. */
const receipt = () => {
  const shown = [...box.querySelectorAll('[role="status"]')].find((e) => e.textContent!.includes("Format"))!.cloneNode(true) as Element;
  shown.querySelectorAll('.invisible, [aria-hidden="true"]').forEach((e) => e.remove());
  return shown.textContent!;
};
/** The words between Download and the crop controls. */
const besideDownload = () => box.querySelector(".min-h-36")!.textContent!;
const open = async () => {
  await act(async () => root.render(<FormPhotoTool />));
  await settle();
  await settle();
};

beforeAll(async () => {
  await preloadResizeKbBody();
  const canvas = await cropAndResizeToExact({} as never, {} as never, {} as never);
  finished = () => canvas;
});
beforeEach(() => {
  h.detect.mockReset().mockResolvedValue(face());
  h.saving = false;
  h.headCut = false;
  h.turned = null;
  h.opened.length = 0;
  h.asked.length = 0;
  h.encoding = undefined;
  HTMLCanvasElement.prototype.toDataURL = vi.fn(() => "data:,");
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
    drawImage() {}, setTransform() {}, getImageData: (_x: number, _y: number, w: number, hh: number) => ({ data: new Uint8ClampedArray(w * hh * 4).map((_v, i) => ((i >> 2) % 7) * 30 + 60) }),
  })) as never;
  URL.createObjectURL = vi.fn(() => "blob:r");
  URL.revokeObjectURL = vi.fn();
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
  Element.prototype.scrollIntoView = vi.fn();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
});

it("says the makers' words beside Download, and marks the receipt", async () => {
  h.detect.mockResolvedValue(face({ faceCount: 2, rollDeg: 14 }));
  await open();
  expect(besideDownload()).toMatch(/more than one face.*tilted by about 14°/);
  expect(receipt()).toContain("✗ see the note under Download");
  expect(receipt()).not.toMatch(/No detectable issues|No measurable issues/);
  // Asked about two people, and once: not again for the white background made from the same photo.
  expect(h.detect.mock.calls).toEqual([[h.chosen, { width: 1000, height: 1400 }, 2]]);
});

it("gives the all-clear for a good photo", async () => {
  await open();
  expect(receipt()).toContain("✓ one face found, no problem seen");
  expect(receipt()).toContain("No detectable issues found");
});

// "✓ one face, straight and clear" stood above "✗ no single face found" (31 Dec 2026).
it("gives no green tick for the face when the hair is cut off", async () => {
  h.headCut = true;
  await open();
  expect(receipt()).toContain("✗ no single face found");
  expect(receipt()).not.toContain("one face found");
});

it("looks at the finished photo once the visitor has set the crop: somebody else may be out of it", async () => {
  h.detect.mockResolvedValueOnce(face({ faceCount: 2 }));
  await open();
  await tap("Adjust crop");
  await tap("use this crop");
  await settle();
  expect(h.detect.mock.calls.at(-1)![0]).toBe(finished());
  expect(besideDownload()).not.toContain("more than one face");
  expect(receipt()).toContain("✓ one face");
});

it("looks at the finished photo when the face is too small in the whole one", async () => {
  h.detect.mockRejectedValueOnce(new NoFaceError("none"));
  await open();
  expect(h.detect.mock.calls.map(([image]) => image)).toEqual([h.chosen, finished()]);
  expect(receipt()).toContain("✓ one face");
});

it("never downloads the face finder on a phone that saves data, and says it didn't look", async () => {
  h.saving = true;
  await open();
  expect(h.detect).not.toHaveBeenCalled();
  expect(receipt()).toContain("Photo– not checked");
  expect(receipt()).not.toContain("No detectable issues");
});

it("offers to turn a photo that lies on its side, and starts again with the turned one", async () => {
  h.detect.mockResolvedValueOnce(lying);
  await open();
  expect(besideDownload()).toContain("Is your photo sideways?");
  expect(besideDownload()).not.toContain("tilted");
  await tap("Turn it");
  expect(h.turned).toEqual({ name: "a.jpg", kind: "photo" });
  // The button is gone, and the keyboard's place on the page with it.
  expect(document.activeElement).toBe(box.firstElementChild);
  await settle();
  // The size starts at 100 KB, and the turned photo looks upright. It can still be turned on.
  expect(receipt()).toContain("✓ one face");
  expect(besideDownload()).toContain("Still not upright?");
  // The first turn uses the photo the page has open: a phone took 2.7 s to open it again.
  expect(h.opened).toHaveLength(0);
  await tap("Turn again");
  expect(h.opened.map((file) => file.name)).toEqual(["a.jpg"]);
});

it("keeps the size and the background asked for when the photo is turned", async () => {
  // A 50 KB choice went back to 100 KB, and the form can refuse that file (30 Dec 2026).
  h.detect.mockResolvedValueOnce(lying).mockResolvedValue(face());
  await open();
  await tap("50 KB");
  await tap("Use original background");
  expect(h.asked.at(-1)).toBe(50);
  h.asked.length = 0;
  await tap("Turn it");
  await settle();
  await settle();
  expect(new Set(h.asked)).toEqual(new Set([50]));
  expect([...box.querySelectorAll("input")].map((field) => field.value)).toContain("50");
  // Its own background stays: the button still offers the white one.
  expect([...box.querySelectorAll("button")].some((b) => b.textContent!.includes("Make background white"))).toBe(true);
});

it("notices a photo on its side that the finder reads as nearly level", async () => {
  h.detect.mockResolvedValueOnce(face({ rollDeg: 8, faceXSpan: { min: 400, max: 700 } }));
  await open();
  expect(besideDownload()).toContain("Is your photo sideways?");
  expect(receipt()).not.toContain("✓ one face");
});

it("notices a photo on its side in which no face is found at all", async () => {
  h.detect.mockRejectedValueOnce(new NoFaceError("none")).mockRejectedValueOnce(new NoFaceError("none"));
  await open();
  expect(besideDownload()).toContain("Is your photo sideways?");
});

it("shows that it is turning before the work that holds the page", async () => {
  // A 20 MP photo showed nothing for 1.5 s after the tap on a slow phone (30 Dec 2026).
  h.detect.mockResolvedValueOnce(lying);
  await open();
  let started = false;
  Object.defineProperty(h, "encoding", { configurable: true, get() { started = true; return undefined; }, set() {} });
  try {
    const button = [...box.querySelectorAll("button")].find((b) => b.textContent === "Turn it")!;
    await act(async () => button.click());
    expect(button.textContent).toBe("Turning…");
    expect(started).toBe(false);
    await settle();
    expect(started).toBe(true);
  } finally {
    Object.defineProperty(h, "encoding", { configurable: true, writable: true, value: undefined });
  }
});

it("keeps its height while the turned photo opens: the page below jumped up and away", async () => {
  h.detect.mockResolvedValueOnce(lying);
  await open();
  const heights: boolean[] = [];
  const watch = new MutationObserver(() => heights.push(box.firstElementChild!.className.includes("min-h-[150vh]")));
  watch.observe(box.firstElementChild!, { attributes: true, attributeFilter: ["class"] });
  await tap("Turn it");
  await settle();
  watch.disconnect();
  expect(heights).toEqual([true, false]);
});

it("drops the turned photo when the visitor has left meanwhile: another tool would open with it", async () => {
  h.detect.mockResolvedValueOnce(lying);
  await open();
  let encoded = () => {};
  h.encoding = new Promise((r) => { encoded = r; });
  await tap("Turn it");
  await act(async () => root.render(<p>another page</p>));
  encoded();
  await settle();
  expect(h.turned).toBeNull();
});
