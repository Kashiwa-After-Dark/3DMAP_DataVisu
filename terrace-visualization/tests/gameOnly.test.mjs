/**
 * ファイル概要: 旧スタイルの切替UIと参照を残さず、ゲーム風を初期適用することを確認する。
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
test("appearance selector and obsolete toolbar dependency are removed", () => {
  assert.doesNotMatch(read("../index.html"), /data-appearance|appearance-switch|立体＋輪郭|元の模型/u);
  assert.doesNotMatch(read("../js/toolbar.js"), /data-appearance|setAppearance/u);
  assert.doesNotMatch(read("../style.css"), /appearance-switch/u);
});
test("night grading is limited to the 3D terrace without restoring an appearance selector", () => {
  const view = read("../js/mapView.js");
  assert.match(view, /night && mode === "3d" \? TERRACE_NIGHT : GAME_STYLE/u);
  assert.match(read("../js/modelOnly.js"), /night: true/u);
  assert.match(view, /renderer\.toneMappingExposure = GAME_STYLE\.exposure/u);
  assert.doesNotMatch(view, /hybrid|setAppearance/u);
  assert.doesNotMatch(read("../js/modelAppearance.js"), /setMode|setAppearance|hybrid/u);
});
