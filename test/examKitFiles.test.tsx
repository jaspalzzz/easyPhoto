/**
 * The Exam Kit from the first file to Download (tester's findings of 30 Dec 2026): a file
 * for one exam arrived under another's name, SSC couldn't be finished without a photo it
 * doesn't take, and a sideways or blue signature passed with green ticks.
 */
import { readFileSync } from "node:fs";
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PortalSpec } from "@/lib/portalPresets";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Canvas = { width: number; height: number };
const h = vi.hoisted(() => ({
  photo: vi.fn(),
  signature: vi.fn(),
  cut: vi.fn(),
  measure: vi.fn(),
  behind: vi.fn(),
  preload: vi.fn(async () => {}),
  paint: vi.fn(async () => {}),
  save: vi.fn(),
  push: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: h.push, replace() {} }),
  usePathname: () => "/tools/exam-package/",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/download", () => ({ downloadBlob: h.save }));
vi.mock("@/lib/nextPaint", () => ({ nextPaint: h.paint }));
vi.mock("@/lib/measureFace", () => ({ measureFace: h.measure }));
vi.mock("@/lib/faceDetection", () => ({ loadFaceFinder: h.preload }));
vi.mock("@/lib/photoCheck", () => ({ lookBehind: h.behind }));
vi.mock("@/lib/examFiles", async (orig) => ({
  ...(await orig<object>()),
  cutExamPhoto: h.cut,
  makeExamPhoto: h.photo,
  makeExamSignature: h.signature,
}));

import { ExamPackageTool } from "@/components/tools/ExamPackageTool";
import { ExamSearchControls, ExamSearchProvider } from "@/components/tools/ExamSearch";
import { keepKitWork, kitWork } from "@/lib/kitWork";
import {
  clearExamWorkflowDraft,
  discardWorkflowPayload,
  getExamWorkflowDraft,
  setWorkflowPayload,
} from "@/lib/workflowHandoff";
import { siteAnswers } from "./helpers/siteAnswers";

/** 600 × 800 unless a test says otherwise. */
let picture = { width: 600, height: 800 };
class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  naturalWidth = 0;
  naturalHeight = 0;
  set src(_: string) {
    ({ width: this.naturalWidth, height: this.naturalHeight } = picture);
    queueMicrotask(() => this.onload?.());
  }
}

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const text = () => box.textContent!;
/** Without the copies that only keep a line's height. */
const seen = () => {
  const copy = box.cloneNode(true) as HTMLElement;
  copy.querySelectorAll(".invisible").forEach((e) => e.remove());
  return copy.textContent!;
};
const button = (name: string) => [...box.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(name));
const settle = (ms = 60) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
/** As a click does in a browser, it takes the focus along. */
const tap = async (name: string) => { await act(async () => { button(name)!.focus(); button(name)!.click(); }); await settle(); };
const add = async (name = "me.jpg") => {
  const input = box.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { configurable: true, value: [new File(["x"], name, { type: "image/jpeg" })] });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await settle();
};
const open = async () => { await act(async () => root.render(<ExamPackageTool />)); await settle(); };

const made = (spec: PortalSpec, kb: number, size: Canvas, more: object = {}) => ({
  blob: new Blob([new Uint8Array(kb * 1000)], { type: "image/jpeg" }), ...size, format: "jpg", compliant: true, ...more,
});
const photoFor = (spec: PortalSpec) =>
  made(spec, spec.photoLimitKb - 1, { width: spec.photoWidthPx ?? 600, height: spec.photoHeightPx ?? 800 });
const signatureFor = (more: object = {}) => (_: unknown, spec: PortalSpec) =>
  Promise.resolve(made(spec, spec.sigLimitKb! - 1, { width: spec.sigWidthPx ?? 300, height: spec.sigHeightPx ?? 100 }, more));

// The steps and the file maker load by themselves in the browser; here the first test would wait for them.
beforeAll(async () => { await Promise.all([import("@/components/tools/ExamPackageSteps"), import("@/lib/examPackageMake")]); });

beforeEach(() => {
  siteAnswers();
  picture = { width: 600, height: 800 };
  vi.stubGlobal("Image", FakeImage);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ fillRect() {}, drawImage() {}, setTransform() {} } as never);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  h.photo.mockReset().mockImplementation(async (_: Canvas, spec: PortalSpec) => photoFor(spec));
  h.signature.mockReset().mockImplementation(signatureFor());
  h.cut.mockReset().mockImplementation(async (canvas: Canvas) => ({ canvas, face: "found", cut: null }));
  h.measure.mockReset().mockResolvedValue({ state: "unavailable" });
  h.behind.mockReset().mockResolvedValue("white");
  h.preload.mockClear();
  h.paint.mockReset().mockResolvedValue(undefined);
  h.save.mockClear();
  clearExamWorkflowDraft();
  keepKitWork(null);
  discardWorkflowPayload();
  localStorage.clear();
  URL.createObjectURL = vi.fn(() => "blob:r");
  URL.revokeObjectURL = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const send = (kind: "photo" | "signature", more: { examId?: string; rememberForExamKit?: boolean } = { rememberForExamKit: true }) =>
  setWorkflowPayload(new Blob([kind], { type: "image/jpeg" }), `${kind}.jpg`, { kind, ...more });

describe("another exam chosen while a file is being made", () => {
  it.each(["photo", "signature"] as const)("never gets the %s made for the first one", async (kind) => {
    let finish!: () => void;
    h[kind].mockImplementationOnce((_: unknown, spec: PortalSpec) =>
      new Promise((r) => { finish = () => r(kind === "photo" ? photoFor(spec) : made(spec, 19, { width: 140, height: 60 })); }));
    await open();
    await tap("IBPS");
    await add();
    if (kind === "signature") { await tap("Next: signature"); await add(); }
    await tap("Back");
    if (kind === "signature") await tap("Back");
    await tap("PAN Card");
    await act(async () => finish());
    await settle();
    if (kind === "signature") { await add(); await tap("Next: signature"); }
    expect(box.querySelector(`img[alt="${kind}"]`)).toBeNull();
    expect(button(kind === "photo" ? "Next" : "Finish")).toBeUndefined();
    expect(text()).toContain(kind === "photo" ? "Upload your passport-style photo" : "Upload a scan/photo of your signature");
  });

  it("the work goes on when the visitor comes back to the same exam", async () => {
    let finish!: () => void;
    h.photo.mockImplementationOnce((_: unknown, spec: PortalSpec) => new Promise((r) => { finish = () => r(photoFor(spec)); }));
    await open();
    await tap("IBPS");
    await add();
    await tap("Back");
    await tap("IBPS");
    await act(async () => finish());
    await settle();
    expect(button("Next: signature")!.disabled).toBe(false);
  });
});

describe("exams whose form takes the photo live", () => {
  it.each([["SSC", "ssc"], ["RRB", "rrb"], ["UP Police", "up-police"]])("%s needs the signature alone", async (name, id) => {
    h.signature.mockImplementation(signatureFor({ inkColour: "black" }));
    await open();
    await tap(name);
    expect(text()).toContain("Upload a scan/photo of your signature");
    expect(text()).toContain("you don't need a photo file");
    await add();
    await tap("Finish");
    expect(text()).toContain("No measurable issues detected");
    expect(text()).toContain("Signature size");
    // The photo limit is ours, not published by these exams.
    expect(text()).not.toMatch(/photo size|20–50 KB/i);
    await tap("Download signature");
    expect(h.save.mock.calls[0][1]).toBe(`${id}-signature.jpg`);
  });

  it("still makes a spare photo for who wants one, without judging it", async () => {
    await open();
    await tap("SSC");
    await add();
    await tap("Add a spare photo");
    await add();
    await tap("Finish");
    expect(button("Download all as ZIP (photo + signature)")).toBeDefined();
    expect(text()).not.toMatch(/photo size|20–50 KB/i);
  });

  it("waits for a spare photo turned just before Finish, and never offers the old one", async () => {
    await open();
    await tap("SSC");
    await add();
    await tap("Add a spare photo");
    await add();
    let finish!: () => void;
    h.photo.mockImplementationOnce((_: unknown, spec: PortalSpec) =>
      new Promise((r) => { finish = () => r(made(spec, 49, { width: 800, height: 600 })); }));
    await tap("Turn");
    await tap("Back");
    await tap("Finish");
    expect(button("Photo only")).toBeUndefined();
    expect(text()).toContain("Making your photo…");
    await act(async () => finish());
    await settle();
    expect(button("Photo only")).toBeDefined();
    expect(text()).toContain("800×600px");
  });

  it("goes straight to Download with a signature brought from the exam's page", async () => {
    setWorkflowPayload(new Blob(["x"], { type: "image/jpeg" }), "ssc-signature.jpg", { kind: "signature", examId: "ssc", rememberForExamKit: true });
    await open();
    await settle();
    expect(button("Download signature")).toBeDefined();
  });

  it("no other exam can be finished without its photo", async () => {
    setWorkflowPayload(new Blob(["x"], { type: "image/jpeg" }), "s.jpg", { kind: "signature", examId: "ibps", rememberForExamKit: true });
    await open();
    await settle();
    expect(text()).toContain("Upload your passport-style photo");
    await add();
    await tap("Next: signature");
    // Kept, so nothing is asked for twice.
    expect(button("Finish")!.disabled).toBe(false);
  });
});

describe("a picture that lies on its side", () => {
  it.each(["photo", "signature"] as const)("%s can be turned, from the original", async (kind) => {
    await open();
    await tap("IBPS");
    await add();
    if (kind === "signature") { await tap("Next: signature"); await add(); }
    h.cut.mockClear();
    h.signature.mockClear();
    await tap("Turn");
    const seen = () => (kind === "photo" ? h.cut : h.signature).mock.calls.at(-1)![0] as Canvas;
    expect([seen().width, seen().height]).toEqual([800, 600]);
    await tap("Turn");
    expect([seen().width, seen().height]).toEqual([600, 800]);
  });

  it("Turn stays under the finger: the file's facts keep their place while it is made again", async () => {
    await open();
    await tap("SSC");
    await add();
    h.signature.mockReturnValue(new Promise(() => {}));
    await tap("Turn");
    expect(text()).toContain("Making your signature…");
    expect(text()).toContain("300×100px");
  });

  it("asks about a signature that seems to lie on its side, and says so on the receipt", async () => {
    h.signature.mockImplementation(signatureFor({ inkColour: "black", sideways: true }));
    await open();
    await tap("RRB");
    await add();
    expect(text()).toContain("Is your signature sideways?");
    await tap("Finish");
    expect(text()).not.toContain("No measurable issues");
    await tap("Back");
    h.signature.mockImplementation(signatureFor({ inkColour: "black" }));
    await tap("Turn it");
    expect(text()).not.toContain("sideways");
    // One way in two, it is upside down now.
    expect(text()).toContain("Is it upside down now?");
    // The button has gone: the next Tab goes on from the picture, not from the top of the page.
    expect(document.activeElement?.querySelector('img[alt="signature"]')).not.toBeNull();
    await tap("Finish");
    expect(text()).toContain("No measurable issues");
  });
});

it("turns a signature the other way up in one tap, from the same place", async () => {
  h.signature.mockImplementation(signatureFor({ inkColour: "black", sideways: true }));
  await open();
  await tap("RRB");
  await add();
  h.signature.mockImplementation(signatureFor({ inkColour: "black" }));
  await tap("Turn it");
  const seen = () => h.signature.mock.calls.at(-1)![0] as Canvas;
  expect([seen().width, seen().height]).toEqual([800, 600]);
  const made = h.signature.mock.calls.length;
  await tap("Turn it over");
  // Two quarter turns, and it stands as wide as before.
  expect(h.signature.mock.calls.length).toBeGreaterThan(made);
  expect([seen().width, seen().height]).toEqual([800, 600]);
  expect(text()).not.toContain("sideways");
  expect(text()).toContain("Is it upside down now?");
});

it("asks whether the sheet is sideways instead of asking to sign three times again", async () => {
  h.signature.mockImplementation(signatureFor({ inkColour: "black", sideways: true, stacked: 1 }));
  await open();
  await tap("UPSC");
  await add();
  await tap("Next: signature");
  expect(text()).toContain("needs your signature 3 times");
  await add("sheet.jpg");
  expect(text()).toContain("Is your sheet sideways?");
  expect(text()).not.toContain("needs your signature 3 times");
  h.signature.mockImplementation(signatureFor({ inkColour: "black", stacked: 3 }));
  await tap("Turn it");
  expect(text()).not.toContain("sideways");
  expect(text()).not.toContain("needs your signature 3 times");
});

it("says that the edge of the paper is still in the signature, beside the file and on the receipt", async () => {
  h.signature.mockImplementation(signatureFor({ inkColour: "black", strayMarks: true }));
  await open();
  await tap("RRB");
  await add();
  expect(text()).toContain("There are other marks in the picture. Take a new photo of only the paper.");
  await tap("Finish");
  expect(text()).toContain("other marks in the picture");
  expect(text()).not.toContain("No measurable issues");
});

// At 140 × 60 px the strips of table round a sheet are a pixel wide: the Kit passed the
// file with a green receipt, right after the signature tool had made it (30 Dec 2026).
it("still says so when the signature tool saw it, and the small file it sent looks fine", async () => {
  h.signature.mockImplementation(signatureFor({ inkColour: "black", strayMarks: false }));
  const sent = new Blob(["s"], { type: "image/jpeg" });
  setWorkflowPayload(sent, "prepared-signature.jpg", { kind: "signature", examId: "rrb", rememberForExamKit: true, strayMarks: true });
  await open();
  expect(text()).toContain("other marks in the picture");
  expect(text()).not.toContain("No measurable issues");
  await tap("Back");
  expect(text()).toContain("There are other marks in the picture. Take a new photo of only the paper.");
  // The visitor's next photo of it stands for itself.
  await add("again.jpg");
  expect(text()).not.toContain("other marks");
});

describe("a signature in the wrong ink", () => {
  it("is told of beside the file and on the receipt", async () => {
    h.signature.mockImplementation(signatureFor({ inkColour: "blue" }));
    await open();
    await tap("RRB");
    await add();
    expect(text()).toContain("RRB: sign in black ink. This looks blue. Sign again with a black pen.");
    await tap("Finish");
    expect(text()).toContain("looks blue (needs black)");
    expect(text()).not.toContain("No measurable issues");
  });

  it("is fine where the exam takes blue, or doesn't say", async () => {
    h.signature.mockImplementation(signatureFor({ inkColour: "blue" }));
    await open();
    await tap("SSC");
    await add();
    expect(text()).not.toMatch(/sign in|looks blue/i);
  });
});

describe("the PAN card's two agencies", () => {
  it("makes the files again to UTIITSL's sizes, and says whose they are", async () => {
    await open();
    await tap("PAN Card");
    expect(text()).toContain("Set to Protean. Applying through UTIITSL?");
    await add();
    await tap("Next: signature");
    await add();
    await tap("Back");
    await tap("Use UTIITSL sizes");
    expect(h.photo.mock.calls.at(-1)![1]).toMatchObject({ photoWidthPx: 213, photoHeightPx: 213, photoLimitKb: 30, dpi: 300 });
    expect(h.signature.mock.calls.at(-1)![1]).toMatchObject({ sigLimitKb: 60, sigWidthPx: undefined });
    expect(h.signature.mock.calls.at(-1)![2]).toEqual({ dpi: 600, blackInk: true });
    await tap("Next: signature");
    expect(text()).toContain("UTIITSL asks for a black-and-white signature, so the ink is made black.");
    await tap("Finish");
    expect(text()).toContain("Your PAN Card (UTIITSL) prepared files");
    expect(text()).toContain("(needs 213×213px)");
    expect(text()).not.toContain("Protean");
  });

  it("names Protean alone on files made to Protean's sizes, and keeps both after two taps", async () => {
    await open();
    await tap("PAN Card");
    await add();
    await tap("Next: signature");
    await add();
    await tap("Back");
    await act(async () => { button("Use UTIITSL sizes")!.click(); });
    await act(async () => { button("Use Protean sizes")!.click(); });
    await settle();
    await tap("Next: signature");
    await tap("Finish");
    expect(text()).toContain("Your PAN Card (Protean) prepared files");
    expect(text()).toContain("(needs 197×276px)");
    expect(text()).not.toContain("UTIITSL");
    expect(button("Download all as ZIP (photo + signature)")).toBeDefined();
  });
});

describe("the face", () => {
  it("fetches the finder when an exam that cuts the photo is chosen, not before", async () => {
    await open();
    expect(h.preload).not.toHaveBeenCalled();
    await tap("SSC");
    expect(h.preload).not.toHaveBeenCalled();
    await tap("Back");
    await tap("IBPS");
    expect(h.preload).toHaveBeenCalledTimes(1);
  });

  it("says what the wait is for", async () => {
    h.cut.mockReturnValue(new Promise(() => {}));
    await open();
    await tap("IBPS");
    await add();
    expect(text()).toContain("Finding your face…");
  });

  it.each([
    ["missing", "We couldn't find one full, clear face. If your whole head isn't in the picture, press Turn or Adjust crop.", "no single face found"],
    ["unchecked", "We couldn't check your face. If your whole head isn't in the picture, press Adjust crop.", "not checked"],
  ])("%s: never a clean pass, and the crop can be changed", async (face, note, row) => {
    h.cut.mockImplementation(async (canvas: Canvas) => ({ canvas, face, cut: null }));
    h.signature.mockImplementation(signatureFor({ inkColour: "black" }));
    await open();
    await tap("IBPS");
    await add();
    expect(text()).toContain(note);
    expect(button("Adjust crop")!.disabled).toBe(false);
    await tap("Next: signature");
    await add();
    await tap("Finish");
    expect(text()).toContain(row);
    expect(text()).not.toContain("No measurable issues");
  });

  it("offers a crop to a face found too late, and doesn't swap the file", async () => {
    let found!: (v: unknown) => void;
    h.cut.mockImplementation(async (canvas: Canvas) => ({ canvas, face: "unchecked", cut: null }));
    h.measure.mockReturnValue(new Promise((r) => { found = r; }));
    await open();
    await tap("IBPS");
    await add();
    await act(async () => found({ state: "measured", faces: 1, head: { left: 200, right: 400, top: 560, bottom: 780 } }));
    await settle();
    expect(h.photo).toHaveBeenCalledTimes(1);
    await tap("Crop to the face");
    expect(h.photo).toHaveBeenCalledTimes(2);
    expect(text()).not.toMatch(/face/);
  });

  it("UPSC: the share of the face is on the photo step, with a closer crop", async () => {
    h.measure.mockResolvedValueOnce({
      state: "measured", faces: 1, cut: false, coverage: 0.08, head: { left: 250, right: 350, top: 200, bottom: 340 },
    });
    await open();
    await tap("UPSC");
    await add();
    expect(text()).toContain("Your face fills about 8% of the photo. UPSC asks for 75% or more.");
    h.measure.mockResolvedValue({ state: "measured", faces: 1, cut: false, coverage: 0.8, head: { left: 0, right: 1, top: 0, bottom: 1 } });
    await tap("Crop closer");
    const cropped = h.photo.mock.calls.at(-1)![0] as Canvas;
    expect((100 * 140) / (cropped.width * cropped.height)).toBeGreaterThan(0.75);
    expect(button("Crop closer")).toBeUndefined();
  });
});

describe("a lost connection", () => {
  it.each(["photo", "signature"] as const)("isn't blamed on the %s, and can be tried again", async (kind) => {
    await open();
    await tap("IBPS");
    if (kind === "signature") { await add(); await tap("Next: signature"); }
    h[kind].mockRejectedValueOnce(Object.assign(new Error("Loading chunk 12 failed."), { name: "ChunkLoadError" }));
    await add();
    expect(text()).toContain("Check your connection and try again. This isn't a problem with your file.");
    await tap("Try again");
    expect(text()).not.toContain("connection");
    expect(box.querySelector(`img[alt="${kind}"]`)).not.toBeNull();
  });

  it("a damaged photo still gets its own words", async () => {
    h.photo.mockRejectedValueOnce(new Error("decode"));
    await open();
    await tap("IBPS");
    await add();
    expect(text()).toContain("This file can't be opened as a picture. Choose a JPG or PNG file.");
    expect(button("Try again")).toBeUndefined();
  });
});

describe("a file sent here by another tool", () => {
  it("is seen at once, before an exam is chosen, and is made for that exam", async () => {
    send("signature");
    await open();
    expect(text()).toContain("Your signature is here. Choose your exam below.");
    expect(vi.mocked(Element.prototype.scrollIntoView)).toHaveBeenCalled();
    await tap("IBPS");
    expect(text()).toMatch(/Your signature is here\. Now add your photo\.Download signature \([\d.]+ KB\)/);
    await tap("Download signature (");
    expect(h.save.mock.calls[0][1]).toBe("ibps-signature.jpg");
  });

  it("can be tried again where it is shown, when the connection was lost", async () => {
    h.signature.mockRejectedValueOnce(new Error("Failed to fetch"));
    send("signature");
    await open();
    await tap("IBPS");
    expect(text()).toContain("Check your connection and try again.");
    await tap("Try again");
    expect(text()).toContain("Your signature is here. Now add your photo.");
  });

  it("isn't lost when the first exam tapped was the wrong one", async () => {
    send("signature");
    await open();
    await tap("IBPS");
    await tap("Back");
    expect(text()).toContain("Your signature is here. Choose your exam below.");
    await tap("PAN Card");
    expect(h.signature.mock.calls.at(-1)![1]).toMatchObject({ id: "pan" });
    expect(text()).toContain("Now add your photo.");
  });

  it("opens its exam, without asking again", async () => {
    send("photo", { examId: "gate", rememberForExamKit: true });
    await act(async () => root.render(<ExamPackageTool />));
    expect(text()).not.toContain("Which exam or form");
    await settle();
    expect(text()).toContain("Your photo is here. Now add your signature.");
    expect(h.photo.mock.calls[0][1]).toMatchObject({ id: "gate" });
  });

  it("is shown large when there is something to look at", async () => {
    h.cut.mockImplementation(async (canvas: Canvas) => ({ canvas, face: "missing", cut: null }));
    send("photo", { examId: "ibps", rememberForExamKit: true });
    await open();
    expect(text()).toContain("We couldn't find one full, clear face.");
    expect(button("Adjust crop")).toBeDefined();
  });

  // The checker's "Fix it in the Exam Kit" went past the crop that fixes it, to the signature (31 Dec 2026).
  it.each([
    ["too small", { coverage: 0.27 }, true],
    ["one of two", { coverage: 0.8, faces: 2 }, true],
    ["large enough", { coverage: 0.8 }, false],
  ])("stays on the photo step when the face is %s for the form", async (_, face, stays) => {
    h.measure.mockResolvedValue({
      state: "measured", faces: 1, cut: false, head: { left: 200, right: 400, top: 200, bottom: 440 }, ...face,
    });
    send("photo", { examId: "cds", rememberForExamKit: true });
    await open();
    expect(!!button("Adjust crop")).toBe(stays);
    expect(!!button("Crop closer")).toBe(face.coverage < 0.75);
    expect(text().includes("Now add your signature.")).toBe(!stays);
    expect(h.measure).toHaveBeenCalledTimes(1);
  });

  // "Adjust crop" was pressed, and the page went on to the signature under the finger (31 Dec 2026).
  it.each(["Adjust crop", "Turn", "Replace"])("doesn't leave the photo step once %s was pressed there", async (name) => {
    let found!: (v: unknown) => void;
    h.measure.mockReturnValue(new Promise((r) => { found = r; }));
    send("photo", { examId: "cds", rememberForExamKit: true });
    await open();
    await act(async () => button(name)!.click());
    await act(async () => found({
      state: "measured", faces: 1, cut: false, coverage: 0.8, head: { left: 200, right: 400, top: 200, bottom: 440 },
    }));
    await settle();
    expect(text()).not.toContain("Now add your signature.");
  });

  // On a phone the measuring holds the page, and the browser hands a tap over only afterwards.
  it("hears a tap made while the page was busy measuring the face", async () => {
    let found!: (v: unknown) => void;
    h.measure.mockReturnValue(new Promise((r) => { found = r; }));
    send("photo", { examId: "cds", rememberForExamKit: true });
    await open();
    h.paint.mockImplementationOnce(async () => button("Turn")!.click());
    await act(async () => found({
      state: "measured", faces: 1, cut: false, coverage: 0.8, head: { left: 200, right: 400, top: 200, bottom: 440 },
    }));
    await settle();
    expect(text()).not.toContain("Now add your signature.");
  });

  it("stays on the photo step when the face can't be checked in time, and doesn't go on by itself later", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    let found!: (v: unknown) => void;
    h.measure.mockReturnValue(new Promise((r) => { found = r; }));
    send("photo", { examId: "cds", rememberForExamKit: true });
    try {
      await act(async () => root.render(<ExamPackageTool />));
      await wait(7_500);
      await act(async () => found({ state: "measured", faces: 1, cut: false, coverage: 0.8, head: {} }));
      await wait(100);
    } finally {
      vi.useRealTimers();
    }
    expect(text()).toContain("Your face fills about 80% of the photo.");
    expect(button("Next: signature")).toBeDefined();
  });

  it.each(["photo", "signature"] as const)("a %s sent without being kept for the Kit arrives too", async (kind) => {
    send(kind, { examId: "gate" });
    await open();
    expect(text()).toContain(`Your ${kind} is here`);
    expect(getExamWorkflowDraft()).toBeNull();
  });

  it("is asked an exam for when the Kit doesn't have the one it came with", async () => {
    send("photo", { examId: "no-such-exam", rememberForExamKit: true });
    await open();
    expect(text()).toContain("Your photo is here. Choose your exam below.");
    await tap("GATE");
    expect(h.photo.mock.calls.at(-1)![1]).toMatchObject({ id: "gate" });
  });

  it("the signature waits while name and date are added to the photo", async () => {
    await open();
    await tap("TNPSC");
    await add();
    await tap("Next: signature");
    await add("sign.jpg");
    await tap("Back");
    await tap("Add name & date to this photo");
    expect(h.push).toHaveBeenCalledWith("/tools/photo-with-name-date/");
    expect(getExamWorkflowDraft()).toMatchObject({ examId: "tnpsc", photo: { filename: "me.jpg" }, signature: { filename: "sign.jpg" } });
  });
});

/** The browser's Back or a link, without a new document. */
const leave = () => { act(() => root.unmount()); root = createRoot(box); };
const ZIP = "Download all as ZIP (photo + signature)";

// "Your signature is here. Now add your photo.", though the Kit had the photo a minute before (30 Dec 2026).
describe("files that come one after the other", () => {
  it.each([["photo", "signature"], ["signature", "photo"]] as const)("a %s, then a %s, for the same exam are both here", async (first, second) => {
    h.signature.mockImplementation(signatureFor({ inkColour: "black" }));
    send(first, { examId: "ibps", rememberForExamKit: true });
    await open();
    leave();
    send(second, { examId: "ibps", rememberForExamKit: true });
    await open();
    expect(button(ZIP)).toBeDefined();
  });

  it("a file for another exam comes alone", async () => {
    send("photo", { examId: "ibps", rememberForExamKit: true });
    await open();
    leave();
    send("signature", { examId: "gate", rememberForExamKit: true });
    await open();
    expect(text()).toContain("Your signature is here. Now add your photo.");
  });

  it("a second photo doesn't go to Download with the first one's signature unseen", async () => {
    send("photo", { examId: "ibps", rememberForExamKit: true });
    await open();
    await add("sign.jpg");
    leave();
    send("photo", { examId: "ibps", rememberForExamKit: true });
    await open();
    expect(button(ZIP)).toBeUndefined();
    expect(box.querySelector('img[alt="signature"]')).not.toBeNull();
    await tap("Finish");
    expect(button(ZIP)).toBeDefined();
  });

  it("starts anew once all was downloaded: the next photo is another person's", async () => {
    send("photo", { examId: "ibps", rememberForExamKit: true });
    await open();
    await add("sign.jpg");
    await tap("Finish");
    await tap("Photo only");
    expect(kitWork()?.saved).toBeFalsy();
    await tap("Signature only");
    leave();
    send("photo", { examId: "ibps", rememberForExamKit: true });
    await open();
    expect(text()).toContain("Your photo is here. Now add your signature.");
  });
});

// Back left the Kit, and Forward showed an empty one.
describe("coming back to the Exam Kit", () => {
  const AGAIN = "Use your last photo and signature again";
  const makeBoth = async () => {
    await open();
    await tap("IBPS");
    await add();
    await tap("Next: signature");
    await add("sign.jpg");
  };

  it("brings both files back in one tap, as they were left", async () => {
    await makeBoth();
    await tap("Turn");
    leave();
    vi.mocked(Element.prototype.scrollIntoView).mockClear();
    await open();
    expect(text()).toContain("Which exam or form");
    expect(vi.mocked(Element.prototype.scrollIntoView)).toHaveBeenCalled();
    await tap(AGAIN);
    expect(text()).toContain("Your IBPS Exams prepared files");
    expect(button(ZIP)).toBeDefined();
    expect(button(AGAIN)).toBeUndefined();
    const turned = h.signature.mock.calls.at(-1)![0] as Canvas;
    expect([turned.width, turned.height]).toEqual([800, 600]);
  });

  it("brings PAN files back to the agency they were made for", async () => {
    await open();
    await tap("PAN Card");
    await tap("Use UTIITSL sizes");
    await add();
    leave();
    await open();
    await tap("Use your last photo again");
    expect(h.photo.mock.calls.at(-1)![1]).toMatchObject({ photoWidthPx: 213 });
    expect(text()).toContain("PAN Card (UTIITSL)");
  });

  it("offers them on their own exam's empty step, and not on another's", async () => {
    await makeBoth();
    leave();
    await open();
    await tap("GATE");
    expect(button(AGAIN)).toBeUndefined();
    await tap("Back");
    await tap("IBPS");
    expect(button(AGAIN)).toBeDefined();
    await add("new.jpg");
    expect(button(AGAIN)).toBeUndefined();
  });

  it("forgets them on Prepare another exam, and never writes them down", async () => {
    await makeBoth();
    await tap("Finish");
    await tap("Prepare another exam");
    expect(button(AGAIN)).toBeUndefined();
    leave();
    await open();
    expect(button(AGAIN)).toBeUndefined();
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toMatch(/\.jpg|blob:|data:/);
  });
});

// They went from the photo checker straight to a green result without a word about it (30 Dec 2026).
describe("a form that wants the name and date on the photo", () => {
  const NOTE = "name and the date the photo was taken";
  const send = (examId: string, filename = "me.jpg") =>
    setWorkflowPayload(new Blob(["x"], { type: "image/jpeg" }), filename, { kind: "photo", examId, rememberForExamKit: true });

  it.each(["tnpsc", "kerala-psc", "appsc"])("%s asks about a photo that arrives, and never passes it clean", async (id) => {
    h.signature.mockImplementation(signatureFor({ inkColour: "black" }));
    send(id);
    await open();
    expect(text()).toContain(NOTE);
    expect(button("Add name & date to this photo")).toBeDefined();
    await tap("Next: signature");
    await add();
    await tap("Finish");
    expect(text()).toContain("Size is right. Check that your photo shows your name and the date.");
    expect(text()).toContain("Name and date– not checked");
    expect(seen()).not.toContain("No measurable issues");
    expect(text().indexOf("Download all as ZIP")).toBeLessThan(text().indexOf("Size is right."));
  });

  it("doesn't stop a photo that comes back with them", async () => {
    expect(readFileSync("components/tools/NameDatePhotoTool.tsx", "utf8")).toContain('"photo-with-name-date.png"');
    send("tnpsc", "photo-with-name-date.png");
    await open();
    expect(text()).toContain("Your photo is here. Now add your signature.");
    await tap("Back");
    expect(text()).not.toContain(NOTE);
  });

  it("says nothing of it for other exams", async () => {
    send("gate");
    await open();
    expect(text()).toContain("Your photo is here. Now add your signature.");
  });
});

// A photo taken in a library got "No detectable issues found" for a form that wants white.
describe("a form that names the background", () => {
  it.each([
    ["white", "✓ looks white (needs white)", true],
    ["light", "✗ looks light, not white (needs white)", false],
    ["other", "✗ looks dark or coloured (needs white)", false],
    [null, "– not checked (needs white)", false],
  ])("with a background that looks %s", async (look, line, clean) => {
    h.behind.mockResolvedValue(look);
    h.photo.mockImplementation(async (_: Canvas, spec: PortalSpec) => made(spec, 100, { width: 700, height: 900 }));
    await open();
    await tap("Voter ID");
    await add();
    await tap("Finish");
    expect(text()).toContain(`Background${line}`);
    expect(seen().includes("No measurable issues")).toBe(clean);
    expect(seen().includes("No detectable issues found.")).toBe(clean);
  });

  it("says nothing of it for a form that names none", async () => {
    await open();
    await tap("IBPS");
    await add();
    await tap("Next: signature");
    await add();
    await tap("Finish");
    expect(text()).not.toContain("Background");
    expect(h.behind).not.toHaveBeenCalled();
  });
});

describe("the last step", () => {
  const finish = async () => {
    await open();
    await tap("IBPS");
    await add();
    await tap("Next: signature");
    await add();
    await tap("Finish");
  };
  const before = (a: string, b: string) => text().indexOf(a) < text().indexOf(b);

  it("puts Download above the receipt when nothing is marked, with each file by itself", async () => {
    h.signature.mockImplementation(signatureFor({ inkColour: "black" }));
    await finish();
    expect(before("Download all as ZIP", "No measurable issues")).toBe(true);
    await tap("Photo only");
    await tap("Signature only");
    expect(h.save.mock.calls.map((call) => call[1])).toEqual(["ibps-photo.jpg", "ibps-signature.jpg"]);
  });

  it("is shown from its top, though Finish is pressed far down the page", async () => {
    await finish();
    await tap("Back");
    const nav = box.querySelector<HTMLElement>('nav[aria-label="Progress"]')!;
    nav.getBoundingClientRect = () => ({ top: -300 }) as DOMRect;
    const scroll = vi.mocked(Element.prototype.scrollIntoView);
    scroll.mockClear();
    await tap("Finish");
    expect(scroll.mock.contexts).toEqual([nav]);
  });

  it("puts a marked line above Download", async () => {
    h.signature.mockImplementation(signatureFor({ inkColour: "blue" }));
    await finish();
    expect(before("looks blue", "Download all as ZIP")).toBe(true);
  });
});

// On a 360 × 640 phone "Next: signature" and "Finish" were behind the ad at the bottom (31 Dec 2026).
describe("the button that goes on", () => {
  const scroll = () => vi.mocked(Element.prototype.scrollIntoView);
  const shown = () => scroll().mock.contexts.map((row) => (row as HTMLElement).textContent);
  const start = async (exam: string) => {
    await open();
    await tap(exam);
    scroll().mockClear();
  };

  it("comes onto the screen with the finished photo, and with the signature", async () => {
    await start("IBPS");
    await add();
    expect(shown()).toContain("ReplaceNext: signature ");
    // With room for the ad under it.
    expect((scroll().mock.contexts.at(-1) as HTMLElement).className).toContain("scroll-mb-40");
    await tap("Next: signature");
    scroll().mockClear();
    await add();
    expect(shown()).toContain("ReplaceFinish ");
  });

  it("again when the note above it has come", async () => {
    let found!: (v: unknown) => void;
    h.measure.mockReturnValue(new Promise((r) => { found = r; }));
    await start("UPSC");
    await add();
    expect(shown()).toContain("ReplaceNext: signature ");
    scroll().mockClear();
    await act(async () => found({ state: "noFace" }));
    await settle();
    expect(shown()).toContain("ReplaceNext: signature ");
  });

  it("doesn't move the page under a finger", async () => {
    let finish!: () => void;
    h.photo.mockImplementationOnce((_: unknown, spec: PortalSpec) => new Promise((r) => { finish = () => r(photoFor(spec)); }));
    await start("IBPS");
    await add();
    window.dispatchEvent(new Event("pointerdown"));
    await act(async () => finish());
    await settle();
    expect(button("Next: signature")).toBeDefined();
    expect(shown()).toEqual([]);
  });

  it("isn't shown on the way to the next step, and is for a photo that has to be looked at", async () => {
    let found!: (v: unknown) => void;
    h.measure.mockReturnValue(new Promise((r) => { found = r; }));
    send("photo", { examId: "nda", rememberForExamKit: true });
    await open();
    expect(button("Next: signature")).toBeDefined();
    expect(shown()).not.toContain("ReplaceNext: signature ");
    await act(async () => found({ state: "noFace" }));
    await settle();
    expect(shown().at(-1)).toBe("ReplaceNext: signature ");
  });

  it("is there too when a step with its file is opened again", async () => {
    await start("IBPS");
    await add();
    await tap("Next: signature");
    scroll().mockClear();
    await tap("Back");
    expect(shown().at(-1)).toBe("ReplaceNext: signature ");
  });
});

describe("a keyboard", () => {
  it("goes on from the new step, not from the top of the page", async () => {
    await open();
    const stepName = () => document.activeElement?.textContent?.trim();
    await tap("IBPS");
    expect(stepName()).toBe("Photo step");
    await act(async () => box.querySelector<HTMLElement>('[role="button"]')!.focus());
    await add();
    expect(document.activeElement?.querySelector('img[alt="photo"]')).not.toBeNull();
    await tap("Next: signature");
    expect(stepName()).toBe("Signature step");
    await add();
    await tap("Finish");
    expect(stepName()).toBe("Done step");
    await tap("Prepare another exam");
    expect(stepName()).toBe("Exam step");
  });
});

describe("the exam of last time", () => {
  it("is one tap away after a download, and only then", async () => {
    await open();
    expect(button("Continue with")).toBeUndefined();
    await tap("UP Police");
    await add();
    await tap("Finish");
    expect(localStorage.getItem("ep:last-exam")).toBeNull();
    await tap("Download signature");
    expect(localStorage.getItem("ep:last-exam")).toBe("up-police");
    await tap("Prepare another exam");
    await tap("Continue with UP Police");
    expect(text()).toContain("Upload a scan/photo of your signature");
  });

  it("isn't offered when storage is off, or for an exam that is gone", async () => {
    localStorage.setItem("ep:last-exam", "gone");
    await open();
    expect(button("Continue with")).toBeUndefined();
    expect(localStorage.getItem("ep:last-exam")).toBeNull();
    act(() => root.unmount());
    root = createRoot(box);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("off"); });
    await open();
    expect(button("Continue with")).toBeUndefined();
    expect(button("IBPS")).toBeDefined();
  });
});

// At 200% text the words of the two buttons ran over each other.
it("the single downloads go under each other when their words don't fit", async () => {
  send("photo", { examId: "ibps", rememberForExamKit: true });
  await open();
  await add("sign.jpg");
  await tap("Finish");
  const single = button("Photo only")!;
  expect(single.className).toMatch(/h-auto.*whitespace-normal/);
  expect(single.parentElement!.className).toContain("auto-fit");
  // And the verdict's longest word ran out of its box.
  const verdict = [...box.querySelectorAll("span")].find((s) => s.textContent!.startsWith("No measurable issues"))!;
  expect(verdict.className).toContain("overflow-wrap:anywhere");
});

describe("the search", () => {
  const search = async (query: string) => {
    await act(async () => root.render(<ExamSearchProvider><ExamSearchControls /><ExamPackageTool /></ExamSearchProvider>));
    const input = box.querySelector<HTMLInputElement>('[aria-label="Search exams"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, query);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    return [...box.querySelectorAll(".ep-card")].map((card) => card.querySelector(".font-semibold")!.textContent);
  };

  it("answers with a name the visitor knows", async () => {
    expect(await search("neet ug 2027")).toEqual(["NTA (NEET / JEE)"]);
    expect(text()).toContain("Showing exams matching “neet ug 2027”");
  });

  it("says when it can only offer the closest", async () => {
    expect(await search("ibps scale two")).toEqual(["IBPS Exams"]);
    expect(text()).toContain("No exact match for “ibps scale two”. These are the closest. Clear search");
  });

  // On a phone the keyboard covered the list, a screen below: nothing seemed to happen (30 Dec 2026).
  it("shows the first match right under the box, and opens it", async () => {
    const answer = () => box.querySelector('[role="status"]')!;
    await search("cgl");
    expect(answer().previousElementSibling!.textContent).toContain("Popular:");
    expect(answer().textContent).toContain("SSC (Staff Selection Commission)");
    await tap("SSC (Staff");
    expect(text()).toContain("Upload a scan/photo of your signature");
    // And from that step back to the list, when there are more.
    await search("police");
    expect(answer().textContent).toMatch(/Police.*\+\d+ more$/);
    await tap("+");
    expect(text()).toContain("Which exam or form are you applying for?");
    await search("zzzz");
    expect(answer().textContent).toBe("No exam matches “zzzz”.");
    await search("");
    expect(answer().textContent).toBe("");
  });

  // The Popular button went away under the keyboard, and the match stayed far above its step.
  it("keeps the keyboard's place", async () => {
    await search("");
    await act(async () => button("Railway")!.focus());
    await tap("Railway");
    expect(document.activeElement!.textContent).toMatch(/^RRB/);
    await act(async () => (document.activeElement as HTMLElement).click());
    expect(document.activeElement!.textContent).toBe("Signature step");
  });

  it("has letters large enough that an iPhone doesn't zoom in", async () => {
    await search("");
    expect(box.querySelector('[aria-label="Search exams"]')!.className).toMatch(/(^| )text-base /);
  });
});
