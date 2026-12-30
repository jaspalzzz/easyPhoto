/** On a phone the photo opened to an empty tool for a moment: layout shift 0.49 (30 Dec 2026). */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SOURCE = vi.hoisted(() => ({ url: "blob:photo", thumbUrl: "", size: { width: 900, height: 1200 }, pickedAt: 0 }));
vi.mock("@/components/tools/ImageToolShell", () => ({
  ImageToolShell: ({ children }: { children: (source: object) => React.ReactNode }) => (
    <section>{children(SOURCE)}</section>
  ),
  PreviewFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/segmentation", () => ({ removeBgSmart: async () => ({}), cutoutFailedWords: () => "" }));
vi.mock("@/lib/imaging", async (orig) => ({ ...(await orig<object>()), canvasToBlob: async () => new Blob(["x"]) }));

import { BackgroundRemovalTool } from "@/components/tools/BackgroundRemovalTool";

it("holds the wait's height from the first paint of an opened photo", () => {
  const html = renderToStaticMarkup(<BackgroundRemovalTool />);
  expect(html).toContain("Removing background");
  expect(html).toContain("min-h-[33rem]");
});

// Download stood where the picture was about to be drawn, then slid away: layout shift 0.13.
it("holds the finished picture's place before it is drawn", async () => {
  URL.createObjectURL = () => "blob:cut";
  URL.revokeObjectURL = () => {};
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => root.render(<BackgroundRemovalTool />));
  const picture = await vi.waitFor(() => act(async () => {
    const found = host.querySelector<HTMLImageElement>('img[alt="Background removed"]');
    expect(found).not.toBeNull();
    return found!;
  }));
  expect([picture.style.width, picture.style.aspectRatio]).toEqual(["270px", "0.75"]);
  await act(async () => root.unmount());
  host.remove();
});
