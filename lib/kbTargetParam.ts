// Apart from lib/kbTargets.ts, whose guide text brings every exam rule with it.

/**
 * Parse a `?target=<kb>` query value. Accepts a whole number within
 * [min, max] only — anything else (missing, fractional, out of range, junk) is
 * null so the tool keeps its own default rather than a nonsense target.
 */
export function parseKbTarget(search: string, min: number, max: number): number | null {
  const raw = new URLSearchParams(search).get("target");
  if (raw === null || !/^\d{1,6}$/.test(raw.trim())) return null;
  const kb = Number(raw.trim());
  return kb >= min && kb <= max ? kb : null;
}
