/**
 * Care for the small (q8) cut-out model: `grainPlainWall` before it runs,
 * `removeMatteSpecks` on the mask it returns.
 *
 * On a plain wall the quantised (q8) RMBG model leaves loose specks of wall
 * around the person and pinholes in dark hair; the full model does not. A speck
 * is not joined to anything big, and a pinhole is closed in on all sides, so
 * both can be told from real edges: soft hair is joined to the head, and the
 * gap between an arm and the body is large.
 */

/** Below this a mask value is empty; from SOLID up it is the subject. */
const EMPTY = 24;
const SOLID = 200;
/** An island is kept when it is at least this share of the biggest one (a second person, a held object). */
const KEEP_ISLAND_SHARE = 0.02;
/** The largest pinhole to close, as a share of the mask: about 7 × 7 at 1024 px. Larger ones closed the gaps between curls. */
const PINHOLE_SHARE = 0.00005;

/** Visit each group of joined pixels for which `belongs` is true. `group` is only valid during the call. */
function eachGroup(
  width: number,
  height: number,
  belongs: (i: number) => boolean,
  diagonal: boolean,
  visit: (group: Int32Array, touchesEdge: boolean) => void,
): void {
  const seen = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  for (let start = 0; start < seen.length; start += 1) {
    if (seen[start] || !belongs(start)) continue;
    let length = 1;
    let touchesEdge = false;
    queue[0] = start;
    seen[start] = 1;
    for (let at = 0; at < length; at += 1) {
      const i = queue[at];
      const x = i % width;
      const y = (i - x) / width;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) touchesEdge = true;
      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx;
          if (nx < 0 || nx >= width || (!diagonal && dx !== 0 && dy !== 0)) continue;
          const next = ny * width + nx;
          if (seen[next] || !belongs(next)) continue;
          seen[next] = 1;
          queue[length] = next;
          length += 1;
        }
      }
    }
    visit(queue.subarray(0, length), touchesEdge);
  }
}

/** Remove loose specks and close pinholes in a one-channel mask (0 empty, 255 subject), in place. */
export function removeMatteSpecks(mask: Uint8Array | Uint8ClampedArray, width: number, height: number): void {
  const islands: Int32Array[] = [];
  eachGroup(width, height, (i) => mask[i] >= EMPTY, false, (group) => islands.push(group.slice()));
  const biggest = islands.reduce((most, island) => Math.max(most, island.length), 0);
  for (const island of islands) {
    if (island.length < biggest * KEEP_ISLAND_SHARE) for (const i of island) mask[i] = 0;
  }

  // What is left of the specks: a haze too thin to belong to an edge.
  for (let i = 0; i < mask.length; i += 1) if (mask[i] < EMPTY) mask[i] = 0;

  const pinhole = width * height * PINHOLE_SHARE;
  eachGroup(width, height, (i) => mask[i] < SOLID, true, (group, touchesEdge) => {
    if (!touchesEdge && group.length <= pinhole) for (const i of group) mask[i] = 255;
  });
}

/** The picture is judged in 64 × 64 blocks. A block is plain wall when its channels move no more than this. */
const PLAIN_RANGE = 16;
const BLOCKS = 64;
/** Brightest channel of a wall that gets grain: navy and maroon do. On nearly black walls it cost dark hair and clothes. */
const LIT = 64;
/** Share of plain blocks from which the photo stands on a plain wall: 0.28 and up on walls, 0.16 at most in rooms and streets. */
const PLAIN_SHARE = 0.22;
/** Strength of the grain. 3 left patches; 12 began to eat black hair (30 Dec 2026, 45 photos). */
const GRAIN = 10;

/** Share of the picture that is lit, plain wall. */
function plainWallShare(data: Uint8ClampedArray, width: number, height: number): number {
  const bw = Math.floor(width / BLOCKS);
  const bh = Math.floor(height / BLOCKS);
  if (!bw || !bh) return 0;
  let plain = 0;
  for (let by = 0; by < BLOCKS; by += 1) for (let bx = 0; bx < BLOCKS; bx += 1) {
    let brightest = 0;
    let isPlain = true;
    for (let c = 0; c < 3 && isPlain; c += 1) {
      let low = 255;
      let high = 0;
      for (let y = by * bh; y < (by + 1) * bh && isPlain; y += 1) for (let x = bx * bw; x < (bx + 1) * bw; x += 1) {
        const v = data[(y * width + x) * 4 + c];
        if (v < low) low = v;
        if (v > high) high = v;
        if (high - low > PLAIN_RANGE) { isPlain = false; break; }
      }
      if (high > brightest) brightest = high;
    }
    if (isPlain && brightest >= LIT) plain += 1;
  }
  return plain / (BLOCKS * BLOCKS);
}

/**
 * On a perfectly even wall the q8 model sees people in the rounding of its own
 * numbers: patches of wall stayed joined to the hair, and holes came in the face.
 * Light grain, as a camera makes, stops that. Works in place on the small RGBA
 * copy the model reads, never on the visitor's photo. The pattern is fixed, so
 * the same photo always gives the same cut-out. Photos in a room are left alone:
 * there the grain only made the edge worse. Returns whether grain was added.
 */
export function grainPlainWall(data: Uint8ClampedArray, width: number, height: number): boolean {
  if (plainWallShare(data, width, height) < PLAIN_SHARE) return false;
  // Colours are drawn in a little first, so white and black have room for grain on both sides.
  const scale = (255 - 2 * GRAIN) / 255;
  let state = 1;
  for (let i = 0; i < data.length; i += 4) {
    // xorshift32: a simpler sequence repeats in rows, and rows are a pattern again.
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    const add = ((state >>> 0) / 0xffffffff) * 2 * GRAIN;
    data[i] = data[i] * scale + add;
    data[i + 1] = data[i + 1] * scale + add;
    data[i + 2] = data[i + 2] * scale + add;
  }
  return true;
}
