/**
 * The checker's Fix button left the file behind: a signature always, and a photo for each of
 * the 40 forms without a page of its own (30 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const look = vi.hoisted(() => vi.fn(async (): Promise<unknown> => []));
vi.mock("@/lib/photoCheck", () => ({ checkPhotoQuality: look }));

import { ComplianceCheckerTool } from "@/components/tools/ComplianceCheckerTool";
import { PortalResizer } from "@/components/tools/PortalResizer";
import {
  clearExamWorkflowDraft,
  discardWorkflowPayload,
  getExamWorkflowDraft,
  peekWorkflowPayloadKind,
  setWorkflowPayload,
} from "@/lib/workflowHandoff";
import { siteAnswers } from "./helpers/siteAnswers";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  siteAnswers();
  push.mockReset();
  discardWorkflowPayload();
  clearExamWorkflowDraft();
  vi.stubGlobal("createImageBitmap", async () => ({ width: 900, height: 900, close() {} }));
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
  Element.prototype.scrollIntoView = vi.fn();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  discardWorkflowPayload();
  clearExamWorkflowDraft();
  vi.unstubAllGlobals();
});

const button = (words: RegExp) => [...host.querySelectorAll("button, a")].find((b) => words.test(b.textContent!)) as HTMLElement;
/** Checks a file far too large for any of these forms, and presses Fix. */
async function fix(kind: "photo" | "signature", examId: string) {
  setWorkflowPayload(new Blob([new Uint8Array(4_000_000)], { type: "image/jpeg" }), "mine.jpg", { kind, examId });
  await act(async () => root.render(<ComplianceCheckerTool />));
  await vi.waitFor(() => act(async () => expect(button(/^Fix it/)).toBeDefined()));
  await act(async () => button(/^Fix it/).click());
}

it.each([["photo", "ds160"], ["photo", "rpsc"], ["signature", "gate"]] as const)("a %s for %s goes to the Exam Kit with the form chosen", async (kind, examId) => {
  await fix(kind, examId);
  expect(push).toHaveBeenCalledWith("/tools/exam-package/");
  const draft = getExamWorkflowDraft();
  expect(draft?.examId).toBe(examId);
  expect(draft?.[kind]).toMatchObject({ filename: "mine.jpg", kind });
});

it.each(["photo", "signature"] as const)("a %s for a form with its own page goes there", async (kind) => {
  await fix(kind, "ibps");
  expect(push).toHaveBeenCalledWith(expect.stringMatching(/ibps.*#resizer$/));
  expect(peekWorkflowPayloadKind()).toBe(kind);
  expect(getExamWorkflowDraft()).toBeNull();
});

// It was a plain link: the photo had to be chosen again, for APPSC's size (30 Dec 2026).
it.each(["tnpsc", "kerala-psc"])("'Add name and date' takes the photo along, for %s", async (examId) => {
  setWorkflowPayload(new Blob(["x"], { type: "image/jpeg" }), "mine.jpg", { kind: "photo", examId });
  await act(async () => root.render(<ComplianceCheckerTool />));
  await vi.waitFor(() => act(async () => expect(button(/^Add name and date$/)).toBeDefined()));
  await act(async () => button(/^Add name and date$/).click());
  expect(push).toHaveBeenCalledWith("/tools/photo-with-name-date/");
  expect(peekWorkflowPayloadKind()).toBe("photo");
  expect(getExamWorkflowDraft()).toMatchObject({ examId, photo: { filename: "mine.jpg" } });
});

// On a phone it was two screens below "Fix them before you upload".
it("Fix is right under the score, once, and there before the photo has been looked at", async () => {
  let looked!: (rows: unknown[]) => void;
  look.mockReturnValueOnce(new Promise((done) => (looked = done)));
  setWorkflowPayload(new Blob([new Uint8Array(4_000_000)], { type: "image/jpeg" }), "mine.jpg", { kind: "photo", examId: "ibps" });
  await act(async () => root.render(<ComplianceCheckerTool />));
  await vi.waitFor(() => act(async () => expect(host.textContent).toContain("Looking at the photo")));
  const score = host.querySelector('[role="status"]')!;
  const early = score.nextElementSibling;
  expect(early?.textContent).toMatch(/^Fix it/);
  await act(async () => looked([]));
  expect(host.textContent).toContain("/100");
  expect(score.nextElementSibling).toBe(early);
  // At 200% text the words beside the number ran out of the box and off the screen.
  expect(score.querySelector(".flex-wrap > .basis-36")?.textContent).toMatch(/^Measurable issues/);
  expect([...host.querySelectorAll("button")].filter((b) => /^Fix it/.test(b.textContent!))).toHaveLength(1);
});

// A photo of the right file size with a far too small face got an amber score and no way on.
it.each([
  ["upsc", "Fix it — crop closer for UPSC", /upsc.*#resizer$/],
  ["nta", "Fix it — crop closer for NTA", /jee-main-neet.*#resizer$/],
] as const)("a face too small for %s can be fixed, with the photo", async (examId, words, to) => {
  look.mockResolvedValueOnce([{ label: "Head size", status: "warn", detail: "Your head fills about 29% of the height", cropCloser: true }]);
  setWorkflowPayload(new Blob([new Uint8Array(100_000)], { type: "image/jpeg" }), "mine.jpg", { kind: "photo", examId });
  await act(async () => root.render(<ComplianceCheckerTool />));
  await vi.waitFor(() => act(async () => expect(button(/^Fix it/)?.textContent?.trim()).toBe(words)));
  await act(async () => button(/^Fix it/).click());
  expect(push).toHaveBeenCalledWith(expect.stringMatching(to));
});

it.each([
  ["ibps", { cropCloser: true }],
  ["upsc", {}],
])("no such button for %s when a closer crop is not the cure", async (examId, more) => {
  vi.stubGlobal("createImageBitmap", async () => ({ width: 200, height: 230, close() {} }));
  look.mockResolvedValueOnce([{ label: "Head size", status: "warn", detail: "x", ...more }]);
  setWorkflowPayload(new Blob([new Uint8Array(30_000)], { type: "image/jpeg" }), "mine.jpg", { kind: "photo", examId });
  await act(async () => root.render(<ComplianceCheckerTool />));
  await vi.waitFor(() => act(async () => expect(host.textContent).toContain("Head size")));
  expect(button(/^Fix it/)).toBeUndefined();
});

it("the form's page takes a signature on its signature tab", async () => {
  setWorkflowPayload(new Blob(["x"], { type: "image/jpeg" }), "sign.jpg", { kind: "signature", examId: "ibps" });
  // The tab that is open consumes what was handed over: the photo tab threw a signature away.
  await act(async () => root.render(<PortalResizer portalId="ibps" compact />));
  const open = [...host.querySelectorAll("button")].filter((b) => /border-brand/.test(b.className)).map((b) => b.textContent);
  expect(open.join()).toMatch(/signature/i);
});
