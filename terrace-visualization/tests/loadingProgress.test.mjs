/** ファイル概要: 読み込み工程の配分・途中経過・完了値を確認する。 */
import test from "node:test";
import assert from "node:assert/strict";
import { createLoadingProgress, LOAD_WEIGHTS } from "../js/loadingProgress.js";

test("record milestones advance the weighted overall progress after 57%", () => {
  assert.equal(Object.values(LOAD_WEIGHTS).reduce((a, b) => a + b, 0), 100);
  const update = createLoadingProgress();
  for (const stage of ["startup", "download", "decode", "layers"]) update(stage, 1);
  assert.deepEqual(update("records", 0), { percent: 0, overall: 57 });
  assert.deepEqual(update("records", 0.25), { percent: 25, overall: 61 });
  assert.deepEqual(update("records", 0.6), { percent: 60, overall: 67 });
  assert.deepEqual(update("records", 0.8), { percent: 80, overall: 71 });
  assert.deepEqual(update("records", 0.25), { percent: 80, overall: 71 });
  update("records", 1);
  update("details", 1);
  assert.deepEqual(update("draw", 0), { percent: 0, overall: 95 });
  assert.deepEqual(update("draw", 1), { percent: 100, overall: 100 });
});

test("records can finish while the model is still downloading", () => {
  const update = createLoadingProgress();
  update("startup", 1);
  assert.deepEqual(update("download", 0.5), { percent: 50, overall: 15 });
  assert.deepEqual(update("records", 1), { percent: 100, overall: 33 });
  assert.deepEqual(update("download", 1), { percent: 100, overall: 45 });
  assert.deepEqual(update("records", 1), { percent: 100, overall: 45 });
});
