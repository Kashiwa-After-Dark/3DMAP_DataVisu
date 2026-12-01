/** ファイル概要: 人が歩く床面の高さ・開口部・上下に重なる面を確認する。 */
import test from "node:test";
import assert from "node:assert/strict";
import { createFloorHeightIndex } from "../js/floorHeightIndex.js";

const face = (x, y) => [{ x, z: 0, y }, { x: x + 1, z: 0, y }, { x, z: 1, y }];

test("the floor index returns the first surface below the ray and preserves holes", () => {
  const heightAt = createFloorHeightIndex([face(-1, 0), face(-1, 1), face(-1, 3), face(2, 1)]);
  assert.equal(heightAt(-0.8, 0.2), 1);
  assert.equal(heightAt(-0.8, 0.2, 0.5), 0);
  assert.equal(heightAt(-0.8, 0.2, -1), undefined);
  assert.equal(heightAt(-0.1, 0.9), undefined);
  assert.equal(heightAt(0.5, 0.2), undefined);
  assert.equal(heightAt(2.1, 0.2), 1);
});

test("sloped faces interpolate the deck height across cells", () => {
  const heightAt = createFloorHeightIndex([[{ x: 0, y: 0, z: 0 }, { x: 2, y: 2, z: 0 }, { x: 0, y: 0, z: 2 }]]);
  assert.equal(heightAt(0.6, 0.4), 0.6);
  assert.equal(heightAt(1, 1), 1);
});
