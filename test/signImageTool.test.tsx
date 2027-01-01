/**
 * /tools/sign-image/: the signature goes on the photo as soon as it is read,
 * below the face. It used to take "Create Signature", "Place on Document" and
 * a drag, with those buttons 1,199 px down a 390 × 844 phone, and it landed on
 * the chin (11 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { signatureFromPhoto, compressToCap } = vi.hoisted(() => ({ signatureFromPhoto: vi.fn(), compressToCap: vi.fn() }));
vi.mock("@/lib/heic", () => ({ ensureDecodable: vi.fn(async (f: File) => f) }));
vi.mock("@/lib/signatureUpload", () => ({ signatureFromPhoto }));
vi.mock("@/lib/compress", () => ({ compressToCap }));
vi.mock("@/lib/download", () => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), deviceClass: () => "mobile" }));
vi.mock("@/components/site/WorkflowNextSteps", () => ({ WorkflowNextSteps: () => null }));

import { SignImageTool, startingPlacement } from "@/components/tools/SignImageTool";
import { NoSignatureError } from "@/lib/signatureErrors";

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  signatureFromPhoto.mockReset().mockResolvedValue({ url: "data:sig-1", faint: false });
  // Every picture "loads" at once, 1000 × 800.
  vi.stubGlobal(
    "Image",
    class {
      width = 1000;
      height = 800;
      onload?: () => void;
      _src = "";
      get src() { return this._src; }
      set src(v: string) {
        this._src = v;
        queueMicrotask(() => this.onload?.());
      }
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ fillRect() {}, drawImage() {} } as never);
  URL.createObjectURL = vi.fn(() => "blob:photo");
  URL.revokeObjectURL = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.spyOn(console, "error").mockImplementation(() => {});
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<SignImageTool />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const pick = async (id: string, file = new File(["x"], "a.jpg", { type: "image/jpeg" })) => {
  const input = container.querySelector(`#${id}`) as HTMLInputElement;
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  Object.defineProperty(input, "value", { value: "", writable: true, configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
  });
};
const photo = () => pick("image-signer-file-input");
const signature = () => pick("image-signer-sig-file-input");
const signatures = () => Array.from(container.querySelectorAll<HTMLElement>('[aria-label^="Signature overlay"]'));
const button = (re: RegExp) => Array.from(container.querySelectorAll("button")).find((b) => re.test(b.textContent ?? ""));
const click = (re: RegExp) => act(async () => {
  button(re)!.click();
  await new Promise((r) => setTimeout(r, 20));
});
const urls = () => signatures().map((s) => s.querySelector("img")!.getAttribute("src"));

describe("SignImageTool", () => {
  it("starts with just the upload box", () => {
    const html = renderToStaticMarkup(<SignImageTool />);
    expect(html).toContain("Select photo or document image");
    expect(html).not.toContain("Upload signature photo");
  });

  it("puts an uploaded signature on the photo straight away and offers Save", async () => {
    await photo();
    expect((button(/Download (JPG|PNG)/) as HTMLButtonElement).disabled).toBe(true);
    await signature();
    expect(urls()).toEqual(["data:sig-1"]);
    expect((button(/Download (JPG|PNG)/) as HTMLButtonElement).disabled).toBe(false);
    // Ready for the arrow keys.
    expect(document.activeElement).toBe(signatures()[0]);
  });

  it("reads 2 MB as the limit, not 5 KB", async () => {
    await photo();
    await signature();
    await act(async () => container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[1].click());
    const box = container.querySelector<HTMLInputElement>('input[aria-label="KB limit"]')!;
    await act(async () => {
      box.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box, "2 MB");
      box.dispatchEvent(new Event("input", { bubbles: true }));
      box.blur();
    });
    expect(box.value).toBe("2000");
  });

  it("keeps Save above the signature box, so nothing jumps when the signature lands", async () => {
    const order = () => {
      const html = container.innerHTML;
      return html.indexOf("image-signer-save-btn") < html.indexOf("our signature</span>") && html.includes("image-signer-save-btn");
    };
    await photo();
    expect(order()).toBe(true);
    await signature();
    expect(order()).toBe(true);
  });

  it("swaps the signature on Change, and keeps it on Add another", async () => {
    await photo();
    await signature();
    signatureFromPhoto.mockResolvedValue({ url: "data:sig-2", faint: false });
    await click(/^Change/);
    await signature();
    expect(urls()).toEqual(["data:sig-2"]);
    signatureFromPhoto.mockResolvedValue({ url: "data:sig-3", faint: false });
    await click(/^Add another/);
    await signature();
    expect(urls()).toEqual(["data:sig-2", "data:sig-3"]);
    expect(signatures()[0].style.top).not.toBe(signatures()[1].style.top);
  });

  it("offers the last signature for the next photo, but never adds it by itself", async () => {
    // A shared phone or cyber cafe: the next photo may be another person's.
    await photo();
    await signature();
    await click(/^Reset/);
    await photo();
    expect(urls()).toEqual([]);
    await click(/Use my last signature/);
    expect(urls()).toEqual(["data:sig-1"]);
  });

  it("swaps the signature that is left after another was removed", async () => {
    await photo();
    await signature();
    signatureFromPhoto.mockResolvedValue({ url: "data:sig-2", faint: false });
    await click(/^Add another/);
    await signature();
    await act(async () => (container.querySelectorAll('[aria-label="Remove signature"]')[1] as HTMLElement).click());
    signatureFromPhoto.mockResolvedValue({ url: "data:sig-3", faint: true });
    await click(/^Change/);
    await signature();
    expect(urls()).toEqual(["data:sig-3"]);
    expect(container.textContent).toContain("Your signature looks faint");
  });

  // On a 360 × 640 phone 9 px of the drawing box showed after "Draw signature" (30 Dec 2026).
  it("brings the drawing box and its buttons onto the screen, and keeps the keyboard's place", async () => {
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(new Proxy({}, { get: () => () => {}, set: () => true }) as never);
    await photo();
    const scrolls = vi.mocked(Element.prototype.scrollIntoView);
    scrolls.mockClear();
    await click(/^ ?Draw signature/);
    const panel = scrolls.mock.contexts.at(-1) as HTMLElement;
    expect(panel.querySelector("canvas")).not.toBeNull();
    expect(panel.querySelector("#sig-pad-apply-btn")).not.toBeNull();
    expect(scrolls).toHaveBeenLastCalledWith({ block: "nearest" });
    // Room for the header and for the ad along the bottom.
    expect(panel.className).toContain("scroll-mt-20");
    expect(panel.className).toContain("scroll-mb-28");
    expect(document.activeElement).toBe(panel);
    await click(/^Cancel/);
    expect(document.activeElement).toBe(panel);
    expect(panel.textContent).toContain("Draw signature");
  });

  it("shows the photo, not the panel, when a signature lands in place of another", async () => {
    await photo();
    await signature();
    await click(/^Change/);
    vi.mocked(Element.prototype.scrollIntoView).mockClear();
    await signature();
    expect(document.activeElement).toBe(signatures()[0]);
    for (const el of vi.mocked(Element.prototype.scrollIntoView).mock.contexts as Element[]) {
      expect(el.textContent).not.toContain("Your signature");
    }
  });

  it("can't save before the paper for signing across the edge is there", async () => {
    let finish: () => void = () => {};
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((cb) => {
      finish = () => cb(new Blob(["x"]));
    });
    await photo();
    await signature();
    const edge = container.querySelector("#image-signer-across-edge") as HTMLInputElement;
    await act(async () => edge.click());
    expect((button(/Download (JPG|PNG)/) as HTMLButtonElement).disabled).toBe(true);
    // Reset meanwhile: the late paper must not become the next photo.
    await click(/^Reset/);
    await photo();
    await signature();
    await act(async () => {
      finish();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect((container.querySelector("#image-signer-across-edge") as HTMLInputElement).checked).toBe(false);
    expect(URL.revokeObjectURL).toHaveBeenCalled();
    expect((button(/Download (JPG|PNG)/) as HTMLButtonElement).disabled).toBe(false);
  });

  it("drops a signature that was still being read when the photo was reset", async () => {
    let finish: (s: { url: string; faint: boolean }) => void = () => {};
    signatureFromPhoto.mockImplementation(() => new Promise((r) => (finish = r)));
    await photo();
    await signature();
    await click(/^Reset/);
    await photo();
    await act(async () => {
      finish({ url: "data:late", faint: false });
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(urls()).toEqual([]);
  });

  it("says so next to the button when there is no signature in the picture", async () => {
    signatureFromPhoto.mockRejectedValue(new NoSignatureError());
    await photo();
    await signature();
    expect(container.querySelector('[role="alert"]')?.textContent).toMatch(/Couldn't find a signature/);
    expect(button(/Draw signature/)).toBeDefined();
  });

  it("keeps the keyboard on Save while it saves, and saves once", async () => {
    await photo();
    await signature();
    const save = button(/Download (JPG|PNG)/) as HTMLButtonElement;
    save.focus();
    let done: BlobCallback = () => {};
    const toBlob = vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((cb) => { done = cb; });
    await click(/Download (JPG|PNG)/);
    expect(save.disabled).toBe(false);
    expect(save.getAttribute("aria-disabled")).toBe("true");
    await click(/Download (JPG|PNG)/);
    expect(toBlob).toHaveBeenCalledTimes(1);
    await act(async () => done(new Blob(["x"], { type: "image/jpeg" })));
    expect(document.activeElement).toBe(save);
    expect(save.getAttribute("aria-disabled")).toBe("false");
  });

  it("says when the quality was cut to fit the KB limit", async () => {
    compressToCap.mockResolvedValue({ blob: new Blob(["x"]), bytes: 20_000, underCap: true, qualityReduced: true, width: 500, height: 400 });
    await photo();
    await signature();
    const limit = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).at(-1)!;
    await act(async () => limit.click());
    await click(/Download (JPG|PNG)/);
    expect(container.querySelector('[role="status"]')?.textContent).toMatch(/Quality was reduced to fit 50 KB/);
  });

  it("names the type of the file it will save: a PNG stays one until a limit is set", async () => {
    await pick("image-signer-file-input", new File(["x"], "a.png", { type: "image/png" }));
    expect(button(/Download/)!.textContent).toContain("Download PNG");
    const limit = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).at(-1)!;
    await act(async () => limit.click());
    expect(button(/Download/)!.textContent).toContain("Download JPG");
  });

  // An 11 MP photo stopped shrinking at a fifth of its size and stayed over 20 KB; a 2 MP copy fitted.
  it("lets a big camera photo shrink as far as a small one", async () => {
    compressToCap.mockClear();
    vi.stubGlobal("Image", class {
      width = 2736;
      height = 3648;
      onload?: () => void;
      set src(_: string) { queueMicrotask(() => this.onload?.()); }
    });
    compressToCap.mockResolvedValue({ blob: new Blob(["x"]), bytes: 20_000, underCap: true, qualityReduced: false, width: 500, height: 400 });
    await photo();
    await signature();
    const limit = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).at(-1)!;
    await act(async () => limit.click());
    await click(/Download (JPG|PNG)/);
    const [canvas, , options] = compressToCap.mock.calls[0];
    const shortSide = Math.min(canvas.width, canvas.height);
    expect(shortSide).toBeGreaterThan(1500);
    expect(shortSide * options.minScale).toBeLessThanOrEqual(240);
  });
});

describe("startingPlacement", () => {
  it("sits low on the photo, centred, in the signature's own shape", () => {
    const p = startingPlacement({ width: 300, height: 100 }, { width: 1000, height: 800 }, false);
    expect(p.y).toBeGreaterThan(75);
    expect(p.y + p.height).toBeCloseTo(97);
    expect(p.x + p.width / 2).toBeCloseTo(50);
    expect((p.width * 1000) / (p.height * 800)).toBeCloseTo(3);
  });

  it("straddles the photo's bottom edge when signing across it", () => {
    const p = startingPlacement({ width: 300, height: 100 }, { width: 1000, height: 800 }, true);
    // The photo's bottom is at 800 of 1120 px.
    expect(p.y + p.height / 2).toBeCloseTo((800 / 1120) * 100);
  });
});
