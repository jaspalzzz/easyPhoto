/**
 * Form pages, 28 Dec 2026: what people came for (the file) sits right under
 * their picture, before the settings most of them never touch.
 */
import * as React from "react";
import { act } from "react";
import fs from "node:fs";
import path from "node:path";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ compress: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/" }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), deviceClass: () => "phone" }));
vi.mock("@/lib/useDebouncedValue", () => ({ useDebouncedValue: (v: unknown) => v }));
vi.mock("@/lib/imaging", async (original) => ({
  ...(await original<object>()),
  imageToCanvas: () => document.createElement("canvas"),
  flattenForJpeg: (c: unknown) => c,
}));
vi.mock("@/lib/compress", async (original) => ({ ...(await original<object>()), compressToCap: h.compress }));
vi.mock("@/lib/signature", async (original) => ({
  ...(await original<object>()),
  whiteToTransparent: (c: unknown) => c,
  trimToContent: (c: unknown) => ({ canvas: c }),
}));
vi.mock("@/components/tools/ImageToolShell", () => ({
  ImageToolShell: ({ children }: { children: (s: unknown) => React.ReactNode }) => children(SOURCE),
  PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
const SOURCE = { image: {}, size: { width: 800, height: 300 }, url: "blob:s", file: new File([], "s.jpg"), pickedAt: performance.now() };

import { SignatureKbTool } from "@/components/tools/SignatureKbTool";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 10)); });
const download = () => [...box.querySelectorAll("button")].find((b) => b.textContent?.includes("Download"));
const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

beforeEach(() => {
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  URL.createObjectURL = vi.fn(() => "blob:out");
  URL.revokeObjectURL = vi.fn();
  h.compress.mockResolvedValue({ blob: new Blob(["x"]), bytes: 15000, width: 400, height: 150, underCap: true });
});
afterEach(() => { act(() => root.unmount()); box.remove(); });

it("the signature's Download is under the signature, above the settings, and brought onto the screen", async () => {
  const scrolled: Element[] = [];
  Element.prototype.scrollIntoView = vi.fn(function (this: Element) { scrolled.push(this); });
  await act(async () => root.render(<SignatureKbTool kb={20} outputFormat="jpeg" />));
  await settle();
  const strength = box.querySelector('input[type="range"]')!;
  // Not before the picture has its height, or Download ends up below the screen.
  expect(scrolled).toHaveLength(0);
  await act(async () => { box.querySelector("img")!.dispatchEvent(new Event("load")); });
  await act(async () => { box.querySelector("img")!.dispatchEvent(new Event("load")); });
  expect(before(box.querySelector("img")!, download()!)).toBe(true);
  expect(before(download()!, strength)).toBe(true);
  expect(scrolled).toHaveLength(1);
  expect(scrolled[0].contains(download()!)).toBe(true);
  // Clear of the ad fixed to the bottom of a phone screen.
  expect(scrolled[0].className).toContain("scroll-mb-40");
});

it("never moves the page under a visitor who has already touched it", async () => {
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  SOURCE.pickedAt = performance.now();
  await act(async () => root.render(<SignatureKbTool kb={20} outputFormat="jpeg" />));
  await settle();
  window.dispatchEvent(new Event("touchstart"));
  await act(async () => { box.querySelector("img")!.dispatchEvent(new Event("load")); });
  expect(scroll).not.toHaveBeenCalled();
});

it("the signature and its Download stay in place while a setting is being changed", async () => {
  await act(async () => root.render(<SignatureKbTool kb={20} outputFormat="jpeg" />));
  await settle();
  h.compress.mockReturnValue(new Promise(() => {}));
  const strength = box.querySelector<HTMLInputElement>('input[type="range"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(strength, "150");
    strength.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
  expect(box.querySelector("img")).not.toBeNull();
  // Still there, but the old file can't be taken for the new one.
  expect(download()!.disabled).toBe(true);
});

it("the exam pages' signature tool brings its finished file onto the screen once per signature", () => {
  const src = fs.readFileSync(path.join("components", "tools", "SignatureWorkflowTool.tsx"), "utf8");
  // "Try again" after a lost connection counts as a new start.
  expect(src).toContain("useShowOnce(resultStep, attempt || source.pickedAt, afterStep)");
  expect(src).toMatch(/alt="Processed signature preview"\s*onLoad=\{showResult\}/);
  expect(src).toMatch(/<div ref=\{resultStep\} className="scroll-mb-44[^>]*>\s*<Button id="sig-download"/);
});

it("a form page's late face note sits under the button, so it never pushes it away", () => {
  const src = fs.readFileSync(path.join("components", "tools", "ResizeKbBody.tsx"), "utf8");
  expect(src).toMatch(/\{sizeControls\}\s*\{buttonFirst && faceNote\}/);
  expect(src).toMatch(/\{!buttonFirst && faceNote\}/);
});
