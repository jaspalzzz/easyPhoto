import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ChristmasHeaderSnow,
  ChristmasSantaCap,
  isChristmasSeason,
} from "@/components/site/ChristmasHeaderPolish";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});

afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.useRealTimers();
});

describe("isChristmasSeason", () => {
  it("is active from 15 Dec through 26 Dec and off outside that window", () => {
    expect(isChristmasSeason(new Date(2026, 11, 14, 23, 59))).toBe(false);
    expect(isChristmasSeason(new Date(2026, 11, 15, 0, 0))).toBe(true);
    expect(isChristmasSeason(new Date(2026, 11, 25, 12, 0))).toBe(true);
    expect(isChristmasSeason(new Date(2026, 11, 26, 23, 59))).toBe(true);
    expect(isChristmasSeason(new Date(2026, 11, 27, 0, 0))).toBe(false);
    expect(isChristmasSeason(new Date(2027, 0, 1, 12, 0))).toBe(false);
  });
});

describe("ChristmasHeaderSnow & ChristmasSantaCap", () => {
  it("renders nothing during SSR so static HTML and SEO stay unchanged", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 20, 12, 0));
    expect(renderToString(<ChristmasHeaderSnow />)).toBe("");
    expect(renderToString(<ChristmasSantaCap />)).toBe("");
  });

  it("renders decorative pointer-events-none snowfall and Santa cap during Christmas week", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 20, 12, 0));

    await act(async () => {
      root.render(
        <>
          <ChristmasHeaderSnow />
          <ChristmasSantaCap />
        </>,
      );
    });

    const snow = box.querySelector('[data-testid="christmas-header-snow"]');
    const cap = box.querySelector('[data-testid="christmas-santa-cap"]');
    expect(snow).not.toBeNull();
    expect(snow?.getAttribute("aria-hidden")).toBe("true");
    expect(snow?.className).toContain("pointer-events-none");
    expect(snow?.querySelectorAll(".ep-snowflake").length).toBeGreaterThanOrEqual(12);

    expect(cap).not.toBeNull();
    expect(cap?.getAttribute("aria-hidden")).toBe("true");
    expect(cap?.getAttribute("class")).toContain("pointer-events-none");
  });

  it("renders nothing after 26 Dec", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 27, 12, 0));

    await act(async () => {
      root.render(
        <>
          <ChristmasHeaderSnow />
          <ChristmasSantaCap />
        </>,
      );
    });

    expect(box.querySelector('[data-testid="christmas-header-snow"]')).toBeNull();
    expect(box.querySelector('[data-testid="christmas-santa-cap"]')).toBeNull();
  });
});
