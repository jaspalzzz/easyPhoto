/**
 * Coverage for the face-geometry and background checks in lib/photoCheck.ts.
 *
 * This is the engine behind the compliance checker, and it was the only
 * unproven layer of it: the file-level checks in lib/compliance.ts already had
 * 11 tests, while the part that actually differentiates the tool — head size,
 * tilt, framing — had none. That is the wrong way round for a page we intend
 * to point outreach at, because a wrong head-size verdict on a real photo is
 * the thing a reader would remember.
 *
 * Both dependencies are stubbed rather than exercised: `detectFace` needs
 * MediaPipe (a CDN model download and a real GPU/wasm context) and the
 * background sampler needs a 2D canvas, which jsdom does not implement. So
 * these tests pin the DECISION BOUNDARIES around fixed inputs — which is where
 * the bugs in threshold code actually live — not the model's accuracy.
 */
import { beforeEach, describe, expect, it, vi, afterEach } from "vitest";

const detectFace = vi.hoisted(() => vi.fn());
const finder = vi.hoisted(() => ({ ready: true }));
vi.mock("@/lib/faceDetection", () => ({ detectFace, faceFinderReady: () => finder.ready }));

import { backgroundReceiptCheck, readinessScore } from "@/lib/compliance";
import { checkPhotoQuality, lookBehind, type PhotoCheck } from "@/lib/photoCheck";

const SIZE = { width: 1000, height: 1000 };

/** A face that passes every geometry check, so each test varies one field. */
function face(over: Record<string, unknown> = {}) {
  return {
    faceCount: 1,
    faceCenterX: 500,
    crownY: 200,
    chinY: 800, // 600/1000 => 60% head height
    eyeCenterY: 400, // 0.40 band
    faceXSpan: { min: 300, max: 700 },
    faceYSpan: { min: 280, max: 790 },
    crownIsEstimated: false,
    leftEyeCenter: { x: 430, y: 400 },
    rightEyeCenter: { x: 570, y: 400 },
    rollDeg: 0,
    ...over,
  };
}

/**
 * Stub a 2D canvas whose pixels are decided by `lumaAt`. The sampler scales the
 * image to a 320px cap for the background and the face to 128 px, so the
 * callback receives the SCALED coordinates the code actually samples.
 */
function stubCanvas(lumaAt: (x: number, y: number, w: number, h: number) => number) {
  const proto = globalThis.HTMLCanvasElement.prototype as unknown as {
    getContext: unknown;
  };
  const original = proto.getContext;
  proto.getContext = function (this: HTMLCanvasElement) {
    const w = this.width;
    const h = this.height;
    return {
      drawImage: () => {},
      getImageData: () => {
        const data = new Uint8ClampedArray(w * h * 4);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const L = lumaAt(x, y, w, h);
            const i = (y * w + x) * 4;
            // Grey pixel: luma() of (v,v,v) is exactly v.
            data[i] = data[i + 1] = data[i + 2] = L;
            data[i + 3] = 255;
          }
        }
        return { data };
      },
    };
  };
  return () => {
    proto.getContext = original;
  };
}

const get = (checks: PhotoCheck[], label: string) => checks.find((c) => c.label === label);
const statusOf = async (over: Record<string, unknown>, label: string) => {
  detectFace.mockResolvedValue(face(over));
  return get(await checkPhotoQuality({} as HTMLImageElement, SIZE), label)?.status;
};

/**
 * jsdom has no 2D canvas and logs a loud "Not implemented" for every call, which
 * would drown the `npm run verify` output. The sampler already treats a null
 * context as "no background data available", so default to that explicitly and
 * let stubCanvas() opt in where the background checks are the subject.
 */
beforeEach(() => {
  (
    globalThis.HTMLCanvasElement.prototype as unknown as { getContext: unknown }
  ).getContext = () => null;
});

afterEach(() => {
  detectFace.mockReset();
});

describe("face presence", () => {
  it("fails when no face is detected", async () => {
    detectFace.mockRejectedValue(new Error("no model"));
    const checks = await checkPhotoQuality({} as HTMLImageElement, SIZE);
    expect(get(checks, "Face detected")?.status).toBe("fail");
  });

  it("does not report geometry checks when there is no face to measure", async () => {
    detectFace.mockRejectedValue(new Error("no model"));
    const checks = await checkPhotoQuality({} as HTMLImageElement, SIZE);
    for (const l of ["Head size", "Eyes level", "Head centred", "Whole head visible"]) {
      expect(get(checks, l), `${l} must not be claimed without a face`).toBeUndefined();
    }
  });

  it("fails 'One person only' when more than one face is found", async () => {
    expect(await statusOf({ faceCount: 2 }, "One person only")).toBe("fail");
    expect(await statusOf({ faceCount: 1 }, "One person only")).toBe("pass");
  });
});

describe("head centring — boundary is 0.12 of width", () => {
  it("passes exactly at the boundary", async () => {
    // |620/1000 - 0.5| = 0.12
    expect(await statusOf({ faceCenterX: 620 }, "Head centred")).toBe("pass");
  });
  it("warns just past it", async () => {
    expect(await statusOf({ faceCenterX: 621 }, "Head centred")).toBe("warn");
  });
  it("warns when off-centre to the left as well as the right", async () => {
    expect(await statusOf({ faceCenterX: 379 }, "Head centred")).toBe("warn");
  });
});

describe("head size — pass band is 45%..92% of frame height", () => {
  it("warns below the band", async () => {
    expect(await statusOf({ crownY: 200, chinY: 640 }, "Head size")).toBe("warn"); // 44%
  });
  it("passes at the lower edge", async () => {
    expect(await statusOf({ crownY: 200, chinY: 650 }, "Head size")).toBe("pass"); // 45%
  });
  it("passes at the upper edge", async () => {
    expect(await statusOf({ crownY: 40, chinY: 960 }, "Head size")).toBe("pass"); // 92%
  });
  it("warns above the band", async () => {
    expect(await statusOf({ crownY: 30, chinY: 960 }, "Head size")).toBe("warn"); // 93%
  });
  it("reports the measured percentage, not a fixed string", async () => {
    detectFace.mockResolvedValue(face({ crownY: 200, chinY: 800 }));
    const c = get(await checkPhotoQuality({} as HTMLImageElement, SIZE), "Head size");
    expect(c?.detail).toContain("60%");
  });
});

describe("eyes level — 5 deg passes, 10 warns, beyond fails", () => {
  it("passes at 5 degrees", async () => {
    expect(await statusOf({ rollDeg: 5 }, "Eyes level")).toBe("pass");
  });
  it("warns between 5 and 10", async () => {
    expect(await statusOf({ rollDeg: 7 }, "Eyes level")).toBe("warn");
    expect(await statusOf({ rollDeg: 10 }, "Eyes level")).toBe("warn");
  });
  it("fails beyond 10", async () => {
    expect(await statusOf({ rollDeg: 10.1 }, "Eyes level")).toBe("fail");
  });
  it("treats tilt in either direction the same", async () => {
    expect(await statusOf({ rollDeg: -12 }, "Eyes level")).toBe("fail");
  });
  it("says how to fix a tilt, without a link to the retired straighten tool", async () => {
    // Face Centering measures tilt but can't rotate a photo, so the advice is
    // a step the applicant can do (24 Nov 2026).
    detectFace.mockResolvedValue(face({ rollDeg: 12 }));
    const c = get(await checkPhotoQuality({} as HTMLImageElement, SIZE), "Eyes level");
    expect(c?.href).toBeUndefined();
    expect(c?.fix).toMatch(/rotate it in your phone's photo editor/);
  });
});

describe("eye position — pass band is 0.30..0.55 of height", () => {
  it("passes at both edges", async () => {
    expect(await statusOf({ eyeCenterY: 300 }, "Eye position")).toBe("pass");
    expect(await statusOf({ eyeCenterY: 550 }, "Eye position")).toBe("pass");
  });
  it("warns outside the band, and says which way", async () => {
    detectFace.mockResolvedValue(face({ eyeCenterY: 290 }));
    const high = get(await checkPhotoQuality({} as HTMLImageElement, SIZE), "Eye position");
    expect(high?.status).toBe("warn");
    expect(high?.detail).toContain("high");

    detectFace.mockResolvedValue(face({ eyeCenterY: 560 }));
    const low = get(await checkPhotoQuality({} as HTMLImageElement, SIZE), "Eye position");
    expect(low?.status).toBe("warn");
    expect(low?.detail).toContain("low");
  });
  it("omits the check entirely when the eye line was not measured", async () => {
    detectFace.mockResolvedValue(face({ eyeCenterY: undefined }));
    const checks = await checkPhotoQuality({} as HTMLImageElement, SIZE);
    expect(get(checks, "Eye position")).toBeUndefined();
  });
});

describe("whole head visible", () => {
  it("passes with a margin above the crown and clear of the sides", async () => {
    expect(await statusOf({}, "Whole head visible")).toBe("pass");
  });
  it("warns when the crown is nearly at the top edge", async () => {
    expect(await statusOf({ crownY: 20 }, "Whole head visible")).toBe("warn"); // 2% < 3%
  });
  it("warns when the face touches the left or right edge", async () => {
    expect(await statusOf({ faceXSpan: { min: 1, max: 700 } }, "Whole head visible")).toBe("warn");
    expect(await statusOf({ faceXSpan: { min: 300, max: 999 } }, "Whole head visible")).toBe("warn");
  });
  it("warns when the chin runs off the bottom", async () => {
    expect(await statusOf({ chinY: 999 }, "Whole head visible")).toBe("warn");
  });
});

describe("background and lighting — heuristics, never worse than warn", () => {
  it("passes a bright even background", async () => {
    const restore = stubCanvas(() => 220);
    try {
      detectFace.mockResolvedValue(face());
      const checks = await checkPhotoQuality({} as HTMLImageElement, SIZE);
      expect(get(checks, "Background")?.status).toBe("pass");
      expect(get(checks, "Even lighting")?.status).toBe("pass");
    } finally {
      restore();
    }
  });

  it("warns on a dark background but never fails", async () => {
    const restore = stubCanvas(() => 120);
    try {
      detectFace.mockResolvedValue(face());
      const c = get(await checkPhotoQuality({} as HTMLImageElement, SIZE), "Background");
      expect(c?.status).toBe("warn");
      expect(c?.status).not.toBe("fail");
    } finally {
      restore();
    }
  });

  it("passes a white wall down to a brightness of 215", async () => {
    const restore = stubCanvas(() => 215);
    try {
      detectFace.mockResolvedValue(face());
      expect(
        get(await checkPhotoQuality({} as HTMLImageElement, SIZE), "Background")?.status,
      ).toBe("pass");
    } finally {
      restore();
    }
  });

  it("warns when one side of the background is in shadow", async () => {
    // Left third dark, right third bright: a >35 luma split must be caught.
    const restore = stubCanvas((x, _y, w) => (x < w / 3 ? 170 : 230));
    try {
      detectFace.mockResolvedValue(face());
      expect(
        get(await checkPhotoQuality({} as HTMLImageElement, SIZE), "Even lighting")?.status,
      ).toBe("warn");
    } finally {
      restore();
    }
  });

  it("skips background checks rather than guessing when no canvas is available", async () => {
    detectFace.mockResolvedValue(face());
    const checks = await checkPhotoQuality({} as HTMLImageElement, SIZE);
    expect(get(checks, "Background")).toBeUndefined();
    expect(get(checks, "Even lighting")).toBeUndefined();
  });
});

describe("honesty contract", () => {
  it("never returns a bare status without an explanation", async () => {
    detectFace.mockResolvedValue(face());
    for (const c of await checkPhotoQuality({} as HTMLImageElement, SIZE)) {
      expect(c.detail, `${c.label} must explain itself`).toBeTruthy();
    }
  });

  it("always offers a concrete fix on anything not passing", async () => {
    detectFace.mockResolvedValue(face({ rollDeg: 20, faceCenterX: 900, crownY: 10 }));
    const checks = await checkPhotoQuality({} as HTMLImageElement, SIZE);
    const bad = checks.filter((c) => c.status !== "pass");
    expect(bad.length).toBeGreaterThan(0);
    for (const c of bad) {
      expect(c.fix, `${c.label} flags a problem but offers no fix`).toBeTruthy();
    }
  });
});

describe("what the form asks for", () => {
  it("looks for a second person", async () => {
    detectFace.mockResolvedValue(face());
    await checkPhotoQuality({} as HTMLImageElement, SIZE);
    expect(detectFace).toHaveBeenCalledWith(expect.anything(), SIZE, 2);
  });

  it("does not call the head too small when a name strip fills the bottom", async () => {
    detectFace.mockResolvedValue(face({ chinY: 500, eyeCenterY: 280 }));
    const checks = await checkPhotoQuality({} as HTMLImageElement, SIZE, { nameStrip: true });
    expect(get(checks, "Head size")).toBeUndefined();
    expect(get(checks, "Eye position")).toBeUndefined();
  });

  it("does not ask for a white wall where the form wants a colour", async () => {
    const restore = stubCanvas(() => 90);
    detectFace.mockResolvedValue(face());
    const checks = await checkPhotoQuality({} as HTMLImageElement, SIZE, { background: "Solid colour (blue, green or red)" });
    restore();
    expect(get(checks, "Background")?.detail).toMatch(/Check the background colour yourself/);
    expect(get(checks, "Background")?.fix).not.toMatch(/white/);
    expect(get(checks, "Even lighting")).toBeDefined();
  });
});

/** The 30 Dec 2026 test: a nearly black, a blurred and a covered face got the score of a good photo. */
describe("the face itself", () => {
  /** A face as wide as the 128 px look: skin with shine and freckles, and two eyes. */
  const portrait = (over: { times?: number; soft?: boolean; glasses?: boolean; frames?: boolean; skin?: number } = {}) => {
    const { times = 1, soft = false, glasses = false, frames = false, skin = 170 } = over;
    // Where face() puts the eyes in the look: x 42 and 86, y 38.
    return (x: number, y: number, w: number) => {
      if (w !== 128) return 250;
      let v = skin + 40 * Math.exp(-((x - 64) ** 2 + (y - 60) ** 2) / 900);
      if ((x * 7 + y * 13) % 17 === 0) v *= 0.7;
      const fromEye = Math.min(Math.hypot((x - 42) / 1.6, y - 38), Math.hypot((x - 86) / 1.6, y - 38));
      if (fromEye < 4) v = 15;
      if (frames && fromEye > 9 && fromEye < 12) v = 12;
      if (glasses && fromEye < 13) v = 15;
      if (soft) v = skin + 10 * Math.sin(x / 20);
      return v * times;
    };
  };
  const check = async (grey: (x: number, y: number, w: number) => number, over = {}) => {
    const restore = stubCanvas(grey);
    detectFace.mockResolvedValue(face(over));
    const checks = await checkPhotoQuality({} as HTMLImageElement, SIZE);
    restore();
    return { score: readinessScore(checks), bad: checks.filter((c) => c.status !== "pass").map((c) => c.label) };
  };

  it.each([["light skin", 170], ["deep skin", 75]])("%s: a good photo has a clean result, also with thick black frames", async (_, skin) => {
    expect(await check(portrait({ skin }))).toEqual({ score: 100, bad: [] });
    expect(await check(portrait({ skin, frames: true }))).toEqual({ score: 100, bad: [] });
  });

  it.each([["light skin", 170], ["deep skin", 75]])("%s: a nearly black, a blurred and a covered face each lose 40 points", async (_, skin) => {
    expect(await check(portrait({ skin, times: 0.2 }))).toEqual({ score: 60, bad: ["Face brightness"] });
    expect(await check(portrait({ skin, soft: true }))).toEqual({ score: 60, bad: ["Sharpness"] });
    expect(await check(portrait({ skin, glasses: true }))).toEqual({ score: 60, bad: ["Dark glasses"] });
  });

  it("doesn't judge the sharpness of a face with hardly any pixels", async () => {
    const tiny = { faceXSpan: { min: 480, max: 515 }, faceYSpan: { min: 380, max: 425 } };
    expect((await check(portrait({ soft: true }), tiny)).bad).not.toContain("Sharpness");
  });
});

describe("the background is what is beside the head", () => {
  /** White, with hair over the top middle and shoulders over the lower half, as in every portrait. */
  const withPerson = (wall: (x: number, w: number) => number) => (x: number, y: number, w: number, h: number) =>
    w === 128 ? 200 : (x > w * 0.13 && x < w * 0.87 && y < h * 0.8) || y > h * 0.5 ? 20 : wall(x, w);
  const row = async (grey: Parameters<typeof stubCanvas>[0], background?: string) => {
    const restore = stubCanvas(grey);
    detectFace.mockResolvedValue(face());
    const checks = await checkPhotoQuality({} as HTMLImageElement, SIZE, { background });
    restore();
    return checks.filter((c) => /background/i.test(c.label));
  };

  it("dark hair and shoulders on a white wall are not a dark background, and there is one row", async () => {
    for (const asked of [undefined, "White", "Plain light"]) {
      const rows = await row(withPerson(() => 250), asked);
      expect(rows).toHaveLength(1);
      expect(rows[0].status).toBe("pass");
    }
  });

  it("still warns about a dark wall, a grey one for a form that wants white, and a shadow over half of it", async () => {
    expect((await row(withPerson(() => 90), "White"))[0].status).toBe("warn");
    expect((await row(withPerson(() => 195), "White"))[0].status).toBe("warn");
    expect((await row(withPerson((x, w) => (x < w / 2 ? 120 : 250)), "White"))[0].status).toBe("warn");
  });
});

it("says the face was not checked when the face finder can't be loaded, not that there is no face", async () => {
  detectFace.mockRejectedValue(Object.assign(new Error("offline"), { name: "FaceModelLoadError" }));
  const checks = await checkPhotoQuality({} as HTMLImageElement, SIZE);
  expect(checks).toEqual([expect.objectContaining({ status: "warn", detail: expect.stringContaining("was not checked") })]);
});

// It was 100/100 for UPSC, whose own rule refuses it, and no button led on (30 Dec 2026).
it("holds the face to the share of the photo the form publishes", async () => {
  const faceCoverage = { min: 0.75, authority: "UPSC" };
  const head = async (over = {}) => {
    detectFace.mockResolvedValue(face(over));
    return get(await checkPhotoQuality({} as HTMLImageElement, SIZE, { faceCoverage }), "Head size");
  };
  expect(await head()).toMatchObject({
    status: "warn",
    cropCloser: true,
    detail: "Your face fills about 35% of the photo. UPSC asks for 75% or more.",
  });
  expect((await head({ faceXSpan: { min: 140, max: 860 }, faceYSpan: { min: 330, max: 960 }, crownY: 70, chinY: 960 }))?.status).toBe("pass");
  // A file our own closer crop made, read a little low: not told to crop again.
  expect((await head({ faceXSpan: { min: 180, max: 850 }, faceYSpan: { min: 340, max: 960 }, crownY: 70, chinY: 960 }))?.status).toBe("pass");
  // A closer crop is no cure for a head that is cut off already.
  expect(await head({ faceXSpan: { min: -100, max: 500 } })).not.toHaveProperty("cropCloser");
});

describe("the background of a finished file, for its receipt", () => {
  const look = async (lumaAt: Parameters<typeof stubCanvas>[0]) => {
    const restore = stubCanvas(lumaAt);
    const opened = vi.fn<(file: Blob, how?: ImageBitmapOptions) => Promise<object>>(async () => ({ ...SIZE, close() {} }));
    vi.stubGlobal("createImageBitmap", opened);
    try {
      const seen = await lookBehind(new Blob());
      // Not at full size: that held a slow phone for up to 2 s, just as its Download came up.
      expect(opened.mock.calls[0][1]?.resizeWidth).toBeLessThan(400);
      return seen;
    } finally {
      restore();
      vi.unstubAllGlobals();
      finder.ready = true;
    }
  };

  it("is what stands beside the head, hair and shoulders left out", async () => {
    detectFace.mockResolvedValue(face());
    // Dark from the ears inwards and from the chin down, as a person in front of a wall is.
    const person = (wall: number) => (x: number, y: number, w: number, h: number) =>
      (x > w * 0.13 && x < w * 0.87) || y > h * 0.45 ? 40 : wall;
    expect(await look(person(240))).toBe("white");
    expect(await look(person(195))).toBe("light");
    expect(await look(person(120))).toBe("other");
  });

  it("is read in the top corners when the head fills the picture, as UPSC and NTA ask", async () => {
    detectFace.mockResolvedValue(face({ faceXSpan: { min: 130, max: 870 } }));
    // Long dark hair from a little below the corners down, right to both edges.
    const person = (wall: number) => (x: number, y: number, w: number, h: number) =>
      (x > w * 0.13 && x < w * 0.87) || y > h * 0.13 ? 40 : wall;
    expect(await look(person(240))).toBe("white");
    expect(await look(person(195))).toBe("light");
    expect(await look(person(120))).toBe("other");
  });

  it("is only called white, never coloured, when no face shows where to look", async () => {
    detectFace.mockRejectedValue(new Error("no face"));
    expect(await look(() => 250)).toBe("white");
    expect(await look(() => 120)).toBeNull();
  });

  it("doesn't look for a face when the sides are plainly white", async () => {
    detectFace.mockResolvedValue(face());
    expect(await look(() => 250)).toBe("white");
    expect(detectFace).not.toHaveBeenCalled();
  });

  it("doesn't download the face finder just for this", async () => {
    finder.ready = false;
    expect(await look(() => 120)).toBeNull();
    expect(detectFace).not.toHaveBeenCalled();
  });

  it.each([
    ["white", "White", true, "looks white (needs white)"],
    ["light", "Light or white", true, "looks light (needs light or white)"],
    ["white", "Plain light-coloured (not white)", false, "looks white (needs plain light-coloured, not white)"],
    ["light", "White", false, "looks light, not white (needs white)"],
    // What can't be told is never called wrong.
    ["other", "Plain", null, "not checked (needs plain)"],
    ["light", "Plain white or off-white", null, "not checked (needs plain white or off-white)"],
    ["other", "Solid colour (blue, green or red)", null, "not checked (needs solid colour, blue, green or red)"],
    [null, "White", null, "not checked (needs white)"],
  ] as const)("%s, for a form that asks for: %s", (seen, asked, ok, value) => {
    expect(backgroundReceiptCheck(seen, asked)).toMatchObject({ label: "Background", ok, value });
  });
});
