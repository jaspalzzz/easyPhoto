/** On a phone the photo opened to an empty tool for a moment: layout shift 0.49 (30 Dec 2026). */
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

vi.mock("@/components/tools/ImageToolShell", () => ({
  ImageToolShell: ({ children }: { children: (source: object) => React.ReactNode }) => (
    <section>{children({ url: "blob:photo", thumbUrl: "", size: { width: 9, height: 9 } })}</section>
  ),
  PreviewFrame: () => null,
}));

import { BackgroundRemovalTool } from "@/components/tools/BackgroundRemovalTool";

it("holds the wait's height from the first paint of an opened photo", () => {
  const html = renderToStaticMarkup(<BackgroundRemovalTool />);
  expect(html).toContain("Removing background");
  expect(html).toContain("min-h-[33rem]");
});
