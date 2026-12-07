/** ファイル概要: TR-02の指定された端辺と分岐から、重複しない表示用の通路網を組み立てる。 */
import { routeBetweenEdges } from "./roadPeopleModel.js";
import { streamlineRoad } from "./roadPeopleTrajectories.js";

// Midpoints of terminal edges in the authored TR-02 plane, not GPS points.
const station = { x: 7.366, z: 1.986 };
export { station as DECK_ROUTE_STATION };
const west = { x: -3.403, z: -3.667 };
const vTip = { x: -0.370, z: 2.841 };
const westEnd = { x: -6.858, z: 3.9428 };
const eastRamp = { x: 8.8865, z: -2.7555 };
const eastStairs = { x: 8.12, z: -3.764 };
const exits = [west, westEnd, vTip, eastRamp, eastStairs];
const keyFor = ({ x, z }) => `${x.toFixed(5)},${z.toFixed(5)}`;

export function roundDeckCorners(path, radius, junctions = new Set(), curvedPoints = new Set(), onCurve) {
  return path.flatMap((corner, index) => {
    const before = path[index - 1], after = path[index + 1];
    if (!before || !after || curvedPoints.has(corner)) return [corner];
    const a = Math.hypot(before.x - corner.x, before.z - corner.z);
    const b = Math.hypot(after.x - corner.x, after.z - corner.z);
    if (!a || !b) return [corner];
    const angle = ((before.x - corner.x) * (after.x - corner.x) +
      (before.z - corner.z) * (after.z - corner.z)) / (a * b);
    if (angle < -0.985 || angle > 0.8) return [corner];
    const trim = Math.min(radius, a * 0.25, b * 0.25);
    const toward = (point, length) => ({
      x: corner.x + (point.x - corner.x) * trim / length,
      z: corner.z + (point.z - corner.z) * trim / length,
    });
    const start = toward(before, a), end = toward(after, b);
    if (junctions.has(corner)) {
      // Keep the intersection on both paths while easing the turn through it.
      const between = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t });
      const tangent = { x: (end.x - start.x) * 0.18, z: (end.z - start.z) * 0.18 };
      const offset = (sign) => ({ x: corner.x + sign * tangent.x, z: corner.z + sign * tangent.z });
      const cubic = (p, q, r, s, t) => between(
        between(between(p, q, t), between(q, r, t), t),
        between(between(q, r, t), between(r, s, t), t), t);
      const arc = [...Array.from({ length: 4 }, (_, i) => cubic(start, between(start, corner, 0.55), offset(-1), corner, i / 4)),
        corner, ...Array.from({ length: 4 }, (_, i) => cubic(corner, offset(1), between(end, corner, 0.55), end, (i + 1) / 4))];
      onCurve?.(arc);
      return arc;
    }
    const arc = Array.from({ length: 7 }, (_, index) => {
      const t = index / 6, s = 1 - t;
      return {
        x: s * s * start.x + 2 * s * t * corner.x + t * t * end.x,
        z: s * s * start.z + 2 * s * t * corner.z + t * t * end.z,
      };
    });
    onCurve?.(arc);
    return arc;
  });
}

export function sampleDeckSegment(a, b, step = 0.04) {
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step));
  return Array.from({ length: steps + 1 }, (_, i) => ({
    x: a.x + (b.x - a.x) * i / steps,
    z: a.z + (b.z - a.z) * i / steps,
  }));
}

function deckContains(triangles, { x, z }) {
  return triangles.some(({ points }) => {
    const sides = points.map((a, i) => {
      const b = points[(i + 1) % 3];
      return (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x);
    });
    return sides.every((v) => v >= -1e-6) || sides.every((v) => v <= 1e-6);
  });
}

export function prepareDeckRoutePaths(triangles, network, scale) {
  const nearTip = (point) => Math.hypot(point.x - vTip.x, point.z - vTip.z) < 0.02;
  const legs = network.filter((path) => nearTip(path[0]) || nearTip(path.at(-1)));
  let routes = network;
  const curvedPoints = new Set();
  const curveEdges = new Map();
  const rememberCurve = (arc) => {
    for (let i = 1; i < arc.length; i++) {
      const from = arc[i - 1];
      if (!curveEdges.has(from)) curveEdges.set(from, new Set());
      curveEdges.get(from).add(arc[i]);
    }
  };
  const onDeck = (path) => path.slice(1).every((point, i) =>
    sampleDeckSegment(path[i], point, 0.02).every((sample) => deckContains(triangles, sample)));
  if (legs.length === 2) {
    const intoTip = (path) => nearTip(path.at(-1)) ? path : path.slice().reverse();
    const left = intoTip(legs[0]), right = intoTip(legs[1]);
    const tip = left.at(-1);
    const approach = (path) => {
      let index = path.length - 2;
      while (index > 0 && Math.hypot(path[index].x - tip.x, path[index].z - tip.z) < 0.35) index--;
      return index;
    };
    const a = approach(left), b = approach(right);
    let joined = [...left, ...right.slice(0, -1).reverse()];
    if (a < left.length - 2 && b < right.length - 2) {
      const lerp = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t });
      const first = left[a], last = right[b];
      // Try the widest tangent-matched curve first, then fit tighter if the deck narrows.
      for (const [reach, handle] of [[0.18, 0.36], [0.14, 0.34], [0.1, 0.32], [0.06, 0.28], [0.03, 0.22], [0, 0.17]]) {
        const start = lerp(left.at(-2), first, reach), end = lerp(right.at(-2), last, reach);
        const extend = (from, to) => lerp(to, from, -handle / Math.hypot(to.x - from.x, to.z - from.z));
        const p = extend(first, start), q = extend(last, end);
        const arc = Array.from({ length: 13 }, (_, i) => {
          const t = i / 12;
          return lerp(lerp(lerp(start, p, t), lerp(p, q, t), t),
            lerp(lerp(p, q, t), lerp(q, end, t), t), t);
        });
        const candidate = [...left.slice(0, a + 1), ...arc, ...right.slice(0, b + 1).reverse()];
        if (!onDeck(candidate)) continue;
        joined = candidate;
        for (const point of arc) curvedPoints.add(point);
        rememberCurve(arc);
        break;
      }
    }
    routes = [...network.filter((path) => !legs.includes(path)), joined];
  }
  const occurrences = new Map();
  for (const point of routes.flat()) occurrences.set(point, (occurrences.get(point) ?? 0) + 1);
  const junctions = [...occurrences].filter(([, count]) => count > 1).map(([point]) => point);
  const shared = new Set(junctions);
  const paths = routes.map((path) => {
    const arcs = [];
    const rounded = roundDeckCorners(path, scale * 0.33, shared, curvedPoints, (arc) => arcs.push(arc));
    if (!onDeck(rounded)) return path;
    arcs.forEach(rememberCurve);
    return rounded;
  });
  return { junctions, paths, isCurve: (from, to) => curveEdges.get(from)?.has(to) ?? false };
}

export function buildDeckRouteNetwork(triangles) {
  const inside = (point) => deckContains(triangles, point);
  const canCross = (a, b) => sampleDeckSegment(a, b).every(inside);
  const straight = straightDeckLayout(triangles);
  if (straight?.every((path) => path.slice(1).every((point, i) => canCross(path[i], point)))) return straight;

  const nodes = new Map();
  const nodeFor = (point) => {
    const key = keyFor(point);
    if (!nodes.has(key)) nodes.set(key, { ...point, key, neighbors: new Set() });
    return nodes.get(key);
  };
  const throughMiddle = (test) => (a, b) => sampleDeckSegment(a, b).every(({ x, z }) => x < 3 || x > 5.5 || test(z));
  const benchSide = throughMiddle((z) => z > 0.15);
  const plazaSide = throughMiddle((z) => z < -1.2);
  const vWestSide = (a, b) => sampleDeckSegment(a, b).every(({ x, z }) =>
    z < 0.7 || z > 2 || x < -0.65);
  const candidates = [
    ...exits.map((exit) => routeBetweenEdges(triangles, station, [exit], exit === west ? plazaSide : () => true)),
    routeBetweenEdges(triangles, station, [west], benchSide),
    routeBetweenEdges(triangles, west, [vTip], vWestSide),
  ];
  for (const path of candidates) {
    if (!path) continue;
    for (let i = 1; i < path.length; i++) {
      const a = nodeFor(path[i - 1]), b = nodeFor(path[i]);
      a.neighbors.add(b);
      b.neighbors.add(a);
    }
  }
  const visited = new Set(), paths = [];
  const key = (a, b) => [a.key, b.key].sort().join("/");
  const isJunction = (node) => node.neighbors.size !== 2 || Math.hypot(node.x - vTip.x, node.z - vTip.z) < 0.02;
  for (const start of nodes.values()) {
    if (!isJunction(start)) continue;
    for (const neighbor of start.neighbors) {
      if (visited.has(key(start, neighbor))) continue;
      const path = [start];
      let previous = start, current = neighbor;
      while (!visited.has(key(previous, current))) {
        visited.add(key(previous, current));
        path.push(current);
        if (isJunction(current)) break;
        [previous, current] = [current, [...current.neighbors].find((next) => next !== previous)];
      }
      // A shortcut must not collapse the two sides of the loop into one.
      const inMiddle = path.filter(({ x }) => x >= 3 && x <= 5.5);
      const staysInCorridor = !inMiddle.length ? () => true :
        inMiddle.every(({ z }) => z > 0.15) ? benchSide :
        inMiddle.every(({ z }) => z < -1.2) ? plazaSide : () => true;
      paths.push(streamlineRoad(path, (a, b) => staysInCorridor(a, b) && canCross(a, b)));
    }
  }
  return paths;
}

function straightDeckLayout(triangles) {
  // Snap endpoint coordinates back to the source edges before testing the straight layout.
  const ends = [station, west, westEnd, vTip, eastRamp, eastStairs].map((end) =>
    routeBetweenEdges(triangles, end, exits.filter((exit) => exit !== end).concat(station), () => true)?.[0]);
  if (ends.some((point) => !point)) return null;
  const [stationEnd, westTop, westBottom, vEnd, rampEnd, stairsEnd] = ends;
  const p = (x, z) => ({ x, z });
  const westCrossing = p(-1.82, -0.89);
  const plazaWestT = p(0.9, -0.89), benchWestT = p(0.9, 0.46);
  const plazaEastT = p(stationEnd.x, -1.68), benchEastT = p(stationEnd.x, 0.46);
  const eastT = p(7.85, -2.48);
  return [
    [westBottom, p(westBottom.x, 1.96), p(-4.92, -0.89), westCrossing, plazaWestT],
    [vEnd, p(-0.56, 2.72), p(-1.72, 0.08), p(westCrossing.x, -0.35),
      westCrossing, p(westCrossing.x, -1.54), p(-2.12, -1.89), westTop],
    [plazaWestT, benchWestT, p(0.88, 0.86), p(-0.19, 2.73), vEnd],
    [benchEastT, benchWestT],
    [plazaWestT, p(1.02, -1.12), p(1.95, plazaEastT.z), plazaEastT],
    [benchEastT, stationEnd],
    [plazaEastT, benchEastT],
    [plazaEastT, eastT, p(stairsEnd.x, -2.74), stairsEnd],
    [eastT, rampEnd],
  ];
}
