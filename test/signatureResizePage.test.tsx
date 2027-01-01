/**
 * The signature resizer from the visitor's side: which file is offered first,
 * what it says about the signature, and that an exam's settings are that
 * exam's and nothing else. The pixel work is replaced by stand-ins.
 */
import fs from "node:fs";
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  source: null as unknown,
  read: vi.fn(),
  cut: vi.fn(),
  reading: {} as Record<string, unknown>,
  jpg: vi.fn(),
  png: vi.fn(),
  save: vi.fn(),
  handOver: null as null | (() => Promise<Blob>),
  box: { x: 0, y: 0, width: 300, height: 90 },
}));
vi.mock("@/components/tools/ImageToolShell", () => ({
  ImageToolShell: ({ children }: { children: (s: unknown) => React.ReactNode }) => <>{h.source ? children(h.source) : null}</>,
  PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/site/WorkflowNextSteps", () => ({
  WorkflowNextSteps: ({ strayMarks, getBlob }: { strayMarks?: boolean; getBlob: () => Promise<Blob> }) => {
    h.handOver = getBlob;
    return <p>next steps{strayMarks && ", other marks"}</p>;
  },
}));
vi.mock("@/lib/signatureRead", () => ({ readSignature: h.read }));
vi.mock("@/lib/download", () => ({ downloadBlob: h.save }));
vi.mock("@/lib/padBytes", () => ({ padBlobToMin: async (_b: Blob, n: number) => new Blob([new Uint8Array(n)]) }));
vi.mock("@/lib/compress", async (orig) => ({ ...(await orig<object>()), compressToCap: h.jpg }));
vi.mock("@/lib/imaging", async (orig) => ({
  ...(await orig<object>()),
  fitToExactFrame: async (_c: unknown, width: number, height: number) => Object.assign(document.createElement("canvas"), { width, height }),
  picaResizeTo: async (_c: unknown, width: number, height: number) => Object.assign(document.createElement("canvas"), { width, height }),
  pngUnderKb: h.png,
}));
vi.mock("@/lib/signature", async (orig) => ({
  ...(await orig<object>()),
  trimToContent: () => ({ canvas: Object.assign(document.createElement("canvas"), { width: h.box.width, height: h.box.height }), bbox: h.box }),
  alphaRowHits: () => [],
}));

import { SignatureWorkflowTool } from "@/components/tools/SignatureWorkflowTool";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const photo = (n: number) => ({ image: {}, size: { width: 400, height: 200 }, url: `blob:${n}`, pickedAt: n, file: new File(["x"], "s.png") });

beforeEach(() => {
  h.source = photo(1);
  h.box = { x: 0, y: 0, width: 300, height: 90 };
  h.cut.mockReset().mockImplementation(() => Object.assign(document.createElement("canvas"), { width: 400, height: 200 }));
  h.reading = { empty: false, faint: false, strokesLost: false, looksLikePhoto: false, cut: h.cut, colourOf: () => "black", strayMarksIn: () => false, sideways: (ink: HTMLCanvasElement) => ink.height > ink.width };
  h.read.mockReset().mockImplementation(() => h.reading);
  const file = (kb: number) => new Blob([new Uint8Array(kb * 1000 - 12)]);
  h.jpg.mockReset().mockImplementation(async (c: HTMLCanvasElement, kb: number) => ({ blob: file(kb), width: c.width, height: c.height, underCap: true }));
  h.png.mockReset().mockImplementation(async (canvas: HTMLCanvasElement, kb: number) => ({ canvas, blob: file(kb), underCap: true }));
  h.save.mockReset();
  vi.stubGlobal("createImageBitmap", async () => ({}));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => new Proxy({}, { get: () => () => {}, set: () => true })) as never);
  HTMLCanvasElement.prototype.toBlob = function (done) { done(new Blob(["x"])); };
  HTMLElement.prototype.scrollIntoView = () => {};
  HTMLCanvasElement.prototype.toDataURL = () => "data:image/png;base64,AA";
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const show = async (props: object = {}) => {
  await act(async () => root.render(<SignatureWorkflowTool defaultTab="resize" defaultFormat="jpeg" {...props} />));
  await wait(300);
};
const button = (name: RegExp) => [...box.querySelectorAll("button")].find((b) => name.test(b.textContent!.trim()))!;
const press = async (name: RegExp) => {
  await act(async () => { button(name).focus(); button(name).click(); });
  await wait(300);
};
const pick = async (key: string) => {
  const list = box.querySelector("select")!;
  await act(async () => { list.value = key; list.dispatchEvent(new Event("change", { bubbles: true })); });
  await wait(300);
};
const slide = async (kb: number) => {
  const el = box.querySelector<HTMLInputElement>("#sig-resize-target-kb")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, String(kb));
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await wait(300);
};
const saved = async () => {
  await press(/^Download/);
  const [blob, name] = h.save.mock.calls.at(-1)!;
  return { name, bytes: (blob as Blob).size };
};

it("offers a white JPG first on the resize page, and a PNG one tap away", async () => {
  expect(fs.readFileSync("app/tools/signature-resize/page.tsx", "utf8")).toContain('defaultFormat="jpeg"');
  await show();
  expect(await saved()).toEqual({ name: "signature-processed.jpg", bytes: 19_988 });
  await press(/^PNG/);
  // The keyboard stays where it was while the new file is made.
  expect(document.activeElement).toBe(button(/^PNG/));
  expect(await saved()).toEqual({ name: "signature-processed.png", bytes: 19_988 });
  // It may shrink to 200 px to meet the limit, however large the photo was.
  h.box = { x: 0, y: 0, width: 2000, height: 300 };
  h.source = photo(2);
  await show();
  await press(/^PNG/);
  expect(h.png.mock.calls.at(-1)!.slice(1)).toEqual([20, 0.1]);
});

// Coming from a finished photo further down the page, the shortest way up stopped at Download:
// the picture and "Is your signature sideways?" were above a phone's screen (30 Dec 2026).
it("brings the picture onto the screen with Download, from above it or from below", async () => {
  const arrive = async (top: number) => {
    h.source = photo(performance.now());
    await show();
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ top } as DOMRect);
    const ways: unknown[] = [];
    HTMLElement.prototype.scrollIntoView = function (way) { ways.push(way); };
    await act(async () => { box.querySelector('img[alt="Processed signature preview"]')!.dispatchEvent(new Event("load")); });
    return ways;
  };
  expect(await arrive(-150)).toEqual([{ block: "end" }]);
  // Already on the screen: it moves only if Download isn't.
  expect(await arrive(200)).toEqual([{ block: "nearest" }]);
});

// With blue ink a tap on IBPS or RRB left 32 px between Download and the ad (31 Dec 2026).
it("shows Download with room for the ink note above it and the ad below", async () => {
  await show();
  const row = button(/^Download/).parentElement!;
  const room = 4 * Number(row.className.match(/scroll-mb-(\d+)/)![1]);
  const [ad, note, clear] = [60, 68, 48];
  expect(room - ad - note).toBeGreaterThanOrEqual(clear);
});

it("opens the row of exams at the one that is set", async () => {
  vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function (this: HTMLElement) {
    return this.tagName === "BUTTON" ? 388 : 20;
  });
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(120);
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(320);
  await show({ defaultPresetKey: "upsc" });
  expect(button(/^UPSC/).parentElement!.scrollLeft).toBe(268);
});

it("takes the page's name for the file where no exam gives one", async () => {
  await show({ lockLimits: true, downloadName: "pan-signature" });
  expect((await saved()).name).toBe("pan-signature.jpg");
});

it("puts the exams between the picture and Download", async () => {
  await show();
  const after = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  const picture = box.querySelector('img[alt="Processed signature preview"]')!;
  expect(after(picture, button(/^SSC/))).toBe(true);
  expect(after(button(/^SSC/), button(/^Download/))).toBe(true);
  expect(after(button(/^Download/), [...box.querySelectorAll("p")].find((p) => p.textContent === "next steps")!)).toBe(true);
});

it("makes the file once for each exam tapped, from the ink already cut out", async () => {
  await show();
  const before = h.jpg.mock.calls.length;
  await press(/^UPSC/);
  expect(h.jpg.mock.calls.length).toBe(before + 1);
  expect([h.read.mock.calls.length, h.cut.mock.calls.length]).toEqual([1, 1]);
  expect(await saved()).toEqual({ name: "signature.jpg", bytes: 99_988 });
  await press(/^SSC/);
  expect((await saved()).name).toBe("ssc-signature.jpg");
});

it("leaves nothing of the last exam's size, and lists only exams that take a signature", async () => {
  await show();
  await pick("driving-licence");
  expect(box.textContent).toContain("After · 256×64px");
  await pick("passport-seva");
  expect(box.textContent).toContain("After · 300×90px");
  expect((await saved()).bytes).toBe(99_988);
  const listed = [...box.querySelectorAll("option")].map((o) => o.value);
  expect(listed).toContain("hpsc");
  expect(listed.filter((k) => ["voter-id", "ds160", "navy-agniveer"].includes(k))).toEqual([]);
  await pick("");
  expect((await saved()).bytes).toBe(19_988);
});

it("says so when the file no longer fits the exam, and puts it right in one tap", async () => {
  await show();
  await press(/^SSC/);
  expect(box.textContent).not.toContain("This file is different");
  await slide(40);
  expect(box.textContent).toContain("SSC: the signature must be 10 to 20 KB. This file is different.");
  expect(button(/^Download/).disabled).toBe(false);
  await press(/^Use SSC settings/);
  // The button is gone, the keyboard isn't back at the top of the page.
  expect(document.activeElement!.contains(button(/^Download/))).toBe(true);
  expect(document.activeElement).not.toBe(document.body);
  expect(box.textContent).not.toContain("This file is different");
  expect((await saved()).bytes).toBe(19_988);
});

it("doesn't measure the last file by the next exam while the new one is made", async () => {
  h.reading.colourOf = () => "blue";
  await show();
  await press(/^SSC/);
  let finish = () => {};
  h.jpg.mockImplementationOnce((c: HTMLCanvasElement, kb: number) => new Promise((done) => {
    finish = () => done({ blob: new Blob([new Uint8Array(kb * 1000)]), width: c.width, height: c.height, underCap: true });
  }));
  await press(/^IBPS/);
  expect(button(/^Download/).disabled).toBe(true);
  expect(box.textContent).not.toContain("This file is different");
  expect(box.textContent).not.toContain("IBPS Exams: sign in");
  await act(async () => finish());
  await wait(50);
  expect(button(/^Download/).disabled).toBe(false);
  expect(box.textContent).toContain("IBPS Exams: sign in");
  expect(box.textContent).not.toContain("This file is different");
});

it("warns of ink the exam doesn't take, only when the colour is clear, and still lets it be saved", async () => {
  h.reading.colourOf = () => "blue";
  await show();
  expect(box.textContent).not.toContain("ink");
  await press(/^IBPS/);
  expect(box.textContent).toContain("IBPS Exams: sign in black ink. This looks blue. Sign again with a black pen.");
  expect(button(/^Download/).disabled).toBe(false);
  await pick("tnpsc");
  expect(box.textContent).not.toContain("Sign again");
});

it("only names the ink when the colour can't be told, and says nothing about black", async () => {
  h.reading.colourOf = () => null;
  await show();
  await press(/^IBPS/);
  expect(box.textContent).toContain("IBPS Exams: sign in black ink.");
  expect(box.textContent).not.toContain("This looks");
});

it("shows the note on ink under the exam buttons, so they stay under the finger", async () => {
  h.reading.colourOf = () => "blue";
  await show();
  await press(/^RRB/);
  const note = [...box.querySelectorAll("[role=status]")].find((n) => n.textContent!.includes("black pen"))!;
  expect(button(/^UPSC/).compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it("says nothing about black ink", async () => {
  await show();
  await press(/^IBPS/);
  expect(box.textContent).not.toContain("sign in");
});

it("questions a photo of a person, but doesn't block it", async () => {
  h.reading.looksLikePhoto = true;
  h.reading.faint = true;
  await show({ defaultPresetKey: "ssc" });
  expect(box.textContent).toContain("This looks like a photo, not a signature.");
  expect(box.textContent).not.toContain("faint");
  expect(button(/^Download/).disabled).toBe(false);
});

it("offers the eraser when something else is in the picture", async () => {
  h.reading.strayMarksIn = () => true;
  const shown = vi.fn();
  await show();
  HTMLElement.prototype.scrollIntoView = function () { shown(this); };
  // The Exam Kit is told too: in the small file it couldn't see them.
  expect(box.textContent).toContain("next steps, other marks");
  await press(/^Rub them out/);
  // On a phone the picture was above the screen by then.
  const picture = box.querySelector('img[alt="Processed signature preview"]')!;
  expect(shown.mock.calls.some(([el]) => el.contains(picture))).toBe(true);
  expect(box.textContent).toContain("Drag on the After image");
  expect(box.querySelector("#sig-eraser-toggle")!.textContent).toBe("Active");
});

it("turns the picture, and asks only while it stands on end", async () => {
  await show();
  expect(box.textContent).not.toContain("sideways");
  await press(/^Turn$/);
  expect(h.read.mock.calls.at(-1)![1]).toEqual({ width: 200, height: 400 });
  expect(box.textContent).toContain("Before · 200×400px");
  await press(/^Turn$/);
  expect(h.read.mock.calls.at(-1)![1]).toEqual({ width: 400, height: 200 });

  h.source = photo(2);
  h.box = { x: 0, y: 0, width: 60, height: 180 };
  await show();
  expect(box.textContent).toContain("Is your signature sideways?");
  h.box = { x: 0, y: 0, width: 180, height: 60 };
  const shown = vi.fn();
  HTMLElement.prototype.scrollIntoView = function () { shown(this); };
  await press(/^Turn it$/);
  // The next question is about the picture, which was half above a phone's screen.
  expect(shown).toHaveBeenCalledWith(box.querySelector('img[alt="Processed signature preview"]'));
  expect(box.textContent).not.toContain("sideways");
  // One way in two it is upside down now, and "Turn" had scrolled off a phone's screen.
  const place = button(/^Turn it over$/).closest('[role="status"]')!;
  expect(place.textContent).toContain("Is it upside down now?");
  h.read.mockClear();
  await press(/^Turn it over$/);
  expect(h.read.mock.calls.at(-1)![1]).toEqual({ width: 200, height: 400 });
  expect(box.textContent).toContain("Is it upside down now?");
  // The next photo starts afresh.
  h.source = photo(3);
  await show();
  expect(box.textContent).not.toContain("upside down");
});

it("asks whether a sheet of three is sideways, not to sign again", async () => {
  h.reading.sideways = vi.fn((_: unknown, copies?: number) => copies === 3);
  await show({ defaultPresetKey: "upsc" });
  expect(box.textContent).toContain("Is your sheet sideways?");
  expect(box.textContent).not.toContain("Sign 3 times");
  // Turned, and still not three: now it is said.
  h.reading.sideways = () => false;
  await press(/^Turn it$/);
  expect(box.textContent).not.toContain("sideways");
  expect(box.textContent).toContain("Sign 3 times");
});

it("shows that it is at work before it reads the turned picture", async () => {
  await show();
  h.read.mockClear();
  await act(async () => button(/^Turn$/).click());
  expect(h.read).not.toHaveBeenCalled();
  expect(box.textContent).toContain("Processing signature…");
  await wait(300);
  expect(h.read).toHaveBeenCalledTimes(1);
});

it("crops the next photo for a kept exam as it did the first, on a page that doesn't crop", async () => {
  await show({ defaultTab: "clean", autoCropDefault: false, keepFullSize: true });
  expect(box.textContent).toContain("After · 400×200px");
  await press(/^SSC/);
  expect(box.textContent).toContain("After · 300×100px");
  h.source = photo(2);
  await show({ defaultTab: "clean", autoCropDefault: false, keepFullSize: true });
  expect(box.textContent).toContain("After · 300×100px");
});

it("keeps the exam for the next photo", async () => {
  await show();
  await press(/^RRB/);
  // "New image" takes the picture away before the next one comes.
  h.source = null;
  await show();
  h.source = photo(2);
  await show();
  expect(button(/^RRB/).getAttribute("aria-pressed")).toBe("true");
  expect(box.textContent).toContain("After · 140×60px");
});

it("tells a lost connection from a bad photo, and tries again", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.read.mockImplementationOnce(() => { throw new Error("Loading chunk 12 failed"); });
  await show();
  expect(box.textContent).toContain("Check your connection and try again. This isn't a problem with your file.");
  expect(box.querySelector("#sig-download")).toBeNull();
  // Said first, not under an empty frame that fills a phone.
  expect(box.textContent).not.toContain("No preview available");
  await press(/^Try again$/);
  expect(box.textContent).not.toContain("Check your connection");
  expect(button(/^Download/).disabled).toBe(false);
});

// On an exam's page the message was 320 px above a phone's screen, and after Try again
// Download was below it (30 Dec 2026).
it("brings a lost connection's message onto the screen, and Download after Try again", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.read.mockImplementation(() => { throw new Error("Loading chunk 12 failed"); });
  const shown: string[] = [];
  HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) { shown.push(this.textContent!.trim()); };
  h.source = photo(performance.now());
  await show();
  expect(shown).toEqual(["Try again"]);
  // Once: a page that moves by itself under a finger turns a scroll into a tap.
  await slide(30);
  await wait(300);
  expect(shown).toEqual(["Try again"]);
  h.read.mockImplementation(() => h.reading);
  await press(/^Try again$/);
  await act(async () => { box.querySelector('img[alt="Processed signature preview"]')!.dispatchEvent(new Event("load")); });
  expect(shown).toEqual(["Try again", "Download JPG"]);
});

it("leaves the page alone when the visitor has touched it since choosing", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.read.mockImplementation(() => { throw new Error("Loading chunk 12 failed"); });
  const shown = vi.fn();
  HTMLElement.prototype.scrollIntoView = shown;
  h.source = photo(performance.now());
  await act(async () => root.render(<SignatureWorkflowTool defaultTab="resize" />));
  window.dispatchEvent(new Event("wheel"));
  await wait(300);
  expect(button(/^Try again$/)).toBeDefined();
  expect(shown).not.toHaveBeenCalled();
});

// At 1024 to 1100 px the settings stood 50 px over the side ad (30 Dec 2026).
it("keeps the settings inside the page's column, whatever they need for themselves", async () => {
  await show();
  const tabs = box.querySelector("#sig-tab-resize")!.parentElement!;
  expect(tabs.className).not.toContain("overflow-x-auto");
  expect(tabs.closest(".grid")!.className).toContain("md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]");
});

// The Kit cut the ink out of the finished 140 × 60 file a second time, and a thin pen's
// strokes came out with gaps under a green receipt (31 Dec 2026).
it("sends the Exam Kit the clean signature in its full size, not the finished file", async () => {
  await show({ defaultPresetKey: "ibps" });
  const encoded: string[] = [];
  HTMLCanvasElement.prototype.toBlob = function (done, type) {
    encoded.push(`${this.width}×${this.height} ${type}`);
    done(new Blob(["x"]));
  };
  await h.handOver!();
  expect(box.textContent).toContain("140×60px");
  expect(encoded).toEqual(["300×90 image/png"]);
});
