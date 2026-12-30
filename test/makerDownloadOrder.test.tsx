/**
 * The passport makers' main Download follows the finished photo. It was 1.5 to 2.5 phone
 * screens below it (29 Dec 2026). With a warning, the whole check list stood before it and
 * the photo was off the screen: 470 px above a 360 x 640 phone's (30 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));

import { ExportPanel } from "@/components/tool/ExportPanel";
import { COUNTRY_SPECS } from "@/lib/countrySpecs";

const render = async (look: (box: HTMLElement) => void) => {
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const canvas = Object.assign(document.createElement("canvas"), { width: 413, height: 531 });
  const preset = { canvas, dpi: 300, previewUrl: "blob:made", result: { output: { width: 413, height: 531 }, warnings: ["The face is blurred."], achieved: {} } } as never;
  const row = React.createRef<HTMLDivElement>();
  await act(async () => root.render(
    <ExportPanel spec={COUNTRY_SPECS.india} print={preset} digital={preset} mainDownload={row}
      warnings={<p id="warning">blurred</p>} check={<p id="check">checked</p>} />,
  ));
  look(row.current!);
  act(() => root.unmount());
};
const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

it("puts what is wrong above Download, and the check list below it", () =>
  render((row) => {
    const button = row.querySelector("#digital-jpg-download-btn")!;
    expect(before(document.querySelector("#warning")!, button)).toBe(true);
    expect(before(button, document.querySelector("#check")!)).toBe(true);
  }));

it("shows the finished photo in the part of the page that is brought onto the screen, for phones", () =>
  render((row) => {
    const photo = row.querySelector("img")!;
    expect(photo.getAttribute("src")).toBe("blob:made");
    // The large picture has its name already, and is beside Download on wide screens.
    expect(photo.getAttribute("alt")).toBe("");
    expect(photo.className).toContain("md:hidden");
    // A fixed size: nothing moves when it loads.
    expect(photo.style.aspectRatio).toBe("35 / 45");
  }));
