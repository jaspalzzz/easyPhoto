/**
 * /tools/resize-kb/: one-tap 20 / 50 / 100 / 200 KB buttons that compress
 * straight away (plan-500k-2027 §2a, action 1: the right file in one step).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QUICK_SIZES_KB, QuickSizes } from "@/components/tools/ResizeKbTool";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const buttons = () => Array.from(container.querySelectorAll("button"));

describe("QuickSizes", () => {
  it("offers the common form limits, in order", () => {
    act(() => root.render(<QuickSizes busy={false} onPick={() => {}} />));
    expect(QUICK_SIZES_KB).toEqual([20, 50, 100, 200]);
    expect(buttons().map((b) => b.textContent)).toEqual(["20 KB", "50 KB", "100 KB", "200 KB"]);
    expect(container.querySelector('[role="group"]')?.getAttribute("aria-label")).toBe("Compress to a common size");
  });

  it("compresses to the size tapped", () => {
    const onPick = vi.fn();
    act(() => root.render(<QuickSizes busy={false} onPick={onPick} />));
    act(() => buttons()[1].click());
    expect(onPick).toHaveBeenCalledExactlyOnceWith(50);
  });

  it("can't start a second run while one is going", () => {
    const onPick = vi.fn();
    act(() => root.render(<QuickSizes busy onPick={onPick} />));
    expect(buttons().every((b) => b.disabled)).toBe(true);
  });
});
