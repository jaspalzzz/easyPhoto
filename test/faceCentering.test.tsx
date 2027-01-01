/**
 * Face centering refused HEIC photos as "can't be opened as a picture", judged one of two
 * people without a word, left the answer below the screen of a phone, and opened the
 * passport maker without the photo (30 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const push = vi.hoisted(() => vi.fn());
const detect = vi.hoisted(() => vi.fn());
const convert = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/faceDetection", async (orig) => ({ ...(await orig<object>()), detectFace: detect }));
vi.mock("heic2any", () => ({ default: convert }));

import { FaceCenteringTool } from "@/components/tools/FaceCenteringTool";
import { consumeWorkflowPayload } from "@/lib/workflowHandoff";
import { useToolStore } from "@/store/useToolStore";
import { siteAnswers } from "./helpers/siteAnswers";

const face = (over = {}) => ({
  faceCount: 1, faceCenterX: 1500, crownY: 900, chinY: 1900, rollDeg: 1,
  faceXSpan: { min: 1100, max: 1900 }, faceYSpan: { min: 1000, max: 1900 }, ...over,
});

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const scrolled = vi.fn();
const opened: Blob[] = [];
beforeEach(async () => {
  siteAnswers();
  for (const mock of [push, detect, convert, scrolled]) mock.mockReset();
  opened.length = 0;
  convert.mockResolvedValue(new Blob(["jpg"], { type: "image/jpeg" }));
  URL.createObjectURL = (blob: Blob) => `blob:${opened.push(blob)}`;
  URL.revokeObjectURL = () => {};
  // Opens anything but a HEIC file, as browsers do outside iPhones.
  vi.stubGlobal("Image", class {
    naturalWidth = 3000;
    naturalHeight = 4000;
    onload?: () => void;
    onerror?: (e: unknown) => void;
    set src(url: string) {
      const file = opened[Number(url.slice(5)) - 1] as File;
      queueMicrotask(() => (/heic/i.test(file.type + file.name) ? this.onerror?.(new Event("error")) : this.onload?.()));
    }
  });
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
  Element.prototype.scrollIntoView = scrolled;
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(<FaceCenteringTool />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  useToolStore.setState({ pendingFile: null });
  vi.unstubAllGlobals();
});

const choose = (file: File) =>
  act(async () => {
    const input = host.querySelector<HTMLInputElement>("input[type=file]")!;
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
const settled = (words: string) => vi.waitFor(() => act(async () => expect(host.textContent).toContain(words)));

it("checks a HEIC photo, also one that came without a type", async () => {
  detect.mockResolvedValue(face());
  await choose(new File(["x"], "IMG_1.HEIC", { type: "" }));
  await settled("well-centred");
  expect(convert).toHaveBeenCalledTimes(1);
});

it("the photo chosen last wins over one that is still being converted", async () => {
  let done!: (jpg: Blob) => void;
  convert.mockReturnValue(new Promise((r) => (done = r)));
  detect.mockResolvedValue(face({ faceCenterX: 2400 }));
  await choose(new File(["x"], "slow.heic", { type: "image/heic" }));
  await vi.waitFor(() => expect(convert).toHaveBeenCalled());
  await choose(new File(["y"], "second.jpg", { type: "image/jpeg" }));
  await settled("Off-centre");
  detect.mockResolvedValue(face());
  await act(async () => done(new Blob(["jpg"], { type: "image/jpeg" })));
  expect(host.textContent).toContain("Off-centre");
  expect(detect).toHaveBeenCalledTimes(1);
});

it("says that there are two people", async () => {
  detect.mockResolvedValue(face({ faceCount: 2 }));
  await choose(new File(["x"], "couple.jpg", { type: "image/jpeg" }));
  await settled("more than one face");
  expect(detect).toHaveBeenCalledWith(expect.anything(), expect.anything(), 2);
});

it("brings the answer onto the screen, with a picture that leaves room for it", async () => {
  detect.mockResolvedValue(face());
  await choose(new File(["x"], "me.jpg", { type: "image/jpeg" }));
  await settled("well-centred");
  expect(scrolled).toHaveBeenCalledTimes(1);
  const canvas = host.querySelector("canvas")!;
  expect(canvas.className).toMatch(/max-h-\[45vh\]/);
  // The photo's shape from the first moment, or the answer jumps when the picture is drawn.
  expect(canvas.width / canvas.height).toBeCloseTo(0.75, 2);
});

it("takes an off-centre photo along to the passport maker", async () => {
  detect.mockResolvedValue(face({ faceCenterX: 2400 }));
  const photo = new File(["x"], "me.jpg", { type: "image/jpeg" });
  await choose(photo);
  await settled("off-centre");
  await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "passport photo maker")!.click());
  await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/passport-photo/"));
  expect(useToolStore.getState().pendingFile).toBe(photo);
});

const press = (words: string) => act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === words)!.click());

it("takes a well-centred photo on: the answer used to be the end of the road", async () => {
  detect.mockResolvedValue(face());
  const photo = new File(["x"], "me.jpg", { type: "image/jpeg" });
  await choose(photo);
  await settled("well-centred");
  await press("Set its size in KB");
  await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/tools/resize-kb/"));
  expect(consumeWorkflowPayload(["photo"])).toMatchObject({ blob: photo, filename: "me.jpg", kind: "photo" });
  await press("Make a passport size photo");
  await vi.waitFor(() => expect(push).toHaveBeenLastCalledWith("/passport-photo/"));
  expect(useToolStore.getState().pendingFile).toBe(photo);
});

it("offers no next tool before a photo, nor for one with two people or no face", async () => {
  const offers = /Set its size in KB|Make a passport size photo/;
  expect(host.textContent).not.toMatch(offers);
  detect.mockResolvedValue(face({ faceCount: 2 }));
  await choose(new File(["x"], "couple.jpg", { type: "image/jpeg" }));
  await settled("more than one face");
  expect(host.textContent).not.toMatch(offers);
  await press("Analyse another photo");
  detect.mockRejectedValue(new Error("none"));
  await choose(new File(["x"], "wall.jpg", { type: "image/jpeg" }));
  await settled("No face was detected");
  expect(host.textContent).not.toMatch(offers);
});

it.each([[1, "Your eyes are level."], [7, "A form may warn about this. Straighten the photo"], [-14, "A form may refuse this. Straighten the photo"]])(
  "says what to do about a tilt of %i degrees",
  async (rollDeg, words) => {
    detect.mockResolvedValue(face({ rollDeg }));
    await choose(new File(["x"], "me.jpg", { type: "image/jpeg" }));
    await settled(words);
  },
);

it("holds a screen's height from the tap until the answer, and lets go when no photo is chosen", async () => {
  // The ad below was pushed down seconds later, on a slow phone (30 Dec 2026).
  const held = () => host.firstElementChild!.className.includes("min-h-screen");
  const input = host.querySelector<HTMLInputElement>("input[type=file]")!;
  expect(held()).toBe(false);
  await act(async () => host.querySelector<HTMLElement>("[role=button]")!.click());
  expect(held()).toBe(true);
  await act(async () => void input.dispatchEvent(new Event("cancel")));
  expect(held()).toBe(false);
  let found!: (f: object) => void;
  detect.mockReturnValue(new Promise((r) => { found = r; }));
  await choose(new File(["x"], "me.jpg", { type: "image/jpeg" }));
  expect(held()).toBe(true);
  await act(async () => found(face()));
  await settled("well-centred");
  expect(held()).toBe(true);
});

// Lying on one side scored 82 and "may still be accepted", above "89° tilt, may be rejected".
it.each([
  ["at 89 degrees", { rollDeg: 89 }, "This photo is on its side. Turn it first."],
  // What the face finder made of a photo turned the other way.
  ["read as level but squashed", { rollDeg: 9, crownY: 900, chinY: 1250 }, "This photo is on its side. Turn it first."],
  ["at 14 degrees", { rollDeg: -14 }, "Head is tilted. Straighten the photo."],
])("a head %s is the first thing said", async (_, over, words) => {
  detect.mockResolvedValue(face({ faceCenterX: 1770, ...over }));
  await choose(new File(["x"], "me.jpg", { type: "image/jpeg" }));
  await settled(words);
  expect(host.textContent).not.toMatch(/well-centred|may still be accepted/);
  expect(/Centering score/.test(host.textContent!)).toBe(words.startsWith("Head"));
});

it("brings the message about a file it can't open onto the screen", async () => {
  // It stood at 636 to 700 px on a phone 640 px high (30 Dec 2026).
  await choose(new File(["%PDF"], "form.pdf", { type: "application/pdf" }));
  await settled("Please upload a JPG or PNG image.");
  expect((scrolled.mock.contexts.at(-1) as Element).textContent).toBe("Please upload a JPG or PNG image.");
});
