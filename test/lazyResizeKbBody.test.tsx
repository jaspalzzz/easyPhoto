/**
 * The KB resizer's body shipped with every exam page, 9 KB gzipped of code
 * that shows only after a photo is chosen; the 24 Dec release would have added
 * 5.4 KB to each (11 Dec 2026). It loads on idle now, so it can fail to load.
 */
import * as React from "react";
import fs from "node:fs";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import type { ResizeKbBodyProps } from "@/components/tools/ResizeKbBody";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const props = { source: {}, defaultKb: 50, toolName: "t" } as unknown as ResizeKbBodyProps;
const FakeBody = () => <p>the tool</p>;
let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const fresh = async (works: boolean) => {
  vi.resetModules();
  vi.doMock("@/components/tools/ResizeKbBody", () => {
    if (!works) throw new Error("ChunkLoadError");
    return { ResizeKbBody: FakeBody };
  });
  return import("@/components/tools/LazyResizeKbBody");
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.doUnmock("@/components/tools/ResizeKbBody");
  vi.restoreAllMocks();
});

describe("the resizer's lazy body", () => {
  it("shows at once when it was preloaded", async () => {
    const m = await fresh(true);
    await m.preloadResizeKbBody();
    expect(renderToString(<m.LazyResizeKbBody {...props} />)).toContain("the tool");
  });

  it("loads itself when it wasn't", async () => {
    const m = await fresh(true);
    await act(async () => root.render(<m.LazyResizeKbBody {...props} />));
    await tick();
    expect(box.textContent).toBe("the tool");
  });

  it("says so when it can't load, and can try again", async () => {
    const m = await fresh(false);
    await act(async () => root.render(<m.LazyResizeKbBody {...props} />));
    await tick();
    expect(box.querySelector('[role="alert"]')!.textContent).toContain("This isn't a problem with your file.");
    vi.doMock("@/components/tools/ResizeKbBody", () => ({ ResizeKbBody: FakeBody }));
    await act(async () => box.querySelector("button")!.click());
    await tick();
    expect(box.textContent).toBe("the tool");
  });

  it("shows once a load that ends between its first render and its effects lands", async () => {
    // A phone's idle preload can finish right as the photo arrives: after the
    // body first rendered "Opening your photo…" but before its effects ran.
    // That photo stayed on "Opening" for good (review of 12c9834, 12 Dec 2026).
    vi.resetModules();
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    vi.doMock("@/components/tools/ResizeKbBody", async () => {
      await gate;
      return { ResizeKbBody: FakeBody };
    });
    const m = await import("@/components/tools/LazyResizeKbBody");
    const preloaded = m.preloadResizeKbBody();
    const Opener = () => {
      open();
      return null;
    };
    const env = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean };
    env.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      // Outside act, as in a browser: effects run in a later task, after the
      // import has finished in between.
      root.render(<><m.LazyResizeKbBody {...props} /><Opener /></>);
      await preloaded;
      await new Promise((r) => setTimeout(r, 50));
      expect(box.textContent).toBe("the tool");
    } finally {
      env.IS_REACT_ACT_ENVIRONMENT = true;
    }
  });

  it("is never part of the page's first load", () => {
    for (const f of ["ResizeKbTool", "LazyResizeKbBody"]) {
      const src = fs.readFileSync(`components/tools/${f}.tsx`, "utf8");
      expect(src).not.toMatch(/^import (?!type )[^;]*"\.\/ResizeKbBody"/m);
      expect(src).not.toMatch(/from "@\/lib\/(imaging|compress|photoEdit|outputSize)"/);
    }
  });
});
