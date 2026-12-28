/**
 * /tools/resize-kb/ (`simple`): the photo, one question and the result
 * together, the rest under More options. Before, the chosen photo sat 984 px
 * down a 390 × 844 phone, under ten buttons and boxes (27 Dec 2026). Other
 * pages keep their own layout.
 */
import fs from "node:fs";
import path from "node:path";
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { compress, photo, white } = vi.hoisted(() => ({
  compress: vi.fn(),
  white: vi.fn(),
  photo: {} as { originalSize?: { width: number; height: number } },
}));
vi.mock("@/lib/photoEdit", async (orig) => ({ ...(await orig<object>()), withWhiteBackground: white }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));
vi.mock("@/lib/compress", async (orig) => ({ ...(await orig<object>()), compressToCap: compress }));
vi.mock("@/lib/imaging", async (orig) => ({ ...(await orig<object>()), imageToCanvas: vi.fn(() => ({ width: 9, height: 9 })) }));
vi.mock("@/components/tools/ImageToolShell", () => {
  const source = { image: {}, get originalSize() { return photo.originalSize; }, size: { width: 3024, height: 4032 }, url: "blob:x", file: new File(["x".repeat(2048)], "a.jpg") };
  return { PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>, ImageToolShell: ({ children }: { children: (s: unknown) => React.ReactNode }) => <>{children(source)}</> };
});

import { ResizeKbTool } from "@/components/tools/ResizeKbTool";
import { describeResult } from "@/components/tools/ResizeKbSimple";
import { preloadResizeKbBody } from "@/components/tools/LazyResizeKbBody";

const done = {
  blob: new Blob(["x"]), bytes: 49_000, width: 900, height: 1200, quality: 0.8, scale: 0.3, underCap: true, qualityReduced: false,
};
let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const scrolled: Element[] = [];

beforeAll(preloadResizeKbBody);
beforeEach(() => {
  compress.mockReset().mockResolvedValue(done);
  photo.originalSize = undefined;
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this); };
  URL.createObjectURL = vi.fn(() => "blob:r");
  URL.revokeObjectURL = vi.fn();
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
});

const button = (name: string) => [...box.querySelectorAll("button")].find((b) => b.textContent?.includes(name));
const field = (name: string) => box.querySelector<HTMLInputElement>(`[aria-label="${name}"]`);
const tap = (name: string) =>
  act(async () => { button(name)!.click(); await new Promise((r) => setTimeout(r, 20)); });
const type = (el: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
/** The names, in the order a visitor meets them. */
const inOrder = (parts: Record<string, Element | null | undefined>) =>
  Object.entries(parts)
    .sort(([, a], [, b]) => (a!.compareDocumentPosition(b!) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
    .map(([name]) => name);

async function mount(simple = true) {
  await act(async () => root.render(<ResizeKbTool defaultKb={200} minField quickSizes sizeOptions photoEdit simple={simple} />));
  await vi.waitFor(() => expect(box.querySelector('img[alt="Original"]')).not.toBeNull());
}

describe("ResizeKbTool: simple", () => {
  it("shows the photo, then the question, with the rest under More options", async () => {
    await mount();
    expect(inOrder({
      photo: box.querySelector('img[alt="Original"]'),
      sizes: button("20 KB"),
      typed: field("Target size in KB"),
      more: button("More options"),
    })).toEqual(["photo", "sizes", "typed", "more"]);
    expect(box.textContent).toContain("What size do you need?");
    expect(box.textContent).toContain("3024 × 4032 px");
    for (const name of ["Set pixels, cm or DPI", "Adjust crop", "Make background white"]) expect(button(name)).toBeUndefined();
    expect(field("Minimum size in KB, optional")).toBeNull();
  });

  it("brings the sizes onto the screen once a photo is chosen", async () => {
    await mount();
    expect(scrolled).toHaveLength(1);
    expect(scrolled[0].contains(button("50 KB")!)).toBe(true);
  });

  it("one tap gives the result and the Download button, right under the sizes", async () => {
    await mount();
    await tap("50 KB");
    expect(box.textContent).toContain("Done: 47.85 KB, under 50 KB");
    expect(box.textContent).toContain("900 × 1200 px, JPG. It was 3024 × 4032 px");
    expect(button("50 KB")!.getAttribute("aria-pressed")).toBe("true");
    expect(button("20 KB")!.getAttribute("aria-pressed")).toBe("false");
    expect(document.activeElement).toBe(button("Download JPG"));
    expect(inOrder({ sizes: button("50 KB"), download: button("Download JPG"), more: button("More options") }))
      .toEqual(["sizes", "download", "more"]);
  });

  it("swaps the one picture between Before and After", async () => {
    await mount();
    await tap("50 KB");
    expect([...box.querySelectorAll("img")].map((i) => i.alt)).toEqual(["Compressed result"]);
    await tap("Before");
    expect([...box.querySelectorAll("img")].map((i) => i.alt)).toEqual(["Original"]);
  });

  it("opens the other choices, and names the ones in use after it is closed", async () => {
    await mount();
    await tap("More options");
    for (const name of ["Set pixels, cm or DPI", "Adjust crop", "Make background white"]) expect(button(name)).toBeDefined();
    await type(field("Minimum size in KB, optional")!, "20");
    await tap("Set pixels, cm or DPI");
    await tap("More options");
    expect(field("Minimum size in KB, optional")).toBeNull();
    // Pixels opened but left empty change nothing, so they are not listed.
    expect(button("More options")!.textContent).toBe("More optionsIn use: minimum KB");
    await tap("50 KB");
    expect(box.textContent).toMatch(/between 20 and 50 KB/);
  });

  it("shows an error by the sizes, on screen, each time", async () => {
    await mount();
    await tap("More options");
    await type(field("Minimum size in KB, optional")!, "60");
    await tap("50 KB");
    const alert = box.querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain("60 KB minimum");
    expect(inOrder({ sizes: button("50 KB"), alert, more: button("More options") })).toEqual(["sizes", "alert", "more"]);
    await tap("50 KB");
    expect(scrolled.filter((el) => el.getAttribute("role") === "alert")).toHaveLength(2);
  });

  it("has a button to make the file right after the pixel boxes", async () => {
    await mount();
    await tap("More options");
    await tap("Set pixels, cm or DPI");
    const make = [...box.querySelectorAll("button")].filter((b) => b.textContent === "Compress to size");
    expect(make).toHaveLength(2);
    const dpi = [...box.querySelectorAll("label")].find((l) => l.textContent === "DPI")!.querySelector("input")!;
    await type(dpi, "300");
    expect(inOrder({ dpi, make: make[1] })).toEqual(["dpi", "make"]);
    await act(async () => { make[1].click(); await new Promise((r) => setTimeout(r, 20)); });
    expect(box.textContent).toContain("900 × 1200 px, 300 DPI, JPG.");
  });

  it("doesn't offer the earlier file while the next one is made", async () => {
    await mount();
    await tap("50 KB");
    compress.mockReturnValue(new Promise(() => {}));
    await tap("100 KB");
    expect(button("Download JPG")!.closest(".invisible")).not.toBeNull();
  });

  it("takes the earlier result away when the next size can't be made", async () => {
    await mount();
    await tap("50 KB");
    await tap("More options");
    await type(field("Minimum size in KB, optional")!, "60");
    await tap("50 KB");
    expect(box.querySelector('[role="alert"]')).not.toBeNull();
    expect(button("Download JPG")).toBeUndefined();
    expect(box.textContent).not.toContain("Done:");
    await type(field("Minimum size in KB, optional")!, "20");
    await tap("50 KB");
    expect(button("Download JPG")).toBeDefined();
  });

  it("still says when quality was lowered", async () => {
    compress.mockResolvedValue({ ...done, qualityReduced: true });
    await mount();
    await tap("50 KB");
    const text = box.textContent!;
    expect(text).toContain("Quality was reduced to fit 50 KB");
    // Under Download it sat behind the bottom ad on a 360 × 640 phone.
    expect(text.indexOf("Quality was reduced")).toBeLessThan(text.indexOf("Download JPG"));
  });

  it("brings that note onto the screen with Download, from any button", async () => {
    compress.mockResolvedValue({ ...done, qualityReduced: true });
    await mount();
    await tap("More options");
    await type(field("Target size in KB")!, "20");
    await act(async () => {
      [...box.querySelectorAll("button")].filter((b) => b.textContent === "Compress to size").at(-1)!.click();
      await new Promise((r) => setTimeout(r, 20));
    });
    const shown = scrolled.at(-1)!;
    expect(shown.textContent).toMatch(/^Done.*Quality was reduced.*Download JPG/);
  });

  it("names the photo's own size, not the smaller copy a phone works on", async () => {
    photo.originalSize = { width: 6048, height: 8064 };
    await mount();
    expect(box.textContent).toContain("6048 × 8064 px");
    await tap("50 KB");
    expect(box.textContent).toContain("It was 6048 × 8064 px");
  });

  it("takes the file away when a minimum it was made without is typed", async () => {
    await mount();
    await tap("50 KB");
    await tap("More options");
    await type(field("Minimum size in KB, optional")!, "20");
    expect(box.textContent).not.toContain("Done");
    expect(button("Download JPG")).toBeUndefined();
    // Its space stays: closed up, it pulled the box being typed in off the screen.
    expect(box.textContent).toContain("You changed something, so the earlier file is gone.");
    await tap("50 KB");
    expect(box.textContent).not.toContain("You changed something");
  });

  it("shows a failed white background by the sizes when More options is closed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let fail!: (e: Error) => void;
    white.mockReturnValue(new Promise((_, r) => (fail = r)));
    await mount();
    await tap("More options");
    await tap("Make background white");
    await tap("More options");
    await act(async () => { fail(new Error("no")); await new Promise((r) => setTimeout(r, 20)); });
    const alert = box.querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain("couldn't be changed");
    expect(inOrder({ alert, more: button("More options") })).toEqual(["alert", "more"]);
    expect(scrolled.at(-1)).toBe(alert);
  });

  it("keeps the wait for a white background, and its Cancel, on screen when More options is closed", async () => {
    white.mockReturnValue(new Promise(() => {}));
    await mount();
    await tap("More options");
    await tap("Make background white");
    expect(box.textContent!.split("Making the background white…")).toHaveLength(2);
    await tap("More options");
    expect(box.textContent!.split("Making the background white…")).toHaveLength(2);
    expect(inOrder({ cancel: button("Cancel"), more: button("More options") })).toEqual(["cancel", "more"]);
    await tap("Cancel");
    expect(button("50 KB")!.disabled).toBe(false);
    expect(box.textContent).toContain("Stopped. The download may carry on");
    expect(document.activeElement).toBe(button("20 KB"));
  });

  it("puts a form page's size and button right under its photo, and brings them onto the screen", async () => {
    // On /exam-requirements/voter-id/ the button sat 1,434 px down a phone page, under the
    // crop and background controls and their notes (28 Dec 2026).
    await mount(false);
    expect(button("More options")).toBeUndefined();
    expect(box.textContent).not.toContain("What size do you need?");
    expect(scrolled).toHaveLength(1);
    expect(scrolled[0].contains(field("Target size in KB"))).toBe(true);
    expect(scrolled[0].contains(button("Compress to size")!)).toBe(true);
    expect(scrolled[0].contains(button("Adjust crop")!)).toBe(false);
    expect(inOrder({
      photo: box.querySelector('img[alt="Original"]'),
      typed: field("Target size in KB"),
      make: button("Compress to size"),
      quick: box.querySelector('[aria-label="Compress to a common size"]'),
      crop: button("Adjust crop"),
    })).toEqual(["photo", "typed", "make", "quick", "crop"]);
    await tap("50 KB");
    expect(box.textContent).toContain("No measurable issues detected for 50 KB target");
  });

  it("is on for the resize-kb page only", () => {
    const uses = (file: string) => /<ResizeKbTool[^>]*\bsimple\b/.test(fs.readFileSync(file, "utf8"));
    expect(uses(path.join("app", "tools", "resize-kb", "page.tsx"))).toBe(true);
    for (const f of ["PortalResizer", "ExamResizerSteps", "FormPhotoTool", "KbResizeLanding"]) {
      expect(uses(path.join("components", "tools", `${f}.tsx`)), f).toBe(false);
    }
  });
});

describe("describeResult", () => {
  const file = { bytes: 49_000, width: 200, height: 230, underCap: true, target: 50 };

  it("doesn't say 49.32 KB is over 50 KB", () => {
    expect(describeResult({ ...file, bytes: 50_500, underCap: false }).text).toBe("Slightly over your 50 KB limit");
  });

  it("never says done for a file that missed what was asked", () => {
    expect(describeResult(file).ok).toBe(true);
    expect(describeResult({ ...file, bytes: 80_000, underCap: false })).toMatchObject({ ok: false, text: expect.stringContaining("over your 50 KB limit") });
    expect(describeResult({ ...file, bytes: 9_000, floorKb: 20 })).toMatchObject({ ok: false, text: expect.stringContaining("below your 20 KB minimum") });
    expect(describeResult({ ...file, typedPx: { width: 300, height: 230 }, asked: "300 × 230 px" })).toMatchObject({ ok: false, text: expect.stringContaining("not the 300 × 230 px you asked for") });
  });
});
