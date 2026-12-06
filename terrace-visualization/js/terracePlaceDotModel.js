/** Samples the authored footprint with softened corners on a shared dot grid. */
const ROUNDING_DIRECTIONS = Array.from({ length: 16 }, (_, index) => {
  const angle = (index + 0.5) * Math.PI / 8;
  return [Math.cos(angle), Math.sin(angle)];
});

function splitPlaceComponents(triangles) {
  const groups = [];
  const key = ({ x, y, z }) => [x, y, z].map((value) => Math.round(value * 1e5)).join(":");
  for (const triangle of triangles) {
    const vertices = new Set(triangle.points.map(key));
    const component = [triangle];
    for (let index = groups.length - 1; index >= 0; index--) {
      if (!groups[index].some((face) => face.points.some((point) => vertices.has(key(point))))) continue;
      component.push(...groups.splice(index, 1)[0]);
    }
    groups.push(component);
  }
  return groups;
}

export function placeComponentCenters(triangles) {
  const weightedCenter = (faces) => {
    const total = faces.reduce((sum, face) => sum + face.area, 0);
    const center = { x: 0, y: 0, z: 0 };
    for (const { points, area } of faces) {
      const weight = area / (total * 3);
      for (const point of points) for (const axis of ["x", "y", "z"]) center[axis] += point[axis] * weight;
    }
    return center;
  };
  return splitPlaceComponents(triangles).map((component) => [
    weightedCenter(component), ...component.map((face) => weightedCenter([face])),
  ]);
}

export function expandPlaceFootprint(triangles, anchor, { x, negativeZ, positiveZ }) {
  return splitPlaceComponents(triangles).flatMap((component) => {
    const points = component.flatMap((triangle) => triangle.points);
    const minX = Math.min(...points.map((point) => point.x));
    const maxX = Math.max(...points.map((point) => point.x));
    const minZ = Math.min(...points.map((point) => point.z));
    const maxZ = Math.max(...points.map((point) => point.z));
    if (anchor.x < minX || anchor.x > maxX || anchor.z < minZ || anchor.z > maxZ ||
        maxX === minX || maxZ === minZ) return component;
    const sx = 1 + 2 * x / (maxX - minX);
    const sz = 1 + (negativeZ + positiveZ) / (maxZ - minZ);
    return component.map((triangle) => ({
      area: triangle.area * sx * sz,
      points: triangle.points.map((point) => ({
        x: minX - x + (point.x - minX) * sx,
        y: point.y,
        z: minZ - negativeZ + (point.z - minZ) * sz,
      })),
    }));
  });
}

function surfaceHeight(triangles, x, z) {
  let height;
  for (const { a, b, c, determinant, minX, maxX, minZ, maxZ } of triangles) {
    if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
    const u = ((x - a.x) * (c.z - a.z) - (z - a.z) * (c.x - a.x)) / determinant;
    const v = ((b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x)) / determinant;
    if (u < -1e-7 || v < -1e-7 || u + v > 1 + 1e-7) continue;
    height = Math.max(height ?? -Infinity, a.y + u * (b.y - a.y) + v * (c.y - a.y));
  }
  return height;
}

export function samplePlaceDots(areas, spacing) {
  const patterns = [...areas].filter(([, triangles]) => triangles.length).map(([code, triangles]) => ({
    code,
    area: triangles.reduce((total, item) => total + item.area, 0),
    triangles: triangles.map(({ points: [a, b, c] }) => ({
      a, b, c, determinant: (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x),
      minX: Math.min(a.x, b.x, c.x), maxX: Math.max(a.x, b.x, c.x),
      minZ: Math.min(a.z, b.z, c.z), maxZ: Math.max(a.z, b.z, c.z),
    })),
  })).sort((a, b) => a.area - b.area);
  const dots = new Map();
  for (const { code, triangles } of patterns) {
    const width = Math.max(...triangles.map(({ maxX }) => maxX)) - Math.min(...triangles.map(({ minX }) => minX));
    const depth = Math.max(...triangles.map(({ maxZ }) => maxZ)) - Math.min(...triangles.map(({ minZ }) => minZ));
    // A smaller radius keeps compact footprints from being cut away.
    const radius = Math.min(spacing * 7, Math.min(width, depth) * 0.24);
    const tested = new Set();
    for (const triangle of triangles) {
      for (let col = Math.ceil(triangle.minX / spacing); col <= Math.floor(triangle.maxX / spacing); col++) {
        for (let row = Math.ceil(triangle.minZ / spacing); row <= Math.floor(triangle.maxZ / spacing); row++) {
          const key = `${col}:${row}`;
          if (tested.has(key) || dots.has(key)) continue;
          tested.add(key);
          const x = col * spacing, z = row * spacing;
          const y = surfaceHeight(triangles, x, z);
          if (y === undefined) continue;
          let neighbors = 0;
          for (const [dx, dz] of ROUNDING_DIRECTIONS) {
            if (surfaceHeight(triangles, x + dx * radius, z + dz * radius) !== undefined && ++neighbors === 8) break;
          }
          if (neighbors < 8) continue;
          dots.set(key, { code, x, y, z });
        }
      }
    }
  }
  return [...dots.values()];
}
