/** ファイル概要: 真上からの床の高さ判定を、交差する近傍の三角形だけで行う。 */
export function createFloorHeightIndex(triangles, cellSize = 0.45) {
  const cells = new Map();
  const cell = (value) => Math.floor(value / cellSize);
  const key = (x, z) => `${x}:${z}`;
  for (const [a, b, c] of triangles) {
    const bx = b.x - a.x, bz = b.z - a.z, cx = c.x - a.x, cz = c.z - a.z;
    const area = bx * cz - bz * cx;
    if (Math.abs(area) < 1e-10) continue;
    const face = { a, bx, bz, cx, cz, inverse: 1 / area, by: b.y - a.y, cy: c.y - a.y };
    for (let x = cell(Math.min(a.x, b.x, c.x)); x <= cell(Math.max(a.x, b.x, c.x)); x++) {
      for (let z = cell(Math.min(a.z, b.z, c.z)); z <= cell(Math.max(a.z, b.z, c.z)); z++) {
        const bucket = key(x, z);
        if (!cells.has(bucket)) cells.set(bucket, []);
        cells.get(bucket).push(face);
      }
    }
  }
  return (x, z, ceiling = 2) => {
    let result;
    for (const { a, bx, bz, cx, cz, inverse, by, cy } of cells.get(key(cell(x), cell(z))) ?? []) {
      const dx = x - a.x, dz = z - a.z;
      const b = (dx * cz - dz * cx) * inverse, c = (bx * dz - bz * dx) * inverse;
      if (b < -1e-9 || c < -1e-9 || b + c > 1 + 1e-9) continue;
      const y = a.y + b * by + c * cy;
      if (y <= ceiling && (result === undefined || y > result)) result = y;
    }
    return result;
  };
}
