/**
 * The site search list is fetched when a search box opens (29 Dec 2026).
 * Before it arrives the box must not say that nothing matches.
 * test/searchLoadFailure.test.tsx covers a load that fails.
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname: () => "/tools/", useRouter: () => ({ push }) }));
const track = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics", () => ({ track }));

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
/** Lets the search list through. */
let arrive: () => void;
let fetches = 0;

function holdList() {
  const gate = new Promise<void>((res) => { arrive = res; });
  vi.doMock("@/lib/toolSearch", async (original) => {
    fetches++;
    await gate;
    return original();
  });
}

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
/** Waits for an element to show and gives its text. */
async function text(selector: string): Promise<string> {
  for (let i = 0; i < 100 && !box.querySelector(selector); i++) await flush();
  return box.querySelector(selector)?.textContent ?? "";
}
const asked = () => vi.waitFor(() => expect(fetches).toBe(1));
const input = () => document.querySelector("input")!;
const type = async (text: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(), text);
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
};

beforeEach(() => {
  vi.resetModules();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  Element.prototype.scrollIntoView = () => {};
  track.mockClear();
  push.mockClear();
  fetches = 0;
  holdList();
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
  vi.restoreAllMocks();
});

describe("the ⌘K search", () => {
  const press = (key: string, init: KeyboardEventInit = {}) =>
    act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key, ...init })); });
  const open = async () => {
    const { CommandPalette } = await import("@/components/site/CommandPalette");
    await act(async () => root.render(<CommandPalette />));
    await flush();
    expect(fetches).toBe(0);
    await press("k", { metaKey: true });
  };

  it("fetches nothing until it opens, then finds what was typed meanwhile", async () => {
    await open();
    await type("ssc");
    expect(box.textContent).not.toContain("No tools found");
    arrive();
    expect(await text('[role="option"]')).toMatch(/SSC/);
    expect(fetches).toBe(1);
    await act(async () => { input().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    expect(push).toHaveBeenCalledWith("/exam-requirements/ssc/");
  });

  it("doesn't count a search closed before the list came as finding nothing", async () => {
    await open();
    await type("ssc");
    await asked();
    await press("Escape");
    expect(track).not.toHaveBeenCalled();
    arrive();
  });
});

describe("the search box on the page", () => {
  it("opens ?q= links with their results", async () => {
    window.history.replaceState(null, "", "/tools/?q=signature");
    const { ToolSearch } = await import("@/components/site/ToolSearch");
    await act(async () => root.render(<ToolSearch />));
    expect(box.textContent).not.toContain("No tools match");
    arrive();
    expect(await text('[role="option"]')).toMatch(/signature/i);
    expect(box.querySelectorAll('[role="option"]').length).toBeGreaterThan(1);
    window.history.replaceState(null, "", "/");
  });

  // It did nothing, though the ⌘K search opens the first result.
  it("opens the first result on Enter", async () => {
    const opened: (string | null)[] = [];
    box.addEventListener("click", (e) => {
      e.preventDefault();
      opened.push((e.target as Element).closest("a")?.getAttribute("href") ?? null);
    }, true);
    const { ToolSearch } = await import("@/components/site/ToolSearch");
    await act(async () => root.render(<ToolSearch />));
    arrive();
    await type("ssc");
    await text('[role="option"]');
    await act(async () => { input().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    expect(opened).toEqual(["/exam-requirements/ssc"]);
  });
});
