import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { preloadBulkTool } from "@/components/tools/bulkToolLoader";
import { FormatConverterTool } from "@/components/tools/FormatConverterTool";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/lib/pipeline", () => ({ loadImageFromFile: vi.fn() }));
vi.mock("@/lib/heic", () => ({ ensureDecodable: vi.fn(async (file: File) => file) }));

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

// Loaded on demand on the page; waitFor allows only a second, too short on a busy machine.
beforeAll(async () => { await preloadBulkTool(); });
beforeEach(() => {
  if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn();
  Element.prototype.scrollIntoView = vi.fn(); // jsdom has no scrolling
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const file = (name: string, type = "image/jpeg") => new File([new Uint8Array(4)], name, { type });

async function choose(files: File[]) {
  const input = container.querySelector("#converter-file-input") as HTMLInputElement;
  Object.defineProperty(input, "files", { value: files, configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  // Let the lazy bulk view resolve.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe("FormatConverterTool", () => {
  it("keeps the drop box Google reads", () => {
    const html = renderToStaticMarkup(<FormatConverterTool />);
    expect(html).toContain("Select images, or drop them here");
    expect(html).toContain("Upload multiple JPG, PNG, WebP, or iPhone HEIC photos to convert.");
    expect(html).toMatch(/id="converter-file-input"[^>]*multiple/);
  });

  it("opens the bulk view with Save as first, leaving out non-images", async () => {
    act(() => root.render(<FormatConverterTool />));
    await choose([file("a.jpg"), file("notes.txt", "text/plain"), file("b.png", "image/png")]);
    await vi.waitFor(() => expect(container.querySelector("#bulk-output")).not.toBeNull());
    expect(container.textContent).toContain("2 images");
    expect(container.querySelector("#converter-dropzone")).toBeNull();
    // Save as is the one question; Size and the rest wait under More options.
    const ids = () => Array.from(container.querySelectorAll("select")).map((el) => el.id);
    expect(ids()).toEqual(["bulk-output"]);
    act(() => Array.from(container.querySelectorAll("button")).find((b) => b.textContent!.includes("More options"))!.click());
    expect(ids()[0]).toBe("bulk-output");
    expect(ids()).toContain("bulk-size");
    // Exam presets stay on the resizer.
    expect(container.querySelector('optgroup[label="Exam and ID forms"]')).toBeNull();
  });

  it("warns that JPG turns see-through areas white only when a PNG or WebP is in the batch", async () => {
    act(() => root.render(<FormatConverterTool />));
    await choose([file("a.jpg"), file("b.png", "image/png")]);
    await vi.waitFor(() => expect(container.querySelector("#bulk-output")).not.toBeNull());
    expect(container.textContent).toContain("can't be see-through");

    act(() => root.unmount());
    root = createRoot(container);
    act(() => root.render(<FormatConverterTool />));
    await choose([file("a.jpg"), file("c.jpeg")]);
    await vi.waitFor(() => expect(container.querySelector("#bulk-output")).not.toBeNull());
    expect(container.textContent).not.toContain("can't be see-through");
  });

  it("says so when nothing picked is an image", async () => {
    act(() => root.render(<FormatConverterTool />));
    await choose([file("notes.txt", "text/plain")]);
    expect(container.textContent).toContain("Please select valid image files");
    expect(container.querySelector("#converter-dropzone")).not.toBeNull();
  });

  // On a 360 px phone the button, and then the download, were below the screen.
  it("brings the button onto the screen with the photos, unless the page was touched", async () => {
    const seen: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) { seen.push(this.textContent!); };
    const open = async () => {
      act(() => root.render(<FormatConverterTool />));
      await choose([file("a.jpg")]);
      await vi.waitFor(() => expect(container.querySelector("#bulk-output")).not.toBeNull());
    };
    await open();
    expect(seen).toEqual(["Process 1 image"]);
    // More photos added later: the visitor is already looking at the button.
    const more = container.querySelector('input[aria-label="Add more images"]') as HTMLInputElement;
    Object.defineProperty(more, "files", { value: [file("b.jpg")], configurable: true });
    await act(async () => { more.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(seen).toHaveLength(1);
  });

  it("goes back to the drop box on Start over", async () => {
    act(() => root.render(<FormatConverterTool />));
    await choose([file("a.jpg"), file("b.jpg")]);
    await vi.waitFor(() => expect(container.querySelector("#bulk-output")).not.toBeNull());
    const startOver = Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.includes("Start over"))!;
    act(() => startOver.click());
    expect(container.querySelector("#converter-dropzone")).not.toBeNull();
  });
});
