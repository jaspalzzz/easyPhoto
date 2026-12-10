/**
 * The optional picture size on the standalone KB resizer: what the form prints
 * ("350 × 450 pixels", "3.5 × 4.5 cm, 200 DPI") as the pixels to make.
 */
export const SIZE_UNITS = ["px", "cm", "mm", "in"] as const;
export type SizeUnit = (typeof SIZE_UNITS)[number];

export interface OutputSizeFields {
  width: string;
  height: string;
  unit: SizeUnit;
  dpi: string;
  /** What to do when the photo has another shape. */
  fit: "crop" | "pad";
}

export const EMPTY_OUTPUT_SIZE: OutputSizeFields = { width: "", height: "", unit: "px", dpi: "", fit: "crop" };

/** Used to turn cm, mm or inches into pixels when no DPI is typed. */
export const DEFAULT_DPI = 200;
const MIN_PX = 20;
const MAX_PX = 5000;
const MIN_DPI = 50;
const MAX_DPI = 1200;
const PER_INCH: Record<Exclude<SizeUnit, "px">, number> = { cm: 2.54, mm: 25.4, in: 1 };

export interface OutputSize {
  /** Exact pixels to make; null keeps the photo's own size. */
  px: { width: number; height: number } | null;
  /** Written into the JPG; undefined leaves it unset. */
  dpi?: number;
  /** The typed size in words, for the receipt. Set whenever `px` is. */
  asked?: string;
  /** The DPI is DEFAULT_DPI because none was typed. */
  dpiAssumed?: boolean;
  /** Both sides were typed, so the photo may have to change shape. */
  bothSides?: boolean;
  error: string | null;
}

/**
 * True when filling `target` would cut more than a pixel off the photo.
 * Rounding alone (a missing side worked out from the other) does not count.
 */
export function changesShape(
  source: { width: number; height: number },
  target: { width: number; height: number },
): boolean {
  const scale = Math.max(target.width / source.width, target.height / source.height);
  return Math.max(source.width * scale - target.width, source.height * scale - target.height) > 1;
}

/** `source` supplies the missing side when only one is typed. */
export function parseOutputSize(
  fields: OutputSizeFields,
  source: { width: number; height: number },
): OutputSize {
  const fail = (error: string): OutputSize => ({ px: null, error });
  // "3,5" is how some people write 3.5.
  const clean = (text: string) => text.trim().replace(/^(\d+),(\d{1,2})$/, "$1.$2");
  const number = (text: string) => (/^\d+(\.\d+)?$/.test(clean(text)) ? Number(clean(text)) : NaN);

  let dpi: number | undefined;
  if (fields.dpi.trim()) {
    dpi = number(fields.dpi);
    if (!Number.isInteger(dpi) || dpi < MIN_DPI || dpi > MAX_DPI) {
      return fail(`Type the DPI as a whole number from ${MIN_DPI} to ${MAX_DPI}, or leave it empty.`);
    }
  }

  const typed = [fields.width, fields.height].map((text) => (text.trim() ? number(text) : null));
  if (typed.some((n) => n !== null && !(n > 0))) {
    return fail("Type the width and height as numbers, or leave them empty.");
  }
  let [width, height] = typed;
  if (width === null && height === null) return { px: null, dpi, error: null };

  const sides = [width, height].filter((n) => n !== null);
  const bothSides = sides.length === 2;
  const unitName = fields.unit === "in" ? "inches" : fields.unit;
  let asked = `${sides.join(" × ")} ${unitName}${bothSides ? "" : width !== null ? " wide" : " high"}`;
  const dpiAssumed = fields.unit !== "px" && dpi === undefined;
  if (fields.unit !== "px") {
    dpi ??= DEFAULT_DPI;
    const perUnit = dpi / PER_INCH[fields.unit];
    if (width !== null) width *= perUnit;
    if (height !== null) height *= perUnit;
    asked += ` at ${dpi} DPI`;
  }
  const px = {
    width: Math.round(width ?? (height! * source.width) / source.height),
    height: Math.round(height ?? (width! * source.height) / source.width),
  };
  if (Object.values(px).some((n) => n < MIN_PX || n > MAX_PX)) {
    return fail(`That makes ${px.width} × ${px.height} px. Each side has to be from ${MIN_PX} to ${MAX_PX} px.`);
  }
  return { px, dpi, asked, dpiAssumed, bothSides, error: null };
}
