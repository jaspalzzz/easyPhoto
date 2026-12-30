/** A signature uploaded to Sign Image and the exam tools; what is read out of the photo is in signatureRead.test.ts. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ readSignature: vi.fn(), trimToContent: vi.fn() }));
vi.mock("@/lib/heic", () => ({ ensureDecodable: async (f: File) => f }));
vi.mock("@/lib/pipeline", () => ({
  loadImageFromFile: async () => ({ image: "img", size: { width: 4000, height: 3000 }, url: "blob:sig" }),
}));
vi.mock("@/lib/signatureRead", () => ({ readSignature: m.readSignature }));
vi.mock("@/lib/signature", async (original) => ({
  ...(await original<typeof import("@/lib/signature")>()),
  trimToContent: m.trimToContent,
}));

import { signatureFromPhoto, signatureInk } from "@/lib/signatureUpload";
import { NoSignatureError } from "@/lib/signatureErrors";

const file = new File(["x"], "sig.jpg", { type: "image/jpeg" });

const reading = { faint: false, looksLikePhoto: false, cut: () => "ink", colourOf: () => "blue", sideways: () => false, strayMarksIn: () => true };

beforeEach(() => {
  URL.revokeObjectURL = vi.fn();
  m.readSignature.mockReset().mockReturnValue(reading);
  m.trimToContent.mockReset().mockReturnValue({ canvas: { toDataURL: () => "data:ink" }, bbox: {} });
});

describe("signatureFromPhoto", () => {
  it("cuts the ink out at a size a cheap phone can hold", async () => {
    expect(await signatureFromPhoto(file)).toEqual({ url: "data:ink", faint: false });
    expect(m.readSignature).toHaveBeenCalledWith("img", { width: 2400, height: 1800 });
    expect(m.trimToContent.mock.calls[0][0]).toBe("ink");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:sig");
  });

  it("says when the ink was faint", async () => {
    m.readSignature.mockReturnValue({ ...reading, faint: true });
    expect((await signatureFromPhoto(file)).faint).toBe(true);
  });

  it("says when there is no signature, and still frees the picture", async () => {
    m.trimToContent.mockReturnValue({ canvas: null, bbox: null });
    await expect(signatureFromPhoto(file)).rejects.toBeInstanceOf(NoSignatureError);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:sig");
  });
});

it("tells the exam tools what to say about the signature", async () => {
  const size = { width: 300, height: 100 };
  const image = Object.assign(document.createElement("canvas"), size);
  expect(await signatureInk(image, size)).toMatchObject({ faint: false, colour: "blue", looksLikePhoto: false, sideways: false, strayMarks: true });
});
