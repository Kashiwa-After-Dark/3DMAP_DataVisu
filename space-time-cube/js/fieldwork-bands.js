const REFERENCE_ROUTE = "6beef4fc-fbe7-4925-a1af-0c1406cf4f0f";

export function routeFootprint(tracks, project, surveyStart) {
  const track = tracks.find(({ routeId }) => routeId === REFERENCE_ROUTE);
  if (!track) return [];
  const points = track.points.filter(({ lat, lon }) => Math.abs(lat) <= 90 && Math.abs(lon) <= 180);
  const first = points[0];
  if (!first || Math.abs(first.time - surveyStart) > 60000) return [];
  const origin = project(first);
  let finish = -1;
  let nearest = 8;
  for (const [index, point] of points.entries()) {
    const elapsed = (point.time - first.time) / 60000;
    if (elapsed < 29 || elapsed > 32) continue;
    const distance = origin.distanceTo(project(point));
    if (distance < nearest) {
      nearest = distance;
      finish = index;
    }
  }
  return finish >= 3 ? points.slice(0, finish + 1).map(project) : [];
}

export function routeSegments(points, targetLength) {
  const edges = [];
  let length = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const size = Math.hypot(b.x - a.x, b.z - a.z);
    if (!size) continue;
    edges.push({ a, b, size, start: length });
    length += size;
  }
  if (!length) return { edges, sections: [], step: targetLength };
  const count = Math.ceil(length / targetLength);
  const step = length / count;
  const sections = Array.from({ length: count }, (_, index) => {
    const midpoint = (index + .5) * step;
    const { a, b, size, start } = edges.find((edge) => edge.start + edge.size >= midpoint);
    const fraction = (midpoint - start) / size;
    return {
      index, x: a.x + (b.x - a.x) * fraction, z: a.z + (b.z - a.z) * fraction,
      dx: (b.x - a.x) / size, dz: (b.z - a.z) / size,
    };
  });
  return { edges, sections, step };
}

export function locateSection(point, route, maxDistance) {
  let nearest = null;
  for (const { a, b, size, start } of route.edges) {
    const t = Math.max(0, Math.min(1, ((point.x - a.x) * (b.x - a.x)
      + (point.z - a.z) * (b.z - a.z)) / size ** 2));
    const distance = Math.hypot(point.x - a.x - t * (b.x - a.x), point.z - a.z - t * (b.z - a.z));
    if (distance > maxDistance || (nearest && distance >= nearest.distance)) continue;
    const index = Math.min(route.sections.length - 1, Math.floor((start + t * size) / route.step));
    nearest = { section: route.sections[index], distance };
  }
  return nearest;
}

export function aggregateBands(records) {
  const groups = new Map();
  for (const record of records) {
    const section = record.location?.section;
    if (!section) continue;
    const key = section.index + ":" + record.category;
    if (!groups.has(key)) groups.set(key, new Map());
    const laps = groups.get(key);
    if (!laps.has(record.lap)) laps.set(record.lap, []);
    laps.get(record.lap).push(record);
  }
  const bands = [];
  for (const laps of groups.values()) {
    let run;
    for (const lap of [...laps.keys()].sort((a, b) => a - b)) {
      if (!run || lap !== run.at(-1).lap + 1) {
        run = [];
        bands.push(run);
      }
      run.push({ lap, records: laps.get(lap) });
    }
  }
  return bands;
}

export function bandVertices(section, levels) {
  const rings = levels.map(({ y, width }) => [[-1,-1],[1,-1],[1,1],[-1,1]].map(([along, cross]) => [
    section.x + along * width / 2 * section.dx - cross * .65 * section.dz,
    y,
    section.z + along * width / 2 * section.dz + cross * .65 * section.dx,
  ]));
  const vertices = [];
  for (let i = 1; i < rings.length; i++) {
    for (let j = 0; j < 4; j++) {
      const k = (j + 1) % 4;
      vertices.push(...rings[i-1][j], ...rings[i-1][k], ...rings[i][j],
        ...rings[i-1][k], ...rings[i][k], ...rings[i][j]);
    }
  }
  return vertices;
}
