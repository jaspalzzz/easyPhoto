/** The crop box of /passport-photo/ and /tools/resize-kb/, when a phone is turned. */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  resized: () => {},
  cropper: {
    getData: () => ({ x: 0, y: 0, width: 1059, height: 1200 }),
    getImageData: () => ({ naturalWidth: 2000, naturalHeight: 1200 }),
    setData: vi.fn(),
  },
}));
vi.mock("@/components/tools/useResized", () => ({ useResized: (_: unknown, cb: () => void) => { h.resized = cb; } }));
vi.mock("cropperjs/dist/cropper.css", () => ({}));
vi.mock("react-cropper", async () => {
  const R = await import("react");
  return {
    Cropper: R.forwardRef(function FakeCropper({ ready }: { ready: () => void }, ref) {
      R.useImperativeHandle(ref, () => ({ cropper: h.cropper }));
      return R.createElement("button", { onClick: ready }, "cropper ready");
    }),
  };
});

import { PhotoCropPanel } from "@/components/tools/PhotoCropPanel";

// Cropper sends a box over its limit by a rounding error to the middle of the photo: the
// crop moved to somebody else's face (29 Dec 2026).
it("puts a crop as tall as the photo back under Cropper's limit, opened and turned", async () => {
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const crop = { x: 0, y: 0, width: 1059, height: 1200 };
  await act(async () => root.render(
    <PhotoCropPanel src="blob:x" photoSize={{ width: 2000, height: 1200 }} crop={crop} onApply={() => {}} onCancel={() => {}} />,
  ));
  const ready = () => act(async () => [...box.querySelectorAll("button")].find((b) => b.textContent === "cropper ready")!.click());
  await ready();
  await act(async () => h.resized());
  await ready();
  expect(h.cropper.setData).toHaveBeenCalledTimes(2);
  for (const [at] of h.cropper.setData.mock.calls) {
    expect(at.x).toBe(0);
    expect(at.height).toBeLessThan(1200);
    expect(at.height).toBeGreaterThan(1199.9);
  }
  act(() => root.unmount());
  box.remove();
});
