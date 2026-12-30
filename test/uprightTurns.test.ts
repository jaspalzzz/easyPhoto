/**
 * "Turn it" guessed the direction from where the eyes sit in the face, and saved some photos
 * upside down; others lay on their side and were called straight, because the finder reads
 * their tilt as 7 or 9 degrees (30 Dec 2026). The numbers are the site's own finder's on
 * real photos: tilt in degrees and the face's height over its width.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ detect: vi.fn(), turned: [] as object[] }));
vi.mock("@/lib/faceDetection", async (orig) => ({ ...(await orig<object>()), detectFace: h.detect }));
vi.mock("@/lib/turnImage", async (orig) => ({
  ...(await orig<object>()),
  turnImage: (_: unknown, { width, height }: { width: number; height: number }, turns: number) => {
    h.turned.push({ width, height, turns });
    return { turns, width, height };
  },
}));
vi.mock("@/lib/pipeline", () => ({ loadImageFromFile: async (file: File) => ({ image: { file }, size: { width: 600, height: 400 }, url: "blob:x" }) }));
vi.mock("@/lib/compress", () => ({ encode: async () => new Blob(["turned"], { type: "image/jpeg" }) }));

import { FaceModelLoadError, NoFaceError } from "@/lib/faceDetection";
import { turnOn, turnPhoto, turnsToUpright, type TurnedPhoto } from "@/lib/uprightTurns";

/** What the finder saw: tilt, height over width. A face more than 45 degrees over has no chin below the eyes to speak of. */
type Seen = [tilt: number, shape: number] | null;
const face = ([rollDeg, shape]: [number, number], chinBelow = true) => ({
  rollDeg, eyeCenterY: 200, chinY: chinBelow ? 300 : 100,
  faceXSpan: { min: 100, max: 200 }, faceYSpan: { min: 100, max: 100 + 100 * shape },
});
const big = { width: 3000, height: 4000 };
/** `seen`: as it is, then after 1, 2 and 3 quarter turns. */
const turnsFor = (seen: [Seen, Seen, Seen, Seen]) => {
  h.detect.mockImplementation(async ({ turns }: { turns: number }) => {
    if (!seen[turns]) throw new NoFaceError("none");
    return face(seen[turns]);
  });
  return turnsToUpright({} as HTMLImageElement, big, seen[0] && (face(seen[0]) as never));
};

beforeEach(() => {
  h.detect.mockReset();
  h.turned.length = 0;
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.restoreAllMocks());

it.each<[string, [Seen, Seen, Seen, Seen], number]>([
  ["headscarf, read as 9 degrees", [[-9.3, 0.866], [-7.6, 1.18], [79.7, 0.831], null], 1],
  ["was saved upside down on the UK and US makers", [[63.6, 0.675], [-3.7, 1.148], [83.8, 0.876], [-18.2, 1.105]], 1],
  ["was saved upside down on /passport-photo/", [[-73.2, 1.036], null, [-84, 0.861], [5.6, 1.212]], 3],
  ["the same photo in WebKit: no face as it is", [null, [1.6, 0.924], [-84.1, 0.858], [5.8, 1.206]], 3],
  ["dark glasses: the wrong way has the longer face, but tilted", [[85.5, 0.865], [-0.1, 1.122], [-89.4, 0.892], [-5.4, 1.124]], 1],
  ["a selfie read as an upright face", [[15.5, 1.095], [-6.6, 1.209], [81.4, 0.866], null], 1],
  ["leaning as well as on its side", [[33, 1.06], null, null, [-16, 1.17]], 3],
  ["upside down", [null, [90, 0.831], [-1, 1.195], [88.5, 0.839]], 2],
])("on its side: %s", async (_, seen, want) => {
  expect(await turnsFor(seen)).toBe(want);
});

it.each<[string, [Seen, Seen, Seen, Seen]]>([
  ["blurred", [[-5.7, 1.045], [20.1, 0.915], null, [-16.2, 0.577]]],
  ["head tilted by 18 degrees", [[-17.8, 1.092], [71.4, 0.932], [-26.3, 1.058], [68.5, 0.938]]],
  ["head tilted by 30 degrees", [[-30, 1.06], [60, 0.93], [-15, 1.03], [4, 1.01]]],
  ["head tilted by 17 degrees, and a poor face found the other way", [[-17.2, 1.094], [68.3, 0.889], null, [-13.5, 1.248]]],
  ["the same in WebKit", [[-17.1, 1.093], [67, 0.89], null, [-13.3, 1.217]]],
  ["stretched wide", [[-7, 0.95], [56, 1.03], [-8, 1.05], [58, 0.79]]],
  ["squashed by a wrong resize", [[-4.3, 0.865], [83.6, 1.115], [-9.5, 0.928], [-84.2, 1.115]]],
])("never calls an upright photo sideways: %s", async (_, seen) => {
  expect(await turnsFor(seen)).toBe(0);
});

it("doesn't look again at a face that surely stands upright", async () => {
  expect(await turnsFor([[-6.6, 1.21], null, null, null])).toBe(0);
  expect(h.detect).not.toHaveBeenCalled();
});

it("looks at small copies, without the GPU look that can hold the page for seconds", async () => {
  await turnsFor([[89, 0.86], [1, 1.2], [88, 0.87], null]);
  expect(h.turned[0]).toEqual({ width: 768, height: 1024, turns: 1 });
  expect(h.detect.mock.calls.every(([, , , secondLook]) => secondLook === false)).toBe(true);
});

it("lets the visitor's taps through between the looks", async () => {
  const seen: string[] = [];
  const looks = turnsFor([[89, 0.86], [1, 1.2], [88, 0.87], null]);
  h.detect.mockImplementation(async () => {
    seen.push("look");
    setTimeout(() => seen.push("tap"), 0);
    throw new NoFaceError("none");
  });
  await looks;
  expect(seen.slice(0, 5)).toEqual(["look", "tap", "look", "tap", "look"]);
});

it("offers a turn when only the photo on its side shows a face, and none when there is no face", async () => {
  expect(await turnsFor([[-81.8, 1.567], null, null, null])).toBe(1);
  expect(await turnsFor([null, null, null, null])).toBe(0);
});

it("reports a finder that couldn't be loaded, which says nothing about the photo", async () => {
  h.detect.mockRejectedValue(new FaceModelLoadError("offline"));
  await expect(turnsToUpright({} as HTMLImageElement, big, null)).rejects.toThrow("offline");
});

it.each([[1, [1, 3, 0, 2]], [3, [3, 1, 2, 0]], [0, [1, 3, 0, 2]]] as const)(
  "turning again reaches every direction, half a turn first (measured: %i)",
  (measured, want) => {
    const photo = new File(["x"], "me.jpg");
    const seen: TurnedPhoto[] = [turnOn(null, photo, measured)];
    while (seen.length < 4) seen.push(turnOn(seen.at(-1)!, new File(["turned"], "me.jpg"), 0));
    expect(seen.map((t) => t.turns)).toEqual(want);
    // Always from the photo that was chosen.
    expect(seen.every((t) => t.original === photo)).toBe(true);
  },
);

it("makes the turned photo from the original file, under its name", async () => {
  const file = await turnPhoto({ original: new File(["x"], "me.jpg"), turns: 3, step: 2 });
  expect(h.turned).toEqual([{ width: 600, height: 400, turns: 3 }]);
  expect(file).toMatchObject({ name: "me.jpg", type: "image/jpeg" });
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:x");
});

it("turns the photo the page already has open without opening it a second time", async () => {
  await turnPhoto({ original: new File(["x"], "me.jpg"), turns: 1, step: 2 }, { image: {} as HTMLImageElement, size: { width: 500, height: 300 } });
  expect(h.turned).toEqual([{ width: 500, height: 300, turns: 1 }]);
  expect(URL.revokeObjectURL).not.toHaveBeenCalled();
});
