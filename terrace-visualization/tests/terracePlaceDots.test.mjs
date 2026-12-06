/** Tests the visual footprint grid without depending on a Three.js renderer. */
import assert from "node:assert/strict";
import test from "node:test";
import { expandPlaceFootprint, placeComponentCenters, samplePlaceDots } from "../js/terracePlaceDotModel.js";

function square(start, end, height = 0) {
  const [a, b, c, d] = [[start, start], [end, start], [end, end], [start, end]]
    .map(([x, z]) => ({ x, y: height, z }));
  const area = (end - start) ** 2 / 2;
  return [{ area, points: [a, b, c] }, { area, points: [a, c, d] }];
}

test("corners round inward without losing straight edges or the internal triangle seam", () => {
  const dots = samplePlaceDots(new Map([["TR-01", square(0, 6, 2)]]), 1);
  const hasDot = (x, z) => dots.some((dot) => dot.x === x && dot.z === z);
  assert.ok(!hasDot(0, 0) && !hasDot(6, 6));
  assert.ok(hasDot(0, 3) && hasDot(3, 3));
  assert.ok(dots.every(({ x, z, y }) => x >= 0 && x <= 6 && z >= 0 && z <= 6 && y === 2));
});

test("overlapping regions keep one dot per grid cell and favor the smaller area", () => {
  const dots = samplePlaceDots(new Map([["large", square(0, 8)], ["small", square(2, 6)]]), 1);
  assert.equal(new Set(dots.map(({ x, z }) => `${x}:${z}`)).size, dots.length);
  assert.equal(dots.find(({ x, z }) => x === 4 && z === 4)?.code, "small");
});

test("larger footprints round several cells at the corner while retaining the straight edge", () => {
  const dots = samplePlaceDots(new Map([["TR-01", square(0, 32)]]), 1);
  const hasDot = (x, z) => dots.some((dot) => dot.x === x && dot.z === z);
  assert.ok(!hasDot(0, 3) && !hasDot(1, 1));
  assert.ok(hasDot(0, 12) && hasDot(4, 4));
});

test("separate bench footprints each get a center without filling the gaps", () => {
  const areas = [...square(0, 2), ...square(4, 8), ...square(12, 14)];
  const centers = placeComponentCenters(areas).map(([center]) => center.x).sort((a, b) => a - b);
  assert.equal(centers.length, 3);
  [1, 6, 13].forEach((x, i) => assert.ok(Math.abs(centers[i] - x) < 1e-10));
});

test("widening one bench only changes its display footprint", () => {
  const west = square(0, 2), central = square(4, 6, 2), east = square(9, 11);
  const expanded = expandPlaceFootprint([...west, ...central, ...east], { x: 5, z: 5 },
    { x: 0.5, negativeZ: 1, positiveZ: 0.25 });
  assert.deepEqual(new Set(expanded.filter((face) => face.points[0].y === 0)), new Set([...west, ...east]));
  const points = expanded.filter((face) => face.points[0].y === 2).flatMap((face) => face.points);
  assert.equal(Math.min(...points.map(({ x }) => x)), 3.5);
  assert.equal(Math.min(...points.map(({ z }) => z)), 3);
  assert.equal(Math.max(...points.map(({ z }) => z)), 6.25);
  assert.equal(Math.min(...central.flatMap((face) => face.points.map(({ z }) => z))), 4);
});
