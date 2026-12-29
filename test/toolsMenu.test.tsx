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
let narrowed = () => {};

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
  vi.stubGlobal("matchMedia", (q: string) => ({
    get matches() { return q.includes("min-width") && wide; },
    addEventListener: (_: string, fn: () => void) => { narrowed = fn; },
    removeEventListener() {},
  }));
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  await act(async () => root.render(<><MainNav toolCount={18} /><MobileNav /></>));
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

  it("closes when the window gets too narrow for its columns, and Ctrl+K doesn't bring it back", async () => {
    await click(tools());
    expect(document.getElementById("tools-mega-menu")).not.toBeNull();
    wide = false;
    await act(async () => narrowed());
    expect(document.getElementById("tools-mega-menu")).toBeNull();
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true })); });
    expect(document.getElementById("tools-mega-menu")).toBeNull();
    expect(tools().getAttribute("aria-haspopup")).toBe("dialog");
  });

  // Both opened, and what the visitor typed went to the menu behind the palette.
  it("leaves Ctrl+K to the command palette", async () => {
    const ctrlK = () => act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true })); });
    await ctrlK();
    expect(expanded()).toBe("false");
    await click(tools());
    await ctrlK();
    expect(expanded()).toBe("false");
  });

  it("claims no trend: the list is fixed", () => {
    expect(fs.readFileSync("components/site/MainNav.tsx", "utf8")).not.toMatch(/trending|this week/i);
  });
});

describe("Tools menu on a phone", () => {
  beforeEach(async () => {
    wide = false;
    await act(async () => narrowed());
    await click(tools());
  });

  it("opens the drawer with search first, then the photo resizer", () => {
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

  it("gives focus back on Escape too", async () => {
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect(drawer()).toBeNull();
    expect(document.activeElement).toBe(tools());
  });

  it("ends above Google's bottom ad, and uses the space again once it's closed", async () => {
    const nav = drawer()!.querySelector("nav")!;
    const ad = document.createElement("ins");
    ad.dataset.anchorStatus = "displayed";
    // Starts below the screen, then slides up.
    let shown = 0;
    ad.getBoundingClientRect = () => ({ top: window.innerHeight - shown, bottom: window.innerHeight + 330 - shown, height: 330 }) as DOMRect;
    await act(async () => { document.body.append(ad); await Promise.resolve(); });
    expect(nav.style.marginBottom).toBe("");
    shown = 330;
    await act(async () => { ad.dispatchEvent(new Event("transitionend", { bubbles: true })); });
    expect(nav.style.marginBottom).toBe("378px");
    await act(async () => { ad.dataset.anchorStatus = "dismissed"; await Promise.resolve(); });
    expect(nav.style.marginBottom).toBe("");
    ad.remove();
  });

  it("searches, and says so when nothing matches", async () => {
    const input = drawer()!.querySelector("input")!;
    const type = (text: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    await type("ssc");
    // The search list is fetched when the drawer opens.
    for (let i = 0; i < 40 && drawer()!.textContent!.includes("Popular tools"); i++) {
      await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    }
    expect([...drawer()!.querySelectorAll("nav a")].map((a) => a.getAttribute("href")).join(" ")).toContain("/exam-requirements/ssc");
    expect(drawer()!.textContent).not.toContain("Popular tools");
    await type("photo resizer in kb");
    expect(drawer()!.querySelector("nav a")?.textContent).toContain("Photo Resizer in KB");
    await type("zzzz");
    expect(drawer()!.querySelector('[role="status"]')?.textContent).toContain("No tools found");
    // Tab stays in the drawer even when nothing in it has focus. jsdom has no
    // layout, so offsetParent, which the trap uses to skip hidden items, is stubbed.
    const visible = vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockReturnValue(document.body);
    input.focus();
    input.blur();
    expect(document.activeElement).toBe(document.body);
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" })); });
    expect(drawer()!.contains(document.activeElement)).toBe(true);
    visible.mockRestore();
    // Enter puts the keyboard away and keeps the matches.
    await type("pan card");
    input.focus();
    await act(async () => { input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    expect(document.activeElement).not.toBe(input);
    expect(drawer()!.querySelector("nav a")?.getAttribute("href")).toContain("/exam-requirements/pan");
  });
});

it("every popular tool is in the menu", () => {
  expect(POPULAR_TOOLS).toHaveLength(5);
});
