/**
 * Reads the number a visitor typed or pasted, the way they meant it.
 *
 * Stripping every non-digit joined what was left: "49.5" became 495, "20-50"
 * became 2050, "2 MB" became 2, and Hindi digits vanished. Each one made a file
 * the form refuses, under a green tick.
 */

/** 1 MB as the form's cap: 1000 KB fits whether the form counts 1000 or 1024. */
export const KB_PER_MB = 1000;

/** Indian-script digits (०-९, ০-৯, ੦-੯ …) as 0-9. */
export function plainDigits(text: string): string {
  // Every block from Devanagari to Malayalam keeps its digits at offsets 0x66-0x6F.
  return text.replace(/[\u0900-\u0d7f]/g, (c) => {
    const digit = (c.charCodeAt(0) & 0x7f) - 0x66;
    return digit >= 0 && digit <= 9 ? String(digit) : c;
  });
}

/** What a whole-number box keeps while typing: digits and one decimal point. */
export function typedNumberText(text: string): string {
  const kept = plainDigits(text).replace(/[^\d.]/g, "");
  const point = kept.indexOf(".");
  return point < 0 ? kept : kept.slice(0, point + 1) + kept.slice(point + 1).replace(/\./g, "");
}

/** The whole number in a whole-number box, rounded down; null when there is none. */
export function readWholeNumber(text: string): number | null {
  const n = parseFloat(typedNumberText(text));
  return Number.isFinite(n) ? Math.floor(n) : null;
}

export interface TypedKb {
  /** The most the file may be, in whole KB, rounded down so it is never over. */
  kb: number;
  /** The least, when a range such as "20-50" was typed; rounded up. */
  minKb?: number;
}

/**
 * The file size in "50", "50 KB", "2 MB", "1.5mb", "1,00,000", "20-50",
 * "20 KB to 50 KB" or "५० KB". Null when it holds no number.
 */
export function readKb(text: string): TypedKb | null {
  const plain = plainDigits(text)
    // Thousands commas: 2,000 and 1,00,000. Any other comma is a decimal point.
    .replace(/(\d),(?=\d{2,3}(?!\d))/g, "$1")
    .replace(/(\d),(?=\d)/g, "$1.");
  const found = [...plain.matchAll(/(\d+(?:\.\d+)?|\.\d+)\s*([a-z]*)/gi)].slice(0, 2).map((m) => ({
    n: Number(m[1]),
    unit: /^m/i.test(m[2]) ? "mb" : /^k/i.test(m[2]) ? "kb" : null,
  }));
  if (!found.length || !found.every((f) => Number.isFinite(f.n))) return null;
  const last = found[found.length - 1];
  // "1-2 MB" means 1 MB to 2 MB: a number without a unit takes the other's.
  const sizes = found.map((f) => {
    const unit = f.unit ?? last.unit ?? found[0].unit;
    // Keeps 1.1 MB at 1100 KB, not 1100.0000000000002.
    return Number((f.n * (unit === "mb" ? KB_PER_MB : 1)).toFixed(3));
  });
  const kb = Math.floor(Math.max(...sizes));
  if (sizes.length < 2) return { kb };
  return { kb, minKb: Math.ceil(Math.min(...sizes)) };
}
