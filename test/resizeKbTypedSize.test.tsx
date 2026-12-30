/**
 * The Target size box: read as the visitor means it, and never a file of an earlier size
 * under a new number (30 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ compress: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));
vi.mock("@/lib/compress", async (orig) => ({ ...(await orig<object>()), compressToCap: h.compress }));
vi.mock("@/lib/imaging", async (orig) => ({ ...(await orig<object>()), imageToCanvas: vi.fn(() => ({ width: 9, height: 9 })) }));
vi.mock("@/components/tools/ImageToolShell", async () => {
  const R = await import("react");
  const pick = () => ({ image: {}, size: { width: 1333, height: 1656 }, url: "blob:x", file: new File(["x"], "a.jpg"), pickedAt: 0 });
  return {
    PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    ImageToolShell: ({ children }: { children: (s: unknown) => React.ReactNode }) => {
      const [source, setSource] = R.useState<object | null>(null);
      R.useEffect(() => setSource(pick()), []);
      return (
        <>
          <button onClick={() => { setSource(null); setTimeout(() => setSource(pick())); }}>New image</button>
          {source && children(source)}
        </>
      );
    },
  };
});

import type { ResizeKbTool as Tool } from "@/components/tools/ResizeKbTool";
import { downloadBlob } from "@/lib/download";
vi.mock("@/lib/download", () => ({ downloadBlob: vi.fn(), shareFile: vi.fn() }));

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const buttons = (name: string) => [...box.querySelectorAll("button")].filter((b) => b.textContent?.includes(name));
const button = (name: string) => buttons(name)[0];
const field = (name = "Target size in KB") => box.querySelector<HTMLInputElement>(`[aria-label="${name}"]`)!;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 25)); });
const tap = async (name: string) => { await act(async () => button(name).click()); await settle(); };
const type = (value: string, el = field()) =>
  act(async () => {
    el.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
const enter = async (el = field()) => {
  await act(async () => { el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); });
  await settle();
};
const asked = () => { const [, kb, options] = h.compress.mock.calls.at(-1)!; return [kb, options.minKb]; };
const chosen = () => [...box.querySelectorAll('[aria-pressed="true"]')].map((b) => b.textContent);
const text = () => box.textContent!;

async function mount(props: Partial<React.ComponentProps<typeof Tool>> = { minField: true, quickSizes: true, simple: true }) {
  const { ResizeKbTool } = await import("@/components/tools/ResizeKbTool");
  await act(async () => root.render(<ResizeKbTool defaultKb={200} {...props} />));
  await vi.waitFor(async () => { await settle(); expect(field()).not.toBeNull(); });
}

beforeAll(async () => { await import("@/components/tools/ResizeKbTool"); });
beforeEach(() => {
  vi.resetModules();
  vi.mocked(downloadBlob).mockClear();
  h.compress.mockReset().mockImplementation(async (_: unknown, kb: number) => ({
    blob: new Blob([String(kb)]), bytes: kb * 980, width: 900, height: 1200, quality: 0.8, scale: 0.3, underCap: true, qualityReduced: false,
  }));
  Element.prototype.scrollIntoView = vi.fn();
  URL.createObjectURL = vi.fn(() => "blob:r");
  URL.revokeObjectURL = vi.fn();
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
  window.history.replaceState(null, "", "/");
  localStorage.clear();
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
});

// It read "already 26.81 KB … nothing to compress" about a 5 MB photo (30 Dec 2026).
it("a file far under the limit says why it is no larger", async () => {
  h.compress.mockResolvedValue({
    blob: new Blob(["x"]), bytes: 27_453, width: 200, height: 230, quality: 1, scale: 1, underCap: true, qualityReduced: false,
  });
  await mount();
  await tap("50 KB");
  expect(text()).toContain("At 200 × 230 px this is the best quality there is: 26.81 KB. It is under your 50 KB limit.");
  expect(text()).not.toContain("nothing to compress");
});

describe("what was typed", () => {
  // "2 MB" and Hindi digits made a 5 KB thumbnail, "20-50" a 1 MB file, all marked Done.
  it.each([
    ["2 MB", 2000, undefined],
    ["1.5", 5, undefined],
    ["49.5", 49, undefined],
    ["20-50", 50, 20],
    ["20 KB to 50 KB", 50, 20],
    ["५० KB", 50, undefined],
    ["", 200, undefined],
    ["abc", 200, undefined],
  ])("reads %j", async (typed, kb, min) => {
    await mount();
    await type(typed);
    // The button, with the box still being typed in: some phones don't leave it on a tap.
    await tap("Compress to size");
    expect(asked()).toEqual([kb, min]);
    if (min) expect(text()).toContain(`between ${min} and ${kb} KB`);
  });

  it("puts a range's lower end in the minimum, once the box is left", async () => {
    await mount();
    await type("20-50");
    await act(async () => field().blur());
    expect(field().value).toBe("50");
    expect(button("More options").textContent).toContain("In use: minimum KB");
    await tap("More options");
    expect(field("Minimum size in KB, optional").value).toBe("20");
    // Going back into the box and out changes nothing.
    await act(async () => { field().focus(); field().blur(); });
    expect(field("Minimum size in KB, optional").value).toBe("20");
    // Another size is another request: 20 KB with that minimum can't be made.
    await tap("20 KB");
    expect(asked()).toEqual([20, undefined]);
  });

  it("keeps a minimum that was typed in its own box", async () => {
    await mount();
    await tap("More options");
    await type("20", field("Minimum size in KB, optional"));
    await tap("100 KB");
    expect(asked()).toEqual([100, 20]);
  });

  it("uses a range on a page that shows no minimum box", async () => {
    await mount({});
    await type("20-50");
    await tap("Compress to size");
    expect(asked()).toEqual([50, 20]);
    expect(text()).toContain("needs 20–50 KB");
  });
});

describe("a file of an earlier size", () => {
  it("can't be downloaded once another size is typed, and Enter makes the new one", async () => {
    await mount();
    await tap("50 KB");
    await type("20");
    expect(button("Download JPG")).toBeUndefined();
    expect(text()).not.toContain("Done:");
    expect(button("Make it 20 KB")).toBeDefined();
    await enter();
    expect(asked()[0]).toBe(20);
    expect(text()).toContain("under 20 KB");
    await tap("Download JPG");
    expect(vi.mocked(downloadBlob).mock.calls[0][1]).toBe("resized-20kb.jpg");
  });

  it("comes back when its own size is typed again", async () => {
    await mount();
    await tap("50 KB");
    await type("5");
    expect(button("Download JPG")).toBeUndefined();
    await type("50");
    expect(button("Download JPG")).toBeDefined();
    expect(h.compress).toHaveBeenCalledTimes(1);
  });

  it("isn't offered as a range while one is being typed, and makes the range asked for", async () => {
    await mount();
    await tap("50 KB");
    await type("20-50");
    expect(button("Download JPG")).toBeUndefined();
    await tap("Make it 50 KB");
    expect(asked()).toEqual([50, 20]);
    expect(button("Download JPG")).toBeDefined();
  });

  it("stays when the box is emptied: nothing else was asked for", async () => {
    await mount();
    await tap("50 KB");
    for (const left of ["5", ""]) await type(left);
    expect(button("Make it")).toBeUndefined();
    await enter();
    expect(asked()[0]).toBe(50);
    expect(button("Download JPG")).toBeDefined();
  });

  it("goes on a form page too", async () => {
    await mount({ defaultKb: 50 });
    await tap("Compress to size");
    await type("30");
    expect(button("Download JPG")).toBeUndefined();
    expect(text()).not.toContain("No measurable issues");
    await tap("Make it 30 KB");
    expect(asked()[0]).toBe(30);
    expect(button("Download JPG")).toBeDefined();
  });

  // It said "In use: minimum KB" beside a file made without the minimum.
  it("isn't offered when a minimum was typed while it was made", async () => {
    let end!: () => void;
    h.compress.mockImplementationOnce((_: unknown, kb: number) => new Promise((r) => {
      end = () => r({ blob: new Blob(), bytes: 80_000, width: 9, height: 9, quality: 1, scale: 1, underCap: true, qualityReduced: false, kb });
    }));
    await mount();
    await tap("More options");
    await tap("200 KB");
    await type("100", field("Minimum size in KB, optional"));
    await act(async () => end());
    await settle();
    expect(button("Download JPG")).toBeUndefined();
    await tap("Make it 200 KB");
    expect(asked()).toEqual([200, 100]);
  });
});

describe("the size already chosen", () => {
  it("is marked when it came with the link, and not on the plain page", async () => {
    window.history.replaceState(null, "", "/?target=50");
    await mount({ minField: true, quickSizes: true, simple: true, targetFromUrl: true });
    expect(field().value).toBe("50");
    expect(chosen()).toEqual(["50 KB"]);
    act(() => root.unmount());
    root = createRoot(box);
    window.history.replaceState(null, "", "/");
    await mount();
    expect(field().value).toBe("200");
    expect(chosen()).toEqual([]);
  });

  it("stays for the next photo, and for a second visit to the page", async () => {
    await mount();
    await tap("50 KB");
    await tap("New image");
    await settle();
    expect(field().value).toBe("50");
    expect(chosen()).toEqual(["50 KB"]);
    act(() => root.unmount());
    root = createRoot(box);
    await mount();
    expect(field().value).toBe("50");
  });
});

describe("the size of the last visit", () => {
  const visit = async (address = "/") => {
    act(() => root.unmount());
    root = createRoot(box);
    // A new visit: nothing is left in memory.
    vi.resetModules();
    window.history.replaceState(null, "", address);
    await mount({ minField: true, quickSizes: true, simple: true, targetFromUrl: true });
  };

  it("is one tap once it was downloaded, and stays in its place after the tap", async () => {
    await mount();
    await tap("50 KB");
    await visit();
    expect(text()).not.toContain("Same as last time"); // Made, never downloaded.
    await type("30");
    await enter();
    await tap("Download JPG");
    await visit();
    expect(localStorage.getItem("ep:last-kb")).toBe("30");
    expect(chosen()).toEqual([]);
    // With large text its words need two lines.
    expect(button("Same as last time").className).toContain("whitespace-normal");
    await tap("Same as last time: 30 KB");
    expect(asked()[0]).toBe(30);
    expect(button("Same as last time: 30 KB")).toBeDefined();
  });

  it("isn't offered when the link brings a size, or the photo before did", async () => {
    localStorage.setItem("ep:last-kb", "30");
    await visit("/?target=50");
    expect(text()).not.toContain("Same as last time");
    await visit();
    await tap("100 KB");
    await tap("New image");
    await settle();
    expect(field().value).toBe("100");
    expect(text()).not.toContain("Same as last time");
  });

  it.each(["", "abc", "4", "20.5", "-50"])("ignores a stored %j", async (stored) => {
    localStorage.setItem("ep:last-kb", stored);
    await visit();
    expect(text()).not.toContain("Same as last time");
  });
});
