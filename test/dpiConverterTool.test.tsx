/**
 * The DPI tool says "tagged 200 DPI" only over a file that is. It judged a file by
 * its name, so a PNG called photo.jpg came back untouched under that message, and
 * a typed 300.5 was written into the file as 3005 (30 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const saved = vi.hoisted(() => [] as { blob: Blob; name: string }[]);
vi.mock("@/lib/download", () => ({ downloadBlob: (blob: Blob, name: string) => saved.push({ blob, name }) }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), deviceClass: () => "phone" }));
vi.mock("@/components/site/SupportInline", () => ({ SupportInline: () => null }));

import { DpiConverterTool } from "@/components/tools/DpiConverterTool";
import { readJpegDensityDpi } from "@/lib/jpegDensity";

const JPG = [0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 2, 1, 0, 72, 0, 72, 0, 0, 0xff, 0xda, 1, 2, 3];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13];
const HEIC = [0, 0, 0, 24, ...[..."ftypheic"].map((c) => c.charCodeAt(0))];

/** jsdom's Blob has no arrayBuffer(); the browser's does. */
const read = (blob: Blob) =>
  new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });
const choose = async (bytes: number[], name: string) => {
  const input = box.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { value: [new File([new Uint8Array(bytes)], name, { type: "image/jpeg" })], configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await settle();
};
const button = (words: string | RegExp) =>
  [...box.querySelectorAll("button")].find((b) => b.textContent!.replace(/\s+/g, " ").match(words));
const type = async (text: string) => {
  const field = box.querySelector<HTMLInputElement>('input[inputmode="numeric"]')!;
  await act(async () => {
    field.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => field.blur());
};

beforeEach(async () => {
  saved.length = 0;
  Blob.prototype.arrayBuffer ??= function (this: Blob) { return read(this); };
  URL.createObjectURL = () => "blob:x";
  URL.revokeObjectURL = () => {};
  Element.prototype.scrollIntoView = () => {};
  vi.stubGlobal("Image", class {
    onload = () => {}; naturalWidth = 200; naturalHeight = 230;
    set src(_: string) { setTimeout(() => this.onload()); }
  });
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  await act(async () => root.render(<DpiConverterTool />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
  vi.unstubAllGlobals();
});

it("does not call a PNG named .jpg tagged: it says what the file is and where to convert it", async () => {
  await choose(PNG, "photo.jpg");
  expect(button(/DPI & download/)).toBeUndefined();
  expect(box.textContent).toContain("This file is really a PNG, even though its name ends in .jpg.");
  expect(box.querySelector('a[href^="/convert"]')).toBeTruthy();
  // And a way on: this screen had no button at all.
  await act(async () => button("Different file")!.click());
  expect(box.querySelector('input[type="file"]')).toBeTruthy();
});

it("takes a JPG whatever its name says", async () => {
  await choose(JPG, "photo.png");
  await act(async () => button(/Set to 200 DPI/)!.click());
  await settle();
  expect(saved[0].name).toBe("photo-200dpi.jpg");
  expect(readJpegDensityDpi(new Uint8Array(await read(saved[0].blob)))).toMatchObject({ x: 200, y: 200 });
});

it("tells the owner of a HEIC photo where to convert it", async () => {
  await choose(HEIC, "IMG_0001.HEIC");
  expect(box.querySelector('[role="alert"]')!.textContent).toContain("This is a HEIC photo");
  expect(box.querySelector('[role="alert"] a[href^="/convert"]')).toBeTruthy();
});

it.each([["300.5", 300], ["९६", 96], ["", 200], ["3", 50], ["99999", 1200]])(
  "writes the DPI meant by %j: %i", async (text, dpi) => {
    await choose(JPG, "photo.jpg");
    await type(text);
    await act(async () => button(/DPI & download/)!.click());
    await settle();
    expect(readJpegDensityDpi(new Uint8Array(await read(saved[0].blob)))?.x).toBe(dpi);
  });

it("keeps the message about the copy it saved when another DPI is chosen", async () => {
  await choose(JPG, "photo.jpg");
  await act(async () => button(/Set to 200 DPI/)!.click());
  await settle();
  await act(async () => button(/^300 DPI$/)!.click());
  expect(box.textContent).toContain("Downloaded a copy tagged 200 DPI");
});
