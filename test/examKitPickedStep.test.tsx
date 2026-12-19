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

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push() {}, replace() {} }),
  usePathname: () => "/tools/exam-package/",
  useSearchParams: () => new URLSearchParams(),
}));

import { ExamPackageTool } from "@/components/tools/ExamPackageTool";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const scrolled: Element[] = [];
let navTop = 0;

beforeEach(async () => {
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
