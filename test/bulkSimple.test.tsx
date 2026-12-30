/**
 * Many photos on /tools/resize-kb/ (`simple`). Before, eight setting boxes came
 * before the button and the photos were only a closed list of names (27 Dec
 * 2026). Every one of those settings is still there, under More options. The
 * converter and the background page keep the full form.
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BulkItemResult, BulkSettings } from "@/lib/bulk";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ files: vi.fn(), pdf: vi.fn() }));
vi.mock("@/lib/bulkProcess", async (orig) => ({ ...(await orig<object>()), processFiles: h.files, buildPdf: h.pdf }));

import { BulkTool } from "@/components/tools/BulkTool";
import { CONNECTION_LOST } from "@/lib/loadError";
import { describeBulk } from "@/components/tools/BulkSimple";

const scrolled: Element[] = [];
let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const photos = ["a.jpg", "b.jpg", "c.jpg"].map((n) => new File(["x"], n, { type: "image/jpeg" }));
const made = (index: number, patch: Partial<BulkItemResult> = {}): BulkItemResult => ({
  index, sourceName: photos[index].name, outputName: photos[index].name, blob: new Blob(["x"]), bytes: 40_000,
  width: 600, height: 800, ok: true, problem: null, qualityReduced: false, cropped: false, shrunkFrom: null, thumbUrl: null, ...patch,
});
const finish = (results: BulkItemResult[]) =>
  h.files.mockImplementation(async (_files, _settings, onProgress) => {
    results.forEach((latest, i) => onProgress({ done: i + 1, total: results.length, latest }));
    return results;
  });

beforeEach(() => {
  h.files.mockReset();
  h.pdf.mockReset();
  finish([made(0), made(1), made(2)]);
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this); };
  HTMLCanvasElement.prototype.toBlob = function (done) { done(new Blob([], { type: "image/webp" })); };
  URL.createObjectURL = vi.fn(() => "blob:p");
  URL.revokeObjectURL = vi.fn();
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
});

const buttons = (name: string) => [...box.querySelectorAll("button")].filter((b) => b.textContent!.includes(name));
const tap = (el: HTMLElement) => act(async () => { el.click(); await new Promise((r) => setTimeout(r, 5)); });
const set = (id: string, value: string) =>
  act(async () => {
    const el = box.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`)!;
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
const enter = (id: string) =>
  act(async () => {
    box.querySelector(`#${id}`)!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 5));
  });
const leave = (id: string) => act(async () => { box.querySelector(`#${id}`)!.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
const mount = (props: object = { simple: true }) => act(async () => root.render(<BulkTool files={photos} onExit={() => {}} {...props} />));
const sent = () => h.files.mock.calls.at(-1)![1] as BulkSettings;
const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("BulkTool: simple", () => {
  it("shows the photos, one question and nothing else to fill in", async () => {
    await mount();
    expect([...box.querySelectorAll("img")].map((i) => i.alt)).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
    expect(box.textContent).toContain("What size do you need for each photo?");
    expect(before(box.querySelector("img")!, buttons("20 KB")[0])).toBe(true);
    expect(box.querySelectorAll("select")).toHaveLength(0);
    expect([...box.querySelectorAll('input:not([type="file"])')].map((i) => i.id)).toEqual(["bulk-max"]);
  });

  // At 200% text the box was 50 px wide and the button ran off a 360 px screen (30 Dec 2026).
  it("lets the size box and its button stand on two lines for large text", async () => {
    await mount();
    const box1 = box.querySelector("#bulk-max")!;
    expect(box1.parentElement!.className).toContain("flex-wrap");
    expect(box1.className).toContain("min-w-[5.5rem]");
    expect(buttons("Compress to size")[0].className).toMatch(/h-auto.*whitespace-normal/);
  });

  it("one tap makes every photo and gives one download", async () => {
    await mount();
    await tap(buttons("50 KB")[0]);
    expect(h.files).toHaveBeenCalledTimes(1);
    expect(sent()).toMatchObject({ maxKb: 50, format: "jpeg", output: "files" });
    expect(box.textContent).toContain("Done: all 3 photos under 50 KB");
    expect(buttons("Download all as ZIP")).toHaveLength(1);
    expect(buttons("50 KB")[0].getAttribute("aria-pressed")).toBe("true");
  });

  it("keeps every setting of the full form under More options", async () => {
    await mount({});
    const names = () => new Set([...box.querySelectorAll("select, input:not([type=file]):not([type=radio])")].map((e) => e.id));
    const choices = () => [...box.querySelectorAll("option")].map((o) => o.textContent);
    const all = names();
    const allChoices = choices();
    act(() => root.unmount());
    root = createRoot(box);
    await mount();
    await tap(buttons("More options")[0]);
    expect(names()).toEqual(all);
    expect(new Set(choices())).toEqual(new Set(allChoices));
  });

  it("uses what is set there with the size tapped, and names it when closed", async () => {
    await mount();
    await tap(buttons("More options")[0]);
    await set("bulk-size", "pixels");
    await set("bulk-w", "200");
    await set("bulk-h", "230");
    await set("bulk-min", "20");
    await tap(buttons("More options")[0]);
    expect(buttons("More options")[0].textContent).toBe("More optionsIn use: pixels, minimum KB");
    await tap(buttons("50 KB")[0]);
    expect(sent()).toMatchObject({ maxKb: 50, minKb: 20, frame: { kind: "pixels", width: 200, height: 230 } });
    expect(box.textContent).toContain("between 20 and 50 KB");
  });

  it("makes one PDF, with its own sizes", async () => {
    h.pdf.mockResolvedValue({ blob: new Blob(["x"]), pages: 3, ok: true, problem: null, qualityReduced: false, skipped: [], prepareFailed: [] });
    await mount();
    await tap(buttons("More options")[0]);
    await set("bulk-output", "pdf");
    expect(box.textContent).toContain("What size do you need for the PDF?");
    await tap(buttons("500 KB")[0]);
    expect(h.pdf.mock.calls[0][1]).toMatchObject({ output: "pdf", maxKb: 500 });
    expect(buttons("Download the PDF")).toHaveLength(1);
  });

  it("asks for a size instead of saving every photo again unchanged", async () => {
    await mount();
    await tap(buttons("Compress to size")[0]);
    expect(h.files).not.toHaveBeenCalled();
    expect(box.querySelector('[role="alert"]')!.textContent).toContain("Type a size in KB");
    await tap(buttons("More options")[0]);
    await set("bulk-preset", "to-jpg");
    await tap(buttons("Make 3 photos")[0]);
    expect(sent()).toMatchObject({ maxKb: null, format: "jpeg" });
  });

  it("says before the download what failed and what lost quality", async () => {
    finish([made(0), made(1, { qualityReduced: true }), made(2, { ok: false, problem: "Couldn't get it under 20 KB" })]);
    await mount();
    await tap(buttons("20 KB")[0]);
    const text = box.textContent!;
    expect(text).toContain("Done: 2 of 3 photos under 20 KB");
    const download = text.indexOf("Download 2 as ZIP");
    for (const note of ["1 needs a look", "1 lost a lot of quality"]) {
      expect(text.indexOf(note)).toBeGreaterThan(-1);
      expect(text.indexOf(note)).toBeLessThan(download);
    }
    // All of it comes onto the screen together.
    expect(scrolled.at(-1)!.textContent).toMatch(/^Done.*lost a lot of quality.*Download 2 as ZIP$/);
  });

  // With 20 in the box, the ZIP held 50 KB photos and Enter did nothing (30 Dec 2026).
  it("doesn't offer the files under another size typed after them, and Enter makes that size", async () => {
    await mount();
    await tap(buttons("50 KB")[0]);
    await set("bulk-max", "20");
    expect(buttons("as ZIP")).toHaveLength(0);
    expect(box.querySelectorAll('[aria-label^="Download"]')).toHaveLength(0);
    expect(box.textContent).not.toContain("Done");
    expect(box.textContent).toContain("You changed the size, so the earlier files are out of date.");
    expect(buttons("Make them 20 KB")).toHaveLength(1);
    await enter("bulk-max");
    expect(h.files).toHaveBeenCalledTimes(2);
    expect(sent().maxKb).toBe(20);
    expect(box.textContent).toContain("Done: all 3 photos under 20 KB");
    // Typing the size of the files on screen brings them back.
    await set("bulk-max", "200");
    expect(buttons("as ZIP")).toHaveLength(0);
    await set("bulk-max", "20");
    expect(buttons("Download all as ZIP")).toHaveLength(1);
    expect(h.files).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["2 MB", 2000, null],
    ["49.5", 49, null],
    ["1,000", 1000, null],
    ["५० KB", 50, null],
    ["20-50", 50, 20],
    ["20 KB to 50 KB", 50, 20],
  ])("reads the size typed as %j", async (typed, maxKb, minKb) => {
    await mount();
    await set("bulk-max", typed);
    await enter("bulk-max");
    expect(sent()).toMatchObject({ maxKb, minKb });
    expect(box.querySelector<HTMLInputElement>("#bulk-max")!.value).toBe(String(maxKb));
  });

  it("drops a range's minimum with the range, and keeps one typed in its own box", async () => {
    await mount();
    await set("bulk-max", "20-50");
    await leave("bulk-max");
    expect(buttons("More options")[0].textContent).toContain("In use: minimum KB");
    await tap(buttons("20 KB")[0]);
    expect(sent()).toMatchObject({ maxKb: 20, minKb: null });
    await tap(buttons("More options")[0]);
    await set("bulk-min", "३०");
    await tap(buttons("100 KB")[0]);
    expect(sent()).toMatchObject({ maxKb: 100, minKb: 30 });
  });

  it("names a size it can't read instead of guessing", async () => {
    await mount();
    await set("bulk-max", "abc");
    await enter("bulk-max");
    expect(h.files).not.toHaveBeenCalled();
    expect(box.textContent).toContain("Type the maximum as whole KB");
  });

  it("runs on Enter from a box under More options", async () => {
    await mount();
    await tap(buttons("More options")[0]);
    await set("bulk-max", "100");
    await set("bulk-min", "30");
    await enter("bulk-min");
    expect(sent()).toMatchObject({ maxKb: 100, minKb: 30 });
  });

  it("warns about see-through photos without opening More options", async () => {
    await mount({ simple: true, files: [photos[0], new File(["x"], "logo.png", { type: "image/png" })] });
    expect(box.textContent).toContain("see-through areas turn white");
    await tap(buttons("More options")[0]);
    expect(box.querySelectorAll("#bulk-white-note")).toHaveLength(1);
    await set("bulk-output", "png");
    expect(box.textContent).not.toContain("turn white");
  });

  it("doesn't run a minimum that nothing would apply", async () => {
    await mount();
    await tap(buttons("More options")[0]);
    await set("bulk-min", "100");
    await tap(buttons("Make 3 photos")[0]);
    expect(h.files).not.toHaveBeenCalled();
    expect(box.querySelector('[role="alert"]')!.textContent).toContain("A minimum needs a target size too");
    expect(scrolled.at(-1)!.contains(box.querySelector('[role="alert"]'))).toBe(true);
  });

  it("keeps the space of files that went, so the box being typed in stays put", async () => {
    await mount();
    await tap(buttons("50 KB")[0]);
    await tap(buttons("More options")[0]);
    await set("bulk-min", "2");
    expect(buttons("as ZIP")).toHaveLength(0);
    expect(box.textContent).toContain("You changed something, so the earlier files are gone.");
    await tap(buttons("50 KB")[0]);
    expect(box.textContent).not.toContain("You changed something");
    // A size that can't work with that minimum takes them away as well.
    await set("bulk-max", "1");
    expect(buttons("as ZIP")).toHaveLength(0);
    expect(buttons("Make them")).toHaveLength(0);
  });

  it("says that a stopped PDF was not made, and keeps the keyboard's place", async () => {
    h.pdf.mockImplementation((_f, _s, _p, signal: AbortSignal) =>
      new Promise((r) => signal.addEventListener("abort", () => r({ blob: null, pages: 0, ok: false, problem: null, qualityReduced: false, skipped: [], prepareFailed: [] }))));
    await mount();
    await tap(buttons("More options")[0]);
    await set("bulk-output", "pdf");
    await tap(buttons("500 KB")[0]);
    await tap(buttons("Stop")[0]);
    expect(box.textContent).toContain("Stopped. No PDF was made.");
    expect(document.activeElement).toBe(buttons("100 KB")[0]);
  });

  it("doesn't put the keyboard on a size when it opens", async () => {
    await mount();
    expect(document.activeElement).toBe(document.body);
    await tap(buttons("50 KB")[0]);
    expect(document.activeElement).toBe(buttons("Download all as ZIP")[0]);
  });

  it("doesn't speak of earlier files when a run made none", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.files.mockRejectedValue(new Error("crash"));
    await mount();
    await tap(buttons("50 KB")[0]);
    expect(box.querySelector('[role="alert"]')!.textContent).toContain("Something went wrong");
    expect(box.textContent).not.toContain("earlier files");
  });

  it("brings the same error onto the screen again on a second press", async () => {
    await mount();
    await tap(buttons("Compress to size")[0]);
    const seen = scrolled.length;
    await tap(buttons("Compress to size")[0]);
    expect(scrolled.length).toBeGreaterThan(seen);
  });

  it("can be stopped", async () => {
    let signal: AbortSignal | undefined;
    h.files.mockImplementation((_f, _s, _p, s) => { signal = s; return new Promise(() => {}); });
    await mount();
    await tap(buttons("50 KB")[0]);
    expect(buttons("50 KB")[0].disabled).toBe(true);
    await tap(buttons("Stop")[0]);
    expect(signal!.aborted).toBe(true);
  });

  it("never says done or all when it was stopped", async () => {
    finish([made(0), made(1)]);
    await mount();
    await tap(buttons("50 KB")[0]);
    expect(box.textContent).toContain("Stopped: 2 of 3 photos made, all under 50 KB");
    expect(box.textContent).not.toContain("Done");
    expect(buttons("Download 2 as ZIP")).toHaveLength(1);
    expect(box.querySelector("p.sr-only")!.textContent).toContain("Stopped: 2 of 3");
  });

  it("takes the files away when a setting they were made without changes", async () => {
    await mount();
    await tap(buttons("50 KB")[0]);
    await tap(buttons("More options")[0]);
    await set("bulk-size", "pixels");
    expect(box.textContent).not.toContain("Done");
    expect(buttons("as ZIP")).toHaveLength(0);
    await set("bulk-size", "original");
    await tap(buttons("50 KB")[0]);
    await set("bulk-preset", "one-pdf");
    expect(buttons("as ZIP")).toHaveLength(0);
  });

  it("takes them away when the next size can't be run", async () => {
    await mount();
    await tap(buttons("More options")[0]);
    await set("bulk-min", "30");
    await tap(buttons("100 KB")[0]);
    expect(box.textContent).toContain("Done: all 3 photos between 30 and 100 KB");
    await tap(buttons("20 KB")[0]);
    expect(box.textContent).toContain("The minimum must be smaller than the maximum.");
    expect(box.textContent).not.toContain("Done");
    expect(buttons("as ZIP")).toHaveLength(0);
  });

  it("says before the download that a photo lost pixels nobody asked it to lose", async () => {
    finish([made(0), made(1, { shrunkFrom: { width: 6000, height: 4500 } }), made(2)]);
    await mount();
    await tap(buttons("More options")[0]);
    await set("bulk-output", "webp");
    await tap(buttons("Make 3 photos")[0]);
    const text = box.textContent!;
    expect(text).toContain("Done: all 3 photos ready");
    expect(text.indexOf("1 has fewer pixels than your original")).toBeGreaterThan(-1);
    expect(text.indexOf("1 has fewer pixels")).toBeLessThan(text.indexOf("Download all as ZIP"));
  });

  it("says before the download that edges were cut, and shows those photos larger", async () => {
    finish([made(0, { cropped: true, thumbUrl: "blob:t" }), made(1), made(2, { cropped: true })]);
    await mount();
    await tap(buttons("50 KB")[0]);
    const text = box.textContent!;
    expect(text).toContain("2 photos had their edges cut to make this shape. Check them before you use them. If a head is cut");
    expect(text.indexOf("edges cut to make")).toBeLessThan(text.indexOf("Download all as ZIP"));
    expect(text.match(/ · edges cut/g)).toHaveLength(2);
    expect(box.querySelector('img[src="blob:t"]')!.parentElement!.className).toContain("h-24");
  });

  it("remembers the size downloaded for the next visit, as a number only", async () => {
    localStorage.clear();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    finish([made(0)]);
    await mount({ simple: true, files: [photos[0]] });
    await tap(buttons("100 KB")[0]);
    expect(localStorage.getItem("ep:last-kb")).toBeNull();
    await tap(buttons("Download JPG")[0]);
    expect(localStorage.getItem("ep:last-kb")).toBe("100");
    vi.restoreAllMocks();
  });

  it("is not used by the converter or the background page", async () => {
    await mount({ formatFirst: true });
    expect(box.textContent).not.toContain("What size do you need");
    expect(box.querySelector("#bulk-output")).not.toBeNull();
    expect(buttons("Process 3 images")).toHaveLength(1);
  });
});

// Good photos were "unreadable", with advice to export them again (30 Dec 2026).
describe("BulkTool: a lost connection", () => {
  const lost = (i: number) => made(i, { ok: false, blob: null, bytes: 0, problem: CONNECTION_LOST });

  it.each([{ simple: true }, { formatFirst: true }])("is said once, with a button that tries again (%o)", async (layout) => {
    finish([lost(0), lost(1), lost(2)]);
    await mount(layout);
    await tap(buttons("simple" in layout ? "50 KB" : "Process 3 images")[0]);
    expect(box.textContent!.split(CONNECTION_LOST)).toHaveLength(2);
    expect(box.textContent).not.toMatch(/Couldn't make any|0 of 3/);
    finish([made(0), made(1), made(2)]);
    await tap(buttons("Try again")[0]);
    expect(h.files.mock.calls[1][1]).toEqual(h.files.mock.calls[0][1]);
    expect(box.textContent).not.toContain(CONNECTION_LOST);
    expect(buttons("Download all as ZIP")).toHaveLength(1);
  });

  it("is said under the one photo that needed it", async () => {
    finish([made(0), lost(1), made(2)]);
    await mount();
    await tap(buttons("50 KB")[0]);
    expect(box.textContent).toContain("Done: 2 of 3 photos under 50 KB");
    expect(box.textContent!.split(CONNECTION_LOST)).toHaveLength(2);
  });

  it("is said when the PDF maker didn't load", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.pdf.mockRejectedValue(Object.assign(new Error("Loading chunk 7 failed."), { name: "ChunkLoadError" }));
    await mount({ formatFirst: true });
    await set("bulk-output", "pdf");
    await tap(buttons("Make one PDF")[0]);
    expect(box.textContent).toContain(CONNECTION_LOST);
    expect(buttons("Try again")).toHaveLength(1);
    vi.restoreAllMocks();
  });
});

describe("BulkTool: the converter", () => {
  const convert = (files = photos) =>
    act(async () => root.render(<BulkTool files={files} onExit={() => {}} formatFirst />));
  const saved = () => {
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
    return names;
  };
  afterEach(() => vi.restoreAllMocks());

  it("asks for the format, with the button right after it and the rest closed", async () => {
    await convert();
    expect([...box.querySelectorAll('select, input:not([type="file"])')].map((e) => e.id)).toEqual(["bulk-output"]);
    expect(before(box.querySelector("#bulk-output")!, buttons("Process 3 images")[0])).toBe(true);
    await tap(buttons("More options")[0]);
    expect(box.querySelector("#bulk-max")).not.toBeNull();
    expect(box.querySelector("#bulk-dpi")).not.toBeNull();
  });

  const downloads = () => [...box.querySelectorAll<HTMLElement>("button")].filter(
    (b) => /^Download/.test(b.getAttribute("aria-label") ?? b.textContent!) && !b.classList.contains("invisible"),
  );

  // With PNG chosen, or 50 KB typed, Download saved the JPG made before (30 Dec 2026).
  it.each([
    ["bulk-output", "png", "jpeg"],
    ["bulk-max", "50", ""],
  ])("offers no old file once %s is %s, and gives it back with its own setting", async (id, changed, made) => {
    await convert();
    await tap(buttons("More options")[0]);
    await tap(buttons("Process 3 images")[0]);
    expect(downloads()).toHaveLength(4);
    await set(id, changed);
    expect(downloads()).toEqual([]);
    expect(box.textContent).toContain("You changed a setting, so these files are out of date.");
    await set(id, made);
    expect(downloads()).toHaveLength(4);
    expect(box.textContent).not.toContain("out of date");
    await set(id, changed);
    await tap(buttons("Make them again")[0]);
    expect(downloads()).toHaveLength(4);
    expect(h.files).toHaveBeenCalledTimes(2);
    expect(sent()).toMatchObject(id === "bulk-max" ? { maxKb: 50 } : { format: "png" });
  });

  // Unreadable words counted as an empty box, so the files came back under them (30 Dec 2026).
  it("offers no old file beside a size it can't read", async () => {
    await convert();
    await tap(buttons("More options")[0]);
    await tap(buttons("Process 3 images")[0]);
    await set("bulk-max", "abc");
    expect(downloads()).toEqual([]);
  });

  it("offers no old PDF either", async () => {
    h.pdf.mockResolvedValue({ blob: new Blob(["x"]), pages: 3, ok: true, problem: null, skipped: [], prepareFailed: [], qualityReduced: false });
    await convert();
    await tap(buttons("More options")[0]);
    await set("bulk-output", "pdf");
    await tap(buttons("Make one PDF")[0]);
    expect(buttons("Download the PDF")).toHaveLength(1);
    await set("bulk-max", "500");
    expect(buttons("Download the PDF")).toHaveLength(0);
    expect(box.textContent).toContain("You changed a setting, so this file is out of date.");
    await tap(buttons("Make it again")[0]);
    expect(buttons("Download the PDF")).toHaveLength(1);
  });

  it("reads 2 MB in the minimum box as in the box beside it", async () => {
    await convert();
    await tap(buttons("More options")[0]);
    await set("bulk-min", "2 MB");
    await leave("bulk-min");
    expect(box.querySelector<HTMLInputElement>("#bulk-min")!.value).toBe("2000");
    await tap(buttons("Process 3 images")[0]);
    expect(sent()).toMatchObject({ minKb: 2000 });
  });

  it("brings the download onto the screen when it is ready, and puts the keyboard there", async () => {
    await act(async () => root.render(<BulkTool files={photos} onExit={() => {}} formatFirst pickedAt={performance.now()} />));
    buttons("Process 3 images")[0].focus();
    await tap(buttons("Process 3 images")[0]);
    expect(scrolled.at(-1)!.textContent).toMatch(/^3 of 3 ready.*Download all as ZIP$/);
    expect(document.activeElement).toBe(buttons("Download all as ZIP")[0]);
  });

  it("says when edges were cut", async () => {
    finish([made(0, { cropped: true })]);
    await convert([photos[0]]);
    await tap(buttons("Process 1 image")[0]);
    expect(box.textContent).toContain("1 photo had its edges cut to make this shape. Check it before you use it.");
  });

  it("saves one photo as a photo, not a ZIP", async () => {
    finish([made(0)]);
    const names = saved();
    await convert([photos[0]]);
    await tap(buttons("Process 1 image")[0]);
    expect(box.textContent).not.toContain("ZIP");
    await tap(buttons("Download JPG")[0]);
    expect(names).toEqual(["a.jpg"]);
  });
});

describe("describeBulk", () => {
  const run = (total: number, passed: number) => ({ total, passed, failed: total - passed, bytes: 1 });

  it.each([
    [run(7, 7), 7, 50, null, true, "Done: all 7 photos under 50 KB"],
    [run(1, 1), 1, 50, null, true, "Done: 1 photo under 50 KB"],
    [run(3, 3), 3, null, null, true, "Done: all 3 photos ready"],
    [run(3, 2), 3, 50, 20, false, "Done: 2 of 3 photos between 20 and 50 KB"],
    [run(2, 0), 2, 20, null, false, "Couldn't make any of the 2 photos under 20 KB"],
    [run(1, 0), 1, 20, null, false, "Couldn't make this photo under 20 KB"],
    [run(1, 1), 7, 50, null, false, "Stopped: 1 of 7 photos made, under 50 KB"],
    [run(1, 0), 7, 50, null, false, "Stopped: 0 of 7 photos made"],
  ])("%o of %i chosen", (summary, chosen, maxKb, minKb, ok, text) => {
    expect(describeBulk(summary, chosen, maxKb, minKb)).toEqual({ ok, text });
  });
});
