/** ファイル概要: TR-02のルート帯を縦横のドット格子で塗る。 */
export const DECK_DOT_PITCH = 0.126;
export const DECK_DOT_LIFT = 0.025;
export const deckDotSize = (scale, grain) => scale * 0.112 * 0.96 * (0.90 + grain * 0.10);

export function deckDotGrain(col, row) {
  const seed = Math.imul(col + 1, 0x9e3779b1) ^ Math.imul(row + 17, 0x85ebca6b);
  return (Math.imul(seed ^ (seed >>> 15), 0xc2b2ae35) >>> 0) / 4294967296;
}

export function deckRouteDots(paths, pitch, straightHalfWidth, curveHalfWidth = straightHalfWidth, destination) {
  if (!(pitch > 0 && straightHalfWidth > 0 && curveHalfWidth > 0)) return [];
  const cells = new Map();
  const distanceToDestination = ({ x, z }) => destination ? Math.hypot(x - destination.x, z - destination.z) : 0;
  for (const path of paths) {
    if (path.length < 2) continue;
    const start = distanceToDestination(path[0]), end = distanceToDestination(path.at(-1));
    const forward = end <= start;
    const lengths = path.slice(1).map((point, i) => Math.hypot(point.x - path[i].x, point.z - path[i].z));
    const total = lengths.reduce((sum, length) => sum + length, 0);
    let across = 0;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], length = lengths[i - 1];
      if (!length) continue;
      const halfWidth = b.curved ? curveHalfWidth : straightHalfWidth;
      const limit = halfWidth * halfWidth;
      const dx = b.x - a.x, dz = b.z - a.z, lengthSquared = length * length;
      // Rasterize only the segment's local bounds; shared junction cells are emitted once.
      const firstX = Math.ceil((Math.min(a.x, b.x) - halfWidth) / pitch);
      const lastX = Math.floor((Math.max(a.x, b.x) + halfWidth) / pitch);
      const firstZ = Math.ceil((Math.min(a.z, b.z) - halfWidth) / pitch);
      const lastZ = Math.floor((Math.max(a.z, b.z) + halfWidth) / pitch);
      for (let col = firstX; col <= lastX; col++) for (let row = firstZ; row <= lastZ; row++) {
        const x = col * pitch, z = row * pitch;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lengthSquared));
        const offX = x - (a.x + t * dx), offZ = z - (a.z + t * dz);
        const distance = offX * offX + offZ * offZ;
        if (distance > limit + 1e-12) continue;
        const key = `${col}:${row}`;
        if (distance >= (cells.get(key)?.distance ?? Infinity)) continue;
        const progress = across + length * t;
        const remaining = forward ? total - progress + end : progress + start;
        const flow = 0 - remaining;
        cells.set(key, { distance, dot: { x, y: a.y + (b.y - a.y) * t, z, grain: deckDotGrain(col, row), flow } });
      }
      across += length;
    }
  }
  return [...cells.values()].map(({ dot }) => dot);
}
