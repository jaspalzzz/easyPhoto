import type { CountrySpec } from "@/lib/countrySpecs";
import { TOP_MARGIN_RATIO, targetHeadMm } from "@/lib/headPositioning";

/** The head as the automatic crop places it, for drawing. Everything as a share of the photo's height. */
export interface HeadGuide {
  /** Width of the photo. */
  width: number;
  /** Top of the hair. */
  top: number;
  /** Top of the hair to the chin: the middle of the document's range. */
  head: number;
  /** The eye line, where the document has a rule for it. */
  eyes: number | null;
}

export function headGuide(spec: CountrySpec): HeadGuide {
  const { width, height } = spec.printMm;
  const head = targetHeadMm(spec) / height;
  const rule = spec.eyeHeightFromBottomMm;
  const eyes = rule ? 1 - (rule.min + rule.max) / 2 / height : null;
  // Eyes are about halfway down a head with its hair.
  const top = eyes === null ? (1 - head) * TOP_MARGIN_RATIO : eyes - head / 2;
  return { width: width / height, top, head, eyes };
}
