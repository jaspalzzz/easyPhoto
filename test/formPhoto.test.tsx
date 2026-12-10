/**
 * "passport size photo" searchers want a form photo: head and shoulders,
 * 35 x 45 mm. Picking India sent them to the maker for missions abroad, which
 * cropped to the face (80-85% of the frame) and told them they need no photo
 * (10 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { headAndShouldersCrop } from "@/lib/photoEdit";
import { consumeWorkflowPayload } from "@/lib/workflowHandoff";
import { useToolStore } from "@/store/useToolStore";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/components/tool/Uploader", () => ({
  Uploader: ({ onFile }: { onFile: (f: File) => void }) => (
    <button onClick={() => onFile(new File(["x"], "me.jpg"))}>add photo</button>
  ),
}));
vi.mock("@/components/tools/FormPhotoTool", () => ({ FormPhotoTool: FakeTool }));
function FakeTool({ onPhoto }: { onPhoto?: (f: File) => void }) {
  return <button onClick={() => onPhoto?.(new File(["y"], "second.jpg"))}>form tool</button>;
}

import { HeroStarter } from "@/components/site/HeroStarter";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const button = (name: string) => [...box.querySelectorAll("button")].find((b) => b.textContent?.includes(name));
const tap = async (name: string) => {
  await act(async () => button(name)!.click());
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
};
const pending = () => useToolStore.getState().pendingFile;

beforeEach(async () => {
  push.mockReset();
  useToolStore.setState({ pendingFile: null });
  consumeWorkflowPayload(["photo"]);
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  await act(async () => root.render(<HeroStarter kind="passport" />));
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.restoreAllMocks();
});

describe("the passport page's photo picker", () => {
  it("makes an Indian form photo on the page", async () => {
    await tap("add photo");
    expect(push).not.toHaveBeenCalled();
    expect(button("form tool")).toBeDefined();
    expect(consumeWorkflowPayload(["photo"])?.filename).toBe("me.jpg");
  });

  it("still sends other countries to their maker", async () => {
    await tap("United States");
    await tap("add photo");
    expect(push).toHaveBeenCalledTimes(1);
    expect(pending()?.name).toBe("me.jpg");
    expect(button("form tool")).toBeUndefined();
  });

  it("keeps the latest photo when another country is picked, and can come back", async () => {
    await tap("add photo");
    await tap("form tool");
    await tap("United States");
    expect(pending()?.name).toBe("second.jpg");
    expect(button("form tool")).toBeUndefined();
    await tap("India");
    await tap("Continue with this photo");
    expect(button("form tool")).toBeDefined();
    expect(push).not.toHaveBeenCalled();
  });

  it("links the maker for passports abroad, with the photo", async () => {
    await tap("add photo");
    await tap("India passport photo maker");
    expect(push).toHaveBeenCalledWith("/india-passport-photo-maker/");
    expect(pending()?.name).toBe("me.jpg");
  });

  it("keeps the photo when the tool can't load", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.resetModules();
    vi.doMock("@/components/tools/FormPhotoTool", () => { throw new Error("ChunkLoadError"); });
    await tap("add photo");
    expect(box.querySelector('[role="alert"]')!.textContent).toContain("couldn't open");
    vi.resetModules();
    vi.doMock("@/components/tools/FormPhotoTool", () => ({ FormPhotoTool: FakeTool }));
    await tap("Continue with this photo");
    expect(button("form tool")).toBeDefined();
  });

  it("leaves the page Google reads alone", () => {
    expect(renderToString(<HeroStarter kind="passport" />)).not.toMatch(/Indian passport abroad|couldn/);
  });
});

describe("the head-and-shoulders crop", () => {
  const aspect = 35 / 45;
  const size = { width: 1000, height: 1400 };
  const head = { left: 400, right: 600, top: 300, bottom: 580 };

  it("leaves the head well short of a close-up, in the middle, with space above", () => {
    const c = headAndShouldersCrop(head, size, aspect)!;
    expect(280 / c.height).toBeCloseTo(0.6, 1);
    expect(c.width / c.height).toBeCloseTo(aspect, 2);
    expect(Math.abs(c.x + c.width / 2 - 500)).toBeLessThanOrEqual(1);
    expect(c.y).toBeLessThan(head.top);
  });

  it("stays inside the photo, whole head included", () => {
    for (const h of [
      { left: 0, right: 200, top: 0, bottom: 280 },
      { left: 800, right: 1000, top: 1100, bottom: 1380 },
      { left: 100, right: 900, top: 100, bottom: 1200 },
    ]) {
      const c = headAndShouldersCrop(h, size, aspect)!;
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.y).toBeGreaterThanOrEqual(0);
      expect(c.x + c.width).toBeLessThanOrEqual(1000);
      expect(c.y + c.height).toBeLessThanOrEqual(1400);
      expect(h.left).toBeGreaterThanOrEqual(c.x);
      expect(h.bottom).toBeLessThanOrEqual(c.y + c.height);
    }
  });

  it("gives up when the whole head can't fit", () => {
    expect(headAndShouldersCrop({ left: -50, right: 1050, top: 100, bottom: 1300 }, size, aspect)).toBeNull();
    expect(headAndShouldersCrop({ left: 5, right: 5, top: 0, bottom: 0 }, size, aspect)).toBeNull();
  });
});
