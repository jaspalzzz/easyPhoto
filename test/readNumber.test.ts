import { describe, expect, it } from "vitest";
import { plainDigits, readKb, readWholeNumber } from "@/lib/readNumber";
import { isConnectionError } from "@/lib/loadError";

describe("readKb", () => {
  it.each([
    ["50", { kb: 50 }],
    ["50kb", { kb: 50 }],
    ["max 50 KB", { kb: 50 }],
    ["49.5", { kb: 49 }],
    [".5 MB", { kb: 500 }],
    ["1.1 MB", { kb: 1100 }],
    ["2.5mb", { kb: 2500 }],
    ["2,000", { kb: 2000 }],
    ["1,00,000", { kb: 100000 }],
    ["1,5 MB", { kb: 1500 }],
    ["20-50", { kb: 50, minKb: 20 }],
    ["20 – 50 KB", { kb: 50, minKb: 20 }],
    ["50 to 20", { kb: 50, minKb: 20 }],
    ["1-2 MB", { kb: 2000, minKb: 1000 }],
    ["500 KB - 1 MB", { kb: 1000, minKb: 500 }],
    ["५० KB", { kb: 50 }],
  ])("reads %s", (text, expected) => {
    expect(readKb(text)).toEqual(expected);
  });

  it.each(["", "abc", "KB", "-"])("finds no size in %j", (text) => {
    expect(readKb(text)).toBeNull();
  });
});

describe("whole numbers", () => {
  it("rounds down and never joins across the point", () => {
    expect(readWholeNumber("300.5")).toBe(300);
    expect(readWholeNumber("")).toBeNull();
    expect(readWholeNumber(".")).toBeNull();
  });
  it("reads digits of every Indian script and leaves letters alone", () => {
    expect(plainDigits("०१२৩৪੫૬௭౮೯ क")).toBe("0123456789 क");
  });
});

describe("isConnectionError", () => {
  it.each([
    Object.assign(new Error("Loading chunk 12 failed."), { name: "ChunkLoadError" }),
    new TypeError("Failed to fetch dynamically imported module: /_next/a.js"),
    new TypeError("Importing a module script failed."),
    new TypeError("Load failed"),
  ])("knows a failed load: %s", (error) => expect(isConnectionError(error)).toBe(true));

  it("does not blame the connection for a bad file", () => {
    expect(isConnectionError(new Error("This file can't be opened as a picture."))).toBe(false);
    expect(isConnectionError(undefined)).toBe(false);
  });
});
