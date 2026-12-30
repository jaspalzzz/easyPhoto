/**
 * "Run a photo pre-check" opened the checker at its top with an empty upload box, and the
 * score 220 px below the screen of a phone: the file looked lost (30 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const quality = vi.hoisted(() => vi.fn());
const type = vi.hoisted(() => vi.fn());
vi.mock("@/lib/imageType", async (orig) => ({ ...(await orig<object>()), realImageType: type }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));
vi.mock("@/lib/heic", () => ({ ensureDecodable: async () => { throw new Error("damaged"); } }));
vi.mock("@/lib/photoCheck", () => ({ checkPhotoQuality: quality }));

import { ComplianceCheckerTool } from "@/components/tools/ComplianceCheckerTool";
import { discardWorkflowPayload, setWorkflowPayload } from "@/lib/workflowHandoff";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const scrolled = vi.fn();
beforeEach(() => {
  scrolled.mockReset();
  quality.mockReset();
  type.mockReset().mockResolvedValue("image/jpeg");
  discardWorkflowPayload();
  vi.stubGlobal("createImageBitmap", async () => ({ width: 200, height: 230, close() {} }));
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
  Element.prototype.scrollIntoView = scrolled;
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const sent = () => setWorkflowPayload(new Blob([new Uint8Array(30 * 1024)], { type: "image/jpeg" }), "my-photo.jpg", { kind: "photo", examId: "ibps" });
const settled = (words: string) => vi.waitFor(() => act(async () => expect(host.textContent).toContain(words)));

it("shows the result and the file's name for a file from another tool, once", async () => {
  quality.mockResolvedValue([]);
  sent();
  await act(async () => root.render(<ComplianceCheckerTool />));
  await settled("100/100");
  expect(scrolled).toHaveBeenCalledTimes(1);
  expect(host.textContent).toContain("my-photo.jpg");
  expect(host.textContent).toContain("Check another file");
  // With large text the button has no room beside the name, and was cut off at the side.
  const again = [...host.querySelectorAll("label")].find((l) => l.textContent === "Check another file")!;
  expect(again.parentElement!.className).toMatch(/flex-wrap/);
  expect(again.className).not.toMatch(/shrink-0/);
  expect(host.textContent).not.toContain("Drop the file you plan to upload");
  // Another exam for the same file doesn't move the page again.
  const select = host.querySelector("select")!;
  await act(async () => {
    select.value = "sbi";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settled("100/100");
  expect(scrolled).toHaveBeenCalledTimes(1);
});

it("does nothing to the page when no file came along", async () => {
  await act(async () => root.render(<ComplianceCheckerTool />));
  expect(scrolled).not.toHaveBeenCalled();
  expect(host.textContent).toContain("Drop the file you plan to upload");
});

it("gives no score before the photo itself was looked at", async () => {
  let finish!: (rows: unknown[]) => void;
  quality.mockReturnValue(new Promise((done) => (finish = done)));
  sent();
  await act(async () => root.render(<ComplianceCheckerTool />));
  await settled("Looking at the photo");
  expect(host.textContent).not.toContain("/100");
  // The photo checks come in above them, and pushed them away from under a finger.
  expect(host.textContent).not.toContain("Save / share result");
  expect(host.textContent).not.toContain("See the full spec");
  expect(host.querySelector('[aria-hidden="true"].min-h-\\[26rem\\]')).not.toBeNull();
  await act(async () => finish([{ label: "Face brightness", status: "fail", detail: "The face is so dark that it is hard to see." }]));
  await settled("60/100");
});

it("says so when the photo could not be looked at, instead of a clean result", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  quality.mockRejectedValue(new Error("Loading chunk 12 failed"));
  sent();
  await act(async () => root.render(<ComplianceCheckerTool />));
  await settled("were not checked");
  expect(host.textContent).not.toContain("100/100");
});

it("says so for a HEIC photo that can't be opened here", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("createImageBitmap", async () => { throw new Error("cannot decode"); });
  type.mockResolvedValue("image/heic");
  setWorkflowPayload(new Blob([new Uint8Array(30 * 1024)], { type: "image/heic" }), "me.heic", { kind: "photo", examId: "ibps" });
  await act(async () => root.render(<ComplianceCheckerTool />));
  await settled("were not checked");
  expect(host.textContent).toContain("HEIC photo can't be opened here");
  expect(quality).not.toHaveBeenCalled();
});

// At 390 x 844 the ad at the bottom of the screen covered 22 px of the upload button.
it("on a phone the exam and document names stand beside their controls, not above", async () => {
  await act(async () => root.render(<ComplianceCheckerTool />));
  const names = [host.querySelector('label[for="compliance-exam-select"]')!, [...host.querySelectorAll("span")].find((s) => s.textContent === "Document")!];
  for (const name of names) {
    expect(name.parentElement!.className).toMatch(/max-sm:flex /);
    expect(name.className).not.toMatch(/(^| )mb-/);
  }
});
