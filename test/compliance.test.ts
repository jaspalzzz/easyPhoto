import { describe, it, expect } from "vitest";
import { backgroundCheck, checkCompliance, overallVerdict, readinessScore, type BackgroundLook, type FileFacts } from "@/lib/compliance";
import { getPortalSpec } from "@/lib/specRegistry";

const ibps = getPortalSpec("ibps")!;
const ssc = getPortalSpec("ssc")!;

const facts = (over: Partial<FileFacts>): FileFacts => ({
  bytes: 40 * 1024,
  width: 200,
  height: 230,
  type: "image/jpeg",
  ...over,
});

describe("checkCompliance — photo", () => {
  it("passes a compliant IBPS photo", () => {
    const r = checkCompliance(facts({}), ibps, "photo");
    expect(r.verdict).toBe("pass");
    expect(r.checks.find((c) => c.label === "File size")?.status).toBe("pass");
    expect(r.checks.find((c) => c.label === "Dimensions")?.status).toBe("pass");
  });

  it("fails when the file is over the KB limit", () => {
    const r = checkCompliance(facts({ bytes: 80 * 1024 }), ibps, "photo");
    expect(r.verdict).toBe("fail");
    expect(r.checks.find((c) => c.label === "File size")?.status).toBe("fail");
  });

  it("warns when the file is under the KB minimum", () => {
    const r = checkCompliance(facts({ bytes: 8 * 1024 }), ibps, "photo");
    expect(r.checks.find((c) => c.label === "File size")?.status).toBe("warn");
    expect(r.verdict).toBe("warn");
  });

  it("warns on wrong dimensions", () => {
    const r = checkCompliance(facts({ width: 600, height: 600 }), ibps, "photo");
    expect(r.checks.find((c) => c.label === "Dimensions")?.status).toBe("warn");
  });

  it("warns on non-JPG format", () => {
    const r = checkCompliance(facts({ type: "image/png" }), ibps, "photo");
    expect(r.checks.find((c) => c.label === "Format")?.status).toBe("warn");
  });

  it("warns when the background isn't light", () => {
    expect(backgroundCheck("other").status).toBe("warn");
  });

  it("says when a form publishes no pixel size", () => {
    const noPublishedPixels = checkCompliance(facts({}), ssc, "photo");
    // Said, but not held against the file: nobody could ever put it right.
    expect(noPublishedPixels.checks.find((c) => c.label === "Dimensions")).toBeUndefined();
    expect(noPublishedPixels.note).toContain("doesn't say how many pixels");
    expect(noPublishedPixels.verdict).toBe("pass");
  });

  it("warns (not fails) when dimensions can't be decoded", () => {
    const r = checkCompliance(facts({ width: null, height: null }), ibps, "photo");
    expect(r.checks.find((c) => c.label === "Dimensions")?.status).toBe("warn");
  });
});

describe("checkCompliance — signature", () => {
  it("passes a compliant IBPS signature", () => {
    const r = checkCompliance(
      facts({ bytes: 15 * 1024, width: 140, height: 60 }),
      ibps,
      "signature"
    );
    expect(r.verdict).toBe("pass");
  });

  it("fails an oversized signature", () => {
    const r = checkCompliance(
      facts({ bytes: 40 * 1024, width: 140, height: 60 }),
      ibps,
      "signature"
    );
    expect(r.verdict).toBe("fail");
  });
});

describe("overallVerdict", () => {
  it("a failed face check turns a clean file report red (no false 'No issues')", () => {
    expect(overallVerdict("pass", [{ status: "pass" }, { status: "fail" }])).toBe("fail");
  });
  it("takes the worst status across both lists", () => {
    expect(overallVerdict("pass", [{ status: "warn" }])).toBe("warn");
    expect(overallVerdict("fail", [{ status: "pass" }])).toBe("fail");
    expect(overallVerdict("warn", null)).toBe("warn");
    expect(overallVerdict("pass", [])).toBe("pass");
  });
});

/** What the checker told people in the 29 Dec 2026 test, against our own exam records. */
describe("checkCompliance — each form's own rules", () => {
  const spec = (id: string) => getPortalSpec(id)!;
  const find = (r: ReturnType<typeof checkCompliance>, label: string) => r.checks.find((c) => c.label === label);

  it("fails a photo or signature outside the published side range", () => {
    const big = checkCompliance(facts({ width: 1200, height: 1200 }), spec("oci"), "photo");
    expect(find(big, "Dimensions")).toMatchObject({ status: "fail", detail: expect.stringContaining("200–900 px") });
    const small = checkCompliance(facts({ width: 300, height: 100 }), spec("upsc"), "signature");
    expect(find(small, "Dimensions")).toMatchObject({ status: "fail", detail: expect.stringContaining("350–500 px") });
    const good = checkCompliance(facts({ width: 350, height: 500 }), spec("upsc"), "signature");
    expect(find(good, "Dimensions")?.status).toBe("pass");
  });

  it("judges the background by what the form asks for, not always by white", () => {
    const look = (id: string, seen: BackgroundLook) => backgroundCheck(seen, spec(id).photoBackground);
    expect(look("oci", "white")?.status).toBe("warn");
    expect(look("oci", "light")?.status).toBe("pass");
    expect(look("mpsc", "white")?.status).toBe("warn");
    // Never left out: the page says a missing row means the form publishes nothing.
    for (const id of ["mpsc", "crpf"]) for (const seen of ["light", "other"] as const) {
      expect(look(id, seen)).toMatchObject({ status: "warn", detail: expect.stringContaining("can't judge it") });
    }
    // Sky blue and grey are light, and wrong for a form that wants white.
    for (const id of ["upsc", "nta", "cat", "voter-id", "dsssb"]) expect(look(id, "light")?.status).toBe("warn");
    for (const id of ["kerala-psc", "rbi", "fci"]) expect(look(id, "light")?.status).toBe("pass");
    expect(look("cat", "white")?.status).toBe("pass");
    expect(look("cat", "other")?.status).toBe("warn");
  });

  it("does not call another pixel size a match where the size is an exact rule", () => {
    const exact = { ...spec("ibps"), photoDimsQualifier: undefined };
    expect(find(checkCompliance(facts({ width: 210, height: 240 }), exact, "photo"), "Dimensions")?.status).toBe("warn");
    const preferred = find(checkCompliance(facts({ width: 210, height: 240 }), spec("ibps"), "photo"), "Dimensions");
    expect(preferred).toMatchObject({ status: "pass", detail: expect.stringContaining("close to") });
    for (const id of ["sbi", "rbi", "fci", "lic", "irdai"]) {
      expect(find(checkCompliance(facts({ width: 199, height: 230 }), spec(id), "photo"), "Dimensions")?.status).toBe("pass");
    }
  });

  it("shows a size just over the limit as over it, and takes PNG where the form does", () => {
    const over = checkCompliance(facts({ bytes: 50.2 * 1024 }), spec("ibps"), "photo");
    expect(find(over, "File size")?.detail).toMatch(/^50\.[1-9] KB — over the 50 KB/);
    expect(find(checkCompliance(facts({ type: "image/png" }), spec("tgpsc"), "photo"), "Format")?.status).toBe("pass");
  });
});

describe("readinessScore", () => {
  const rows = (...statuses: ("pass" | "warn" | "fail")[]) => statuses.map((status) => ({ status }));
  it("is not lifted by the number of green rows", () => {
    expect(readinessScore(rows("pass", "pass"))).toBe(100);
    expect(readinessScore(rows("fail", ...Array<"pass">(13).fill("pass")))).toBe(60);
    expect(readinessScore(rows("warn", "warn", "pass"))).toBe(80);
    expect(readinessScore(rows("fail", "fail", "fail"))).toBe(0);
  });
});
