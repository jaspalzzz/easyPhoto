import { Blob as NodeBlob } from "node:buffer";
import { describe, expect, it } from "vitest";
import { realImageType } from "@/lib/imageType";

const blob = (...parts: (number[] | string)[]) =>
  // jsdom's Blob has no arrayBuffer().
  new NodeBlob(parts.map((p) => (typeof p === "string" ? p : new Uint8Array(p))), { type: "image/jpeg" }) as unknown as Blob;

describe("realImageType", () => {
  it("reads the type from the bytes, whatever the browser calls the file", async () => {
    expect(await realImageType(blob([0xff, 0xd8, 0xff, 0xe0], "12345678"))).toBe("image/jpeg");
    expect(await realImageType(blob([0x89], "PNG\r\n\x1a\n0000"))).toBe("image/png");
    expect(await realImageType(blob([0, 0, 0, 24], "ftypheic"))).toBe("image/heic");
    expect(await realImageType(blob("RIFF", [0, 0, 0, 0], "WEBP"))).toBe("image/webp");
  });
  it("knows a PDF or a text file is no picture", async () => {
    expect(await realImageType(blob("%PDF-1.7 abcdef"))).toBeNull();
    expect(await realImageType(blob("hello"))).toBeNull();
  });
});
