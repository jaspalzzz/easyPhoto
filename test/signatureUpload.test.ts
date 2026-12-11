/** An uploaded signature's paper is whitened before it is cut out: grey phone-photo paper used to stay, as a grey block on the photo. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ whitenedPaperCopy: vi.fn(), whiteToTransparent: vi.fn(), trimToContent: vi.fn(), pixels: new Uint8ClampedArray(0) }));
vi.mock("@/lib/heic", () => ({ ensureDecodable: async (f: File) => f }));
vi.mock("@/lib/pipeline", () => ({
  loadImageFromFile: async () => ({ image: "img", size: { width: 4000, height: 3000 }, url: "blob:sig" }),
}));
vi.mock("@/lib/paperFlatten", () => ({ whitenedPaperCopy: m.whitenedPaperCopy }));
vi.mock("@/lib/signature", async (original) => ({
  ...(await original<typeof import("@/lib/signature")>()),
  whiteToTransparent: m.whiteToTransparent,
  trimToContent: m.trimToContent,
}));

import { signatureFromPhoto } from "@/lib/signatureUpload";
import { NoSignatureError } from "@/lib/signatureErrors";

const file = new File(["x"], "sig.jpg", { type: "image/jpeg" });

/** 100 pixels of ink with one alpha. */
const ink = (alpha: number) => new Uint8ClampedArray(400).map((_, i) => (i % 4 === 3 ? alpha : 0));

beforeEach(() => {
  URL.revokeObjectURL = vi.fn();
  m.pixels = ink(255);
  m.whitenedPaperCopy.mockReset().mockReturnValue("white paper");
  m.whiteToTransparent.mockReset().mockReturnValue({
    width: 2400,
    height: 1800,
    getContext: () => ({ getImageData: () => ({ data: m.pixels }) }),
  });
  m.trimToContent.mockReset().mockReturnValue({ canvas: { toDataURL: () => "data:ink" }, bbox: {} });
});

describe("signatureFromPhoto", () => {
  it("cuts the ink out of the whitened paper, at a size a cheap phone can hold", async () => {
    expect(await signatureFromPhoto(file)).toEqual({ url: "data:ink", faint: false });
    expect(m.whitenedPaperCopy).toHaveBeenCalledWith("img", 2400, 1800);
    expect(m.whiteToTransparent.mock.calls[0][0]).toBe("white paper");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:sig");
  });

  it("strengthens pale ink, and says when it was faint", async () => {
    m.pixels = ink(100);
    expect((await signatureFromPhoto(file)).faint).toBe(true);
    expect(m.whiteToTransparent.mock.calls.at(-1)![1].inkContrast).toBeCloseTo(2.3);
  });

  it("says when there is no signature, and still frees the picture", async () => {
    m.trimToContent.mockReturnValue({ canvas: null, bbox: null });
    await expect(signatureFromPhoto(file)).rejects.toBeInstanceOf(NoSignatureError);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:sig");
  });
});
