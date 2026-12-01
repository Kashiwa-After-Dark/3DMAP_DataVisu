/** ファイル概要: テラス模型、時間帯別の人型、2D行動メッシュとサンキー図を起動する。 */
import { createTerraceView } from "./mapView.js?v=20261129-night1";
import { loadTerraceModel } from "./model.js?v=20261202-clear-route1";
import { bindModelViewSwitch } from "./modelViewSwitch.js?v=20261126-guide1";
import { createPeopleDemo } from "./peopleDemo.js?v=20261129-prewarm1";
import { createFigureFactory } from "./peopleFigure.js?v=20261129-prewarm1";
import { createDeckRouteLayer } from "./deckRouteLayer.js?v=20261202-grain-flow1";
import { bindPeoplePeriodControls } from "./peoplePeriodControls.js?v=20261201-dial-label1";
import { createImpressionCloud, prewarmImpressionFont } from "./impressionCloud.js?v=20261129-prewarm1";
import { loadTerraceObservations } from "./observationData.js?v=20261201-sankey-scope1";
import { buildPlaceCatalog } from "./placeSummaryModel.js";
import { createTerraceSankey } from "./terraceSankey.js?v=20261201-sankey-overview-scope1";
import { bindTerraceGuide } from "./terraceGuide.js?v=20261129-guide-research1";
import { buildTerraceGuide } from "./terraceGuideModel.js?v=20261129-guide-research1";
import { createLoadingProgress } from "./loadingProgress.js?v=20261128-load-progress1";

const loading = document.querySelector("#load-state");
const message = document.querySelector("#load-message");
const stages = new Map([...loading.querySelectorAll("[data-load-stage]")].map((row) => [row.dataset.loadStage, row]));
const progress = loading.querySelector("#load-progress");
const percent = loading.querySelector("#load-percent");
const recordProgress = createLoadingProgress();
let currentStage = stages.get("startup");
const afterPaint = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
function updateStage(row, fraction, detail) {
  if (loading.classList.contains("is-error")) return;
  const result = recordProgress(row.dataset.loadStage, fraction);
  progress.value = result.overall;
  percent.textContent = `${result.overall}%`;
  const stagePercent = row.querySelector(".load-stage-percent");
  stagePercent.textContent = `${result.percent}%`;
  if (detail) {
    row.dataset.detail = detail;
    stagePercent.title = detail;
    if (row === currentStage && message.textContent !== detail) message.textContent = detail;
  }
}
function updateProgress(fraction = 0, detail) {
  updateStage(currentStage, fraction, detail);
}
async function showProgress(fraction, detail) {
  updateProgress(fraction, detail);
  await afterPaint();
}
function completeStage(row = currentStage) {
  updateStage(row, 1);
  row.removeAttribute("aria-current");
  row.dataset.status = "done";
}
async function showStage(key, detail) {
  completeStage();
  currentStage = stages.get(key);
  currentStage.setAttribute("aria-current", "step");
  await showProgress(0, detail ?? currentStage.querySelector("span").textContent + "中");
}
function reportTransfer(event) {
  if (event.lengthComputable && event.total > 0) {
    updateProgress(Math.min(1, event.loaded / event.total));
  } else {
    updateProgress(0, "3D模型を受信中・全体サイズ未取得");
  }
}
try {
  updateProgress(0.5, "画面の起動・描画環境を準備中");
  const recordsStage = stages.get("records");
  const reportRecords = (fraction, detail) => updateStage(recordsStage, fraction, detail);
  recordsStage.dataset.status = "working";
  reportRecords(0, "観察データのAPI応答待ち");
  const recordsReady = loadTerraceObservations(reportRecords, { includeSurvey: true }).then(({ records, surveyRecords }) => {
    prewarmImpressionFont(records);
    reportRecords(0.8, `観察記録 ${records.length}件・場所を整理中`);
    const catalog = buildPlaceCatalog(records);
    reportRecords(1, `観察記録 ${records.length}件を準備済み`);
    completeStage(recordsStage);
    return { records, catalog, surveyRecords };
  });
  // The request can fail before the model finishes; handle it at the join below.
  recordsReady.catch(() => {});

  const canvas = document.querySelector("#map");
  const toolbar = document.querySelector(".model-mode-tools");
  const prepareStatus = document.querySelector("#prepare-2d");
  const app = document.querySelector(".model-only");
  app.dataset.mapView = "3d";
  let periodControls = null;
  let overhead = null, overheadReady = null, modeRevision = 0;
  let deckRoute = null;
  let walkthrough, modeReady;
  const view = createTerraceView(canvas, (mode) => {
    overhead?.appearance.setVisible(mode === "2d");
    if (deckRoute) deckRoute.visible = mode === "3d";
    app.dataset.mapView = mode;
    modeReady = periodControls?.setMode(mode);
  }, { zoomLocked: true, returnAngle: true, night: true });
  const figures = createFigureFactory(() => view.invalidate());
  figures.preload();
  await showStage("download");
  const model = await loadTerraceModel(view.scene, reportTransfer, {
    stationOcclusion: true, onStage: showStage, onStageProgress: showProgress,
  });
  view.setBounds(model.bounds, model.tourBounds, model.deckBounds, model.topDownBounds);
  view.onBeforeRender(model.updateForCamera);
  await showProgress(0.72, "3Dルートと表示操作を準備中");
  const startIn3d = toolbar.querySelector('button[data-map-view="3d"]').getAttribute("aria-pressed") === "true";
  deckRoute = createDeckRouteLayer(view, model);
  deckRoute.visible = startIn3d;
  const people = createPeopleDemo({ view, model, factory: figures });
  const impressionCloud = createImpressionCloud(view, model, canvas, [toolbar, document.querySelector(".people-period-control")]);
  const sankey = createTerraceSankey(document.querySelector("#terrace-sankey"));
  if (recordsStage.dataset.status !== "done") await showStage("records", recordsStage.dataset.detail);
  const { records, catalog, surveyRecords } = await recordsReady;
  await showStage("details", "人物の歩行経路と配置を準備中");

  function prepareOverhead() {
    overheadReady ??= import("./terrace2dView.js?v=20261128-parallel1").then(({ createTerrace2dView }) => {
      overhead = createTerrace2dView(view, model, canvas, records);
    }).catch((error) => { overheadReady = null; throw error; });
    return overheadReady;
  }
  const selectMode = bindModelViewSwitch(async (mode) => {
    const revision = ++modeRevision;
    prepareStatus.hidden = true;
    if (mode === "2d" && !overhead) {
      prepareStatus.textContent = "2D地図を準備中";
      prepareStatus.hidden = false;
      try {
        await Promise.all([afterPaint(), prepareOverhead()]);
      } catch (error) {
        if (revision !== modeRevision) return false;
        console.error("Terrace 2D preparation failed", error);
        await selectMode(app.dataset.mapView);
        prepareStatus.textContent = "2D地図を準備できませんでした。もう一度お試しください。";
        prepareStatus.hidden = false;
        return false;
      }
      if (revision !== modeRevision) return false;
    }
    if (mode === "sankey") {
      if (deckRoute) deckRoute.visible = false;
      overhead?.appearance.setVisible(false);
      app.dataset.mapView = mode;
      return periodControls.setMode(mode);
    }
    view.setMode(mode);
    prepareStatus.hidden = true;
    return modeReady;
  }, () => walkthrough?.close());
  periodControls = bindPeoplePeriodControls({
    people,
    impressionCloud,
    getOverhead: () => overhead,
    sankey,
    records,
    catalog,
    surveyRecords,
    onDetailsProgress: updateProgress,
    onManualChange: () => walkthrough?.close(),
  });
  if (!startIn3d) await selectMode("2d");
  else await periodControls.setMode("3d", true);
  await showProgress(0.94, "初回表示の素材を準備済み・解説を準備中");
  const guide = buildTerraceGuide(records, catalog);
  walkthrough = bindTerraceGuide({ guide, app, view, canvas, getAnchor: impressionCloud.getAnchor,
    sankey, periods: periodControls, selectMode });
  await showStage("draw", "表示内容を準備済み・最初の描画を待機中");
  await new Promise((resolve) => {
    const unsubscribe = view.onRender(() => { unsubscribe(); resolve(); });
    view.invalidate();
  });
  completeStage();
  message.textContent = "読み込み完了";
  await afterPaint();
  loading.hidden = true;
  toolbar.hidden = false;
  view.onAnimate(periodControls.animate);
} catch (error) {
  console.error("Terrace model initialization failed", error);
  currentStage.dataset.status = "failed";
  loading.classList.add("is-error");
  loading.querySelector("h1").textContent = "テラスを開けませんでした";
  message.textContent = currentStage.querySelector("span").textContent + "に失敗しました。";
  loading.querySelector("#retry").hidden = false;
}
