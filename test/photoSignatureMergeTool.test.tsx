/**
 * /tools/photo-signature-merge/ on a phone: the merged file has to come out
 * without hunting for buttons. At 390 × 844 the "Merge into one image" button
 * sat at 901 px, below the first screen, and after it Download sat at 1373 px
 * under a tall preview (9 Dec 2026). Now the tool merges as soon as both
 * images are in, and the result, with Download above its preview, comes
 * straight after the two upload boxes.
 */
import * as fs from "node:fs";
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let loads = 0;
vi.mock("@/lib/heic", () => ({ ensureDecodable: vi.fn(async (file: File) => file) }));
vi.mock("@/lib/pipeline", () => ({
  loadImageFromFile: vi.fn(async () => ({
    image: document.createElement("img"),
    size: { width: 600, height: 800 },
    url: `blob:image-${++loads}`,
  })),
}));
// The reading itself is tested on real pixels in test/mergeSignatureRead.test.tsx.
vi.mock("@/lib/signatureUpload", () => ({
  signatureInk: vi.fn(async (canvas: HTMLCanvasElement) => ({ canvas, faint: false, colour: null, looksLikePhoto: false })),
}));
vi.mock("@/lib/jpegDensity", () => ({ setBlobDensityDpi: vi.fn(async (b: Blob) => b) }));
vi.mock("@/lib/compress", () => ({
  compressToCap: vi.fn(async () => ({ blob: new Blob([new Uint8Array(10)]), bytes: 10, underCap: true, scale: 1, qualityReduced: false })),
}));
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), deviceClass: () => "mobile" }));
vi.mock("@/components/site/WorkflowNextSteps", () => ({ WorkflowNextSteps: () => null }));

import { PhotoSignatureMergeTool } from "@/components/tools/PhotoSignatureMergeTool";

vi.mock("@/components/tools/PhotoCropPanel", () => ({
  PhotoCropPanel: ({ aspect, onApply, onCancel }: { aspect?: number; onApply: (c: object) => void; onCancel: () => void }) => (
    <>
    <button onClick={onCancel}>cancel crop</button>
    <button onClick={() => onApply({ x: 50, y: 60, width: 350, height: 450 })}>use crop, aspect {aspect?.toFixed(2)}</button>
    </>
  ),
}));

const drawImage = vi.fn();
const strokeRect = vi.fn();
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  loads = 0;
  drawImage.mockReset();
  strokeRect.mockReset();
  // jsdom has no canvas or image decoding: a 2D context that draws nothing,
  // toBlob that returns a small JPEG-typed blob, and a 560 × 692 bitmap.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect: () => {},
    drawImage,
    strokeRect,
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (cb: BlobCallback) {
    cb(new Blob([new Uint8Array(70_000)], { type: "image/jpeg" }));
  });
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 560, height: 692, close: () => {} })));
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:,");
  Element.prototype.scrollIntoView = () => {};
  URL.createObjectURL = vi.fn(() => "blob:result");
  URL.revokeObjectURL = vi.fn();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const image = (name: string) => new File([new Uint8Array(4)], name, { type: "image/jpeg" });

async function pick(index: number, file: File) {
  const input = container.querySelectorAll('input[type="file"]')[index] as HTMLInputElement;
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

const buttonByText = (re: RegExp) =>
  Array.from(container.querySelectorAll("button")).find((b) => re.test(b.textContent ?? ""));

describe("PhotoSignatureMergeTool", () => {
  it("keeps the static HTML the same: two upload boxes, no result, no settings", () => {
    const html = renderToStaticMarkup(<PhotoSignatureMergeTool />);
    expect(html).toContain("Your photo");
    expect(html).toContain("Your signature");
    expect(html).not.toContain("Merged result");
    expect(html).not.toContain("Merge into one image");
  });

  it("merges as soon as both images are in, without the Merge button", async () => {
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.jpg"));
    expect(buttonByText(/Download JPG/)).toBeUndefined();
    await pick(1, image("signature.jpg"));
    await vi.waitFor(() => expect(buttonByText(/Download JPG/)).toBeDefined());
    expect(container.textContent).toContain("560 × 692 px");
  });

  it("puts the result after the upload boxes and before the settings, Download above the preview", async () => {
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.jpg"));
    await pick(1, image("signature.jpg"));
    await vi.waitFor(() => expect(buttonByText(/Download JPG/)).toBeDefined());
    const html = container.innerHTML;
    const signatureBox = html.indexOf("Your signature");
    const download = html.indexOf("Download JPG");
    const preview = html.indexOf('alt="Merged photo and signature"');
    const settings = html.indexOf(">Layout<");
    expect(signatureBox).toBeGreaterThan(0);
    expect(download).toBeGreaterThan(signatureBox);
    expect(download).toBeLessThan(preview);
    expect(preview).toBeLessThan(settings);
  });

  it("merges again by itself after a one-tap choice, and waits for the button after typing", async () => {
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.jpg"));
    await pick(1, image("signature.jpg"));
    await vi.waitFor(() => expect(buttonByText(/Download JPG/)).toBeDefined());
    for (const choice of [/Side by side/, /^50 KB/, /Size in pixels/]) {
      const merges = vi.mocked(createImageBitmap).mock.calls.length;
      await act(async () => buttonByText(choice)!.click());
      await vi.waitFor(() => expect(vi.mocked(createImageBitmap).mock.calls.length).toBe(merges + 1));
      await vi.waitFor(() => expect(buttonByText(/Download JPG/)).toBeDefined());
    }
    const width = container.querySelector('input[aria-label="Width (px)"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(width, "400");
      width.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(buttonByText(/Download JPG/)).toBeUndefined();
    expect(buttonByText(/Merge with these settings/)).toBeDefined();
  });

  it("takes the keyboard from a Merge button to the result's Download, and brings it into view", async () => {
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.jpg"));
    await pick(1, image("signature.jpg"));
    await vi.waitFor(() => expect(buttonByText(/Download JPG/)).toBeDefined());
    // The automatic merge leaves the keyboard where it was.
    expect(document.activeElement).toBe(document.body);
    await act(async () => buttonByText(/Size in pixels/)!.click());
    await vi.waitFor(() => expect(buttonByText(/Download JPG/)).toBeDefined());
    const width = container.querySelector('input[aria-label="Width (px)"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(width, "400");
      width.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const seen: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) { seen.push(this.textContent!); };
    const lower = buttonByText(/Merge with these settings/)!;
    lower.focus();
    await act(async () => lower.click());
    await vi.waitFor(() => expect(buttonByText(/Download JPG/)).toBeDefined());
    expect(document.activeElement).toBe(buttonByText(/Download JPG/));
    expect(seen).toHaveLength(1);
    expect(seen[0]).toContain("Merge into one image");
  });

  it("drops a merge that was running when a limit was chosen (no stale result)", async () => {
    // The automatic merge is still running when the visitor picks a KB limit:
    // its result, made with the old settings, must not appear as the answer.
    let finish: (v: unknown) => void = () => {};
    vi.mocked(createImageBitmap)
      .mockImplementationOnce(() => new Promise((r) => (finish = r)) as never)
      .mockImplementationOnce(() => new Promise(() => {}) as never);
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.jpg"));
    await pick(1, image("signature.jpg"));
    await vi.waitFor(() => expect(vi.mocked(createImageBitmap)).toHaveBeenCalled());
    await act(async () => buttonByText(/^20 KB/)!.click());
    await act(async () => {
      finish({ width: 560, height: 692, close: () => {} });
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(buttonByText(/Download JPG/)).toBeUndefined();
    const { compressToCap } = await import("@/lib/compress");
    expect(vi.mocked(compressToCap).mock.calls.at(-1)![1]).toBe(20);
  });

  it("uses the photo crop the person picks, and can go back to the whole photo", async () => {
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.jpg"));
    await pick(1, image("signature.jpg"));
    await vi.waitFor(() => expect(buttonByText(/Download JPG/)).toBeDefined());
    // The 600 × 800 photo, whole: source rectangle of the first draw that isn't the signature's.
    const photoDraws = () => drawImage.mock.calls.filter((c) => c.length === 9 && c[7] === 480).map((c) => c.slice(1, 5));
    expect(photoDraws().at(-1)).toEqual([0, 0, 600, 800]);
    await act(async () => buttonByText(/Crop photo/)!.click());
    await vi.waitFor(() => expect(buttonByText(/use crop/)).toBeDefined());
    expect(container.textContent).toContain("aspect 0.78");
    await act(async () => buttonByText(/use crop/)!.click());
    await vi.waitFor(() => expect(photoDraws().at(-1)).toEqual([50, 60, 350, 450]));
    await vi.waitFor(() => expect(buttonByText(/Download JPG/)).toBeDefined());
    await act(async () => buttonByText(/Use whole photo/)!.click());
    await vi.waitFor(() => expect(photoDraws().at(-1)).toEqual([0, 0, 600, 800]));
  });

  it("says when an image was enlarged or its quality cut, and only then", async () => {
    const { loadImageFromFile } = await import("@/lib/pipeline");
    const { compressToCap } = await import("@/lib/compress");
    const small = (url: string) => ({ image: document.createElement("img"), size: { width: 160, height: 120 }, url });
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.jpg"));
    await pick(1, image("signature.jpg"));
    await vi.waitFor(() => expect(buttonByText(/Download JPG/)).toBeDefined());
    expect(container.textContent).not.toMatch(/enlarged|Quality was reduced/);

    vi.mocked(loadImageFromFile).mockResolvedValueOnce(small("blob:small-1") as never);
    await pick(0, image("small.jpg"));
    await vi.waitFor(() => expect(container.textContent).toContain("The photo was enlarged"));
    vi.mocked(loadImageFromFile).mockResolvedValueOnce(small("blob:small-2") as never);
    await pick(1, image("small.jpg"));
    await vi.waitFor(() => expect(container.textContent).toContain("The photo and signature were enlarged"));

    // Made small anyway: 40 px wide shows no enlargement.
    vi.mocked(compressToCap).mockResolvedValueOnce({
      blob: new Blob(["x"]), bytes: 10, underCap: true, scale: 0.1, qualityReduced: true, width: 40, height: 40, quality: 0.4,
    } as never);
    await act(async () => buttonByText(/^20 KB/)!.click());
    await vi.waitFor(() => expect(container.textContent).toContain("Quality was reduced to fit 20 KB"));
    expect(container.textContent).not.toContain("enlarged");
  });

  it("brings the crop box into view, then the new result or the button", async () => {
    const seen: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      seen.push(this.tagName === "BUTTON" ? "button" : this.querySelector('[role="status"][aria-live]') ? "result" : "box");
    };
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.jpg"));
    await pick(1, image("signature.jpg"));
    await vi.waitFor(() => expect(buttonByText(/Download JPG/)).toBeDefined());
    expect(seen).toEqual([]);
    await act(async () => buttonByText(/Crop photo/)!.click());
    await vi.waitFor(() => expect(buttonByText(/use crop/)).toBeDefined());
    await act(async () => buttonByText(/use crop/)!.click());
    await act(async () => buttonByText(/Crop signature/)!.click());
    await vi.waitFor(() => expect(buttonByText(/cancel crop/)).toBeDefined());
    await act(async () => buttonByText(/cancel crop/)!.click());
    expect(seen).toEqual(["box", "result", "box", "button"]);
    expect(document.activeElement?.textContent).toContain("Crop signature");
  });

  it("reads the signature once, not again for a layout or a limit", async () => {
    const { signatureInk } = await import("@/lib/signatureUpload");
    vi.mocked(signatureInk).mockClear();
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.jpg"));
    await pick(1, image("signature.jpg"));
    await vi.waitFor(() => expect(buttonByText(/Download JPG/)).toBeDefined());
    await act(async () => buttonByText(/Side by side/)!.click());
    await vi.waitFor(() => expect(buttonByText(/Download JPG/)).toBeDefined());
    expect(signatureInk).toHaveBeenCalledTimes(1);
    await pick(1, image("another.jpg"));
    await vi.waitFor(() => expect(buttonByText(/Download JPG/)).toBeDefined());
    expect(signatureInk).toHaveBeenCalledTimes(2);
  });

  it("says so when the signature looks faint or looks like a photo", async () => {
    const { signatureInk } = await import("@/lib/signatureUpload");
    const read = (extra: object) =>
      vi.mocked(signatureInk).mockImplementationOnce(
        async (canvas) => ({ canvas, faint: false, colour: null, looksLikePhoto: false, ...extra }) as never,
      );
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.jpg"));
    read({ faint: true });
    await pick(1, image("pale.jpg"));
    await vi.waitFor(() => expect(container.textContent).toContain("Your signature looks faint."));
    read({ looksLikePhoto: true });
    await pick(1, image("face.jpg"));
    await vi.waitFor(() => expect(container.textContent).toContain("This looks like a photo, not a signature."));
  });

  it("blames the connection, not the images, when a part of the tool can't be fetched", async () => {
    const { signatureInk } = await import("@/lib/signatureUpload");
    vi.mocked(signatureInk).mockRejectedValueOnce(new Error("Loading chunk 12 failed."));
    vi.spyOn(console, "error").mockImplementation(() => {});
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.jpg"));
    await pick(1, image("signature.jpg"));
    await vi.waitFor(() => expect(container.querySelector('[role="alert"]')?.textContent).toContain("Check your connection"));
    // And the next try reads it anew.
    await act(async () => buttonByText(/Merge into one image/)!.click());
    await vi.waitFor(() => expect(buttonByText(/Download JPG/)).toBeDefined());
  });

  it("draws a box around the signature only when asked", async () => {
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.jpg"));
    await pick(1, image("signature.jpg"));
    await vi.waitFor(() => expect(buttonByText(/Download JPG/)).toBeDefined());
    expect(strokeRect).not.toHaveBeenCalled();
    await act(async () => (container.querySelector('input[type="checkbox"]') as HTMLInputElement).click());
    await vi.waitFor(() => expect(strokeRect).toHaveBeenCalledTimes(1));
  });

  it("holds the result's space and says it is merging while the merge runs", async () => {
    let finish: (v: unknown) => void = () => {};
    vi.mocked(createImageBitmap).mockImplementationOnce(() => new Promise((r) => (finish = r)) as never);
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.jpg"));
    await pick(1, image("signature.jpg"));
    const status = container.querySelector('[role="status"]');
    expect(status?.getAttribute("aria-live")).toBe("polite");
    expect(status?.textContent).toBe("Merging…");
    // The preview box has a fixed height before and after the result.
    expect(container.querySelector(".h-60")).not.toBeNull();
    await vi.waitFor(() => expect(createImageBitmap).toHaveBeenCalled());
    await act(async () => {
      finish({ width: 560, height: 692, close: () => {} });
      await new Promise((r) => setTimeout(r, 0));
    });
    await vi.waitFor(() => expect(status?.textContent).toContain("560 × 692 px"));
    expect(container.querySelector(".h-60 img")).not.toBeNull();
  });

  it("stops saying it is merging when the merge fails", async () => {
    vi.mocked(createImageBitmap).mockRejectedValueOnce(new Error("out of memory"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.jpg"));
    await pick(1, image("signature.jpg"));
    await vi.waitFor(() => expect(container.querySelector('[role="alert"]')).not.toBeNull());
    expect(container.querySelector('[role="status"]')?.textContent).not.toMatch(/Merging/);
    expect(buttonByText(/Merge into one image/)).toBeDefined();
  });

  it("says why nothing was merged right above the button, not under it off a small screen", async () => {
    vi.mocked(createImageBitmap).mockRejectedValueOnce(new Error("out of memory"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const seen: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) { seen.push(this); };
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.jpg"));
    await pick(1, image("signature.jpg"));
    await vi.waitFor(() => expect(container.querySelector('[role="alert"]')).not.toBeNull());
    const why = container.querySelector('[role="alert"]')!;
    expect(why.nextElementSibling!.contains(buttonByText(/Merge into one image/)!)).toBe(true);
    expect(seen).toEqual([why]);
  });

  it("says so when an image can't be opened", async () => {
    const { loadImageFromFile } = await import("@/lib/pipeline");
    vi.mocked(loadImageFromFile).mockRejectedValueOnce(new Error("undecodable"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.heic"));
    expect(container.querySelector('[role="alert"]')?.textContent).toMatch(/couldn't be opened/);
  });

  it("lets keyboard users reach both upload boxes", () => {
    const html = renderToStaticMarkup(<PhotoSignatureMergeTool />);
    expect(html.match(/<label[^>]*>\s*<input type="file"[^>]*class="sr-only"/g)).toHaveLength(2);
    expect(html).not.toMatch(/<input type="file"[^>]*class="hidden"/);
  });

  it("merges again on its own when a new photo is picked", async () => {
    act(() => root.render(<PhotoSignatureMergeTool />));
    await pick(0, image("photo.jpg"));
    await pick(1, image("signature.jpg"));
    await vi.waitFor(() => expect(buttonByText(/Download JPG/)).toBeDefined());
    const bitmaps = vi.mocked(createImageBitmap).mock.calls.length;
    await pick(0, image("photo-2.jpg"));
    await vi.waitFor(() => expect(vi.mocked(createImageBitmap).mock.calls.length).toBe(bitmaps + 1));
    await vi.waitFor(() => expect(buttonByText(/Download JPG/)).toBeDefined());
  });
});

it("reads MB in the size limit, and only there", async () => {
  // "2 MB" was read as 2, then raised to a 5 KB limit.
  act(() => root.render(<PhotoSignatureMergeTool />));
  await pick(0, image("photo.jpg"));
  await pick(1, image("signature.jpg"));
  const box = (label: string) => container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
  const type = (label: string, text: string) => act(async () => {
    box(label).focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box(label), text);
    box(label).dispatchEvent(new Event("input", { bubbles: true }));
    box(label).blur();
  });
  await act(async () => buttonByText(/^Other$/)!.click());
  await type("Limit (KB)", "2 MB");
  expect(box("Limit (KB)").value).toBe("2000");
  await act(async () => buttonByText(/^Size in pixels$/)!.click());
  await type("Width (px)", "300 mb");
  expect(box("Width (px)").value).toBe("300");
});

describe("photo-signature-merge page", () => {
  const page = fs.readFileSync("app/tools/photo-signature-merge/page.tsx", "utf8");

  it("puts the tool before the top banner on phones", () => {
    expect(page).toMatch(/<ToolPage[^>]*\bphoneToolFirst\b/);
  });

  it("keeps the result ad at least 48 px from the tool's controls", () => {
    expect(page).toContain('<AdSlot placement="tool-result" className="!mt-12" />');
  });
});
