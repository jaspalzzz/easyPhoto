import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ImageToolShell } from "@/components/tools/ImageToolShell";
import {
  discardWorkflowPayload,
  setWorkflowPayload,
  WORKFLOW_SIGNATURE_KINDS,
} from "@/lib/workflowHandoff";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

const loadImageFromFile = vi.hoisted(() => vi.fn());
const ensureDecodable = vi.hoisted(() => vi.fn(async (file: File) => file));

vi.mock("@/lib/pipeline", () => ({ loadImageFromFile }));
vi.mock("@/lib/heic", () => ({ ensureDecodable }));

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  discardWorkflowPayload();
  loadImageFromFile.mockReset();
  ensureDecodable.mockClear();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  discardWorkflowPayload();
});

describe("ImageToolShell workflow receiver", () => {
  it("does not load a photo payload into a signature-only workspace", async () => {
    setWorkflowPayload(new Blob(["photo"], { type: "image/jpeg" }), "photo.jpg", {
      kind: "photo",
    });

    await act(async () => {
      root.render(
        <ImageToolShell acceptedWorkflowKinds={WORKFLOW_SIGNATURE_KINDS}>
          {() => <p>WORKSPACE_SOURCE_READY</p>}
        </ImageToolShell>
      );
    });

    expect(ensureDecodable).not.toHaveBeenCalled();
    expect(loadImageFromFile).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain("WORKSPACE_SOURCE_READY");
  });

  // On an exam page only the first pixels of the message were on a small phone's screen (30 Dec 2026).
  it("brings the message for a damaged file into view", async () => {
    const shown: Element[] = [];
    Element.prototype.scrollIntoView = function () { shown.push(this); };
    loadImageFromFile.mockRejectedValue(new Error("This picture can't be opened."));
    await act(async () => root.render(<ImageToolShell acceptedWorkflowKinds={WORKFLOW_SIGNATURE_KINDS}>{() => null}</ImageToolShell>));
    const input = container.querySelector<HTMLInputElement>("input[type=file]")!;
    Object.defineProperty(input, "files", { value: [new File(["x"], "broken.jpg", { type: "image/jpeg" })] });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    const message = container.querySelector('[role="alert"]')!;
    expect(message.textContent).toBe("This picture can't be opened.");
    expect(shown).toContain(message);
  });

  // The ad below slid up under the message, and away again six seconds later (30 Dec 2026).
  it("holds a phone's screen while a large photo opens", async () => {
    loadImageFromFile.mockReturnValue(new Promise(() => {}));
    await act(async () => root.render(<ImageToolShell acceptedWorkflowKinds={WORKFLOW_SIGNATURE_KINDS}>{() => null}</ImageToolShell>));
    const input = container.querySelector<HTMLInputElement>("input[type=file]")!;
    Object.defineProperty(input, "files", { value: [new File(["x"], "large.jpg", { type: "image/jpeg" })] });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(container.textContent).toContain("Reading your image…");
    expect(container.querySelector(".max-md\\:min-h-screen")!.textContent).toContain("Reading your image…");
  });
});
