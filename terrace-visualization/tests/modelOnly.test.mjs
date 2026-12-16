/** ファイル概要: 模型専用起動、表示切替、50%遮蔽の境界を確認する。 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { hideStationForCoverage } from "../js/occlusionRule.js";

test("station remains visible below half and hides at half or more", () => {
  assert.equal(hideStationForCoverage(49, 100), false);
  assert.equal(hideStationForCoverage(50, 100), true);
  assert.equal(hideStationForCoverage(100, 100), true);
  assert.equal(hideStationForCoverage(0, 0), false);
  assert.equal(hideStationForCoverage(NaN, 100), false);
});
test("focused model startup adds the period-filtered people demo without opening legacy panels", async () => {
  const js = await readFile(new URL("../js/modelOnly.js", import.meta.url), "utf8");
  const controls = await readFile(new URL("../js/peoplePeriodControls.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(js, /createPeopleDemo/);
  assert.doesNotMatch(js, /createPlaceRegionRings/);
  assert.match(js, /createTerrace2dView/);
  assert.match(js, /createImpressionCloud/);
  assert.match(js, /bindPeoplePeriodControls/);
  assert.match(js, /loadTerraceObservations/);
  assert.match(controls, /filterTerraceObservations/);
  assert.match(controls, /impressionCloud\.update\(selected\)/);
  assert.match(controls, /advancePeriodPlayback/);
  assert.doesNotMatch(js, /createStationContext|createStationMonitor|bindToolbar/);
  assert.match(js, /stationOcclusion: true/);
  assert.match(html, /class="model-only"/);
  assert.match(html, /data-map-view="3d"/);
  assert.match(html, /data-map-view="2d"/);
  for (const period of ["0", "1", "2"]) assert.match(html, new RegExp(`data-people-period="${period}"`));
  const css = await readFile(new URL("../style.css", import.meta.url), "utf8");
  assert.doesNotMatch(css.match(/\.people-period-control \{[^}]+\}/)[0], /border|background|box-shadow/);
  assert.match(html, /data-map-view="sankey" aria-label="サンキー図" aria-pressed="false"/);
  assert.match(js, /createTerraceSankey/);
  assert.match(html, /import\("\.\/js\/sankeyPage\.js/);
  const sankeyPage = await readFile(new URL("../js/sankeyPage.js", import.meta.url), "utf8");
  assert.doesNotMatch(sankeyPage, /loadTerraceModel|createTerraceView|createPeopleDemo/);
});

test("startup exposes download and local preparation as distinct stages", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const model = await readFile(new URL("../js/model.js", import.meta.url), "utf8");
  const startup = await readFile(new URL("../js/modelOnly.js", import.meta.url), "utf8");
  const controls = await readFile(new URL("../js/peoplePeriodControls.js", import.meta.url), "utf8");
  assert.deepEqual([...html.matchAll(/data-load-stage="([^"]+)"/g)].map(([, stage]) => stage),
    ["startup", "download", "decode", "layers", "records", "details", "draw"]);
  assert.match(html, /<progress id="load-progress" max="100" value="0"/);
  assert.doesNotMatch(html, /load-weight|全体への配分/);
  assert.match(model, /loadAsync\(url, onProgress\);\s*await onStage\("decode"\);\s*gltf = await loader\.parseAsync[\s\S]+?await onStage\("layers"\)/);
  assert.match(controls, /renderPeriod\(true, initial\)/);
  assert.match(controls, /people\.waitForTextures\(\(done, total\)/);
  assert.match(startup, /await selectMode\("sankey"\);[\s\S]+?view\.onRender\([\s\S]+?loading\.hidden = true/);
});

test("records start before the model load and the 2D layer is imported only by its preparation path", async () => {
  const startup = await readFile(new URL("../js/modelOnly.js", import.meta.url), "utf8");
  assert.match(startup, /const recordsReady = loadTerraceObservations\(reportRecords, \{ includeSurvey: true \}\)[\s\S]+?await loadTerraceModel\([\s\S]+?await recordsReady;/);
  assert.doesNotMatch(startup, /from "\.\/(?:activityMeshLayer|terraceTopAppearance|terraceInspection|terrace2dView)\.js/);
  assert.match(startup, /overheadReady \?\?= import\("\.\/terrace2dView\.js/);
  assert.match(startup, /if \(mode === "2d" && !overhead\) \{[\s\S]+?await Promise.all\(\[afterPaint\(\), prepareOverhead\(\)\]\)/);
});

test("the initial 3D choice is read from its button, never the app container", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const startup = await readFile(new URL("../js/modelOnly.js", import.meta.url), "utf8");
  assert.match(html, /<button[^>]*data-map-view="3d"[^>]*aria-pressed="true"/);
  assert.match(startup, /const startIn3d = toolbar\.querySelector\('button\[data-map-view="3d"\]'\)\.getAttribute\("aria-pressed"\) === "true"/);
});

test("research navigation links the time cube and Sankey diagram", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /class="model-mode-tools"/);
  assert.ok(html.indexOf('class="model-screen-navigation"') < html.indexOf('class="model-view-switch"'));
  assert.match(html, /href="\.\.\/space-time-cube\/" aria-label="タイムキューブ">タイムキューブ<\/a>[\s\S]*?id="terrace-language-toggle"/);
  assert.match(html, /data-map-view="3d" aria-label="3D地図"[^>]*data-tooltip="3D地図"><i/);
  assert.match(html, /data-map-view="2d" aria-label="上からの2D地図"[^>]*data-tooltip="上からの2D地図"><i/);
  assert.doesNotMatch(html, /aria-current="page"/);
  assert.doesNotMatch(html, /href="\.\.\/statistics\//);
  assert.match(html, /class="model-view-switch"[^>]*inert[^>]*display: none/);
  const cube = await readFile(new URL("../../space-time-cube/index.html", import.meta.url), "utf8");
  assert.match(cube, /href="\.\.\/terrace-visualization\/" aria-label="サンキー図"[^>]*>サンキー図<\/a>[\s\S]*?id="language-toggle"/);
  assert.doesNotMatch(cube, /href="\.\.\/statistics\//);
  const startup = await readFile(new URL("../js/modelOnly.js", import.meta.url), "utf8");
  assert.match(startup, /await selectMode\("sankey"\);/);
});
