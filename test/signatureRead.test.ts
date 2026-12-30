/**
 * What is read out of a photo of a signature, on real pixels: the ink and
 * nothing else. The table beside the paper stayed in the finished signature as
 * a brown block, deep shadows as a grey one, and thin strokes were cut through.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readSignature } from "@/lib/signatureRead";
import { whitenedPaperCopy } from "@/lib/paperFlatten";
import {
  getContentBBox,
  SIGNATURE_CLEAN_DEFAULTS,
  signatureTrimAttach,
  signatureUploadTrim,
  trimToContent,
  whiteToTransparent,
} from "@/lib/signature";
import { picture, usePixelCanvas } from "./helpers/pixelCanvas";

beforeEach(usePixelCanvas);
afterEach(() => vi.restoreAllMocks());

const W = 600;
const H = 400;
type Colour = number[];
const PAPER = [200, 195, 188];
const WOOD = [96, 64, 40];
const BLUE = [35, 55, 150];

/** A wavy line from x 150 to 450 round y 200, 5 px thick, with a straight one under it. */
const stroke = (x: number, y: number, thick = 5) =>
  x >= 150 && x <= 450 &&
  (Math.abs(y - (200 + 45 * Math.sin(x / 14))) * Math.min(1, 0.35 + Math.abs(Math.sin(x / 14))) < thick / 2 || Math.abs(y - 262) < thick / 2);
const grain = (x: number, y: number) => ((x * 7 + y * 13) % 5) - 2;
const lit = (c: Colour, x: number, y: number, k = 1) => c.map((v) => (v + grain(x, y)) * k);

const scene = (background: (x: number, y: number) => Colour | null, ink = BLUE, inked = stroke) =>
  picture(W, H, (x, y) => {
    const other = background(x, y);
    return lit(other ?? (inked(x, y) ? ink : PAPER), x, y);
  });

/** Reads a photo and gives the box round the ink it kept. */
function read(photo: HTMLCanvasElement) {
  const reading = readSignature(photo, { width: photo.width, height: photo.height });
  const ink = reading.cut();
  const box = getContentBBox(ink, signatureTrimAttach(ink.width, ink.height));
  return { reading, ink, box: box!, stray: !!box && reading.strayMarksIn(ink, box) };
}
/** The wave is 90 px high from y 155, the line under it ends at y 264. */
const around = (box: { x: number; y: number; width: number; height: number }) =>
  [box.x, box.x + box.width, box.y, box.y + box.height].map((v, i) => Math.abs(v - [150, 451, 153, 265][i]) <= 6);
const WHOLE = [true, true, true, true];

describe("the table beside the paper", () => {
  it("leaves ink on plain paper as it was", () => {
    const { reading, box, stray } = read(scene(() => null));
    expect(around(box)).toEqual(WHOLE);
    expect({ stray, photo: reading.looksLikePhoto, faint: reading.faint, lost: reading.strokesLost }).toEqual({
      stray: false, photo: false, faint: false, lost: false,
    });
  });

  it.each<[string, (x: number, y: number) => Colour | null]>([
    ["all round a slip", (x, y) => (x < 90 || x > 520 || y < 100 || y > 320 ? WOOD : null)],
    ["in a strip down one side", (x) => (x < 34 ? WOOD : null)],
    ["at a slant across a corner", (x, y) => (x + y * 1.6 > 900 ? WOOD : null)],
    ["in a thin strip along the bottom", (_x, y) => (y > H - 7 ? WOOD : null)],
    ["when it is grey", (x, y) => (x < 90 || y > 330 ? [84, 84, 86] : null)],
    ["when it is black", (x, y) => (x < 90 || y > 330 ? [28, 28, 30] : null)],
    ["when it is light wood", (x, y) => (x < 90 || y > 330 ? [190, 150, 105] : null)],
  ])("is taken out %s", (_, table) => {
    const { box, stray } = read(scene(table));
    expect(around(box)).toEqual(WHOLE);
    expect(stray).toBe(false);
  });

  it("keeps a stroke that runs off the paper, up to the table", () => {
    const long = (x: number, y: number) => stroke(x, y) || (x > 40 && x <= 160 && Math.abs(y - 200) < 3);
    const { box } = read(scene((x) => (x < 41 ? WOOD : null), BLUE, long));
    // The last few pixels beside the table go with the sheet's own dark edge.
    expect(box.x).toBeLessThanOrEqual(48);
    expect(box.x).toBeGreaterThan(34);
  });

  it("never takes a stroke that runs off the picture, also through its corners", () => {
    const off = (x: number, y: number) =>
      stroke(x, y) || (x <= 160 && Math.abs(y - 200) < 5) || (x >= 440 && Math.abs(y - (264 - (x - 440) * 1.65)) < 8) || (y > H - 9 && x > 100);
    const photo = scene(() => null, [25, 28, 45], off);
    const { ink } = read(photo);
    const { data } = ink.getContext("2d")!.getImageData(0, 0, W, H);
    let kept = 0;
    let drawn = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (off(x, y)) { drawn++; if (data[(y * W + x) * 4 + 3] > 100) kept++; }
    expect(kept / drawn).toBeGreaterThan(0.98);
  });

  it("keeps a line drawn along the whole bottom edge of a tight crop", () => {
    const { box } = read(scene(() => null, [25, 28, 45], (x, y) => stroke(x, y) || y > H - 9));
    expect([box.x, box.x + box.width, box.y + box.height]).toEqual([0, W, H]);
  });

  it("says nothing of a photo cropped into the signature itself", () => {
    // The wave is cut at both ends and along its tops, the line at both ends.
    const photo = scene(() => null);
    const close = picture(294, 103, () => [0, 0, 0]);
    close.getContext("2d")!.drawImage(photo, 153, 161, 294, 103, 0, 0, 294, 103);
    expect(read(close).stray).toBe(false);
  });

  it("says that something else is left when it isn't sure", () => {
    const checked = (x: number, y: number) =>
      x < 90 || x > 520 || y < 100 || y > 320 ? ((x >> 4) + (y >> 4)) % 2 ? [150, 20, 30] : [230, 225, 222] : null;
    const { stray } = read(scene(checked));
    expect(stray).toBe(true);
  });
});

it("whitens the paper under a deep shadow, and keeps the ink in it", () => {
  const shade = (x: number, y: number) => 1 - 0.6 / (1 + Math.exp(-(x + y - 560) / 22));
  const photo = picture(W, H, (x, y) => lit(stroke(x, y) ? BLUE : PAPER, x, y, shade(x, y)));
  const { box, stray } = read(photo);
  expect(around(box)).toEqual(WHOLE);
  expect(stray).toBe(false);
});

describe("the edge of the sheet on a table of about its own colour", () => {
  const TABLE = [190, 187, 180];
  /** The dark line of the sheet's own shadow, along the sides it falls on. */
  const sheet = (sides: string) => (x: number, y: number) => {
    const [left, top, right, bottom] = [60, 60, 540, 330];
    if (sides.includes("r") && x > right && x < right + 7 && y > top && y < bottom + 7) return [80, 78, 75];
    if (sides.includes("b") && y > bottom && y < bottom + 7 && x > left && x < right + 7) return [80, 78, 75];
    if (sides.includes("B") && y > bottom && y < bottom + 7) return [80, 78, 75];
    return x < left || x > right || y < top || y > bottom ? TABLE : null;
  };
  it.each([["two sides that meet", "rb"], ["one side, right across the photo", "B"]])("is noticed on %s", (_, sides) => {
    const { box, stray } = read(scene(sheet(sides)));
    expect(box.y + box.height).toBeGreaterThan(330);
    expect(stray).toBe(true);
  });

  it("isn't seen in a name with a line under it or over it, or in its own straight strokes", () => {
    const under = (x: number, y: number) => stroke(x, y) || (x > 100 && x < 500 && Math.abs(y - 300 + x / 30) < 3);
    const both = (x: number, y: number) => under(x, y) || (x > 100 && x < 500 && Math.abs(y - 120) < 3);
    expect(read(scene(() => null, BLUE, under)).stray).toBe(false);
    expect(read(scene(() => null, BLUE, both)).stray).toBe(false);
    // An L, and a line under the name.
    const el = (x: number, y: number) =>
      (x >= 150 && x < 158 && y > 120 && y < 260) || (x >= 150 && x < 215 && y > 252 && y < 260) ||
      (x > 230 && stroke(x, y)) || (x > 150 && x < 460 && Math.abs(y - 272) < 3);
    expect(read(scene(() => null, BLUE, el)).stray).toBe(false);
  });
});

// A page that nearly fills the photo, held 1 to 4 degrees off: four thin wedges of the table
// stayed in the file, the name came out half as wide, and nothing said so (30 Dec 2026).
describe("a sheet that fills the photo, a little crooked", () => {
  const crooked = (degrees: number, table: Colour) => {
    const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
    return (x: number, y: number) => {
      const [dx, dy] = [x - W / 2, y - H / 2];
      const inside = Math.abs(dx * cos + dy * sin) < W / 2 - 2 && Math.abs(dy * cos - dx * sin) < H / 2 - 2;
      return inside ? null : table;
    };
  };
  it.each([-4, -2, 1, 3])("has the strips of table round it noticed at %i degrees", (degrees) => {
    expect(read(scene(crooked(degrees, WOOD))).stray).toBe(true);
    expect(read(scene(crooked(degrees, [28, 28, 34]), [25, 28, 45])).stray).toBe(true);
  });

  // The table was found on the left, where it is wide, and only that part was taken out.
  it("has the strip along one side noticed when the rest of the table was taken out", () => {
    const table = (x: number, y: number) => (x < 34 || (y > H - 1 - (x - 250) / 50 && x > 250) ? WOOD : null);
    const { box, stray } = read(scene(table));
    expect(box.x).toBeGreaterThan(34);
    expect(box.y + box.height).toBe(H);
    expect(stray).toBe(true);
  });

  it("isn't seen in long strokes that run off the photo, or in a line at its edge", () => {
    const off = (x: number, y: number) =>
      stroke(x, y) || (x <= 160 && Math.abs(y - 200) < 4) || (x > 300 && x < 306 && y < 200) || (y > H - 6 && x > 60 && x < 540);
    expect(read(scene(() => null, BLUE, off)).stray).toBe(false);
  });
});

describe("a signature lying on its side", () => {
  /** Words as joined-up waves of the given widths, 60 px high, one 30 px gap apart. */
  const name = (words: number[]) => (along: number, up: number) => {
    let start = 0;
    for (const width of words) {
      if (along >= start && along < start + width) {
        return Math.abs(up - (30 + 27 * Math.sin((along - start) / 9))) * Math.min(1, 0.35 + Math.abs(Math.sin((along - start) / 9))) < 3;
      }
      start += width + 30;
    }
    return false;
  };
  const sideways = (inked: (x: number, y: number) => boolean) => {
    const photo = picture(400, 600, (x, y) => lit(inked(x, y) ? BLUE : PAPER, x, y));
    const { reading, ink } = read(photo);
    return reading.sideways(trimToContent(ink, signatureUploadTrim(400, 600)).canvas);
  };

  it.each([
    ["one word", [300]],
    ["an initial and a name: S. Patil", [45, 230]],
    ["two initials and a name: R. K. Sharma", [50, 50, 240]],
    ["two words: Sunita Devi, Mohd Arif", [200, 170]],
    ["letters set apart: S U N I T A", [50, 50, 55, 50, 50]],
  ])("is noticed: %s", (_, words) => {
    const word = name(words);
    expect(sideways((x, y) => word(y - 80, x - 160))).toBe(true);
    expect(sideways((x, y) => word(520 - y, x - 160))).toBe(true);
  });

  it.each([
    ["three times, one below another", [[200], [200], [200]]],
    ["a name on three lines", [[90], [170], [120]]],
    ["a short name twice", [[110], [110], [110]]],
  ])("isn't asked about when it is upright, only tall: %s", (_, lines) => {
    expect(sideways((x, y) => lines.some((words, i) => name(words)(x - 90, y - 90 - i * 160)))).toBe(false);
  });
});

// UPSC wants three signatures one below another. The right sheet, photographed sideways, was
// called "Only 1 signature found", and the visitor was told to sign again (30 Dec 2026).
describe("a sheet of three signatures", () => {
  /** A joined-up name `length` px long and 40 px high, with its initial set apart. */
  const name = (length: number) => (along: number, up: number) =>
    along >= 0 && along < length && (along < 22 || along > 40) &&
    Math.abs(up - (20 + 17 * Math.sin(along / 7))) * Math.min(1, 0.35 + Math.abs(Math.sin(along / 7))) < 3;
  const asks = (w: number, h: number, inked: (x: number, y: number) => boolean) => {
    const photo = picture(w, h, (x, y) => lit(inked(x, y) ? BLUE : PAPER, x, y));
    const { reading, ink } = read(photo);
    return reading.sideways(trimToContent(ink, signatureUploadTrim(w, h)).canvas, 3);
  };
  const three = (length: number) => (along: number, down: number) =>
    [0, 1, 2].some((i) => name(length)(along - 90 - i * 12, down - 70 - i * 120));

  it.each([230, 90])("is seen to lie on its side, turned either way: names %i px long", (length) => {
    expect(asks(400, 420, three(length))).toBe(false);
    expect(asks(420, 400, (x, y) => three(length)(399 - y, x))).toBe(true);
    expect(asks(420, 400, (x, y) => three(length)(y, 419 - x))).toBe(true);
  });

  it("isn't taken for one when the names stand side by side, or there are only two", () => {
    const word = (along: number, up: number) => along > 40 && name(120)(along, up);
    expect(asks(600, 300, (x, y) => [0, 1, 2].some((i) => word(x - 40 - i * 170, y - 130)))).toBe(false);
    expect(asks(420, 400, (x, y) => [0, 1].some((i) => name(230)(399 - y - 90, x - 70 - i * 150)))).toBe(false);
  });

  // Counted across, the three words made three. Turned as asked, the sheet counted right
  // and went out on its side.
  it.each([
    ["of about the same length", [70, 80, 75]],
    ["with initials", [30, 34, 110]],
  ])("isn't taken for one when three words %s were written three times too close together", (_, words) => {
    const line = (along: number, up: number) =>
      words.some((length, i) => {
        const from = words.slice(0, i).reduce((sum, w) => sum + w + 40, 0);
        const at = along - from;
        return at >= 0 && at < length && (Math.abs(up - (20 + 17 * Math.sin(at / 7))) < 3 || Math.abs(up - 20) < 3);
      });
    expect(asks(460, 300, (x, y) => [0, 1, 2].some((i) => line(x - 50, y - 80 - i * 36)))).toBe(false);
  });
});

describe("thin strokes of a small signature", () => {
  // A nib pen photographed from too far: under 3 px down, half of one across.
  const photo = (ruled: boolean) =>
    picture(300, 200, (x, y) => {
      const slope = 1.7 * Math.cos(x / 6);
      const wide = 0.5 + 1.2 * (Math.abs(slope) / 1.7) ** 2;
      // Four samples down each pixel.
      const cover = (at: number) =>
        Math.max(0, Math.min(1, wide, wide / 2 + 0.5 - Math.abs(at - (100 + 10 * Math.sin(x / 6))) / Math.hypot(1, slope)));
      const ink = x >= 90 && x <= 210 ? [-3, -1, 1, 3].reduce((sum, k) => sum + cover(y + k / 8) / 4, 0) : 0;
      const paper = ruled && y % 24 === 0 ? [150, 152, 160] : PAPER;
      return paper.map((v, c) => v * (1 - ink) + [30, 35, 60][c] * ink);
    });
  /** The faintest point along the line. */
  const join = (ink: HTMLCanvasElement) => {
    const { data } = ink.getContext("2d")!.getImageData(95, 85, 110, 30);
    const column = (x: number) => Math.max(...Array.from({ length: 30 }, (_, y) => data[(y * 110 + x) * 4 + 3]));
    return Math.min(...Array.from({ length: 110 }, (_, x) => column(x)));
  };

  it("are kept", () => {
    const { ink, reading } = read(photo(false));
    const usual = whiteToTransparent(whitenedPaperCopy(photo(false), 300, 200), SIGNATURE_CLEAN_DEFAULTS);
    expect(join(usual)).toBeLessThan(40);
    expect(join(ink)).toBeGreaterThan(80);
    expect(reading.strokesLost).toBe(false);
  });

  it("are said to be missing when the lines on the paper would come back with them", () => {
    const { reading, box } = read(photo(true));
    expect(reading.strokesLost).toBe(true);
    expect(box.width).toBeLessThan(150);
  });
});

describe("a pale signature", () => {
  // Pencil, a little darker than its paper, and the light falls off to the right:
  // its second half was wiped away and half a name went into the file.
  const pencil = (x: number, y: number) => {
    const paper = 210 - x / 12;
    return lit(Array(3).fill(stroke(x, y) ? 152 : paper), x, y);
  };
  it("is kept to its last stroke, and said to be faint", () => {
    const { reading, box } = read(picture(W, H, pencil));
    expect(around(box)).toEqual(WHOLE);
    expect(reading.faint).toBe(true);
  });
});

describe("a picture that is no signature", () => {
  /** Head, hair and shoulders in front of a light wall. */
  const person = (x: number, y: number) => {
    const head = ((x - 200) / 62) ** 2 + ((y - 190) / 80) ** 2;
    if (head < 1 && y > 140) return [205, 150, 120];
    if (((x - 200) / 80) ** 2 + ((y - 175) / 100) ** 2 < 1) return [35, 25, 22];
    return y > 300 && ((x - 200) / 170) ** 2 + ((y - 420) / 140) ** 2 < 1 ? [170, 30, 40] : [225, 226, 230];
  };
  it("is told from ink on paper", () => {
    const photo = picture(400, 420, (x, y) => lit(person(x, y), x, y));
    expect(read(photo).reading.looksLikePhoto).toBe(true);
  });

  it("isn't said of a thumb print or of thick marker", () => {
    const thumb = (x: number, y: number) => {
      const r = Math.hypot((x - 300) / 90, (y - 200) / 130);
      return r < 1 && Math.sin(r * 60) > -0.4;
    };
    expect(read(scene(() => null, [70, 60, 140], thumb)).reading.looksLikePhoto).toBe(false);
    expect(read(scene(() => null, [20, 20, 25], (x, y) => stroke(x, y, 18))).reading.looksLikePhoto).toBe(false);
  });
});

it("finds nothing on blank paper", () => {
  expect(read(scene(() => null, BLUE, () => false)).reading.empty).toBe(true);
});

it("reads the colour of the ink it kept", () => {
  const colour = (ink: Colour) => {
    const { reading, ink: cut } = read(scene((x) => (x < 60 ? WOOD : null), ink));
    return reading.colourOf(cut);
  };
  expect([colour(BLUE), colour([26, 25, 26]), colour([180, 35, 45])]).toEqual(["blue", "black", "red"]);
});
