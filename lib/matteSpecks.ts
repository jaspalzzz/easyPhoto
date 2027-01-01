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

/** Below this a mask value is empty; from SOLID up it is the subject, and from FULL up nothing shows through. */
const EMPTY = 24;
const SOLID = 200;
const FULL = 250;
/** An island is kept when it is at least this share of the biggest one (a second person, a held object). */
const KEEP_ISLAND_SHARE = 0.02;
/** The largest pinhole to close, as a share of the mask: about 7 × 7 at 1024 px. Larger ones closed the gaps between curls. */
const PINHOLE_SHARE = 0.00005;
/** The largest hole that is looked at in the photo: about 32 × 32 at 1024 px. The gap beside an arm is larger. */
const HOLE_SHARE = 0.001;
/** How far round a hole the subject, and the wall, are looked for, as a share of the width: 4 and 60 px at 1024. */
const RING_SHARE = 0.004;
const WALL_SHARE = 0.06;
/** A hole is the subject's when its colour is this much nearer to the subject than to the wall. At 0.7 a gap beside an arm closed (98 photos, 30 Dec 2026). */
const NEARER = 0.5;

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

/** The usual colour of some pixels: the middle value of each channel, so a few odd ones don't count. */
class UsualColour {
  private readonly photo: Uint8ClampedArray;
  private readonly counts = [new Float64Array(256), new Float64Array(256), new Float64Array(256)];
  total = 0;
  constructor(photo: Uint8ClampedArray) {
    this.photo = photo;
  }
  add(i: number, weight = 1): void {
    for (let c = 0; c < 3; c += 1) this.counts[c][this.photo[i * 4 + c]] += weight;
    this.total += weight;
  }
  distanceTo(other: UsualColour): number {
    const mine = this.middle();
    const theirs = other.middle();
    return Math.max(...mine.map((v, c) => Math.abs(v - theirs[c])));
  }
  private middle(): number[] {
    return this.counts.map((count) => {
      let seen = 0;
      return count.findIndex((n) => (seen += n) >= this.total / 2);
    });
  }
}

/**
 * Is a hole the subject's own, by its colour in the photo? Black hair with a
 * hole in it is black there; a real gap between curls shows the wall.
 */
function holeJudge(mask: Uint8Array | Uint8ClampedArray, photo: Uint8ClampedArray, width: number, height: number) {
  const ringPx = Math.round(width * RING_SHARE);
  const wallPx = Math.round(width * WALL_SHARE);
  let wholeWall: UsualColour | null = null;
  const anyWall = () => {
    if (wholeWall) return wholeWall;
    wholeWall = new UsualColour(photo);
    for (let i = 0; i < mask.length; i += 1) if (mask[i] < EMPTY) wholeWall.add(i);
    return wholeWall;
  };

  return (hole: Int32Array): boolean => {
    const inHole = new Set(hole);
    const colour = new UsualColour(photo);
    const ring = new UsualColour(photo);
    const nearWall = new UsualColour(photo);
    let [left, top, right, bottom] = [width, height, 0, 0];
    for (const i of hole) {
      const x = i % width;
      const y = (i - x) / width;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      colour.add(i, 255 - mask[i]);
    }
    for (let y = Math.max(0, top - wallPx); y <= Math.min(height - 1, bottom + wallPx); y += 1) {
      const inRows = y >= top - ringPx && y <= bottom + ringPx;
      for (let x = Math.max(0, left - wallPx); x <= Math.min(width - 1, right + wallPx); x += 1) {
        const i = y * width + x;
        if (mask[i] < EMPTY) {
          if (!inHole.has(i)) nearWall.add(i);
        } else if (inRows && mask[i] >= FULL && x >= left - ringPx && x <= right + ringPx) ring.add(i);
      }
    }
    if (!ring.total) return false;
    // With no wall beside it, the wall anywhere in the photo has to do.
    const wall = nearWall.total ? nearWall : anyWall();
    return wall.total > 0 && colour.distanceTo(ring) < colour.distanceTo(wall) * NEARER;
  };
}

/**
 * Remove loose specks and close holes that are not real in a one-channel mask
 * (0 empty, 255 subject), in place. `photo` is the RGBA picture the model read,
 * at the mask's size and without the grain: only it can tell a hole of 60 px in
 * black hair from the light between two locks.
 */
export function removeMatteSpecks(
  mask: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  photo?: Uint8ClampedArray,
): void {
  const islands: Int32Array[] = [];
  eachGroup(width, height, (i) => mask[i] >= EMPTY, false, (group) => islands.push(group.slice()));
  const biggest = islands.reduce((most, island) => Math.max(most, island.length), 0);
  for (const island of islands) {
    if (island.length < biggest * KEEP_ISLAND_SHARE) for (const i of island) mask[i] = 0;
  }

  // What is left of the specks: a haze too thin to belong to an edge.
  for (let i = 0; i < mask.length; i += 1) if (mask[i] < EMPTY) mask[i] = 0;

  const pinhole = width * height * PINHOLE_SHARE;
  const largest = photo ? width * height * HOLE_SHARE : pinhole;
  const isSubject = photo ? holeJudge(mask, photo, width, height) : () => false;
  const close = (group: Int32Array) => { for (const i of group) mask[i] = 255; };
  eachGroup(width, height, (i) => mask[i] < SOLID, true, (group, touchesEdge) => {
    if (!touchesEdge && group.length <= largest && (group.length <= pinhole || isSubject(group))) close(group);
  });
  if (!photo) return;
  // Places the wall only shines through: on black hair they came out as pale dots.
  eachGroup(width, height, (i) => mask[i] < FULL, true, (group, touchesEdge) => {
    if (touchesEdge || group.length > largest) return;
    if (group.every((i) => mask[i] >= SOLID) || isSubject(group)) close(group);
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
