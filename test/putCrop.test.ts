import { describe, expect, it } from "vitest";
import type Cropper from "cropperjs";
import { putCrop } from "@/lib/putCrop";

/** Cropper 1.6's rule: a box over the largest it allows goes back to where it was, the middle. */
function cropperFor(photo: { width: number; height: number }, scale: number) {
  let box = { x: 0, y: 0, width: 0, height: 0 };
  const cropper = {
    getImageData: () => ({ naturalWidth: photo.width, naturalHeight: photo.height }),
    setData(to: typeof box) {
      const [maxWidth, maxHeight] = [photo.width * scale, photo.height * scale];
      const [width, height] = [Math.min(to.width * scale, maxWidth), Math.min(to.height * scale, maxHeight)];
      const x = to.width * scale > maxWidth || to.height * scale > maxHeight ? (maxWidth - width) / 2 : to.x * scale;
      box = { x: x / scale, y: to.y, width: width / scale, height: height / scale };
    },
  };
  return { cropper: cropper as unknown as Cropper, at: () => box };
}

describe("putCrop", () => {
  it.each([
    ["exactly as tall as the photo", { x: 0, y: 0, width: 1059, height: 1200 }],
    ["a rounding error too tall", { x: 0, y: 0, width: 1059, height: 1200.0000000001 }],
    ["a pixel too tall", { x: 0, y: 0, width: 1060, height: 1201 }],
  ])("keeps a crop at the left that is %s", (_, crop) => {
    const { cropper, at } = cropperFor({ width: 2000, height: 1200 }, 0.171);
    putCrop(cropper, crop);
    expect(at().x).toBeCloseTo(0, 6);
    expect(at().height).toBeCloseTo(1200, 1);
    expect(at().width / at().height).toBeCloseTo(crop.width / crop.height, 6);
  });

  it("does not touch a smaller crop", () => {
    const { cropper, at } = cropperFor({ width: 2000, height: 1200 }, 1);
    putCrop(cropper, { x: 30, y: 40, width: 500, height: 600 });
    expect(at()).toEqual({ x: 30, y: 40, width: 500, height: 600 });
  });
});
