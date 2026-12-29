/**
 * A tall photo is cut to the exam's shape with the whole head in it. The IBPS, NIACL, OCI
 * and PAN pages and the Exam Kit cut foreheads off, and said nothing (29 Dec 2026).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ measure: vi.fn(), drawn: [] as unknown[][] }));
vi.mock("@/lib/measureFace", () => ({ measureFace: h.measure }));

import { cutExamPhoto } from "@/lib/examFiles";
import { getPortalSpec } from "@/lib/specRegistry";

const tall = () => Object.assign(document.createElement("canvas"), { width: 1000, height: 2000 });
const head = { left: 350, right: 650, top: 60, bottom: 460 };

beforeEach(() => {
  h.drawn.length = 0;
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage: (...a: unknown[]) => h.drawn.push(a) })) as never;
});

it.each(["ibps", "oci", "pan"])("keeps the whole head for %s", async (id) => {
  h.measure.mockResolvedValue({ state: "measured", faces: 1, head });
  const spec = getPortalSpec(id)!;
  const { canvas: cut } = await cutExamPhoto(tall(), spec);
  const [, x, y, w, height] = h.drawn[0] as [unknown, number, number, number, number];
  expect(y).toBeLessThanOrEqual(head.top);
  expect(y + height).toBeGreaterThanOrEqual(head.bottom);
  expect(x).toBeLessThanOrEqual(head.left);
  expect(x + w).toBeGreaterThanOrEqual(head.right);
  const shape = spec.photoWidthPx ? spec.photoWidthPx / spec.photoHeightPx! : spec.photoAspectRatio!;
  expect(cut.width / cut.height).toBeCloseTo(shape, 2);
});

it("leaves the usual space above a head that is low in the picture", async () => {
  const low = { left: 350, right: 650, top: 760, bottom: 1160 };
  h.measure.mockResolvedValue({ state: "measured", faces: 1, head: low });
  await cutExamPhoto(tall(), getPortalSpec("ibps")!);
  const [, , y, , height] = h.drawn[0] as [unknown, number, number, number, number];
  // Shoulders below, not a chin on the bottom edge.
  expect((low.top - y) / height).toBeCloseTo(0.12, 1);
});

it("leaves the photo alone when there is no one face to keep", async () => {
  h.measure.mockResolvedValue({ state: "measured", faces: 2, head });
  const photo = tall();
  expect((await cutExamPhoto(photo, getPortalSpec("ibps")!)).canvas).toBe(photo);
});

describe("a sideways photo", () => {
  const sideways = () => Object.assign(document.createElement("canvas"), { width: 2400, height: 1080 });
  /** A finder that sees the head only in a square around it, where it is large enough. */
  const seesOnlyClose = (real: typeof head) => {
    let looks = 0;
    h.measure.mockImplementation(async () => {
      if (looks++ === 0) return { state: "noFace" };
      // The square just drawn: where it starts, and its scale in the view.
      const [, x, , side, , , , view] = h.drawn.at(-1) as number[];
      const at = (v: number) => ((v - x) * view) / side;
      if (real.left < x || real.right > x + side) return { state: "noFace" };
      return { state: "measured", faces: 1, head: { left: at(real.left), right: at(real.right), top: (real.top * view) / side, bottom: (real.bottom * view) / side } };
    });
  };

  // The IBPS file was a wall and a shoulder, with a green tick (30 Dec 2026).
  it.each([
    ["left", { left: 200, right: 480, top: 250, bottom: 620 }],
    ["middle", { left: 1050, right: 1330, top: 250, bottom: 620 }],
    ["right", { left: 1950, right: 2230, top: 250, bottom: 620 }],
  ])("keeps a person on the %s", async (_, person) => {
    seesOnlyClose(person);
    const { face } = await cutExamPhoto(sideways(), getPortalSpec("ibps")!);
    const [, x, y, w, height] = h.drawn.at(-1) as number[];
    expect(face).toBe("found");
    expect(x).toBeLessThanOrEqual(person.left);
    expect(x + w).toBeGreaterThanOrEqual(person.right);
    expect(y).toBeLessThanOrEqual(person.top);
    expect(y + height).toBeGreaterThanOrEqual(person.bottom);
  });

  it("looks at three more pictures at most, for the sake of slow phones", async () => {
    h.measure.mockReset().mockResolvedValue({ state: "noFace" });
    await cutExamPhoto(sideways(), getPortalSpec("ibps")!);
    expect(h.measure.mock.calls.length).toBeLessThanOrEqual(4);
  });
});

describe("what the caller is told about the face", () => {
  const face = async (spec = getPortalSpec("ibps")!, photo = tall()) => (await cutExamPhoto(photo, spec)).face;

  it("tells not found from not checked", async () => {
    h.measure.mockReset().mockResolvedValue({ state: "noFace" });
    expect(await face()).toBe("missing");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    h.measure.mockReset().mockResolvedValue({ state: "unavailable" });
    expect(await face()).toBe("unchecked");
  });

  it("gives up after about seven seconds, and stops looking", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      let answer: (v: unknown) => void = () => {};
      h.measure.mockReset().mockReturnValue(new Promise((r) => { answer = r; }));
      const said = face();
      await vi.advanceTimersByTimeAsync(8_000);
      expect(await said).toBe("unchecked");
      answer({ state: "noFace" });
      await vi.advanceTimersByTimeAsync(1_000);
      expect(h.measure).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("doesn't look when nothing has to be cut", async () => {
    h.measure.mockReset();
    expect(await face(getPortalSpec("ibps")!, Object.assign(document.createElement("canvas"), { width: 400, height: 460 }))).toBe("uncut");
    expect(h.measure).not.toHaveBeenCalled();
  });

  it("keeps hair that is already at the photo's edge as it is, instead of cutting more off", async () => {
    h.measure.mockReset().mockResolvedValue({ state: "measured", faces: 1, head: { left: 200, right: 800, top: -30, bottom: 700 } });
    expect(await face()).toBe("found");
    expect((h.drawn[0] as number[])[2]).toBe(0);
  });
});

it("frames head and shoulders for the driving licence, as its own page does", async () => {
  // The Exam Kit gave the whole upper body with a small face (30 Dec 2026).
  h.measure.mockReset().mockResolvedValue({ state: "measured", faces: 1, head: { left: 400, right: 600, top: 300, bottom: 580 } });
  const { canvas: cut } = await cutExamPhoto(tall(), getPortalSpec("driving-licence")!);
  expect(280 / cut.height).toBeCloseTo(0.6, 1);
});
