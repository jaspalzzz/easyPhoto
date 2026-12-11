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
  signatureFromPhoto.mockReset().mockResolvedValue("data:sig-1");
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

const pick = async (id: string) => {
  const input = container.querySelector(`#${id}`) as HTMLInputElement;
  Object.defineProperty(input, "files", { value: [new File(["x"], "a.jpg", { type: "image/jpeg" })], configurable: true });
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
    expect(button(/Save Image/)).toBeUndefined();
    await signature();
    expect(urls()).toEqual(["data:sig-1"]);
    expect(button(/Save Image/)).toBeDefined();
    // Ready for the arrow keys.
    expect(document.activeElement).toBe(signatures()[0]);
  });

  it("swaps the signature on Change, and keeps it on Add another", async () => {
    await photo();
    await signature();
    signatureFromPhoto.mockResolvedValue("data:sig-2");
    await click(/^Change/);
    await signature();
    expect(urls()).toEqual(["data:sig-2"]);
    signatureFromPhoto.mockResolvedValue("data:sig-3");
    await click(/^Add another/);
    await signature();
    expect(urls()).toEqual(["data:sig-2", "data:sig-3"]);
    expect(signatures()[0].style.top).not.toBe(signatures()[1].style.top);
  });

  it("puts the same signature on the next photo, and back after it was removed", async () => {
    await photo();
    await signature();
    await click(/^Reset/);
    await photo();
    expect(urls()).toEqual(["data:sig-1"]);
    await act(async () => (container.querySelector('[aria-label="Remove signature"]') as HTMLElement).click());
    expect(urls()).toEqual([]);
    await click(/Put my signature back/);
    expect(urls()).toEqual(["data:sig-1"]);
  });

  it("drops a signature that was still being read when the photo was reset", async () => {
    let finish: (url: string) => void = () => {};
    signatureFromPhoto.mockImplementation(() => new Promise((r) => (finish = r)));
    await photo();
    await signature();
    await click(/^Reset/);
    await photo();
    await act(async () => {
      finish("data:late");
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

  it("says when the quality was cut to fit the KB limit", async () => {
    compressToCap.mockResolvedValue({ blob: new Blob(["x"]), bytes: 20_000, underCap: true, qualityReduced: true, width: 500, height: 400 });
    await photo();
    await signature();
    const limit = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).at(-1)!;
    await act(async () => limit.click());
    await click(/Save Image/);
    expect(container.querySelector('[role="status"]')?.textContent).toMatch(/Quality was reduced to fit 50 KB/);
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
