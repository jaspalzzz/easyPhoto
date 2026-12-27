import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HeaderSnow, isSnowSeason } from "@/components/site/SeasonalHeader";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.useFakeTimers();
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});

afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.useRealTimers();
});

async function snowOn(date: Date) {
  vi.setSystemTime(date);
  await act(async () => root.render(<HeaderSnow />));
  return box.querySelector('[data-testid="header-snow"]');
}

describe("isSnowSeason", () => {
  it.each([
    [new Date(2026, 11, 14, 23, 59), false],
    [new Date(2026, 11, 15), true],
    [new Date(2026, 11, 27), true],
    [new Date(2027, 0, 7, 23, 59), true],
    [new Date(2027, 0, 8), false],
    [new Date(2027, 5, 1), false],
  ])("%s", (date, snow) => {
    expect(isSnowSeason(date)).toBe(snow);
  });
});

describe("HeaderSnow", () => {
  it("is not in the static HTML", () => {
    vi.setSystemTime(new Date(2026, 11, 31, 12));
    expect(renderToString(<HeaderSnow />)).toBe("");
  });

  it("snows at New Year and never catches a tap", async () => {
    const snow = (await snowOn(new Date(2026, 11, 31, 12)))!;
    expect(snow.querySelectorAll(".ep-snowflake").length).toBeGreaterThanOrEqual(12);
    expect(snow.getAttribute("aria-hidden")).toBe("true");
    expect(snow.className).toContain("pointer-events-none");
  });

  it("is gone after 7 Jan", async () => {
    expect(await snowOn(new Date(2027, 0, 8, 12))).toBeNull();
  });
});
