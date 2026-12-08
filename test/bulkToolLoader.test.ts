import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/tools/BulkTool", () => ({ BulkTool: () => null }));

afterEach(() => {
  vi.resetModules();
});

describe("preloadBulkTool", () => {
  it("downloads the bulk view once, however often it is called", async () => {
    const { preloadBulkTool } = await import("@/components/tools/bulkToolLoader");
    const first = preloadBulkTool();
    expect(preloadBulkTool()).toBe(first);
    expect((await first).BulkTool).toBeTypeOf("function");
  });
});
