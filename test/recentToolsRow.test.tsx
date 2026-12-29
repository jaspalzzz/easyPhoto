/**
 * "Pick up where you left off" on the home page came up to 3.5 s after the page
 * on a slow line and pushed the upload box down 87 px (layout shift 0.125,
 * 29 Dec 2026). A small script now keeps the row's place from the first paint.
 */
import fs from "node:fs";
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { RecentTools } from "@/components/site/RecentTools";
import { getRecentTools, RECENT_TOOLS_SCRIPT, recordRecentTool } from "@/lib/recentTools";

let box: HTMLDivElement;
const row = () => box.querySelector<HTMLElement>(".rf-recent")!;
/** What the browser does with the page as it arrives: the empty row, then the script. */
const arrive = () => {
  box.innerHTML = renderToStaticMarkup(<RecentTools />);
  vi.spyOn(document, "currentScript", "get").mockReturnValue(
    { previousElementSibling: row() } as unknown as HTMLScriptElement,
  );
  new Function(RECENT_TOOLS_SCRIPT)();
};

beforeEach(() => {
  localStorage.clear();
  box = document.body.appendChild(document.createElement("div"));
});
afterEach(() => {
  box.remove();
  vi.restoreAllMocks();
});

it("keeps the row's place for a returning visitor, before React runs", () => {
  recordRecentTool("resize-kb");
  arrive();
  expect(row().hasAttribute("data-kept")).toBe(true);
  expect(fs.readFileSync("app/refined/home.css", "utf8")).toMatch(/\.rf-home \.rf-recent\[data-kept\] \{\s*min-height: 87px/);
});

it("keeps none for a new visitor, or when the saved list can't be read", () => {
  arrive();
  expect(row().hasAttribute("data-kept")).toBe(false);
  localStorage.setItem("ep:recent-tools", "{broken");
  arrive();
  expect(row().hasAttribute("data-kept")).toBe(false);
  expect(row().textContent).toBe("");
});

it("keeps it after a link inside the site too, where the script doesn't run", async () => {
  recordRecentTool("resize-kb");
  const root = createRoot(box);
  await act(async () => root.render(<RecentTools />));
  expect(row().hasAttribute("data-kept")).toBe(true);
  await act(async () => root.unmount());
});

it("forgets a list whose tools have all gone, so the next visit has no empty space", async () => {
  recordRecentTool("a-tool-that-is-gone");
  const root = createRoot(box);
  await act(async () => root.render(<RecentTools />));
  for (let i = 0; i < 40 && getRecentTools().length; i++) await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  expect(getRecentTools()).toEqual([]);
  await act(async () => root.unmount());
});

it("puts the script right after the row", () => {
  expect(fs.readFileSync("app/page.tsx", "utf8")).toMatch(/<RecentTools \/>\s*<script dangerouslySetInnerHTML=\{\{ __html: RECENT_TOOLS_SCRIPT \}\} \/>/);
});
