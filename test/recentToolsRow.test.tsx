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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { RecentTools } from "@/components/site/RecentTools";
import { recentToolLinks } from "@/lib/recentToolLinks";
import { track } from "@/lib/analytics";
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

// Someone who made a US passport photo came back and found no way to it: every
// maker was kept as "passport-photo", a name without a page, and those names
// pushed the visitor's exam out of the list (30 Dec 2026).
describe("photo makers in the row", () => {
  const use = async (page: string, tool: string) => {
    window.history.replaceState(null, "", page);
    track({ name: "tool_view", tool });
    window.history.replaceState(null, "", "/"); // they can leave before it is written down
    await vi.waitFor(() => expect(getRecentTools()[0]).toBe(tool === "passport-photo" ? page : tool));
  };
  const shown = () => recentToolLinks(getRecentTools()).map((e) => `${e.label} ${e.href}`);
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("lead back to the visitor's own country, and leave room for the exam", async () => {
    await use("/exam-requirements/ibps/", "form-resizer-ibps");
    await use("/us-passport-photo-maker/", "passport-photo");
    await use("/uk-passport-photo-maker/", "passport-photo");
    expect(shown()).toEqual([
      "United Kingdom Passport Photo Maker /uk-passport-photo-maker/",
      "United States Passport Photo Maker /us-passport-photo-maker/",
      "IBPS Exams resizer /exam-requirements/ibps/#resizer",
    ]);
  });

  it("are found on every page that has one", async () => {
    await use("/tools/resume-photo/", "passport-photo");
    await use("/schengen-visa-photo/", "passport-photo");
    await use("/passport-photo/", "form-photo");
    expect(shown()).toEqual([
      "Passport Photo Maker /passport-photo/",
      "Schengen Visa Photo Maker /schengen-visa-photo/",
      "Resume / CV Photo Maker /tools/resume-photo/",
    ]);
  });

  it("never push the visitor's last exam out", async () => {
    await use("/exam-requirements/ibps/", "form-resizer-ibps");
    for (const tool of ["pdf-compress", "resize-kb", "jpg-to-pdf"]) await use(`/tools/${tool}/`, tool);
    await use("/us-passport-photo-maker/", "passport-photo");
    expect(shown().map((s) => s.split(" ").pop())).toEqual(["/us-passport-photo-maker/", "/tools/jpg-to-pdf/", "/exam-requirements/ibps/#resizer"]);
  });

  it("still read a list kept before, and never name a page that has gone", () => {
    expect(recentToolLinks(["form-photo", "passport-photo", "pdf-compress"]).map((e) => e.href)).toEqual(["/passport-photo/", "/tools/pdf-compress/"]);
    expect(recentToolLinks(["/japan-visa-photo-maker/", "/", "/nowhere/", "/tools/", "/tools/image-crop/"])).toEqual([]);
    expect(recentToolLinks(["signature-manual-crop"]).map((e) => e.href)).toEqual(["/tools/signature-crop/"]);
  });
});
