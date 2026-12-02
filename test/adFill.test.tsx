/**
 * An ad slot whose request is blocked (Safari tracking protection, a content
 * blocker) never gets data-ad-status from Google. It used to keep its
 * reserved space and "Advertisement" label forever (owner's Safari report,
 * 2 Dec 2026); now it folds away after AD_STALL_MS and comes back if a late
 * ad fills it.
 */
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/tools/resize-kb/" }));

import { AdSlot, SLOTS } from "@/components/site/AdSlot";
import { AD_STALL_MS, watchAdFill } from "@/lib/adFill";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("watchAdFill", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("folds a slot Google never answers", () => {
    const ins = document.createElement("ins");
    const onFold = vi.fn();
    const stop = watchAdFill(ins, onFold);
    vi.advanceTimersByTime(AD_STALL_MS - 1);
    expect(onFold).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onFold).toHaveBeenLastCalledWith(true);
    stop();
  });

  it("keeps a filled slot and does not fold it later", async () => {
    const ins = document.createElement("ins");
    const onFold = vi.fn();
    const stop = watchAdFill(ins, onFold);
    ins.setAttribute("data-ad-status", "filled");
    await Promise.resolve(); // MutationObserver callbacks are microtasks
    vi.advanceTimersByTime(AD_STALL_MS);
    expect(onFold.mock.calls).toEqual([[false]]);
    stop();
  });

  it("brings back a folded slot when a late ad fills it", async () => {
    const ins = document.createElement("ins");
    const onFold = vi.fn();
    const stop = watchAdFill(ins, onFold);
    vi.advanceTimersByTime(AD_STALL_MS);
    ins.setAttribute("data-ad-status", "filled");
    await Promise.resolve();
    expect(onFold.mock.calls).toEqual([[true], [false]]);
    stop();
  });

  it("stops watching after cleanup", () => {
    const ins = document.createElement("ins");
    const onFold = vi.fn();
    watchAdFill(ins, onFold)();
    vi.advanceTimersByTime(AD_STALL_MS);
    expect(onFold).not.toHaveBeenCalled();
  });
});

describe("AdSlot with a blocked ad request", () => {
  let container: HTMLDivElement;
  let root: Root;
  const widthDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");

  beforeEach(() => {
    vi.useFakeTimers();
    process.env.NEXT_PUBLIC_ADSENSE_ENABLED = "true";
    SLOTS["tool-result"].id = "5003402783";
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => 728 });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    delete process.env.NEXT_PUBLIC_ADSENSE_ENABLED;
    SLOTS["tool-result"].id = undefined;
    delete window.adsbygoogle;
    if (widthDescriptor) Object.defineProperty(HTMLElement.prototype, "offsetWidth", widthDescriptor);
    vi.useRealTimers();
  });

  it("hides the empty box and its label when Google never answers", () => {
    act(() => root.render(<AdSlot placement="tool-result" />));
    const aside = container.querySelector("aside")!;
    expect(aside.className.split(/\s+/)).not.toContain("max-h-0");
    expect(window.adsbygoogle).toHaveLength(1);
    act(() => vi.advanceTimersByTime(AD_STALL_MS));
    // Folded to zero height, not display:none, so the slot keeps its width.
    expect(aside.className.split(/\s+/)).toEqual(expect.arrayContaining(["max-h-0", "overflow-hidden"]));
    expect(aside.className.split(/\s+/)).not.toContain("hidden");
  });

  it("waits the full 10 seconds before folding", () => {
    expect(AD_STALL_MS).toBe(10_000);
    act(() => root.render(<AdSlot placement="tool-result" />));
    const aside = container.querySelector("aside")!;
    act(() => vi.advanceTimersByTime(9_999));
    expect(aside.className.split(/\s+/)).not.toContain("max-h-0");
    act(() => vi.advanceTimersByTime(1));
    expect(aside.className.split(/\s+/)).toContain("max-h-0");
  });

  it("opens the slot again when a late ad fills it", async () => {
    act(() => root.render(<AdSlot placement="tool-result" />));
    const aside = container.querySelector("aside")!;
    // The ad arrives 30 s after the request, long after the slot folded.
    act(() => vi.advanceTimersByTime(30_000));
    expect(aside.className.split(/\s+/)).toContain("max-h-0");
    await act(async () => {
      aside.querySelector("ins")!.setAttribute("data-ad-status", "filled");
    });
    expect(aside.className.split(/\s+/)).not.toContain("max-h-0");
  });
});
