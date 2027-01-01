/**
 * Blurred, nearly black and tilted photos, and photos of two people, got the green "Head
 * size, framing and resolution look good" in the passport makers (30 Dec 2026).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DetectionResult } from "@/lib/faceDetection";

const detect = vi.hoisted(() => vi.fn());
vi.mock("@/lib/faceDetection", async (orig) => ({ ...(await orig<object>()), detectFace: detect, disposeLandmarker: async () => {} }));
vi.mock("@/lib/heic", () => ({ ensureDecodable: async (file: File) => file }));
vi.mock("@/lib/segmentation", () => ({ cutOut: async () => { throw new Error("not needed here"); }, findCrownY: () => null, compositeFull: vi.fn() }));
vi.mock("@/lib/plainBackground", () => ({ cutPlainBackground: () => null }));
vi.mock("@/lib/pipeline", () => {
  const preset = async () => ({ canvas: {}, result: { crop: {}, output: {}, dpi: 300, achieved: {}, warnings: [] } });
  return {
    loadImageFromFile: async () => ({ image: {}, size: { width: 1000, height: 1200 }, url: "blob:x" }),
    canvasToObjectURL: async () => "blob:y",
    buildPreset: preset,
    buildPresetFromCrop: preset,
  };
});

import { readFace } from "@/lib/faceLook";
import { photoFaults } from "@/lib/makerChecks";
import { COUNTRY_SPECS } from "@/lib/countrySpecs";
import { useToolStore } from "@/store/useToolStore";

const W = 128;
const H = 160;
type Grey = (x: number, y: number) => number;
/** Skin with a soft shine, two eyes with whites and pupils, and a mouth. */
const faceOf = (skin: number, shine: number): Grey => (x, y) => {
  for (const cx of [40, 88]) {
    const d = Math.hypot((x - cx) / 1.8, y - 60);
    if (d < 4) return 12;
    if (d < 8) return shine;
  }
  if (Math.abs(y - 120) < 4 && Math.abs(x - 64) < 24) return skin * 0.5;
  return skin + (shine - skin) * 0.7 * Math.exp(-((x - 64) ** 2 + (y - 40) ** 2) / 900);
};
const light = faceOf(170, 235);
const deep = faceOf(48, 165);
const rgba = (grey: Grey, times = 1) => {
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) out.fill(grey(x, y) * times, (y * W + x) * 4, (y * W + x) * 4 + 4);
  return out;
};
const soft = (grey: Grey, r: number): Grey => (x, y) => {
  let sum = 0;
  let n = 0;
  for (let dy = -2 * r; dy <= 2 * r; dy += 1) for (let dx = -2 * r; dx <= 2 * r; dx += 1) {
    const k = Math.exp(-(dx * dx + dy * dy) / (2 * r * r));
    sum += k * grey(x + dx, y + dy);
    n += k;
  }
  return sum / n;
};

describe("the light and sharpness of a face", () => {
  it.each([["light skin", light], ["deep skin", deep]])("%s in good light and in focus is fine, also a little dim or soft", (_, grey) => {
    expect(readFace(rgba(grey), W, H)).toEqual({ dark: false, blurred: false });
    expect(readFace(rgba(grey, 0.7), W, H).dark).toBe(false);
    expect(readFace(rgba(soft(grey, 1)), W, H).blurred).toBe(false);
  });

  it.each([["light skin", light], ["deep skin", deep]])("%s: a nearly black and a heavily blurred face are found", (_, grey) => {
    expect(readFace(rgba(grey, 0.25), W, H).dark).toBe(true);
    expect(readFace(rgba(soft(grey, 5)), W, H).blurred).toBe(true);
  });
});

const face = (over: Partial<DetectionResult> = {}): DetectionResult => ({
  crownY: 200, chinY: 700, eyeCenterY: 450, faceCenterX: 500, faceCount: 1, rollDeg: 1, crownIsEstimated: true,
  faceXSpan: { min: 350, max: 650 }, faceYSpan: { min: 300, max: 675 },
  leftEyeCenter: { x: 440, y: 450 }, rightEyeCenter: { x: 560, y: 450 }, ...over,
});

describe("what the visitor is told", () => {
  let pixels = rgba(light);
  beforeEach(() => {
    pixels = rgba(light);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage() {}, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: pixels.slice(0, w * h * 4) }) } as never);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
  });
  const faults = (over?: Partial<DetectionResult>) => photoFaults({} as HTMLImageElement, { width: 1000, height: 1200 }, face(over)).join(" ");

  it("nothing for a good photo, also with the head a little off level", () => {
    expect(faults()).toBe("");
    expect(faults({ rollDeg: -4.6 })).toBe("");
  });

  it("the tilt, a second person, too little light", () => {
    expect(faults({ rollDeg: -14 })).toMatch(/tilted by about 14°/);
    expect(faults({ faceCount: 2 })).toMatch(/more than one face/);
    pixels = rgba(light, 0.2);
    expect(faults()).toMatch(/very dark/);
  });

  it("lets a CV photo have a slight tilt, up to 10 degrees", () => {
    const cv = (rollDeg: number) => photoFaults({} as HTMLImageElement, { width: 1000, height: 1200 }, face({ rollDeg }), true).join(" ");
    expect(cv(9)).toBe("");
    expect(cv(-13)).toMatch(/tilted by about 13°/);
    expect(faults({ rollDeg: 9 })).toMatch(/tilted by about 9°/);
  });

  it("dark glasses, on light and deep skin, but not plain ones", () => {
    const glasses = (skin: Grey, lens: number): Grey => (x, y) => ([40, 88].some((cx) => Math.hypot((x - cx) / 1.4, y - 60) < 15) ? lens : skin(x, y));
    // The eyes where the drawn face has them: at 40 and 88 of 128 across, 60 of 160 down.
    const eyes = { leftEyeCenter: { x: 350 + (40 / 128) * 300, y: 440 }, rightEyeCenter: { x: 350 + (88 / 128) * 300, y: 440 } };
    for (const skin of [light, deep]) {
      expect(faults(eyes)).toBe("");
      pixels = rgba(glasses(skin, 15));
      expect(faults(eyes)).toMatch(/^The eyes look covered.*Take off dark glasses/);
      pixels = rgba(skin);
      expect(faults(eyes)).toBe("");
    }
  });

  it("reaches both downloads of the maker, beside what the crop has to say", async () => {
    detect.mockResolvedValue(face({ rollDeg: 14, faceCount: 2 }));
    useToolStore.getState().setSpec(COUNTRY_SPECS.india!);
    await useToolStore.getState().processFile(new File(["x"], "me.jpg", { type: "image/jpeg" }));
    const { status, print, digital } = useToolStore.getState();
    expect(status).toBe("ready");
    for (const made of [print, digital]) expect(made!.result.warnings.join(" ")).toMatch(/more than one face.*tilted by about 14°/);
    // The next photo starts clean.
    detect.mockResolvedValue(face());
    await useToolStore.getState().processFile(new File(["y"], "next.jpg", { type: "image/jpeg" }));
    expect(useToolStore.getState().print!.result.warnings).toEqual([]);
    useToolStore.getState().reset();
  });
});
