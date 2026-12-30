/**
 * /tools/photo-with-name-date/: a photo kept whole, and text printed on the
 * photo itself, for people who want a name or date on any photo. Exam and
 * passport sizes keep their crop and white strip.
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  size: { width: 1600, height: 1200 },
  from: { name: "a.jpg", handedOver: false, bytes: [] as number[] },
  draft: null as { examId: string } | null,
  cropper: {
    setAspectRatio: vi.fn(),
    getCroppedCanvas: vi.fn((): unknown => null),
    getData: vi.fn(() => ({ x: 0, y: 0, width: 720, height: 800 })),
    getImageData: () => ({ naturalWidth: h.size.width, naturalHeight: h.size.height }),
    setData: vi.fn(),
  },
  compress: vi.fn(),
  saved: vi.fn(),
  measure: vi.fn(),
  resized: () => {},
}));
vi.mock("@/lib/measureFace", () => ({ measureFace: h.measure }));
vi.mock("@/components/tools/useResized", () => ({ useResized: (_: unknown, cb: () => void) => { h.resized = cb; } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));
vi.mock("@/lib/workflowHandoff", async (orig) => ({ ...(await orig<object>()), getExamWorkflowDraft: () => h.draft }));
vi.mock("cropperjs/dist/cropper.css", () => ({}));
vi.mock("@/lib/compress", async (orig) => ({ ...(await orig<object>()), compressToCap: h.compress }));
vi.mock("@/lib/download", () => ({ downloadBlob: h.saved }));
vi.mock("react-cropper", async () => {
  const R = await import("react");
  return {
    Cropper: R.forwardRef(function FakeCropper({ ready, cropstart }: { ready: () => void; cropstart: () => void }, ref) {
      R.useImperativeHandle(ref, () => ({ cropper: h.cropper }));
      return R.createElement(R.Fragment, null,
        R.createElement("button", { onClick: ready }, "cropper ready"),
        R.createElement("button", { onClick: cropstart }, "drag the box"));
    }),
  };
});
vi.mock("@/components/tools/ImageToolShell", () => ({
  PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  ImageToolShell: ({ children }: { children: (s: unknown) => React.ReactNode }) => (
    <>{children({ image: {}, size: h.size, url: "blob:x", file: new File([new Uint8Array(h.from.bytes)], h.from.name), pickedAt: 0, handedOver: h.from.handedOver })}</>
  ),
}));

import { NameDatePhotoTool, drawNameDateStrip } from "@/components/tools/NameDatePhotoTool";
import { boxAroundHead } from "@/lib/photoEdit";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const mount = (props = {}) => act(async () => root.render(<NameDatePhotoTool {...props} />));
const tap = (name: string) =>
  act(async () => [...box.querySelectorAll("button")].find((b) => b.textContent === name)!.click());
const size = () => box.querySelector<HTMLSelectElement>("#name-date-preset")!;
const choose = (selector: string, value: string) =>
  act(async () => {
    const select = box.querySelector<HTMLSelectElement>(selector)!;
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
const pick = (id: string) => choose("#name-date-preset", id);

const button = (text: string) => [...box.querySelectorAll("button")].find((b) => b.textContent!.includes(text))!;
const download = () => button("Download");

beforeEach(() => {
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
  Element.prototype.scrollIntoView = vi.fn();
  vi.clearAllMocks();
  h.size = { width: 1600, height: 1200 };
  h.draft = null;
  h.from = { name: "a.jpg", handedOver: false, bytes: [] };
  h.measure.mockReset().mockResolvedValue({ state: "measured", faces: 1, coverage: 0.3, cut: false, head: { left: 300, right: 600, top: 100, bottom: 500 } });
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
});

/** jsdom's Blob has no arrayBuffer(); the browser's does. */
beforeAll(async () => {
  Blob.prototype.arrayBuffer ??= function (this: Blob) {
    return new Promise((done) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result as ArrayBuffer);
      reader.readAsArrayBuffer(this);
    });
  };
  // It loads when a photo is cut, which takes longer than `settle` on a busy machine.
  await import("@/lib/headBox");
});

describe("which size the tool opens with", () => {
  it("keeps a wide photo whole", async () => {
    await mount();
    expect(size().value).toBe("whole");
    expect(box.textContent).not.toContain("cropper ready");
    expect(download().disabled).toBe(false);
  });

  it("keeps the exam size for an upright photo", async () => {
    h.size = { width: 900, height: 1200 };
    await mount();
    expect(size().value).not.toBe("whole");
    expect(download().disabled).toBe(true);
    await tap("cropper ready");
    expect(download().disabled).toBe(false);
  });

  it("keeps the exam a page or the Exam Kit asked for", async () => {
    await mount({ defaultPresetId: "appsc" });
    expect(size().value).toBe("appsc");
  });

  it("drops the crop box for a whole photo, and waits for it again after", async () => {
    h.size = { width: 900, height: 1200 };
    await mount();
    await tap("cropper ready");
    await pick("whole");
    expect(box.textContent).not.toContain("cropper ready");
    expect(download().disabled).toBe(false);
    await pick("passport-35x45");
    expect(download().disabled).toBe(true);
  });
});

// The list was above the photo, off a phone's screen: a Kerala PSC visitor saved a
// file of APPSC's size, and nothing on the screen said so (30 Dec 2026).
describe("the size beside Download", () => {
  const row = () => size().parentElement!;

  it("says which size is being made, right above Download, and changes it there", async () => {
    h.size = { width: 900, height: 1200 };
    await mount();
    expect(row().nextElementSibling).toBe(download());
    expect(row().textContent).toMatch(/^Size: APPSC413 × 531 pxChange/);
    await pick("kerala-psc");
    expect(row().textContent).toMatch(/^Size: Kerala PSC150 × 200 px/);
    await pick("tnpsc");
    expect(row().textContent).toMatch(/^Size: TNPSC130 × 170 px/);
    await pick("passport-35x45");
    expect(row().textContent).toMatch(/^Size: Passport413 × 531 px/);
    await pick("whole");
    expect(row().textContent).toMatch(/^Size: Whole photoChange/);
    await pick("custom");
    expect(row().textContent).toMatch(/^Size: CustomChange/);
    expect(size().getAttribute("aria-label")).toBe("Exam or photo size");
  });

  describe("starts on the exam the visitor came from", () => {
    const cameFrom = (...urls: string[]) =>
      vi.stubGlobal("navigation", {
        currentEntry: { index: urls.length },
        entries: () => [...urls, "/tools/photo-with-name-date/"].map((u) => ({ url: new URL(u, location.origin).href })),
      });
    beforeEach(() => { h.size = { width: 900, height: 1200 }; });
    afterEach(() => { vi.unstubAllGlobals(); });

    it.each([
      ["/exam-requirements/kerala-psc/", "kerala-psc"],
      ["/tools/form-resizer/tnpsc/", "tnpsc"],
      ["/tnpsc-photo-resizer/", "tnpsc"],
    ])("from %s", async (url, id) => {
      cameFrom("/", url);
      await mount();
      expect(size().value).toBe(id);
    });

    it("also where the browser gives only the last address, and never from another site", async () => {
      const referrer = vi.spyOn(document, "referrer", "get");
      referrer.mockReturnValue(`${location.origin}/exam-requirements/kerala-psc/`);
      await mount();
      expect(size().value).toBe("kerala-psc");
      act(() => root.unmount());
      root = createRoot(box);
      referrer.mockReturnValue("https://example.com/exam-requirements/kerala-psc/");
      await mount();
      expect(size().value).toBe("appsc");
      referrer.mockRestore();
    });

    it("but the Exam Kit's exam comes first", async () => {
      cameFrom("/exam-requirements/tnpsc/");
      h.draft = { examId: "kerala-psc" };
      await mount();
      expect(size().value).toBe("kerala-psc");
      expect(row().textContent).not.toContain("Change");
    });
  });

  it("keeps a photo merged with its signature whole", async () => {
    h.size = { width: 560, height: 886 };
    h.from = { name: "photo-signature.jpg", handedOver: true, bytes: [] };
    await mount();
    expect(size().value).toBe("whole");
  });
});

describe("in an Exam Kit visit", () => {
  // The kit crops to its exam's shape: text at the edge of a wide photo was cut
  // off while the kit said "size OK".
  const offered = () => [...size().options].map((o) => o.value);

  it("offers only that exam's size", async () => {
    h.draft = { examId: "kerala-psc" };
    await mount();
    expect(box.textContent).toContain("cropper ready");
    expect(offered()).toEqual(["kerala-psc"]);
    expect(box.textContent).not.toContain("On the photo");
  });

  it("offers no free shape for an exam with no size here", async () => {
    h.draft = { examId: "upsc" };
    await mount();
    expect(box.textContent).toContain("cropper ready");
    expect(offered()).toContain("passport-35x45");
    expect(offered()).not.toContain("whole");
    expect(offered()).not.toContain("custom");
  });
});

describe("where the text goes", () => {
  it("offers the photo itself only when no form sets the size", async () => {
    await mount();
    expect(box.textContent).toContain("On the photo");
    await tap("On the photo");
    expect(box.textContent).toContain("Text Size");
    for (const id of ["appsc", "passport-35x45"]) {
      await pick(id);
      expect(box.textContent).not.toContain("On the photo");
      expect(box.textContent).toContain("White Strip Height");
    }
  });

  const draw = (opts: object, frame = {}) => {
    const ctx = {
      fillRect: vi.fn(), drawImage: vi.fn(), beginPath() {}, moveTo() {}, lineTo() {}, stroke: vi.fn(),
      strokeText: vi.fn(), fillText: vi.fn(), measureText: (t: string) => ({ width: t.length * 10 }),
    };
    const spy = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
    const { canvas, smallestFontPx } = drawNameDateStrip(
      { width: 1600, height: 1200, ...frame } as HTMLCanvasElement,
      { name: "Ravi", date: "10/12/2026", stripHeightPercent: 15, ...opts },
    );
    spy.mockRestore();
    return { canvas, ctx, smallestFontPx };
  };

  it("adds a strip below by default", () => {
    const { canvas, ctx } = draw({});
    expect([canvas.width, canvas.height]).toEqual([1600, 1380]);
    expect(ctx.strokeText).not.toHaveBeenCalled();
  });

  it.each(["left", "center", "right"] as const)("prints on the photo at the %s, inside it, with no strip", (onPhoto) => {
    const { canvas, ctx } = draw({ onPhoto });
    expect([canvas.width, canvas.height]).toEqual([1600, 1200]);
    expect(ctx.drawImage.mock.calls[0].slice(1)).toEqual([0, 0, 1600, 1200]);
    expect(ctx.strokeText).toHaveBeenCalledTimes(2);
    for (const [, x, y] of ctx.fillText.mock.calls) {
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(1600);
      expect(y).toBeGreaterThan(900);
      expect(y).toBeLessThan(1200);
    }
  });

  it("stays on a very long, thin photo", () => {
    const { ctx } = draw({ onPhoto: "right" }, { width: 6000, height: 150 });
    for (const [, , y] of ctx.fillText.mock.calls) {
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(150);
    }
  });

  it("reports the size of its smallest text", () => {
    expect(draw({}).smallestFontPx).toBeGreaterThan(8);
    expect(draw({}, { width: 100, height: 80 }).smallestFontPx).toBeLessThan(8);
    expect(draw({ name: "", date: "" }).smallestFontPx).toBe(Infinity);
  });
});

// 28 Dec 2026: on a 390 px phone Download was 2,290 px down, under the crop box,
// the preview and two sliders. The preset has already answered those.
describe("the name, the date and Download come first", () => {
  const before = (a: Element, b: Element) =>
    !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  it("puts the settings and the crop box after Download", async () => {
    h.size = { width: 900, height: 1200 };
    await mount();
    const crop = [...box.querySelectorAll("button")].find((b) => b.textContent === "cropper ready")!;
    expect(before(box.querySelector("#name-date-candidate")!, download())).toBe(true);
    expect(before(box.querySelector("#name-date-photo-date")!, download())).toBe(true);
    for (const later of [box.querySelector("fieldset")!, ...box.querySelectorAll('input[type="range"]'), crop]) {
      expect(before(download(), later)).toBe(true);
    }
  });

  it("brings Download onto the screen with the photo, and not again while the name is typed", async () => {
    await mount();
    const scrolls = vi.mocked(Element.prototype.scrollIntoView);
    expect(scrolls).toHaveBeenCalledTimes(1);
    expect((scrolls.mock.contexts[0] as Element).contains(download())).toBe(true);
    const name = box.querySelector<HTMLInputElement>("#name-date-candidate")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(name, "Asha");
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(scrolls).toHaveBeenCalledTimes(1);
  });

  // After a change further down there was no way back to Download but scrolling.
  it("keeps What to print beside Download, and comes back from the settings with Done", async () => {
    await mount();
    const choice = [...box.querySelectorAll("fieldset")].find((f) => f.textContent!.startsWith("What to print"))!;
    // Right after the card with Download, before the settings.
    expect(before(download(), choice)).toBe(true);
    expect(before(choice, box.querySelector('[aria-label="Print settings"]')!)).toBe(true);
    const last = () => vi.mocked(Element.prototype.scrollIntoView).mock.contexts.at(-1) as Element;
    vi.mocked(Element.prototype.scrollIntoView).mockClear();
    await tap("Name only");
    await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
    expect(last().contains(download())).toBe(true);
    await tap("Done");
    expect(document.activeElement).toBe(download());
    expect(last().contains(download())).toBe(true);
  });

  it("offers the crop box by the photo, but not for a photo kept whole", async () => {
    h.size = { width: 900, height: 1200 };
    await mount();
    await tap(" Adjust crop");
    const last = vi.mocked(Element.prototype.scrollIntoView).mock.contexts.at(-1) as Element;
    expect(last.textContent).toContain("cropper ready");
    await pick("whole");
    expect(box.textContent).not.toContain("Adjust crop");
  });

  it("starts the keyboard at the size, not at Download", async () => {
    await mount();
    const start = document.activeElement!;
    expect(start.getAttribute("role")).toBe("group");
    expect(start.contains(size())).toBe(true);
    expect(before(start, size())).toBe(true);
  });

  it("comes back from the crop box to Download with Done", async () => {
    h.size = { width: 900, height: 1200 };
    await mount();
    await tap(" Adjust crop");
    expect(document.activeElement!.textContent).toContain("Crop Your Photo");
    await act(async () => document.activeElement!.querySelector("button")!.click()); // its Done
    const last = vi.mocked(Element.prototype.scrollIntoView).mock.contexts.at(-1) as Element;
    expect(last.contains(download())).toBe(true);
    expect(document.activeElement!.textContent).toContain("Adjust crop");
  });
});

// Strict review, 28 Dec 2026.
describe("what the file must have", () => {
  const type = (id: string, value: string) => act(async () => {
    const input = box.querySelector<HTMLInputElement>(id)!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const press = async () => {
    await act(async () => download().click());
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  };
  const alerts = () => [...box.querySelectorAll('[role="alert"]')].map((e) => e.textContent).join(" ");
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => "blob:r");
    URL.revokeObjectURL = vi.fn();
    const ctx = new Proxy({}, { get: (_, k) => (k === "measureText" ? () => ({ width: 10 }) : vi.fn()), set: () => true });
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ctx) as never;
    HTMLCanvasElement.prototype.toBlob = vi.fn();
    h.size = { width: 900, height: 1200 };
    h.cropper.getCroppedCanvas.mockReturnValue(Object.assign(document.createElement("canvas"), { width: 413, height: 451 }));
    h.compress.mockReset().mockResolvedValue({ blob: new Blob(["x"]), bytes: 15_000, width: 413, height: 531, underCap: true });
  });
  afterEach(() => { h.cropper.getCroppedCanvas.mockReturnValue(null); });

  it("asks for the name instead of saving a strip without it", async () => {
    await mount();
    await tap("cropper ready");
    await press();
    expect(h.compress).not.toHaveBeenCalled();
    expect(alerts()).toContain("Type the name to print.");
    expect(document.activeElement!.id).toBe("name-date-candidate");
    await type("#name-date-candidate", "Asha");
    expect(alerts()).not.toContain("Type the name");
    await press();
    expect(h.saved).toHaveBeenCalledTimes(1);
  });

  // A disabled button drops the keyboard's place: after each save it was back at the top.
  it("keeps Download in reach of the keyboard while it saves, and saves once", async () => {
    let finish: (value: unknown) => void = () => {};
    h.compress.mockReset().mockReturnValue(new Promise((done) => { finish = done; }));
    await mount();
    await tap("cropper ready");
    await type("#name-date-candidate", "Asha");
    download().focus();
    const pressed = download();
    await press();
    expect(pressed.disabled).toBe(false);
    expect(pressed.getAttribute("aria-disabled")).toBe("true");
    await act(async () => pressed.click());
    expect(h.compress).toHaveBeenCalledTimes(1);
    await act(async () => finish({ blob: new Blob(["x"]), bytes: 40_000, width: 413, height: 531, underCap: true }));
    expect(h.saved).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(download());
    expect(download().getAttribute("aria-disabled")).toBe("false");
  });

  it("saves the date alone when that is what the visitor chooses", async () => {
    await mount();
    await tap("cropper ready");
    await press();
    await tap("Print the date only");
    expect(document.activeElement).toBe(download()); // that button is gone
    await press();
    expect(h.saved).toHaveBeenCalledTimes(1);
  });

  it("shows why a file over the limit was held back, and nothing moves for one that fits", async () => {
    await mount();
    await tap("cropper ready");
    await type("#name-date-candidate", "Asha");
    const scrolls = vi.mocked(Element.prototype.scrollIntoView);
    scrolls.mockClear();
    await press();
    expect(scrolls).not.toHaveBeenCalled();
    h.compress.mockResolvedValue({ blob: new Blob(["x"]), bytes: 90_000, width: 413, height: 531, underCap: false });
    await press();
    expect(h.saved).toHaveBeenCalledTimes(1);
    expect((scrolls.mock.contexts.at(-1) as Element).textContent).toContain("Download anyway");
    // Moving the slider doesn't change what was made.
    const said = alerts();
    const kb = box.querySelector<HTMLInputElement>('[aria-label="Target File Size in KB"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(kb, "300");
      kb.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(box.textContent).toContain("Max 300 KB");
    expect(alerts()).toBe(said);
  });

  // The way back to the Exam Kit was more than half a screen below Download (30 Dec 2026).
  describe("the way on after a save", () => {
    const save = async (goOn: string) => {
      await mount();
      await tap("cropper ready");
      await type("#name-date-candidate", "Asha");
      await press();
      await vi.waitFor(() => act(async () => expect(button(goOn)).toBeDefined()));
      return (words: string) => box.textContent!.indexOf(words);
    };

    it("stands right under Download for a visitor from the Exam Kit", async () => {
      h.draft = { examId: "tnpsc" };
      const at = await save("Continue in the Exam Kit");
      expect(at("Continue in the Exam Kit")).toBeGreaterThan(at("Download JPG"));
      expect(at("Continue in the Exam Kit")).toBeLessThan(at("Use the date the photograph was taken"));
      expect([...box.querySelectorAll("button")].filter((b) => b.textContent!.includes("Continue in"))).toHaveLength(1);
    });

    it("comes after what is said about a file over the limit", async () => {
      h.draft = { examId: "tnpsc" };
      h.compress.mockResolvedValue({ blob: new Blob(["x"]), bytes: 90_000, width: 413, height: 531, underCap: false });
      const at = await save("Continue in the Exam Kit");
      expect(at("Continue in the Exam Kit")).toBeGreaterThan(at("Download anyway"));
    });

    it("stays below the summary for everyone else", async () => {
      const at = await save("Compress to KB");
      expect(at("Compress to KB")).toBeGreaterThan(at("Export Summary"));
    });
  });

  // A TNPSC file said nothing, which reads as 72 DPI, beside the 200 the exam asks for.
  it("states the DPI of the size chosen, or else the photo's own", async () => {
    h.compress.mockResolvedValue({ blob: new Blob(["x"]), bytes: 30_000, width: 130, height: 170, underCap: true });
    // The start of a JPEG that states 240 DPI.
    h.from.bytes = [255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1, 1, 1, 0, 240, 0, 240, 0, 0, 255, 217];
    await mount();
    await type("#name-date-candidate", "Asha");
    for (const [id, dpi] of [["tnpsc", 200], ["passport-35x45", 300], ["whole", 240]] as const) {
      await pick(id);
      if (id !== "whole") await tap("cropper ready");
      await press();
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
      expect([id, h.compress.mock.calls.at(-1)![2].densityDpi]).toEqual([id, dpi]);
    }
  });

  describe("a file made before the last change", () => {
    const over = { blob: new Blob(["x"]), bytes: 90_000, width: 413, height: 531, underCap: false };
    const open = async () => {
      await mount({ defaultPresetId: "passport-35x45" });
      await tap("cropper ready");
      await type("#name-date-candidate", "Asha");
    };
    const LINE = "isn't saved yet. See below.";

    // It saved the old name after a new one was typed (review, 29 Dec 2026).
    it.each([
      ["the name", () => type("#name-date-candidate", "Ravi")],
      ["what to print", () => tap("Date only")],
      ["the date", () => type("#name-date-photo-date", "2026-01-02")],
      ["how the date is printed", () => choose('[aria-label="Print settings"] select', "-")],
      ["the strip height", () => type('[aria-label="White Strip Height"]', "20")],
      ["the KB limit", () => type('[aria-label="Target File Size in KB"]', "300")],
      ["the crop", () => tap("drag the box")],
    ])("can't be saved or sent on after a change of %s", async (_, change) => {
      h.compress.mockResolvedValue(over);
      await open();
      await press();
      expect(button("Download anyway").disabled).toBe(false);
      expect(button("Compress to KB").disabled).toBe(false);
      expect(box.textContent).toContain(LINE);
      await change();
      expect(button("Download anyway").disabled).toBe(true);
      expect(button("Compress to KB").disabled).toBe(true);
      expect(box.textContent).not.toContain(LINE);
      expect(box.textContent).toContain("Export Summary, before your last change:");
      await press();
      expect(button("Download anyway").disabled).toBe(false);
      expect(button("Compress to KB").disabled).toBe(false);
      expect(box.textContent).toContain("Export Summary:");
    });

    it("isn't called unsaved once it is saved anyway", async () => {
      h.compress.mockResolvedValue(over);
      await open();
      await press();
      await tap(" Download anyway (over limit)");
      expect(h.saved).toHaveBeenCalledTimes(1);
      expect(box.textContent).not.toContain(LINE);
      await press();
      expect(box.textContent).toContain(LINE);
    });

    it("isn't saved when the visitor has left the photo", async () => {
      let finish: (value: unknown) => void = () => {};
      h.compress.mockReturnValueOnce(new Promise((done) => { finish = done; }));
      await open();
      await press();
      act(() => root.unmount());
      await act(async () => finish({ ...over, underCap: true }));
      expect(h.saved).not.toHaveBeenCalled();
      root = createRoot(box);
    });
  });

  describe("the head in a tall photo", () => {
    const HEAD = { left: 300, right: 600, top: 100, bottom: 500 };
    const found = (head = HEAD) => ({ state: "measured", faces: 1, coverage: 0.3, cut: false, head });
    const middle = { x: 90, y: 600, width: 720, height: 800 };
    beforeEach(() => {
      h.size = { width: 900, height: 2000 };
      h.cropper.getData.mockReturnValue(middle);
      h.measure.mockReset().mockResolvedValue(found());
    });
    afterEach(() => { h.cropper.getData.mockReturnValue({ ...middle, x: 0, y: 0 }); });
    const line = () => box.querySelector('[role="status"]')?.textContent ?? "";
    const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    const open = async () => {
      await mount();
      await tap("cropper ready");
      await settle();
      await type("#name-date-candidate", "Asha");
    };

    it("moves the box to a head it would cut", async () => {
      await open();
      expect(h.cropper.setData).toHaveBeenCalledWith({ x: 90, y: 4, width: 720, height: 800 });
    });

    // Moving it for every tall photo cut a head that the middle held (28 Dec 2026).
    it("leaves the box alone when the whole head is inside, or no face is found", async () => {
      h.measure.mockResolvedValue(found({ ...HEAD, top: 900, bottom: 1300 }));
      await open();
      expect(line()).not.toContain("whole head shows");
      expect(h.measure).toHaveBeenCalledTimes(1);
      h.measure.mockResolvedValue({ state: "noFace" });
      act(() => root.unmount());
      root = createRoot(box);
      await open();
      expect(line()).toContain("Check that your whole head shows.");
      await tap("adjust the crop");
      expect(document.activeElement!.textContent).toContain("Crop Your Photo");
      expect(h.cropper.setData).not.toHaveBeenCalled();
    });

    // An ordinary phone portrait: the box takes 80% of its width, and the hair was cut (30 Dec 2026).
    it("looks in every photo that is cut, and gives a head close to the edge some space", async () => {
      h.size = { width: 900, height: 1200 };
      h.cropper.getData.mockReturnValue({ x: 90, y: 200, width: 720, height: 800 });
      h.measure.mockResolvedValue(found({ ...HEAD, top: 210, bottom: 600 }));
      await open();
      expect(h.cropper.setData).toHaveBeenCalledWith({ x: 90, y: 114, width: 720, height: 800 });
    });

    // A person low in the photo lost the neck, with empty space over the head (30 Dec 2026).
    it("gives a chin at the bottom edge some space", async () => {
      h.size = { width: 900, height: 1200 };
      h.cropper.getData.mockReturnValue({ x: 90, y: 200, width: 720, height: 800 });
      h.measure.mockResolvedValue(found({ ...HEAD, top: 550, bottom: 950 }));
      await open();
      const [[moved]] = h.cropper.setData.mock.calls as unknown as [[{ y: number }]];
      expect(moved.y).toBe(400);
    });

    it("doesn't push a chin lower to make space above the hair", async () => {
      h.size = { width: 900, height: 1200 };
      h.cropper.getData.mockReturnValue({ x: 90, y: 200, width: 720, height: 800 });
      h.measure.mockResolvedValue(found({ ...HEAD, top: 256, bottom: 944 }));
      await open();
      expect(h.cropper.setData).not.toHaveBeenCalled();
    });

    // The second look held the page for 5 to 7 seconds without a face (30 Dec 2026).
    it("takes the slow second look only where a size cuts a lot of the photo", async () => {
      const looks = () => [...new Set(h.measure.mock.calls.map((call) => call[2]))];
      h.measure.mockResolvedValue({ state: "noFace" });
      await open();
      expect(looks()).toEqual([true]);
      h.measure.mockClear();
      act(() => root.unmount());
      root = createRoot(box);
      h.size = { width: 900, height: 1200 };
      h.cropper.getData.mockReturnValue({ x: 90, y: 200, width: 720, height: 800 });
      await open();
      expect(looks()).toEqual([false]);
      expect(line()).toContain("Check that your whole head shows.");
    });

    it("looks for a free crop too", async () => {
      h.size = { width: 900, height: 1200 };
      h.cropper.getData.mockReturnValue({ x: 90, y: 120, width: 720, height: 960 });
      h.measure.mockResolvedValue(found({ ...HEAD, top: 100, bottom: 500 }));
      await mount();
      await pick("custom");
      await tap("cropper ready");
      await settle();
      expect(h.cropper.setData).toHaveBeenCalledWith({ x: 90, y: 0, width: 720, height: 960 });
    });

    it("doesn't look when the size takes the whole photo", async () => {
      h.size = { width: 725, height: 805 };
      await open();
      expect(h.measure).not.toHaveBeenCalled();
    });

    // A person at the side of a wide photo: the file was an empty wall, without a word (30 Dec 2026).
    describe("or at one side of a wide one", () => {
      const wall = { x: 810, y: 135, width: 780, height: 1080 };
      beforeEach(() => {
        h.size = { width: 2400, height: 1350 };
        h.cropper.getData.mockReturnValue(wall);
      });
      const chooseExam = async () => {
        await mount();
        await pick("appsc");
        await tap("cropper ready");
        await settle();
        await type("#name-date-candidate", "Asha");
      };

      it("moves the box to the person", async () => {
        h.measure.mockResolvedValue(found({ left: 400, right: 800, top: 200, bottom: 700 }));
        await chooseExam();
        const moved = (h.cropper.setData.mock.calls.at(-1) as unknown as [typeof wall])[0];
        expect(moved.x).toBeLessThan(400);
        expect(moved.x + moved.width).toBeGreaterThan(800);
      });

      it("asks to check the crop when nobody is found, and saves nothing by itself", async () => {
        h.measure.mockResolvedValue({ state: "noFace" });
        await chooseExam();
        expect(line()).toContain("Check that your whole head shows.");
        expect(h.cropper.setData).not.toHaveBeenCalled();
        expect(h.saved).not.toHaveBeenCalled();
      });
    });

    it("never moves a box the visitor has moved, and Download waits for the head", async () => {
      let end: (value: unknown) => void = () => {};
      const slowly = () => h.measure.mockReturnValue(new Promise((done) => { end = done; }));
      slowly();
      await open();
      expect(box.textContent).toContain("Finding your face…");
      await press();
      expect(h.compress).not.toHaveBeenCalled();
      await act(async () => end(found()));
      expect(h.cropper.setData).toHaveBeenCalledTimes(1);
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      expect(h.compress).toHaveBeenCalledTimes(1);

      act(() => root.unmount());
      root = createRoot(box);
      slowly();
      await open();
      await tap("drag the box");
      expect(box.textContent).not.toContain("Finding your face…");
      await act(async () => end(found()));
      expect(h.cropper.setData).toHaveBeenCalledTimes(1);
    });

    // Pressed at one size, finished at another: the file had the old size and the new
    // box, and the page said "Saved" (review, 29 Dec 2026).
    it.each([
      ["the size", () => pick("kerala-psc")],
      ["the name", () => type("#name-date-candidate", "Ravi")],
      ["what to print", () => tap("Date only")],
      ["the date", () => type("#name-date-photo-date", "2026-01-02")],
      ["how the date is printed", () => choose('[aria-label="Print settings"] select', "-")],
      ["the strip height", () => type('[aria-label="White Strip Height"]', "20")],
      ["the KB limit", () => type('[aria-label="Target File Size in KB"]', "300")],
      ["the crop", () => tap("drag the box")],
    ])("takes a waiting Download back when %s changes", async (_, change) => {
      let end: (value: unknown) => void = () => {};
      h.measure.mockReturnValue(new Promise((done) => { end = done; }));
      await open();
      await press();
      expect(button("Finding your face…").disabled).toBe(false);
      await change();
      expect(download().textContent).toContain("Download JPG");
      await act(async () => end(found()));
      await settle();
      expect(h.compress).not.toHaveBeenCalled();
      expect(h.saved).not.toHaveBeenCalled();
    });

    it("saves nothing by itself when the head was not found, and saves on the next press", async () => {
      let end: (value: unknown) => void = () => {};
      h.measure.mockReturnValue(new Promise((done) => { end = done; }));
      await open();
      await press();
      await act(async () => end({ state: "unavailable" }));
      await settle();
      expect(h.compress).not.toHaveBeenCalled();
      expect(line()).toContain("Check that your whole head shows.");
      await press();
      await settle();
      expect(h.compress).toHaveBeenCalledTimes(1);
    });

    // Independent test, 29 Dec 2026: the finder can hold the page still, and a tap made
    // meanwhile is handled only after the line has appeared.
    it("saves nothing for a press made before the line that asks could be read", async () => {
      h.measure.mockResolvedValue({ state: "noFace" });
      await open();
      const pressAt = async (time: number) => {
        const click = new MouseEvent("click", { bubbles: true });
        Object.defineProperty(click, "timeStamp", { value: time });
        await act(async () => { download().dispatchEvent(click); });
        await settle();
      };
      await pressAt(1);
      await pressAt(performance.now()); // the finger was already down
      expect(h.compress).not.toHaveBeenCalled();
      await pressAt(performance.now() + 600);
      expect(h.saved).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["the size", () => pick("kerala-psc")],
      ["the name", () => type("#name-date-candidate", "Ravi")],
      ["the crop", () => tap("drag the box")],
    ])("doesn't save a file when %s changes while it is being made", async (_, change) => {
      await open();
      let finish: (value: unknown) => void = () => {};
      h.compress.mockReturnValueOnce(new Promise((done) => { finish = done; }));
      await press();
      expect(h.compress).toHaveBeenCalledTimes(1);
      await change();
      await act(async () => finish({ blob: new Blob(["x"]), bytes: 15_000, width: 413, height: 531, underCap: true }));
      await settle();
      expect(h.saved).not.toHaveBeenCalled();
      expect(box.textContent).not.toContain("Export Summary");
      await press();
      expect(h.saved).toHaveBeenCalledTimes(1);
    });

    it("keeps a waiting Download when the phone is turned", async () => {
      let end: (value: unknown) => void = () => {};
      h.measure.mockReturnValue(new Promise((done) => { end = done; }));
      await open();
      await press();
      await act(async () => h.resized());
      await act(async () => end(found()));
      await settle();
      expect(h.compress).not.toHaveBeenCalled(); // no crop box on the page yet
      await tap("cropper ready");
      await settle();
      expect(h.cropper.setData).toHaveBeenCalledWith({ x: 90, y: 4, width: 720, height: 800 });
      expect(h.saved).toHaveBeenCalledTimes(1);
    });

    // The strip was made taller while the head was looked for, out of sight of the line by
    // the slider: a chin was cut, and the page said "Saved" (review, 29 Dec 2026).
    it("asks first when the strip will cut the box that was found", async () => {
      let end: (value: unknown) => void = () => {};
      h.measure.mockReturnValue(new Promise((done) => { end = done; }));
      h.cropper.getData.mockReturnValue({ x: 0, y: 500, width: 900, height: 1020 }); // no room at the sides
      await open();
      await pick("kerala-psc");
      await type('[aria-label="White Strip Height"]', "24");
      await press();
      await act(async () => end(found({ ...HEAD, top: 700, bottom: 1300 })));
      await settle();
      expect(h.compress).not.toHaveBeenCalled();
      expect(line()).toContain("Check that your whole head shows.");
      await press();
      await settle();
      expect(h.saved).toHaveBeenCalledTimes(1);
    });

    it("asks to check when a tap on the crop stops the search, until Done", async () => {
      h.measure.mockReturnValue(new Promise(() => {}));
      await open();
      await tap("drag the box");
      await tap("drag the box");
      expect(line()).toContain("Check that your whole head shows.");
      await act(async () => box.querySelector<HTMLButtonElement>('[aria-labelledby="name-date-crop"] button')!.click());
      expect(line()).toBe("");
    });

    it.each([
      ["touched", () => {}],
      ["tapped on the button again", () => act(async () => button("Finding your face…").click())],
    ])("doesn't move the page for the result when it was %s during the wait", async (_, again) => {
      let end: (value: unknown) => void = () => {};
      h.measure.mockReturnValue(new Promise((done) => { end = done; }));
      h.compress.mockResolvedValue({ blob: new Blob(["x"]), bytes: 90_000, width: 413, height: 531, underCap: false });
      await open();
      await press();
      await act(async () => { window.dispatchEvent(new Event("touchstart")); });
      await again();
      vi.mocked(Element.prototype.scrollIntoView).mockClear();
      await act(async () => end(found()));
      await settle();
      expect(box.textContent).toContain("Download anyway");
      expect(line()).toContain("isn't saved yet. See below.");
      expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    });

    it("looks at squares close enough that none cuts a head the next one cuts too", async () => {
      const drawn: number[] = [];
      HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage: (...at: number[]) => drawn.push(at[2]) })) as never;
      const { headBoxMover } = await import("@/lib/headBox");
      // Each look holds the page still, so a tap must get its turn before the next one.
      let [taps, answered] = [0, 0];
      h.measure.mockReset().mockImplementation(async () => {
        expect(answered).toBe(taps);
        taps += 1;
        setTimeout(() => { answered += 1; });
        return { state: "noFace" };
      });
      await headBoxMover({} as HTMLImageElement, { width: 1000, height: 3000 });
      expect(taps).toBeGreaterThan(3);
      expect(drawn[0]).toBe(0);
      expect(drawn.at(-1)).toBe(2000);
      drawn.slice(1).forEach((y, i) => expect(y - drawn[i]).toBeLessThanOrEqual(625));
    });

    // A person standing: too small for the finder in the whole photo.
    it("looks closer for a small head, and takes the largest", async () => {
      HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage: vi.fn() })) as never;
      const { headBoxMover } = await import("@/lib/headBox");
      const small = { left: 400, right: 440, top: 700, bottom: 750 };
      const front = { left: 300, right: 420, top: 200, bottom: 360 };
      h.measure.mockReset()
        .mockResolvedValueOnce({ state: "noFace" })
        .mockResolvedValueOnce(found(small))
        .mockResolvedValueOnce(found(front))
        .mockResolvedValueOnce({ state: "noFace" });
      const around = await headBoxMover({} as HTMLImageElement, { width: 900, height: 2000 });
      // The middle square starts at 550.
      const at = around!({ x: 0, y: 0, width: 400, height: 500 })!;
      expect(at.y).toBeLessThanOrEqual(750);
      expect(at.y + at.height).toBeGreaterThanOrEqual(910);
      expect(at.x + at.width).toBeGreaterThanOrEqual(420);
    });

    it("keeps the crop when the phone is turned", async () => {
      await open();
      h.cropper.setData.mockClear();
      const chosen = { x: 40, y: 50, width: 600, height: 700 };
      h.cropper.getData.mockReturnValue({ ...chosen, rotate: 0 } as never);
      await act(async () => h.resized());
      expect(download().disabled).toBe(true);
      h.cropper.getData.mockReturnValue({ x: 1, y: 2, width: 3, height: 4 });
      await tap("cropper ready");
      expect(h.cropper.setData).toHaveBeenCalledTimes(1);
      expect(h.cropper.setData).toHaveBeenCalledWith(chosen);
      expect(download().disabled).toBe(false);
    });

    it("keeps a crop as large as the photo under Cropper's limit when the phone is turned", async () => {
      await open();
      h.cropper.setData.mockClear();
      h.cropper.getData.mockReturnValue({ x: 0, y: 0, width: 900, height: 2000 });
      await act(async () => h.resized());
      await tap("cropper ready");
      const { width, height } = h.cropper.setData.mock.calls[0][0];
      expect(width).toBeLessThan(900);
      expect(height).toBeLessThan(2000);
      expect(height).toBeGreaterThan(1999.9);
    });
  });
});

describe("boxAroundHead", () => {
  const photo = { width: 1000, height: 2000 };
  const box = { x: 100, y: 550, width: 800, height: 900 };
  it("grows no more than a large head needs, and gives up when it can't hold one", () => {
    const big = boxAroundHead({ left: 100, right: 900, top: 100, bottom: 1000 }, box, photo)!;
    expect(big.height).toBeCloseTo(900 / 0.88, 5);
    expect(big.width / big.height).toBeCloseTo(800 / 900, 5);
    expect(big.y).toBeLessThanOrEqual(100);
    expect(big.y + big.height).toBeGreaterThanOrEqual(1000);
    expect(boxAroundHead({ left: 0, right: 1000, top: 0, bottom: 1300 }, box, photo)).toBeNull();
  });
});
