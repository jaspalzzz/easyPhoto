/**
 * Low-end phones (3 Dec 2026): with every ad slot requested at load, the ads
 * doubled load time and data on the live site as a slow phone. A slot now asks
 * Google for its ad only once the visitor is within two screens of it, and a
 * slot hidden on this screen size is never requested.
 */
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/tools/resize-kb/" }));

import { AdSlot, SLOTS } from "@/components/site/AdSlot";
import { AD_REQUEST_MARGIN, requestWhenNear } from "@/lib/adRequest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** A stand-in IntersectionObserver the test drives by hand. */
class FakeObserver {
  static all: FakeObserver[] = [];
  targets: Element[] = [];
  disconnected = false;
  constructor(
    private readonly callback: IntersectionObserverCallback,
    readonly options: IntersectionObserverInit = {},
  ) {
    FakeObserver.all.push(this);
  }
  observe(target: Element) {
    this.targets.push(target);
  }
  disconnect() {
    this.disconnected = true;
  }
  /** Report the observed slot as near the screen (or not). */
  report(isIntersecting: boolean) {
    const entries = this.targets.map((target) => ({ target, isIntersecting }) as IntersectionObserverEntry);
    this.callback(entries, this as unknown as IntersectionObserver);
  }
}

const widthDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
let width = 728;

beforeEach(() => {
  FakeObserver.all = [];
  width = 728;
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => width });
});

afterEach(() => {
  vi.unstubAllGlobals();
  if (widthDescriptor) Object.defineProperty(HTMLElement.prototype, "offsetWidth", widthDescriptor);
});

describe("requestWhenNear", () => {
  it("asks once the slot comes within two screens, and only once", () => {
    const request = vi.fn();
    requestWhenNear(document.createElement("ins"), request);
    const observer = FakeObserver.all[0];
    expect(observer.options.rootMargin).toBe(AD_REQUEST_MARGIN);
    expect(AD_REQUEST_MARGIN).toBe("200% 0px");
    observer.report(false);
    expect(request).not.toHaveBeenCalled();
    observer.report(true);
    observer.report(true);
    expect(request).toHaveBeenCalledTimes(1);
    expect(observer.disconnected).toBe(true);
  });

  it("never asks for a slot with no width (hidden side unit on a narrow screen)", () => {
    const request = vi.fn();
    width = 0;
    requestWhenNear(document.createElement("ins"), request);
    FakeObserver.all[0].report(true);
    expect(request).not.toHaveBeenCalled();
    // The window grows and the unit is laid out.
    width = 160;
    FakeObserver.all[0].report(true);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("stops waiting on cleanup", () => {
    const request = vi.fn();
    const stop = requestWhenNear(document.createElement("ins"), request);
    stop();
    expect(FakeObserver.all[0].disconnected).toBe(true);
  });

  it("asks at once in a browser without IntersectionObserver", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const request = vi.fn();
    requestWhenNear(document.createElement("ins"), request);
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe("AdSlot", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    process.env.NEXT_PUBLIC_ADSENSE_ENABLED = "true";
    SLOTS["tool-content"].id = "1234567890";
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    delete process.env.NEXT_PUBLIC_ADSENSE_ENABLED;
    SLOTS["tool-content"].id = undefined;
    delete window.adsbygoogle;
  });

  it("does not request a slot far down the page until the visitor scrolls near it", () => {
    act(() => root.render(<AdSlot placement="tool-content" />));
    expect(window.adsbygoogle).toBeUndefined();
    act(() => FakeObserver.all[0].report(false));
    expect(window.adsbygoogle).toBeUndefined();
    act(() => FakeObserver.all[0].report(true));
    expect(window.adsbygoogle).toHaveLength(1);
  });
});
