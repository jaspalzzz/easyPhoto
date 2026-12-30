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
vi.mock("@/lib/photoCheck", () => ({ checkPhotoQuality: async () => [] }));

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

it("the form's page takes a signature on its signature tab", async () => {
  setWorkflowPayload(new Blob(["x"], { type: "image/jpeg" }), "sign.jpg", { kind: "signature", examId: "ibps" });
  // The tab that is open consumes what was handed over: the photo tab threw a signature away.
  await act(async () => root.render(<PortalResizer portalId="ibps" compact />));
  const open = [...host.querySelectorAll("button")].filter((b) => /border-brand/.test(b.className)).map((b) => b.textContent);
  expect(open.join()).toMatch(/signature/i);
});
