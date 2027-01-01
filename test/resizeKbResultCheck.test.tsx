/**
 * The finished file's own picture is on screen with Download, and a lost connection
 * isn't blamed on the photo (30 Dec 2026).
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
vi.mock("@/components/tools/ImageToolShell", () => {
  const source = { image: {}, size: { width: 1333, height: 1656 }, url: "blob:x", file: new File(["x"], "a.jpg"), pickedAt: 0 };
  return {
    PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    ImageToolShell: ({ children }: { children: (s: unknown) => React.ReactNode }) => <>{children(source)}</>,
  };
});

import { ResizeKbTool } from "@/components/tools/ResizeKbTool";
import { preloadResizeKbBody } from "@/components/tools/LazyResizeKbBody";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const button = (name: string) => [...box.querySelectorAll("button")].find((b) => b.textContent?.includes(name))!;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const make = async (props: Partial<React.ComponentProps<typeof ResizeKbTool>>) => {
  await act(async () => root.render(<ResizeKbTool defaultKb={50} {...props} />));
  await settle();
  await act(async () => button("Compress to size").click());
  await settle();
};

beforeAll(preloadResizeKbBody);
beforeEach(() => {
  h.compress.mockReset().mockResolvedValue({
    blob: new Blob(["x"]), bytes: 40_000, width: 900, height: 1200, quality: 0.8, scale: 0.3, underCap: true, qualityReduced: false,
  });
  Element.prototype.scrollIntoView = vi.fn();
  URL.createObjectURL = vi.fn(() => "blob:made");
  URL.revokeObjectURL = vi.fn();
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
  HTMLCanvasElement.prototype.toDataURL = vi.fn(() => "data:,");
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
  vi.spyOn(console, "error").mockImplementation(() => {});
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.restoreAllMocks();
});

describe("a form page's result", () => {
  it("has the finished picture beside Download", async () => {
    await make({ photoEdit: true });
    const group = button("Download JPG").parentElement!.parentElement!;
    expect(group.querySelector("img")?.getAttribute("src")).toBe("blob:made");
  });

  it("has no second picture on the simple page, whose result is on screen already", async () => {
    await make({ simple: true, photoEdit: true, sizeOptions: true, quickSizes: true });
    expect(box.querySelectorAll('img[src="blob:made"]')).toHaveLength(1);
  });
});

// With large text on a phone the four sizes ran into each other in one row.
it("puts the four sizes in pairs that can go under each other", async () => {
  await act(async () => root.render(<ResizeKbTool defaultKb={200} simple photoEdit sizeOptions quickSizes />));
  await settle();
  const pairs = button("20 KB").parentElement!.parentElement!;
  expect(pairs.className).toContain("flex-wrap");
  expect([...pairs.children].map((pair) => pair.querySelectorAll("button").length)).toEqual([2, 2]);
  expect(button("Compress to size").className).toContain("whitespace-normal");
});

describe("when it can't be made", () => {
  it.each([
    ["a part that didn't load", Object.assign(new Error("Loading chunk 8 failed."), { name: "ChunkLoadError" }), "connection", "smaller photo"],
    ["the photo", new Error("decode"), "smaller photo", "connection"],
  ])("names the real cause: %s", async (_, error, said, notSaid) => {
    h.compress.mockRejectedValue(error);
    await make({});
    const alert = box.querySelector('[role="alert"]')!.textContent!;
    expect(alert).toContain(said);
    expect(alert).not.toContain(notSaid);
  });
});
