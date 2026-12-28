/**
 * After a file is chosen the page brings the next step onto the screen, but never
 * once the visitor has touched it. A large photo takes ten seconds and more to
 * open on a slow phone; touches in that time were forgotten, and the page still
 * moved under the finger (strict review, 28 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/" }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), deviceClass: () => "phone" }));
vi.mock("@/lib/pipeline", async (original) => ({ ...(await original<object>()), loadImageFromFile: h.load }));
vi.mock("@/lib/heic", () => ({ ensureDecodable: async (f: File) => f }));
vi.mock("@/lib/signature", async (original) => ({ ...(await original<object>()), detectInkBBox: () => null }));
vi.mock("@/lib/imaging", async (original) => ({
  ...(await original<object>()),
  imageToCanvas: () => Object.assign(document.createElement("canvas"), { width: 800, height: 300 }),
}));

import { useShowOnce } from "@/components/tool/useShowOnce";
import { ImageToolShell, type ToolSource } from "@/components/tools/ImageToolShell";
import { SignatureManualCropTool } from "@/components/tools/SignatureManualCropTool";
import { JpgToPdfTool } from "@/components/tools/JpgToPdfTool";
import { DpiConverterTool } from "@/components/tools/DpiConverterTool";

let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let scrolled: Element[];
const wait = (ms = 5) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const button = (words: string) => [...box.querySelectorAll("button")].find((b) => b.textContent?.includes(words))!;
const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const choose = async (...names: string[]) => {
  const input = box.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { value: names.map((n) => new File(["x"], n, { type: "image/jpeg" })), configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
};

beforeEach(() => {
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  scrolled = [];
  Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this); };
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: vi.fn(), fillRect: vi.fn(), strokeRect: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  h.load.mockReset();
  h.load.mockResolvedValue({ image: {}, size: { width: 800, height: 300 }, url: "blob:x" });
});
afterEach(() => { act(() => root.unmount()); box.remove(); vi.restoreAllMocks(); });

function Step({ source }: { source: ToolSource }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const show = useShowOnce(ref, source.pickedAt);
  React.useEffect(() => show(), [show]);
  return <div ref={ref}>Next step</div>;
}
const shell = () => act(async () => root.render(
  <ImageToolShell acceptedWorkflowKinds={["photo"]}>{(source) => <Step source={source} />}</ImageToolShell>,
));

describe("showing the next step after a pick", () => {
  const slowly = () => {
    let open = () => {};
    h.load.mockReturnValue(new Promise((done) => { open = () => done({ image: {}, size: { width: 9, height: 9 }, url: "blob:x" }); }));
    return () => act(async () => open());
  };

  it("shows it when the visitor has only waited, whatever they touched before choosing", async () => {
    const open = slowly();
    await shell();
    window.dispatchEvent(new Event("pointerdown"));
    await wait();
    await choose("a.jpg");
    await open();
    expect(box.textContent).toContain("Next step");
    expect(scrolled).toHaveLength(1);
  });

  it("stays still if the visitor touched the page while the photo was opening", async () => {
    const open = slowly();
    await shell();
    await choose("a.jpg");
    await wait();
    window.dispatchEvent(new Event("touchstart"));
    await open();
    expect(box.textContent).toContain("Next step");
    expect(scrolled).toHaveLength(0);
  });
});

it("crop signature: Download is right under the picture and comes onto the screen with it", async () => {
  await act(async () => root.render(<SignatureManualCropTool />));
  await choose("s.jpg");
  await wait();
  const row = button("Download PNG").parentElement!;
  expect(before(box.querySelector("canvas")!, row)).toBe(true);
  expect(before(row, box.querySelector("fieldset")!)).toBe(true);
  expect(scrolled).toEqual([row]);
  expect(row.className).toContain("scroll-mb-40");
});

it("JPG to PDF: the button comes onto the screen with the photos, once for each time photos are added", async () => {
  await act(async () => root.render(<JpgToPdfTool />));
  await choose("a.jpg", "b.jpg");
  await wait();
  expect(scrolled).toEqual([button("Make the PDF").parentElement]);
  await act(async () => box.querySelector<HTMLButtonElement>('[aria-label="Remove page 1"]')!.click());
  expect(scrolled).toHaveLength(1);
  await choose("c.jpg");
  await wait();
  expect(scrolled).toHaveLength(2);
});

it("DPI: a file that isn't a picture gets a message, not silence", async () => {
  vi.stubGlobal("Image", class { onerror = () => {}; set src(_: string) { setTimeout(() => this.onerror()); } });
  await act(async () => root.render(<DpiConverterTool />));
  await choose("broken.jpg");
  await wait(10);
  expect(box.querySelector('[role="alert"]')?.textContent).toContain("Could not read that file");
  vi.unstubAllGlobals();
});
