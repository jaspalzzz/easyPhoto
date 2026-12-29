/**
 * Clean-up for the small cut-out model's mask.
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
