/**
 * The visitor made a white background, tapped "Compress to KB" and pressed Back to
 * try another colour: the tool was empty and the work had to start again (30 Dec
 * 2026). The photo is now one tap away, on that page only, and only in memory.
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const push = vi.hoisted(() => vi.fn((to: string) => window.history.replaceState(null, "", to)));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/" }));
vi.mock("@/lib/heic", () => ({ ensureDecodable: async (file: File) => file }));
vi.mock("@/lib/pipeline", async (orig) => ({
  ...(await orig<object>()),
  loadImageFromFile: async () => ({ image: new Image(), size: { width: 30, height: 40 }, url: "blob:x" }),
}));

// Loaded when it is needed; ready here, so no test waits for it.
import "@/components/site/LastPhoto";
import { ImageToolShell } from "@/components/tools/ImageToolShell";
import { WorkflowNextSteps } from "@/components/site/WorkflowNextSteps";
import { PhotoTool } from "@/components/tool/PhotoTool";
import { PortalResizer } from "@/components/tools/PortalResizer";
import { useToolStore } from "@/store/useToolStore";
import { COUNTRY_SPECS } from "@/lib/countrySpecs";
import {
  discardWorkflowPayload,
  keepPhotoForReturn,
  photoOnPage,
  WORKFLOW_GENERIC_IMAGE_KINDS,
  WORKFLOW_SIGNATURE_KINDS,
  type WorkflowImageAssetKind,
} from "@/lib/workflowHandoff";
import { siteAnswers } from "./helpers/siteAnswers";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot> | null = null;
const wait = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const button = (name: string) => [...box.querySelectorAll("button")].find((b) => b.textContent?.includes(name));
const tap = async (name: string) => { act(() => button(name)!.click()); await wait(); };
const leave = () => { act(() => root?.unmount()); root = null; };

/** Opens a page of the site in the same tab. */
const visit = async (page: string, kinds: readonly WorkflowImageAssetKind[] = WORKFLOW_GENERIC_IMAGE_KINDS) => {
  leave();
  window.history.replaceState(null, "", page);
  root = createRoot(box);
  act(() => root!.render(
    <ImageToolShell acceptedWorkflowKinds={kinds}>
      {(source) => (
        <>
          <p>WORKING ON {source.file.name}</p>
          <WorkflowNextSteps
            getBlob={async () => new Blob(["made"], { type: "image/jpeg" })}
            filename="made.jpg"
            assetKind={kinds.includes("photo" as never) ? "photo" : "signature"}
            steps={[{ slug: "resize-kb", label: "Go on", hint: "", icon: null }]}
          />
        </>
      )}
    </ImageToolShell>,
  ));
  await wait();
};
const choose = async (name: string) => {
  const input = box.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { value: [new File(["x"], name, { type: "image/jpeg" })], configurable: true });
  act(() => void input.dispatchEvent(new Event("change", { bubbles: true })));
  await wait();
};
const AGAIN = "Use your last photo again";

beforeEach(async () => {
  siteAnswers();
  discardWorkflowPayload();
  // As in today's Chrome: an effect that returned this promise crashed the tool.
  Element.prototype.scrollIntoView = vi.fn(() => Promise.resolve()) as never;
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
  box = document.body.appendChild(document.createElement("div"));
  // A photo chosen by the visitor ends any offer left by the test before.
  await visit("/start/");
  await choose("start.jpg");
});
afterEach(() => { leave(); box.remove(); });

describe("back after Continue editing", () => {
  it("offers the visitor's own photo, on the screen, and opens it on a tap", async () => {
    await visit("/tools/white-background/");
    await choose("me.jpg");
    await tap("Go on");
    await visit("/tools/resize-kb/"); // opens made.jpg
    expect(box.textContent).toContain("WORKING ON made.jpg");

    await visit("/tools/white-background/");
    expect(box.textContent).not.toContain("WORKING ON");
    await vi.waitFor(() =>
      expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts.at(-1)).toBe(button(AGAIN)!.parentElement));
    await tap(AGAIN);
    expect(box.textContent).toContain("WORKING ON me.jpg");

    // Used: a second visit starts empty.
    await visit("/tools/white-background/");
    expect(button(AGAIN)).toBeUndefined();
  });

  it("waits for the browser to put the page back where it was before it scrolls", async () => {
    await visit("/tools/white-background/");
    await choose("me.jpg");
    await tap("Go on");
    discardWorkflowPayload();
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => frames.push(run));
    try {
      await visit("/tools/white-background/");
      expect(button(AGAIN)).toBeDefined();
      expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
      frames.forEach((run) => run(0));
      expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("offers nothing on another page, on a first visit, or without Continue editing", async () => {
    await visit("/tools/white-background/");
    expect(button(AGAIN)).toBeUndefined();
    await choose("me.jpg");
    await visit("/tools/white-background/");
    expect(button(AGAIN)).toBeUndefined();
    await choose("me.jpg");
    await tap("Go on");
    discardWorkflowPayload();
    await visit("/tools/background-removal/");
    expect(button(AGAIN)).toBeUndefined();
  });

  it("forgets it when the visitor chooses another photo, wherever they do", async () => {
    await visit("/tools/white-background/");
    await choose("me.jpg");
    await tap("Go on");
    discardWorkflowPayload();
    await visit("/tools/resize-kb/");
    await choose("other.jpg");
    await visit("/tools/white-background/");
    expect(button(AGAIN)).toBeUndefined();
  });

  it("never offers a signature to the photo tool of the same exam page", async () => {
    await visit("/exam-requirements/ibps/", WORKFLOW_SIGNATURE_KINDS);
    await choose("sign.jpg");
    await tap("Go on");
    discardWorkflowPayload();
    await visit("/exam-requirements/ibps/");
    expect(box.textContent).not.toContain("again");
    await visit("/exam-requirements/ibps/", WORKFLOW_SIGNATURE_KINDS);
    await tap("Use your last signature again");
    expect(box.textContent).toContain("WORKING ON sign.jpg");
  });

  it("writes nothing on the device", async () => {
    const write = vi.spyOn(Storage.prototype, "setItem");
    await visit("/tools/white-background/");
    await choose("me.jpg");
    await tap("Go on");
    await visit("/tools/white-background/");
    expect(write.mock.calls.filter((c) => c.join().includes("me.jpg"))).toEqual([]);
    write.mockRestore();
  });
});

it("works in the passport photo makers too", async () => {
  const processFile = vi.fn(async (file: File) => { useToolStore.setState({ sourceFile: file, status: "detecting" }); });
  const real = useToolStore.getState().processFile;
  useToolStore.setState({ processFile });
  const maker = async () => {
    leave();
    window.history.replaceState(null, "", "/us-passport-photo-maker/");
    root = createRoot(box);
    act(() => root!.render(<PhotoTool spec={COUNTRY_SPECS.us} />));
    await wait();
  };
  try {
    await maker();
    await choose("me.jpg");
    act(() => keepPhotoForReturn()); // what "Adjust the file size" does on its way out
    await maker();
    await tap(AGAIN);
    expect(processFile.mock.calls.map(([file]) => file.name)).toEqual(["me.jpg", "me.jpg"]);
  } finally {
    leave();
    useToolStore.setState({ processFile: real });
  }
});

// IBPS opens on its photo tab, BPSC, with a live photo, on the signature tab: the offer was on the other one.
it.each([
  ["ibps", WORKFLOW_SIGNATURE_KINDS, "Use your last signature again"],
  ["bpsc", WORKFLOW_GENERIC_IMAGE_KINDS, AGAIN],
] as const)("opens %s on the tab that has the offer", async (portalId, kinds, offer) => {
  leave();
  window.history.replaceState(null, "", `/exam-requirements/${portalId}/`);
  photoOnPage(new File(["x"], "mine.jpg", { type: "image/jpeg" }), kinds);
  keepPhotoForReturn();
  root = createRoot(box);
  act(() => root!.render(<PortalResizer portalId={portalId} compact />));
  await wait();
  expect(button(offer)).toBeDefined();
});
