/**
 * The Exam Application Kit's exam list is several phone screens long.
 * Choosing an exam far down it (Driving Licence, Voter ID) swapped the list for
 * the much shorter photo step and left the page at its new bottom, showing
 * only the footer (owner on an iPhone, 12 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const address = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push() {}, replace() {} }),
  usePathname: () => "/tools/exam-package/",
  useSearchParams: () => new URLSearchParams(address.search),
}));

import { ExamPackageTool } from "@/components/tools/ExamPackageTool";
import { CommandPalette } from "@/components/site/CommandPalette";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const scrolled: Element[] = [];
let navTop = 0;

beforeEach(async () => {
  address.search = "";
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
  const rect = Element.prototype.getBoundingClientRect;
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    if (this.matches('nav[aria-label="Progress"]')) return { top: navTop } as DOMRect;
    return rect.call(this);
  });
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  await act(async () => root.render(<ExamPackageTool />));
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.restoreAllMocks();
});

const pick = (name: string) =>
  act(async () => {
    [...box.querySelectorAll("button")].find((b) => b.textContent?.startsWith(name))!.click();
  });

describe("choosing an exam in the Exam Kit", () => {
  it("brings the photo step into view when the list was scrolled past it", async () => {
    navTop = -5000;
    await pick("Driving Licence");
    expect(scrolled).toEqual([box.querySelector('nav[aria-label="Progress"]')]);
  });

  it("doesn't move the page when the step is already on screen", async () => {
    navTop = 120;
    await pick("SSC");
    expect(scrolled).toEqual([]);
  });
});

// "gate" in the site search had no result, though the Kit has GATE (30 Dec 2026).
describe("arriving from the site search", () => {
  const search = async (params: string) => {
    address.search = params;
    await act(async () => root.render(<ExamPackageTool />));
  };
  /** The steps after the exam list load when one is chosen. */
  const back = async () => {
    const button = () => [...box.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Back");
    for (let i = 0; i < 50 && !button(); i++) await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await act(async () => button()!.click());
  };
  const heading = () => box.querySelector("p.font-semibold")?.textContent;

  it("opens on the exam that was searched for, on the screen, and again for the next one", async () => {
    await search("?exam=gate");
    expect(heading()).toBe("GATE");
    expect(scrolled).toEqual([box.querySelector('nav[aria-label="Progress"]')]);
    await search("?exam=ctet");
    expect(heading()).toBe("CTET");
  });

  it("shows the whole list for an exam it doesn't know", async () => {
    await search("?exam=constructor");
    expect(box.textContent).toContain("Which exam or form are you applying for?");
    expect(scrolled).toEqual([]);
  });

  it("lets the visitor pick another exam afterwards", async () => {
    await search("?exam=gate");
    await back();
    await pick("SSC");
    expect(heading()).toBe("SSC");
  });

  // The address said gate all along, so searching for it again changed nothing (30 Dec 2026).
  it("opens the same exam again from the search, after another was picked", async () => {
    window.history.replaceState(null, "", "/tools/exam-package/?exam=gate");
    await search("?exam=gate");
    // Drawing the search beside the Kit starts the Kit anew, on gate.
    await act(async () => root.render(<><ExamPackageTool /><CommandPalette /></>));
    await back();
    await pick("SSC");
    expect(heading()).toBe("SSC");

    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true })); });
    const field = box.querySelector<HTMLInputElement>('[role="dialog"] input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, "gate");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await vi.waitFor(() => expect(box.querySelector('[role="dialog"]')!.textContent).toContain("GATE"));
    scrolled.length = 0;
    await act(async () => { field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    expect(heading()).toBe("GATE");
    expect(scrolled).toContain(box.querySelector('nav[aria-label="Progress"]'));
    window.history.replaceState(null, "", "/");
  });
});
