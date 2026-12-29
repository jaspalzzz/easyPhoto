/**
 * The compliance checker re-checks the loaded file whenever the exam changes,
 * and each check is async (decode, then face analysis). These pin two rules:
 *
 * 1. Only the latest check may set the result — a slower, earlier check (for
 *    the previous exam or the previous file) must never overwrite a newer one.
 * 2. A signature is never checked against an exam with no signature upload;
 *    the "no separate signature upload" message stands alone, with no verdict.
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

const checkPhotoQuality = vi.hoisted(() => vi.fn());
vi.mock("@/lib/photoCheck", () => ({ checkPhotoQuality }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), deviceClass: () => "desktop" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { ComplianceCheckerTool } from "@/components/tools/ComplianceCheckerTool";
import { allPortalSpecs } from "@/lib/specRegistry";
import { discardWorkflowPayload, setWorkflowPayload } from "@/lib/workflowHandoff";
import type { PortalSpec } from "@/lib/portalPresets";
import { checkCompliance } from "@/lib/compliance";

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const SPECS = allPortalSpecs();
const FILE_BYTES = 30 * 1024;
const BMP = { width: 200, height: 230 };
const bitmap = () => ({ ...BMP, close: vi.fn() }) as unknown as ImageBitmap;

/** The "File size" line the checker shows for this file against an exam. */
const sizeLine = (s: PortalSpec, kind: "photo" | "signature" = "photo") =>
  checkCompliance(
    { bytes: FILE_BYTES, ...BMP, type: "image/jpeg" },
    s,
    kind
  ).checks.find((c) => c.label === "File size")!.detail;

// Two exams whose size verdicts read differently, so the visible "File size"
// line tells us which exam the shown result was checked against.
const UPLOADS = SPECS.filter((s) => !s.noPhotoUpload);
const EXAM_A = UPLOADS[0];
const EXAM_B = UPLOADS.find((s) => sizeLine(s) !== sizeLine(EXAM_A))!;
const WITH_SIG = SPECS.find((s) => s.sigLimitKb != null)!;
const NO_SIG = SPECS.find((s) => s.sigLimitKb == null)!;
const NO_SIG_MESSAGE = "doesn't specify a separate signature upload";

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const createImageBitmap = vi.fn();

beforeEach(() => {
  discardWorkflowPayload();
  checkPhotoQuality.mockReset();
  createImageBitmap.mockReset();
  vi.stubGlobal("createImageBitmap", createImageBitmap);
  (globalThis.HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext =
    () => null;
  Element.prototype.scrollIntoView = vi.fn();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  discardWorkflowPayload();
  vi.unstubAllGlobals();
});

async function mountWithHandoff(kind: "photo" | "signature", examId: string) {
  setWorkflowPayload(new Blob([new Uint8Array(FILE_BYTES)], { type: "image/jpeg" }), "x.jpg", {
    kind,
    examId,
  });
  await act(async () => root.render(<ComplianceCheckerTool />));
}

async function selectExam(id: string) {
  const select = container.querySelector<HTMLSelectElement>("#compliance-exam-select")!;
  await act(async () => {
    select.value = id;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

const flush = () => act(async () => {});

describe("ComplianceCheckerTool — only the latest check sets the result", () => {
  it("a slow decode for the previous exam does not overwrite the new exam's result", async () => {
    const first = deferred<ImageBitmap>();
    createImageBitmap.mockReturnValueOnce(first.promise).mockResolvedValueOnce(bitmap());
    checkPhotoQuality.mockResolvedValue([]);

    await mountWithHandoff("photo", EXAM_A.id);
    await selectExam(EXAM_B.id);
    await flush();
    expect(container.textContent).toContain(sizeLine(EXAM_B));

    // The earlier (exam A) check finishes last.
    first.resolve(bitmap());
    await flush();

    expect(container.textContent).toContain(sizeLine(EXAM_B));
    expect(container.textContent).not.toContain(sizeLine(EXAM_A));
    expect(container.textContent).not.toContain("Checking…");
  });

  it("slow face analysis from the previous exam does not add its checks to the new result", async () => {
    createImageBitmap.mockImplementation(async () => bitmap());
    const firstQuality = deferred<unknown[]>();
    checkPhotoQuality.mockReturnValueOnce(firstQuality.promise).mockResolvedValueOnce([]);

    await mountWithHandoff("photo", EXAM_A.id);
    await selectExam(EXAM_B.id);
    await flush();

    firstQuality.resolve([
      { label: "STALE_FACE_CHECK", status: "fail", detail: "from the previous exam" },
    ]);
    await flush();

    expect(container.textContent).toContain(sizeLine(EXAM_B));
    expect(container.textContent).not.toContain("STALE_FACE_CHECK");
    expect(container.textContent).not.toContain("Checking…");
  });
});

describe("ComplianceCheckerTool — no signature check for an exam without a signature upload", () => {
  const signatureButton = () =>
    [...container.querySelectorAll("button")].find((b) => b.textContent === "signature")!;

  it("changing to such an exam shows the message, runs no check and drops the old verdict", async () => {
    createImageBitmap.mockImplementation(async () => bitmap());

    await mountWithHandoff("signature", WITH_SIG.id);
    await flush();
    expect(container.textContent).toContain(sizeLine(WITH_SIG, "signature"));
    expect(createImageBitmap).toHaveBeenCalledTimes(1);

    await selectExam(NO_SIG.id);
    await flush();

    expect(createImageBitmap).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain(NO_SIG_MESSAGE);
    expect(container.textContent).not.toContain("File size");
    expect(container.textContent).not.toContain("Readiness");

    // The file is kept: picking an exam with a signature upload re-checks it.
    await selectExam(WITH_SIG.id);
    await flush();
    expect(createImageBitmap).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain(sizeLine(WITH_SIG, "signature"));
  });

  it("a signature check still in flight for the previous exam does not land", async () => {
    const first = deferred<ImageBitmap>();
    createImageBitmap.mockReturnValueOnce(first.promise);

    await mountWithHandoff("signature", WITH_SIG.id);
    await selectExam(NO_SIG.id);
    first.resolve(bitmap());
    await flush();

    expect(container.textContent).toContain(NO_SIG_MESSAGE);
    expect(container.textContent).not.toContain("File size");
    expect(container.textContent).not.toContain("Checking…");
  });

  it("switching a photo check to signature on such an exam drops the in-flight photo result", async () => {
    const first = deferred<ImageBitmap>();
    createImageBitmap.mockReturnValueOnce(first.promise);
    checkPhotoQuality.mockResolvedValue([]);

    await mountWithHandoff("photo", NO_SIG.id);
    await act(async () => signatureButton().click());
    first.resolve(bitmap());
    await flush();

    expect(container.textContent).toContain(NO_SIG_MESSAGE);
    expect(container.textContent).not.toContain("File size");
    expect(container.textContent).not.toContain("Checking…");
  });

  it("a signature handed over for such an exam is not checked", async () => {
    createImageBitmap.mockImplementation(async () => bitmap());

    await mountWithHandoff("signature", NO_SIG.id);
    await flush();

    expect(createImageBitmap).not.toHaveBeenCalled();
    expect(container.textContent).toContain(NO_SIG_MESSAGE);
    expect(container.textContent).not.toContain("File size");
  });
});

describe("ComplianceCheckerTool — a score only for a file that can be judged", () => {
  it("says a live-photo form takes no photo file, and offers the signature check", async () => {
    await mountWithHandoff("photo", "ssc");
    await flush();
    expect(container.textContent).toContain("takes your photo live");
    expect(container.textContent).not.toContain("/100");
    expect(createImageBitmap).not.toHaveBeenCalled();
    const button = [...container.querySelectorAll("button")].find((b) => b.textContent === "Check my signature")!;
    await act(async () => button.click());
    expect(container.querySelector("input[type=file]")).not.toBeNull();
  });

  it("gives a broken or renamed file a message, not a score", async () => {
    createImageBitmap.mockRejectedValue(new Error("decode"));
    await mountWithHandoff("photo", EXAM_A.id);
    await flush();
    expect(container.textContent).toContain("can't be opened as a picture");
    expect(container.textContent).not.toContain("/100");
  });
});
