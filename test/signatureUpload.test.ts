/** An uploaded signature's paper is whitened before it is cut out: grey phone-photo paper used to stay, as a grey block on the photo. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ whitenedPaperCopy: vi.fn(), whiteToTransparent: vi.fn(), trimToContent: vi.fn() }));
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

beforeEach(() => {
  URL.revokeObjectURL = vi.fn();
  m.whitenedPaperCopy.mockReset().mockReturnValue("white paper");
  m.whiteToTransparent.mockReset().mockReturnValue({ width: 1600, height: 1200 });
  m.trimToContent.mockReset().mockReturnValue({ canvas: { toDataURL: () => "data:ink" }, bbox: {} });
});

describe("signatureFromPhoto", () => {
  it("cuts the ink out of the whitened paper, at a size a cheap phone can hold", async () => {
    expect(await signatureFromPhoto(file)).toBe("data:ink");
    expect(m.whitenedPaperCopy).toHaveBeenCalledWith("img", 1600, 1200);
    expect(m.whiteToTransparent.mock.calls[0][0]).toBe("white paper");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:sig");
  });

  it("says when there is no signature, and still frees the picture", async () => {
    m.trimToContent.mockReturnValue({ canvas: null, bbox: null });
    await expect(signatureFromPhoto(file)).rejects.toBeInstanceOf(NoSignatureError);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:sig");
  });
});
