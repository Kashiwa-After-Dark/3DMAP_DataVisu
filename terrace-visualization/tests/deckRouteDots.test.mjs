/** ファイル概要: TR-02のドット格子の幅、間隔、分岐の重複防止を確認する。 */
import test from "node:test";
import assert from "node:assert/strict";
import { deckRouteDots } from "../js/deckRouteDots.js";
import { roundDeckCorners } from "../js/deckRouteNetwork.js";

const point = (x, z = 0) => ({ x, y: 0.2, z });

test("static route grains have muted varied tints that stay fixed across redraws", () => {
  const paths = [[point(0), point(25)]];
  const dots = deckRouteDots(paths, 1, 2);
  assert.ok(new Set(dots.map(({ grain }) => grain)).size > 1);
  assert.ok(dots.every(({ grain }) => grain >= 0 && grain < 1));
  assert.deepEqual(dots, deckRouteDots(paths, 1, 2));
});

test("small corner fillets leave straight segments and shared junctions connected", () => {
  const path = [point(0), point(4), point(4, 3), point(4, 9)];
  const rounded = roundDeckCorners(path, 0.2);
  assert.equal(rounded[0], path[0]);
  assert.deepEqual(rounded[1], { x: 3.8, z: 0 });
  assert.equal(rounded[7].x, 4);
  assert.ok(Math.abs(rounded[7].z - 0.2) < 1e-9);
  assert.equal(rounded[8], path[2]);
  const shared = roundDeckCorners(path, 0.2, new Set([path[1]]));
  assert.equal(shared[5], path[1]);
  assert.notEqual(shared[4].z, 0);
});

test("route dots fill the entire band with multiple grid rows at deck height", () => {
  const dots = deckRouteDots([[point(0), point(1), point(1.25), point(4)]], 0.25, 0.55);
  assert.deepEqual(dots.filter(({ x }) => x === 2).map(({ z }) => z), [-0.5, -0.25, 0, 0.25, 0.5]);
  assert.ok(dots.every(({ y, z, x }) => y === 0.2 && Math.abs(z) <= 0.55
    && Number.isInteger(x / 0.25) && Number.isInteger(z / 0.25)));
});

test("straight parts of the route span four grid cells across in both axes", () => {
  const pitch = 0.25, offset = 0.1, width = pitch * 2;
  const horizontal = deckRouteDots([[point(0, offset), point(4, offset)]], pitch, width);
  const vertical = deckRouteDots([[point(offset, 0), point(offset, 4)]], pitch, width);
  assert.equal(horizontal.filter(({ x }) => x === 2).length, 4);
  assert.equal(vertical.filter(({ z }) => z === 2).length, 4);
});

test("only straight segments use the four-cell band", () => {
  const pitch = 0.25, offset = 0.1;
  const dots = deckRouteDots([[point(0, offset), point(4, offset), { ...point(8, offset), curved: true }]],
    pitch, pitch * 2, pitch * 1.05);
  assert.equal(dots.filter(({ x }) => x === 2).length, 4);
  assert.equal(dots.filter(({ x }) => x === 6).length, 2);
});

test("color wave follows distance along a bend toward the destination regardless of vertex order", () => {
  const path = [point(0), point(2), point(2, 3)];
  const flowAt = (dots, x, z) => dots.find((dot) => dot.x === x && dot.z === z).flow;
  for (const route of [path, path.slice().reverse()]) {
    const dots = deckRouteDots([route], 0.25, 0.1, 0.1, point(2, 3));
    assert.deepEqual([[0, 0], [1, 0], [2, 0], [2, 1], [2, 3]]
      .map(([x, z]) => flowAt(dots, x, z)), [-5, -4, -3, -2, 0]);
  }
});

test("a shared stretch is marked once while both branches keep their dots", () => {
  const dots = deckRouteDots([
    [point(0), point(2), point(4)],
    [point(0), point(2), point(2, 2)],
  ], 0.25, 0.55);
  assert.equal(new Set(dots.map(({ x, z }) => `${x}:${z}`)).size, dots.length);
  assert.ok(dots.some(({ x, z }) => x === 2.5 && z === 1.5));
  assert.ok(dots.some(({ x, z }) => x === 3.5 && z === 0.5));
  assert.ok(!dots.some(({ x, z }) => x === 3.5 && z === 1.5));
});
