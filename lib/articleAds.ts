/**
 * Where the in-article ads go in a blog post (owner decision, 2 Dec 2026):
 * one before the first section heading, so after the intro and quick answer,
 * and one before the middle section heading in posts long enough to carry it.
 * The end-of-article Multiplex unit sits outside the prose (BlogPostLayout).
 *
 * Takes the positions of the post's top-level <h2> elements and returns the
 * positions to insert an ad before; null where no ad goes.
 */
export const MIN_SECTIONS_FOR_MID_AD = 4;

export function articleAdAnchors(h2Positions: readonly number[]): {
  top: number | null;
  mid: number | null;
} {
  if (h2Positions.length === 0) return { top: null, mid: null };
  const top = h2Positions[0]!;
  if (h2Positions.length < MIN_SECTIONS_FOR_MID_AD) return { top, mid: null };
  return { top, mid: h2Positions[Math.floor(h2Positions.length / 2)]! };
}
