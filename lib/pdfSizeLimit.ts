/** The size limit typed into the PDF tools' KB box. */
import { KB_PER_MB, readKb } from "./readNumber";

/** "500 KB", "1.5 MB"; a limit such as 1024 stays in KB, as it was typed. */
export const sizeName = (kb: number): string =>
  kb >= KB_PER_MB && kb % 100 === 0 ? `${kb / KB_PER_MB} MB` : `${kb} KB`;

/** A limit too small to be meant: "2" on a form that says 2 MB. */
export interface SmallLimit {
  /** The same number as MB, when that is a limit the tool offers. */
  meantKb: number | null;
}

/**
 * Whether the text in the box is under the smallest limit. Raising it without a
 * word made the worst possible 20 KB copy for people whose form takes 2 MB.
 */
export function smallLimit(text: string, minKb: number, maxKb: number): SmallLimit | null {
  const typed = readKb(text);
  if (!typed || typed.kb >= minKb) return null;
  const asMb = readKb(`${text.replace(/[a-z]+/gi, " ")} MB`)?.kb ?? 0;
  return { meantKb: asMb >= minKb && asMb <= maxKb ? asMb : null };
}
