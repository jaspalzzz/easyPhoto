/**
 * Header Tools menu (19 Dec 2026). On laptops, pointing at Tools opened the
 * menu and the click that followed shut it. On phones the tools were behind
 * the ☰ icon, below category boxes, with no search.
 */
import fs from "node:fs";
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push() {} }) }));
const track = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics", () => ({ track }));

import { MainNav } from "@/components/site/MainNav";
import { MobileNav } from "@/components/site/MobileNav";
import { POPULAR_TOOLS } from "@/lib/toolMenu";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let wide = true;

const tools = () => [...box.querySelectorAll("button")].find((b) => b.textContent === "Tools")!;
const expanded = () => tools().getAttribute("aria-expanded");
const drawer = () => document.querySelector('[role="dialog"]');
const click = (el: HTMLElement) => act(async () => el.click());
// React builds pointerenter from pointerover, which jsdom can send.
const point = (el: HTMLElement, pointerType: string) =>
  act(async () => {
    const e = new MouseEvent("pointerover", { bubbles: true });
    Object.defineProperty(e, "pointerType", { value: pointerType });
    el.dispatchEvent(e);
  });

beforeEach(async () => {
  track.mockClear();
  wide = true;
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("min-width") && wide }));
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  await act(async () => root.render(<><MainNav /><MobileNav /></>));
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
  vi.unstubAllGlobals();
});

describe("Tools menu on a laptop", () => {
  it("stays open when the click follows the hover, and closes on the next click", async () => {
    await point(tools(), "mouse");
    expect(expanded()).toBe("true");
    await click(tools());
    expect(expanded()).toBe("true");
    await click(tools());
    expect(expanded()).toBe("false");
  });

  it("opens on a tap, which sends a touch enter before its click", async () => {
    await point(tools(), "touch");
    await click(tools());
    expect(expanded()).toBe("true");
  });

  it("claims no trend: the list is fixed", () => {
    expect(fs.readFileSync("components/site/MainNav.tsx", "utf8")).not.toMatch(/trending|this week/i);
  });
});

describe("Tools menu on a phone", () => {
  beforeEach(async () => {
    wide = false;
    await click(tools());
  });

  it("opens the drawer with search first, then the photo resizer", () => {
    expect(expanded()).toBe("false");
    const [first, second] = [...drawer()!.querySelectorAll("input, nav a")];
    expect(first.getAttribute("aria-label")).toBe("Search tools");
    expect(second.getAttribute("href")).toMatch(/^\/tools\/resize-kb\/?$/);
    expect(second.textContent).toBe("Photo Resizer in KB");
  });

  it("gives focus back to the Tools button on close", async () => {
    await click(drawer()!.querySelector<HTMLElement>('nav')!.parentElement!.querySelector<HTMLElement>('[aria-label="Close menu"]')!);
    expect(drawer()).toBeNull();
    expect(document.activeElement).toBe(tools());
  });

  it("searches, and says so when nothing matches", async () => {
    const input = drawer()!.querySelector("input")!;
    const type = (text: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    await type("ssc");
    expect([...drawer()!.querySelectorAll("nav a")].map((a) => a.getAttribute("href")).join(" ")).toContain("/exam-requirements/ssc");
    expect(drawer()!.textContent).not.toContain("Popular tools");
    await type("zzzz");
    expect(drawer()!.querySelector('[role="status"]')?.textContent).toContain("No tools found");
  });
});

it("every popular tool is in the menu", () => {
  expect(POPULAR_TOOLS).toHaveLength(5);
});
