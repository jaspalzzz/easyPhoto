/** A search list that couldn't be fetched says so, and the next key tries again. */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const state = vi.hoisted(() => ({ offline: true, track: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/tools/", useRouter: () => ({ push() {} }) }));
vi.mock("@/lib/analytics", () => ({ track: state.track }));
vi.mock("@/lib/toolSearch", () => ({
  buildSearchIndex: () => {
    if (state.offline) throw new Error("offline");
    return [];
  },
  searchTools: () => ({ results: [{ title: "SSC", category: "", path: "/exam-requirements/ssc/", keywords: [] }], total: 1 }),
}));

import { CommandPalette } from "@/components/site/CommandPalette";
import { MobileNav } from "@/components/site/MobileNav";
import { ToolSearch } from "@/components/site/ToolSearch";

const find = (selector: string) => document.querySelector<HTMLElement>(selector);
async function text(selector: string): Promise<string> {
  for (let i = 0; i < 100 && !find(selector); i++) {
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  }
  return find(selector)?.textContent ?? "";
}
const type = (value: string) =>
  act(async () => {
    const input = document.querySelector("input")!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));

it.each([
  ["the ⌘K search", <CommandPalette key="a" />, () => document.dispatchEvent(new CustomEvent("cmd-palette-open"))],
  ["the box on the page", <ToolSearch key="b" />, () => {}],
  ["the phone menu", <MobileNav key="c" />, () => find('[aria-label="Open menu"]')!.click()],
])("%s", async (_, element, open) => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  Element.prototype.scrollIntoView = () => {};
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  await act(async () => root.render(element));
  await act(async () => { open(); });
  await type("zz");
  expect(await text('[role="status"]')).toMatch(/^Search couldn't load\. Check your connection and try again\./);
  expect(warn).toHaveBeenCalled();
  expect(state.track).not.toHaveBeenCalled();
  await act(async () => root.unmount());
  box.remove();
  warn.mockRestore();
});

it("tries again on the next key", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  await act(async () => root.render(<ToolSearch />));
  await type("ss");
  await text('[role="status"]');
  state.offline = false;
  await type("ssc");
  expect(await text('[role="option"]')).toMatch(/SSC/);
  expect(find('[role="status"]')).toBeNull();
  await act(async () => root.unmount());
  box.remove();
});
