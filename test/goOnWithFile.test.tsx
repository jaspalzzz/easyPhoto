/**
 * With the connection gone, going on to another tool ended on the browser's error page and
 * the photo was lost: from the home page, a finished file and the photo checker (30 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { HeroStarter } from "@/components/site/HeroStarter";
import { HomeStarter } from "@/components/site/HomeStarter";
import { WorkflowNextSteps } from "@/components/site/WorkflowNextSteps";
import { CONNECTION_LOST } from "@/lib/loadError";
import { consumeWorkflowPayload, discardWorkflowPayload, peekWorkflowPayloadKind } from "@/lib/workflowHandoff";
import { useToolStore } from "@/store/useToolStore";
import { siteAnswers, siteGone } from "./helpers/siteAnswers";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  push.mockReset();
  discardWorkflowPayload();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  Element.prototype.scrollIntoView = vi.fn();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  useToolStore.getState().setPendingFile(null);
});

const draw = (node: React.ReactNode) => act(async () => root.render(node));
const button = (name: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.includes(name));
const tap = (name: string) => act(async () => button(name)!.click());
const choose = async (name: string) => {
  const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { value: [new File(["x"], name, { type: "image/jpeg" })], configurable: true });
  await act(async () => void input.dispatchEvent(new Event("change", { bubbles: true })));
};

describe("the home page's photo box", () => {
  it("keeps the photo when the tool's page can't be reached, and goes on with it afterwards", async () => {
    siteGone();
    await draw(<HomeStarter art={null} />);
    await choose("me.jpg");
    expect(push).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(CONNECTION_LOST);

    await tap("Try again"); // still gone
    expect(push).not.toHaveBeenCalled();
    expect(host.textContent).toContain(CONNECTION_LOST);

    siteAnswers();
    await tap("Try again");
    expect(push).toHaveBeenCalledExactlyOnceWith("/tools/resize-kb/");
    expect(consumeWorkflowPayload(["image"])?.filename).toBe("me.jpg");
  });

  it("goes on with the photo chosen last", async () => {
    siteGone();
    await draw(<HomeStarter art={null} />);
    await choose("first.jpg");
    siteAnswers();
    await choose("second.jpg");
    expect(push).toHaveBeenCalledTimes(1);
    expect(consumeWorkflowPayload(["image"])?.filename).toBe("second.jpg");
  });

  it("doesn't pull a visitor back who left while the page was asked for", async () => {
    let answer = () => {};
    vi.stubGlobal("fetch", () => new Promise<Response>((done) => { answer = () => done(new Response(null)); }));
    await draw(<HomeStarter art={null} />);
    await choose("me.jpg");
    expect(host.textContent).toContain("Opening your photo…");
    await draw(<p>another page</p>);
    await act(async () => answer());
    expect(push).not.toHaveBeenCalled();
    expect(peekWorkflowPayloadKind()).toBeNull();
  });
});

describe("Continue editing", () => {
  const steps = (made: string, outOfDate = false) => (
    <WorkflowNextSteps
      getBlob={async () => new Blob([made])}
      filename={`${made}.jpg`}
      assetKind="photo"
      outOfDate={outOfDate}
      steps={[{ slug: "resize-kb", label: "Go on", hint: "", icon: null }]}
    />
  );

  it("stays with the finished file and can be pressed again", async () => {
    siteGone();
    await draw(steps("made"));
    await tap("Go on");
    expect(push).not.toHaveBeenCalled();
    expect(button("Go on")!.disabled).toBe(false);
    expect(host.textContent).toContain(CONNECTION_LOST);
    siteAnswers();
    await tap("Try again");
    expect(push).toHaveBeenCalledWith("/tools/resize-kb/");
    expect(peekWorkflowPayloadKind()).toBe("photo");
  });

  it("doesn't carry a file that went out of date meanwhile", async () => {
    siteGone();
    await draw(steps("made"));
    await tap("Go on");
    await draw(steps("made", true));
    siteAnswers();
    await tap("Try again");
    expect(push).not.toHaveBeenCalled();
    expect(peekWorkflowPayloadKind()).toBeNull();
  });
});

// On a weak line nothing showed for up to 10 seconds that the tap had worked (30 Dec 2026).
it("says that the next page is on its way, also when it is tried again", async () => {
  siteGone();
  await draw(<HeroStarter kind="passport" />);
  await tap("United States");
  await choose("me.jpg");
  expect(host.textContent).not.toContain("Opening the next page…");
  expect(button("Try again")!.querySelector("svg")).toBeNull();
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  await tap("Try again");
  expect(button("Try again")!.querySelector("svg.animate-spin")).not.toBeNull();
  await tap("United Kingdom");
  await tap("Continue with this photo");
  expect(host.querySelector('[role="status"]')?.textContent).toBe("Opening the next page…");
});

it("the passport page keeps the photo, and forgets the country that was missed", async () => {
  siteGone();
  await draw(<HeroStarter kind="passport" />);
  await tap("United States");
  await choose("me.jpg");
  expect(push).not.toHaveBeenCalled();
  expect(host.textContent).toContain(CONNECTION_LOST);
  expect(useToolStore.getState().pendingFile?.name).toBe("me.jpg");
  await tap("United Kingdom");
  expect(host.textContent).not.toContain(CONNECTION_LOST);
  siteAnswers();
  await tap("Continue with this photo");
  expect(push).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("uk"));
});
