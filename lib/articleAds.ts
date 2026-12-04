/**
 * Where the in-article ads go in a blog post. One before the first section
 * heading, so after the intro and quick answer (owner decision, 2 Dec 2026).
 * Then middle ads spread evenly through the post: one for every three
 * sections after the first, at most three (4–6 sections: 1, 7–9: 2, 10+: 3).
 * The end-of-article Multiplex unit sits outside the prose (BlogPostLayout).
 *
 * Why spread them (4 Dec 2026): with a single middle ad, the longest guides
 * had 8 phone screens with no ad between it and the end unit, and few readers
 * reach the end (Article-End 53% viewable in its first days). Spacing stays
 * above two sections per ad, well under the Better Ads density limit.
 *
 * Takes the positions of the post's top-level <h2> elements and returns the
 * positions to insert an ad before.
 */
export const MIN_SECTIONS_FOR_MID_AD = 4;
export const SECTIONS_PER_MID_AD = 3;
export const MAX_MID_ADS = 3;

export function articleAdAnchors(h2Positions: readonly number[]): {
  top: number | null;
  mids: number[];
} {
  const n = h2Positions.length;
  if (n === 0) return { top: null, mids: [] };
  const top = h2Positions[0]!;
  if (n < MIN_SECTIONS_FOR_MID_AD) return { top, mids: [] };
  const count = Math.min(MAX_MID_ADS, Math.floor((n - 1) / SECTIONS_PER_MID_AD));
  const mids: number[] = [];
  for (let k = 1; k <= count; k++) {
    const at = h2Positions[Math.floor((n * k) / (count + 1))]!;
    if (at !== top && !mids.includes(at)) mids.push(at);
  }
  return { top, mids };
}
