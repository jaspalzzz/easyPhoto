/**
 * A tall photo is cut to the exam's shape with the whole head in it. The IBPS, NIACL, OCI
 * and PAN pages and the Exam Kit cut foreheads off, and said nothing (29 Dec 2026).
 */
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ measure: vi.fn(), drawn: [] as unknown[][] }));
vi.mock("@/lib/measureFace", () => ({ measureFace: h.measure }));

import { cropWithHead } from "@/lib/examFiles";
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
  const cut = await cropWithHead(tall(), spec);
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
  await cropWithHead(tall(), getPortalSpec("ibps")!);
  const [, , y, , height] = h.drawn[0] as [unknown, number, number, number, number];
  // Shoulders below, not a chin on the bottom edge.
  expect((low.top - y) / height).toBeCloseTo(0.12, 1);
});

it("leaves the photo alone when there is no one face to keep", async () => {
  h.measure.mockResolvedValue({ state: "measured", faces: 2, head });
  const photo = tall();
  expect(await cropWithHead(photo, getPortalSpec("ibps")!)).toBe(photo);
});
