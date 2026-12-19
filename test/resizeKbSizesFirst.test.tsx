/**
 * /tools/resize-kb/: once a photo is chosen, the KB sizes come before the
 * photo. With the photo first they sat 990–1,240 px down a 390 × 844 phone,
 * out of sight (19 Dec 2026). Pages that don't ask for it keep photo first.
 */
import fs from "node:fs";
import path from "node:path";
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));
vi.mock("@/components/tools/ImageToolShell", () => {
  const source = { image: {}, size: { width: 3024, height: 4032 }, url: "blob:x", file: new File([], "a.jpg") };
  return { PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>, ImageToolShell: ({ children }: { children: (s: unknown) => React.ReactNode }) => <>{children(source)}</> };
});

import { ResizeKbTool } from "@/components/tools/ResizeKbTool";
import { preloadResizeKbBody } from "@/components/tools/LazyResizeKbBody";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeAll(preloadResizeKbBody);
beforeEach(() => {
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
});

/** Photo, one-tap sizes, typed size: in the order a visitor meets them. */
async function order(sizesFirst: boolean) {
  await act(async () => root.render(<ResizeKbTool defaultKb={200} quickSizes sizesFirst={sizesFirst} />));
  await vi.waitFor(() => expect(box.querySelector('img[alt="Original"]')).not.toBeNull());
  const parts = {
    photo: box.querySelector('img[alt="Original"]')!,
    quick: box.querySelector('[aria-label="Compress to a common size"]')!,
    typed: box.querySelector('[aria-label="Target size in KB"]')!,
  };
  return Object.entries(parts)
    .sort(([, a], [, b]) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
    .map(([name]) => name);
}

describe("ResizeKbTool: sizesFirst", () => {
  it("puts the one-tap sizes, then the typed size, before the photo", async () => {
    expect(await order(true)).toEqual(["quick", "typed", "photo"]);
  });

  it("keeps the photo first everywhere else", async () => {
    expect(await order(false)).toEqual(["photo", "typed", "quick"]);
  });

  it("is on for the resize-kb page", () => {
    const page = fs.readFileSync(path.join("app", "tools", "resize-kb", "page.tsx"), "utf8");
    expect(page).toMatch(/<ResizeKbTool[^>]*\bsizesFirst\b/);
  });
});
