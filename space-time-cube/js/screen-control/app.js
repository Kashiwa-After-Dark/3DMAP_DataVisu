import { cubeEmotionLegend, cubeEmotionTags } from "../filters/emotions/emotion-filter.js?v=marker-emotions1";
/**
 * ファイル概要: スペースタイムキューブ画面を起動し、全機能と描画更新を連携する中心ファイルである。
 */
import * as THREE from "three";
import {
  CAMERA_MODES,
  CATEGORY_STYLES,
  DEFAULT_CATEGORY,
  GRAFFITI_OFFSET_SLOTS,
  INITIAL_CENTER_GEO,
  MAP_BLUE_COLOR,
  PLAYBACK_DURATION_SECONDS,
  ROUTE_BASE_COLOR,
  TIME_AXIS_HEIGHT,
  TIME_BASE_Y,
  TIME_END_HOUR,
  TIME_START_HOUR,
} from "./settings.js?v=brighter-blue-frame1";
import { PUBLIC_SURVEY_DATE, ROUTE_SOURCES } from "../../../backend/surveyConfig.js?v=20261025-01";
import { cubeActivityLegend, cubeActivityTags } from "../filters/activities/activity-filter.js?v=api-tags1";
import { createLegendFilter } from "../filters/filter-panel.js?v=research-docked1";
import { createSpeedDial } from "../timeline/instruments.js?v=speed-dial1";
import { create2DMapController } from "./map-2d.js?v=20260809-31";
import { createMemoTopDownView } from "../data-display/memo-top-down-view.js?v=20261117-orbit2";
import { applyPerspectiveCameraConstraints } from "./camera.js?v=20260809-02";
import { createCoordinateConnector } from "../data-display/coordinate-connector.js?v=20260726-02";
import { createTimelineKeyboard } from "../timeline/timeline-keyboard.js?v=segment-clock1";
import { createTimelineRange } from "../timeline/timeline-range.js?v=research-range1";
import { createRouteSelection } from "../data-display/route-selection.js?v=20260801-04";
import { countNearbyRouteRecords } from "../data-display/route-density.js";
import { createPanelStorage } from "../header-footer/panel-storage.js?v=20261123-card-deck-reset1";
import { createTaskbarVisibility } from "../header-footer/taskbar-visibility.js?v=20260801-02";
import { createMarkerDisplayMode } from "../filters/filter-display-mode.js?v=research-docked1";
import { formatTime } from "../shared/formatters.js";
import { getTimeRange, loadRouteDataset } from "../../../backend/routeData.js?v=cube-api-tags1";
import { fetchPublicRouteHistory } from "../../../backend/publicRouteApi.js?v=20261029-db1";
import { createLapObservationLayer, nextLapPlaybackStep, recordedPeopleCount } from "../lap-observation-layer.js?v=lap-data-in-front1";
import { createMapDisplay } from "./map-display.js?v=subdued-grid1";
import { makeAxisLabel, makeGraffitiStamp } from "../data-display/markers.js?v=20261029-perf1";
import { renderMemoPanel, scrollMemoItemVertically } from "../data-display/memo-panel.js?v=filter-deck1";
import { createLanguageMode, translateDataText } from "../language-mode/language-mode.js?v=research-language1";
import { getObservationVisual } from "../../../backend/visualEncoding.js?v=20261029-db2";
import { createMemoFilterCache } from "../data-display/memo-filter-cache.js?v=20261029-perf1";
import { createPlaybackCadence } from "../timeline/playback-cadence.js?v=20261029-perf1";
import { getMapPixelRatio } from "./render-quality.js?v=20261029-perf1";

const [initialDataset, recordedCounts] = await Promise.all([
  loadRouteDataset(ROUTE_SOURCES),
  fetchPublicRouteHistory().then(({ memos }) => new Map(memos
    .filter((record) => record.observationId != null)
    .map((record) => [record.observationId, recordedPeopleCount(record)])))
    .catch(() => new Map()),
]);
const GPX_FILES = initialDataset.sources;
const canvas = document.querySelector("#scene");
const playToggle = document.querySelector("#play-toggle");
const timelinePanel = document.querySelector(".timeline");
const timelineMinimize = document.querySelector("#timeline-minimize");
const timeSlider = document.querySelector("#time-slider");
const timeRangeStart = document.querySelector("#time-range-start");
const timeRangeSelection = document.querySelector(".time-range-selection");
const timeReadout = document.querySelector("#time-readout");
const speedSlider = document.querySelector("#speed-slider");
const timeLaneElements = [...document.querySelectorAll("[data-time-lane]")];
const timeLaneFills = timeLaneElements.map((lane) => [...lane.querySelectorAll("[data-time-gauge-fill]")]);
const timeEventMarkerLanes = new Map(
  [...document.querySelectorAll("[data-time-event-markers]")]
    .map((element) => [element.dataset.timeEventMarkers, element]),
);
const memoList = document.querySelector("#memo-list");
const memoPanel = document.querySelector("#memo-panel");
const memoPanelStorage = document.querySelector("#memo-panel-storage");
const memoScrollViewport = document.querySelector("#memo-scroll-viewport");
const legendFilterRoot = document.querySelector("#legend-filter");
const routeSummaryRoot = document.querySelector("#route-summary");
const siteResetButton = document.querySelector("#site-reset");
const topTaskbar = document.querySelector(".top-taskbar");
const bottomTaskbar = document.querySelector(".data-code-guide");
const languageToggle = document.querySelector("#language-toggle");
const sourcesById = new Map(GPX_FILES.map((source) => [source.id, source]));

const mapDisplay = createMapDisplay(canvas);
const {
  renderer,
  scene,
  perspectiveCamera,
  orthographicCamera,
  controls,
  mapGroup,
  gpxGroup,
  groundGrid,
  bounds,
  modelCenter,
  modelSize,
  raycaster,
  pointer,
  loadModel,
  geoToWorld,
} = mapDisplay;
let activeCamera = perspectiveCamera;
let viewMode = "3d";
let cameraMode = "free";
let cameraState = null;
let trackPoints = [];
let routeTracks = [];
let memoPoints = [];
const conventionalMarkers = new THREE.Group();
gpxGroup.add(conventionalMarkers);
let lapLayer = null;
let lapMode = false;
let memosBySource = new Map();
let activeMemo = null;
let hoveredMemo = null;
let hoveredRouteLine = null;
let hoverSuppressedMemo = null;
let selectionHaloTexture = null;
let legendFilter = null;
let elapsedRouteLines = [];
let elapsedCurtains = [];
let playStartMs = 0;
let playStartOffset = 0;
let playbackStopOffset = 0;
let isPlaying = false;
let playbackEnded = false;
let returnToDefaultViewOnPlay = false;
let timelineStart = 0;
let timelineEnd = 0;
let playbackScale = 1;
let playbackRate = 1;
let lastFrameMs = performance.now();
let iconPointerDown = null;
let activeTimeSpacePeriodIndex = -2;
let currentLanguage = "ja";
let markerVisualMode = "attribute";
let markerDisplayModeController = null;
let timeAxisLevels = [];
const memoFilterCache = createMemoFilterCache(() => memoPoints, memoMatchesFilters);
const playbackCadence = createPlaybackCadence();
const followTarget = new THREE.Vector3();
const followDirection = new THREE.Vector3(1, 0, 0);
const map2d = create2DMapController({
  canvas,
  camera: orthographicCamera,
  controls,
  timeAxisHeight: TIME_AXIS_HEIGHT,
});
const memoTopDownView = createMemoTopDownView({
  camera: perspectiveCamera,
  controls,
});
const coordinateConnector = createCoordinateConnector();
const routeSelection = createRouteSelection({
  root: routeSummaryRoot,
  sources: GPX_FILES,
  categories: CATEGORY_STYLES,
  getMemos: (sourceId) => memosBySource.get(sourceId) || [],
});
const speedDial = createSpeedDial(speedSlider, setPlaybackRate);
const timelineRange = createTimelineRange({
  endSlider: timeSlider,
  startSlider: timeRangeStart,
  selection: timeRangeSelection,
  onChange: ({ end }) => {
    stopPlayback({ ended: end >= Number(timeSlider.max) });
    updateTimeline(end);
  },
});
const memoStorage = createPanelStorage({
  panel: memoPanel,
  button: memoPanelStorage,
  content: memoScrollViewport,
});
createTaskbarVisibility({ bars: [topTaskbar] });
new ResizeObserver(() => {
  document.body.style.setProperty("--research-footer-height", `${bottomTaskbar.offsetHeight}px`);
}).observe(bottomTaskbar);
createLanguageMode({
  button: languageToggle,
  root: document.querySelector("#app"),
  onChange: (language) => {
    currentLanguage = language;
    const sankeyLink = document.querySelector("#terrace-link");
    const label = language === "en" ? "Sankey diagram" : "サンキー図";
    sankeyLink.href = `../terrace-visualization/?lang=${language}`;
    sankeyLink.textContent = label;
    sankeyLink.setAttribute("aria-label", label);
    sankeyLink.title = label;
    if (memoPoints.length) {
      updateTimeline(timelineRange.getEndSeconds());
      if (activeMemo) revealSelectedMemoCard();
    }
  },
});

speedDial.update(playbackRate);

loadModel(() => {
  fitCameraToModel();
  loadGpx();
});

playToggle.addEventListener("click", togglePlayback);
siteResetButton.addEventListener("click", () => window.location.reload());
timelineMinimize.addEventListener("click", toggleTimelineStorage);
createTimelineKeyboard({
  getCurrentSeconds: () => timelineRange.getEndSeconds(),
  getMaxSeconds: () => timelineRange.getWindowEnd(),
  onTogglePlayback: togglePlayback,
  onSeek: (seconds, options) => {
    stopPlayback(options);
    updateTimeline(seconds);
  },
});
canvas.addEventListener("pointerdown", startIconSelection);
canvas.addEventListener("pointerup", finishIconSelection);
canvas.addEventListener("pointercancel", cancelIconSelection);
canvas.addEventListener("pointermove", updateIconCursor);
canvas.addEventListener("pointerleave", cancelIconSelection);
window.addEventListener("resize", resize);

resize();
animate();

for (const [id, compare] of [["cube-overview", false], ["cube-fieldwork", true]]) {
  document.getElementById(id)?.addEventListener("click", () => {
    if (lapMode === compare) return;
    lapMode = compare;
    document.querySelector("#lap-count-guide").hidden = !compare;
    conventionalMarkers.visible = !compare;
    lapLayer?.setVisible(compare);
    for (const [key, selected] of [["cube-overview", !compare], ["cube-fieldwork", compare]]) {
      const button = document.getElementById(key);
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-pressed", String(selected));
    }
    if (lapLayer) {
      updateTimeline(timelineRange.getEndSeconds(), { refreshOnly: true });
    }
  });
}

function fitCameraToModel() {
  mapGroup.updateWorldMatrix(true, true);
  bounds.setFromObject(mapGroup);
  bounds.getCenter(modelCenter);
  bounds.getSize(modelSize);

  const sphere = bounds.getBoundingSphere(new THREE.Sphere());
  const maxSize = Math.max(modelSize.x, modelSize.y, modelSize.z, 120);
  const fov = THREE.MathUtils.degToRad(perspectiveCamera.fov);
  const distance = (sphere.radius / Math.tan(fov / 2)) * 0.52;
  const focus = geoToWorld(INITIAL_CENTER_GEO);
  focus.y = modelCenter.y + modelSize.y * 0.08;

  cameraState = { distance, focus, maxSize };
  positionDefaultPerspectiveCamera(distance, focus);
  perspectiveCamera.near = Math.max(distance / 2000, 0.1);
  perspectiveCamera.far = distance * 6;
  perspectiveCamera.updateProjectionMatrix();
  applyPerspectiveCameraConstraints(controls, distance);

  groundGrid.position.set(modelCenter.x, -0.04, modelCenter.z);
  groundGrid.scale.setScalar(Math.max(maxSize / 900, 1));

  controls.update();
}

function setViewMode(nextMode) {
  if (!cameraState) return;

  memoTopDownView.deactivate();
  viewMode = nextMode;

  if (viewMode === "2d") {
    cameraMode = "free";
    syncCameraModeUi();
    activeCamera = map2d.activate(cameraState);
  } else {
    map2d.deactivate();
    cameraMode = "free";
    syncCameraModeUi();
    setPerspectiveView();
  }
}

function setCameraMode(nextMode) {
  if (!CAMERA_MODES[nextMode] || !cameraState) return;

  if (viewMode !== "3d") {
    setViewMode("3d");
  }

  cameraMode = nextMode;
  syncCameraModeUi();

  if (cameraMode === "free") {
    controls.enabled = true;
    setPerspectiveView();
    return;
  }

  activeCamera = perspectiveCamera;
  controls.object = perspectiveCamera;
  controls.enabled = false;
  followTarget.copy(controls.target);
  const direction = new THREE.Vector3();
  perspectiveCamera.getWorldDirection(direction);
  direction.y = 0;
  if (direction.lengthSq() > 0.001) followDirection.copy(direction.normalize());

  const config = CAMERA_MODES[cameraMode];
  perspectiveCamera.fov = config.fov;
  perspectiveCamera.near = 0.1;
  perspectiveCamera.far = Math.max(cameraState.distance * 10, 2000);
  perspectiveCamera.up.set(0, 1, 0);
  perspectiveCamera.updateProjectionMatrix();
}

function syncCameraModeUi() {
  updateCameraVisualDensity();
}

function updateCameraVisualDensity() {
  const config = CAMERA_MODES[cameraMode];
  for (const memo of memoPoints) {
    syncMemoMarkerScale(memo);
  }
  for (const { curtain } of elapsedCurtains) {
    const opacity = THREE.MathUtils.clamp(config.curtainOpacity ?? 0.2, 0.1, 0.3);
    const materials = Array.isArray(curtain.material) ? curtain.material : [curtain.material];
    materials[0].opacity = opacity;
    if (materials[1]) materials[1].opacity = opacity * 0.22;
  }
}

function syncMemoMarkerScale(memo, isRecent = memo.marker?.userData.isRecent ?? false) {
  const stamp = memo.marker?.userData.stamp;
  const baseScale = stamp?.userData.baseScale;
  if (!stamp || !baseScale) return;
  memo.marker.userData.isRecent = isRecent;
  const cameraScale = CAMERA_MODES[cameraMode].stampScale ?? 1;
  const selectionScale = memo === activeMemo ? 1.2 : 1;
  stamp.scale.copy(baseScale).multiplyScalar(cameraScale * selectionScale);
}

function setPerspectiveView() {
  const { distance, focus } = cameraState;

  activeCamera = perspectiveCamera;
  controls.object = activeCamera;
  controls.enabled = true;
  perspectiveCamera.fov = 45;
  positionDefaultPerspectiveCamera(distance, focus);
  perspectiveCamera.up.set(0, 1, 0);
  perspectiveCamera.near = Math.max(distance / 2000, 0.1);
  perspectiveCamera.far = distance * 6;
  perspectiveCamera.updateProjectionMatrix();

  controls.enableRotate = true;
  controls.enablePan = true;
  applyPerspectiveCameraConstraints(controls, distance);
  controls.update();
}

function positionDefaultPerspectiveCamera(distance, focus) {
  perspectiveCamera.position.set(
    focus.x + distance * 0.24,
    focus.y + distance * 0.52,
    focus.z + distance * 0.88,
  );
  controls.target.set(focus.x, focus.y - distance * 0.13, focus.z);
}

async function loadGpx() {
  const dataset = initialDataset;
  console.info(`Route data source: ${dataset.source}`);
  dataset.errors.forEach((error) => console.error(error));
  if (dataset.unmatchedSourceFilenames.length) {
    console.warn("Unconfigured API sources:", dataset.unmatchedSourceFilenames);
  }
  routeTracks = dataset.tracks;
  trackPoints = routeTracks.flatMap((track) => track.points).sort((a, b) => a.time - b.time);
  memoPoints = dataset.memos;
  memosBySource = new Map(
    GPX_FILES.map((source) => [source.id, memoPoints.filter((memo) => memo.sourceId === source.id)]),
  );

  if (!trackPoints.length && !memoPoints.length) {
    const emptyMessage = document.createElement("p");
    emptyMessage.className = "memo-list__empty";
    emptyMessage.textContent = `${PUBLIC_SURVEY_DATE}の公開データはまだ表示できません`;
    memoList.replaceChildren(emptyMessage);
    playToggle.disabled = true;
    timeSlider.disabled = true;
    timeRangeStart.disabled = true;
    return;
  }

  const activeLanes = new Set(GPX_FILES.map((source) => source.lane));
  for (const lane of timeLaneElements) lane.style.display = activeLanes.has(lane.dataset.timeLane) ? '' : 'none';
  document.querySelector('.time-lanes').style.gridTemplateRows = `repeat(${Math.max(activeLanes.size, 1)}, minmax(0, 1fr))`;

  await document.fonts?.load("700 24px Ubuntu");

  ({ start: timelineStart, end: timelineEnd } = getTimeRange(Date.parse(`${PUBLIC_SURVEY_DATE}T18:00:00+09:00`)));
  lapLayer = createLapObservationLayer({
    parent: gpxGroup, tracks: routeTracks, memos: memoPoints, project: geoToWorld,
    start: timelineStart, end: timelineEnd, heightForTime: timeToHeight,
    getCount: (memo) => recordedCounts.get(memo.id) ?? null,
  });
  lapLayer.setVisible(lapMode);
  timeSlider.max = String(Math.round((timelineEnd - timelineStart) / 1000));
  timelineRange.setMax(Number(timeSlider.max));
  timelineRange.configureWindow(0, Number(timeSlider.max));
  playbackScale = Number(timeSlider.max) / PLAYBACK_DURATION_SECONDS;

  addRouteLines();
  addTimeAxis();
  addMemoPins();
  const activityEntries = cubeActivityLegend(memoPoints);
  legendFilter = createLegendFilter({
    activityEntries,
    root: legendFilterRoot,
    categories: CATEGORY_STYLES,
    sources: GPX_FILES,
    onChange: applyFilters,
    onSourcesReset: () => {
      markerDisplayModeController?.resetFilters({ notify: false });
      setHighlightedTimeSegments([0, 1, 2]);
    },
  });
  markerDisplayModeController = createMarkerDisplayMode({
    activityEntries,
    root: legendFilter.displayModeRoot,
    tabs: legendFilter.displayModeTabs,
    emotionGroups: cubeEmotionLegend(memoPoints.filter((memo) => memo.isPeople)),
    onChange: (mode) => {
      markerVisualMode = mode;
      refreshObservationVisuals();
    },
    onFilterChange: (mode, selectedIds) => {
      legendFilter.setVisualCategories(mode, selectedIds);
      refreshObservationVisuals();
    },
  });
  applyFilters();
  legendFilter.updateCount(memoPoints);
  renderTimelineMarkers();
  updateCameraVisualDensity();
  focusCameraOnRoute();
  if (!lapMode) updateTimeline(0);
  playToggle.disabled = false;
  if (lapMode) {
    const start = timelineRange.resetPlayback();
    startPlayback({ preserveView: true });
    updateTimeline(start, { playback: true });
  } else {
    togglePlayback();
  }
}

function addRouteLines() {
  elapsedRouteLines = [];
  elapsedCurtains = [];

  const routeDensities = routeTracks.map(({ points, sourceId }) =>
    countNearbyRouteRecords(points, memosBySource.get(sourceId) ?? []));
  const maximumDensity = routeDensities.reduce((maximum, densities) =>
    densities.reduce((highest, count) => Math.max(highest, count), maximum), 1);
  for (const [routeIndex, track] of routeTracks.entries()) {
    const positions = [];
    const colors = [];
    const baseColors = [];
    const alpha = routeDensities[routeIndex].map((count) => 0.25 + 0.75 * Math.sqrt(count / maximumDensity));
    for (const [index, point] of track.points.entries()) {
      const world = geoToWorld(point);
      positions.push(world.x, timeToHeight(point.time), world.z);
      colors.push(...getRouteColor(point.time, track.sourceId).toArray(), alpha[index]);
      baseColors.push(1, 1, 1, alpha[index]);
    }

    const routeGeometry = new THREE.BufferGeometry();
    routeGeometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    routeGeometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
    const baseGeometry = routeGeometry.clone();
    baseGeometry.setAttribute("color", new THREE.Float32BufferAttribute(baseColors, 4));

    const fullRouteLine = new THREE.Line(
      baseGeometry,
      new THREE.LineBasicMaterial({
        color: ROUTE_BASE_COLOR,
        vertexColors: true,
        transparent: true,
        opacity: 0.1,
        depthTest: false,
      }),
    );
    fullRouteLine.renderOrder = 20;
    fullRouteLine.userData.routeSourceId = track.sourceId;
    gpxGroup.add(fullRouteLine);

    const line = new THREE.Line(
      routeGeometry.clone(),
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.36,
        depthTest: false,
      }),
    );
    line.renderOrder = 21;
    line.userData.routeSourceId = track.sourceId;
    line.geometry.setDrawRange(0, 0);
    gpxGroup.add(line);
    const routeHead = createRouteHead();
    routeHead.userData.connector.userData.routeSourceId = track.sourceId;
    gpxGroup.add(routeHead);
    elapsedRouteLines.push({
      fullRouteLine,
      line,
      head: routeHead,
      points: track.points,
      sourceId: track.sourceId,
    });

    const curtainGeometry = createCurtainGeometry(track.points, track.sourceId, alpha);
    const curtainDepth = new THREE.Mesh(
      curtainGeometry,
      new THREE.MeshBasicMaterial({
        colorWrite: false,
        depthWrite: true,
        depthTest: true,
        side: THREE.DoubleSide,
      }),
    );
    const curtain = new THREE.Mesh(
      curtainGeometry,
      [
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.12,
          side: THREE.DoubleSide,
          depthWrite: false,
          depthTest: true,
          depthFunc: THREE.EqualDepth,
        }),
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.025,
          side: THREE.DoubleSide,
          depthWrite: false,
          depthTest: true,
          depthFunc: THREE.EqualDepth,
        }),
      ],
    );
    curtainDepth.renderOrder = 17;
    curtain.renderOrder = 18;
    curtain.geometry.setDrawRange(0, 0);
    gpxGroup.add(curtainDepth, curtain);
    elapsedCurtains.push({ curtain, curtainDepth, points: track.points, sourceId: track.sourceId });
  }
}

function createCurtainGeometry(points, sourceId, alpha) {
  const positions = [];
  const colors = [];

  for (let index = 0; index < points.length - 1; index += 1) {
    const first = geoToWorld(points[index]);
    const second = geoToWorld(points[index + 1]);
    const firstTop = new THREE.Vector3(first.x, timeToHeight(points[index].time), first.z);
    const secondTop = new THREE.Vector3(second.x, timeToHeight(points[index + 1].time), second.z);
    const firstBase = new THREE.Vector3(first.x, TIME_BASE_Y, first.z);
    const secondBase = new THREE.Vector3(second.x, TIME_BASE_Y, second.z);
    const firstColor = getRouteColor(points[index].time, sourceId);
    const secondColor = getRouteColor(points[index + 1].time, sourceId);
    const firstShadow = firstColor.clone().multiplyScalar(0.16);
    const secondShadow = secondColor.clone().multiplyScalar(0.16);

    pushCurtainVertex(positions, colors, firstBase, firstShadow, alpha[index]);
    pushCurtainVertex(positions, colors, firstTop, firstColor, alpha[index]);
    pushCurtainVertex(positions, colors, secondTop, secondColor, alpha[index + 1]);
    pushCurtainVertex(positions, colors, firstBase, firstShadow, alpha[index]);
    pushCurtainVertex(positions, colors, secondTop, secondColor, alpha[index + 1]);
    pushCurtainVertex(positions, colors, secondBase, secondShadow, alpha[index + 1]);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
  for (let index = 0; index < points.length - 1; index += 1) {
    geometry.addGroup(index * 6, 6, 0);
  }
  return geometry;
}

function pushCurtainVertex(positions, colors, point, color, alpha) {
  positions.push(point.x, point.y, point.z);
  colors.push(color.r, color.g, color.b, alpha);
}

function getRouteColor(time, sourceId) {
  const latestMemo = getRouteMemoAtTime(time, sourceId);
  const visual = latestMemo
    ? getCurrentObservationVisual(latestMemo)
    : CATEGORY_STYLES[DEFAULT_CATEGORY];
  const color = new THREE.Color(visual.color);
  if (latestMemo?.count) {
    const groupStrength = THREE.MathUtils.clamp(Math.log2(latestMemo.count + 1) / 8, 0, 0.22);
    color.lerp(new THREE.Color(0xffffff), groupStrength);
  }
  return color;
}

function createRouteHead() {
  const group = new THREE.Group();
  const connector = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
    new THREE.LineBasicMaterial({
      color: MAP_BLUE_COLOR,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    }),
  );
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(1.8, 16, 10),
    new THREE.MeshBasicMaterial({
      color: MAP_BLUE_COLOR,
      depthTest: false,
    }),
  );
  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(4.8, 16, 10),
    new THREE.MeshBasicMaterial({
      color: MAP_BLUE_COLOR,
      transparent: true,
      opacity: 0.2,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  connector.renderOrder = 33;
  core.renderOrder = 35;
  glow.renderOrder = 34;
  group.userData.connector = connector;
  group.visible = false;
  group.add(connector, glow, core);
  return group;
}

function getRouteMemoAtTime(time, sourceId) {
  let latestMemo = null;
  for (const memo of memosBySource.get(sourceId) || []) {
    if (memo.time > time) break;
    latestMemo = memo;
  }
  return latestMemo;
}

function updateCurtainFilterStyles() {
  const mutedColor = new THREE.Color(0x94a3b8);

  for (const { curtain, points, sourceId } of elapsedCurtains) {
    const geometry = curtain.geometry;
    const colors = geometry.getAttribute("color");
    geometry.clearGroups();

    for (let index = 0; index < points.length - 1; index += 1) {
      const firstTime = points[index].time;
      const secondTime = points[index + 1].time;
      const midpointTime = firstTime + (secondTime - firstTime) * 0.5;
      const sectionMatches = routeSectionMatchesFilters(midpointTime, sourceId);
      const firstColor = routeSectionMatchesFilters(firstTime, sourceId)
        ? getRouteColor(firstTime, sourceId)
        : mutedColor.clone();
      const secondColor = routeSectionMatchesFilters(secondTime, sourceId)
        ? getRouteColor(secondTime, sourceId)
        : mutedColor.clone();
      const firstShadow = firstColor.clone().multiplyScalar(0.16);
      const secondShadow = secondColor.clone().multiplyScalar(0.16);
      const offset = index * 6;

      setCurtainColor(colors, offset, firstShadow);
      setCurtainColor(colors, offset + 1, firstColor);
      setCurtainColor(colors, offset + 2, secondColor);
      setCurtainColor(colors, offset + 3, firstShadow);
      setCurtainColor(colors, offset + 4, secondColor);
      setCurtainColor(colors, offset + 5, secondShadow);
      geometry.addGroup(offset, 6, sectionMatches ? 0 : 1);
    }
    colors.needsUpdate = true;
  }
}

function routeSectionMatchesFilters(time, sourceId) {
  if (!legendFilter) return true;
  const memo = getRouteMemoAtTime(time, sourceId);
  if (memo) return memoMatchesFilters(memo);
  return legendFilter.state.ageCategories.has(DEFAULT_CATEGORY) && sourceIsVisible(sourceId);
}

function setCurtainColor(attribute, index, color) {
  attribute.setXYZ(index, color.r, color.g, color.b);
}

function addTimeAxis() {
  activeTimeSpacePeriodIndex = -2;
  timeAxisLevels = [];
  const routeBounds = new THREE.Box3();
  const spatialPoints = [...trackPoints, ...memoPoints.filter((memo) => memo.hasLocation)];
  if (!spatialPoints.length) return;
  for (const point of spatialPoints) {
    routeBounds.expandByPoint(geoToWorld(point));
  }

  const size = routeBounds.getSize(new THREE.Vector3());
  const padding = Math.max(Math.min(Math.max(size.x, size.z) * 0.08, 24), 10);
  const minX = routeBounds.min.x - padding;
  const maxX = routeBounds.max.x + padding;
  const minZ = routeBounds.min.z - padding;
  const maxZ = routeBounds.max.z + padding;
  const frameMaterial = new THREE.LineBasicMaterial({
    color: MAP_BLUE_COLOR,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  const corners = [
    [minX, minZ],
    [maxX, minZ],
    [maxX, maxZ],
    [minX, maxZ],
  ];
  for (const [x, z] of corners) {
    const post = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(x, TIME_BASE_Y, z),
        new THREE.Vector3(x, TIME_BASE_Y + TIME_AXIS_HEIGHT, z),
      ]),
      frameMaterial,
    );
    post.renderOrder = 12;
    gpxGroup.add(post);
  }

  for (let hour = TIME_START_HOUR; hour <= TIME_END_HOUR; hour += 1) {
    const ratio = (hour - TIME_START_HOUR) / (TIME_END_HOUR - TIME_START_HOUR);
    const y = TIME_BASE_Y + ratio * TIME_AXIS_HEIGHT;
    const levelMaterial = frameMaterial.clone();
    const frame = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(minX, y, minZ),
        new THREE.Vector3(maxX, y, minZ),
        new THREE.Vector3(maxX, y, maxZ),
        new THREE.Vector3(minX, y, maxZ),
      ]),
      levelMaterial,
    );
    frame.renderOrder = 12;
    gpxGroup.add(frame);

    const label = makeAxisLabel(hour === 24 ? "24:00" : `${String(hour).padStart(2, "0")}:00`);
    label.position.set(minX - padding * 0.65, y, minZ);
    label.userData.baseScale = label.scale.clone();
    timeAxisLevels.push({ hour, frame, label });
    gpxGroup.add(label);
  }

  const title = makeAxisLabel("TIME (Z) · JST", true);
  title.position.set(minX, TIME_BASE_Y + TIME_AXIS_HEIGHT + 12, minZ);
  gpxGroup.add(title);
}

function focusCameraOnRoute() {
  const routeVisualBounds = new THREE.Box3();
  const spatialPoints = [...trackPoints, ...memoPoints.filter((memo) => memo.hasLocation)];
  if (!spatialPoints.length) return;
  for (const point of spatialPoints) {
    const world = geoToWorld(point);
    routeVisualBounds.expandByPoint(new THREE.Vector3(world.x, TIME_BASE_Y, world.z));
    routeVisualBounds.expandByPoint(new THREE.Vector3(world.x, timeToHeight(point.time), world.z));
  }
  routeVisualBounds.max.y = Math.max(routeVisualBounds.max.y, TIME_BASE_Y + TIME_AXIS_HEIGHT);

  const focus = routeVisualBounds.getCenter(new THREE.Vector3());
  const size = routeVisualBounds.getSize(new THREE.Vector3());
  const sphere = routeVisualBounds.getBoundingSphere(new THREE.Sphere());
  const fov = THREE.MathUtils.degToRad(perspectiveCamera.fov);
  const distance = (sphere.radius / Math.tan(fov / 2)) * 0.98;
  const maxSize = Math.max(size.x, size.y, size.z);

  cameraState = { distance, focus, maxSize };
  positionDefaultPerspectiveCamera(distance, focus);
  perspectiveCamera.near = Math.max(distance / 2000, 0.1);
  perspectiveCamera.far = distance * 10;
  perspectiveCamera.updateProjectionMatrix();
  applyPerspectiveCameraConstraints(controls, distance);
  controls.update();
}

function addMemoPins() {
  let clusterStart = -Infinity;
  let clusterIndex = 0;
  for (const memo of memoPoints) {
    if (!memo.hasLocation) continue;
    if (memo.time - clusterStart > 90_000) {
      clusterStart = memo.time;
      clusterIndex = 0;
    }
    const slot = GRAFFITI_OFFSET_SLOTS[clusterIndex % GRAFFITI_OFFSET_SLOTS.length];
    const marker = createMemoMarker(memo, slot);
    marker.visible = false;
    memo.marker = marker;
    conventionalMarkers.add(marker);
    clusterIndex += 1;
  }
}

function createMemoMarker(memo, offsetSlot) {
  const frame = memo.routeId && routeTracks.length
    ? getRouteFrameAtTime(memo.time, memo.sourceId)
    : { position: geoToWorld(memo), normal: new THREE.Vector3(0, 0, 1) };
  const visual = getCurrentObservationVisual(memo);
  const categoryColor = new THREE.Color(visual.color);
  const lateralOffset = offsetSlot * 6.5;
  const offset = frame.normal.clone().multiplyScalar(lateralOffset);
  const group = new THREE.Group();
  group.position.copy(frame.position).add(offset);
  group.position.y = timeToHeight(memo.time);

  const stamp = makeGraffitiStamp(memo, visual);
  stamp.position.y = 2.2;
  stamp.userData.baseScale = stamp.scale.clone();
  const selectionHalo = makeSelectionHalo(categoryColor, stamp);
  group.userData.stamp = stamp;
  group.userData.selectionHalo = selectionHalo;
  group.userData.visual = visual;
  stamp.userData.memo = memo;

  group.add(selectionHalo, stamp);
  return group;
}

function startIconSelection(event) {
  if (event.button !== 0) return;
  iconPointerDown = {
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
  };
}

function finishIconSelection(event) {
  const start = iconPointerDown;
  iconPointerDown = null;
  if (!start || start.pointerId !== event.pointerId) return;
  if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) return;

  const memo = getMemoIconAtPointer(event);
  if (memo) {
    selectMemo(memo);
    return;
  }
  if (activeMemo) {
    deselectMemo(activeMemo);
    return;
  }
  const routeHit = getRouteHitAtPointer(event);
  if (routeHit) {
    setHoveredRouteLine(null);
    routeSelection.select(routeHit.sourceId, event);
  }
}

function cancelIconSelection() {
  iconPointerDown = null;
  canvas.style.cursor = "";
  setHoveredMemo(null);
  setHoveredRouteLine(null);
}

function updateIconCursor(event) {
  if (event.buttons !== 0) {
    canvas.style.cursor = "";
    setHoveredMemo(null);
    setHoveredRouteLine(null);
    return;
  }
  const memo = getMemoIconAtPointer(event);
  const routeHit = memo ? null : getRouteHitAtPointer(event);
  canvas.style.cursor = memo || routeHit ? "pointer" : "";
  if (memo && hoverSuppressedMemo === memo) hoverSuppressedMemo = null;
  setHoveredMemo(memo);
  setHoveredRouteLine(routeHit?.object ?? null);
}

function getRouteHitAtPointer(event) {
  const leaders = [
    ...elapsedRouteLines
      .filter(({ fullRouteLine }) => fullRouteLine.visible)
      .flatMap(({ fullRouteLine, line }) => [fullRouteLine, line]),
    ...elapsedRouteLines
      .filter(({ head }) => head.visible)
      .map(({ head }) => head.userData.connector),
  ];
  if (!leaders.length) return null;

  const rect = canvas.getBoundingClientRect();
  pointer.set(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1,
  );
  raycaster.setFromCamera(pointer, activeCamera);
  const previousThreshold = raycaster.params.Line.threshold;
  raycaster.params.Line.threshold = 4.5;
  const hit = raycaster.intersectObjects(leaders, false)[0] ?? null;
  raycaster.params.Line.threshold = previousThreshold;
  return hit ? { sourceId: hit.object.userData.routeSourceId, object: hit.object } : null;
}

function setHoveredRouteLine(line) {
  if (hoveredRouteLine === line) return;
  if (hoveredRouteLine?.material) {
    hoveredRouteLine.material.opacity = hoveredRouteLine.userData.hoverBaseOpacity;
    hoveredRouteLine.material.color.setHex(hoveredRouteLine.userData.hoverBaseColor);
    hoveredRouteLine.material.needsUpdate = true;
  }
  hoveredRouteLine = line;
  if (!hoveredRouteLine?.material) return;
  if (hoveredRouteLine.userData.hoverBaseOpacity === undefined) {
    hoveredRouteLine.userData.hoverBaseOpacity = hoveredRouteLine.material.opacity;
    hoveredRouteLine.userData.hoverBaseColor = hoveredRouteLine.material.color.getHex();
  }
  hoveredRouteLine.material.opacity = 1;
  hoveredRouteLine.material.color.setHex(0xffffff);
  hoveredRouteLine.material.needsUpdate = true;
}

function getMemoIconAtPointer(event) {
  if (lapMode) {
    const rect = canvas.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1,
      1 - (event.clientY - rect.top) / rect.height * 2);
    raycaster.setFromCamera(pointer, activeCamera);
    return lapLayer?.pick(raycaster) ?? null;
  }
  const clickableStamps = memoPoints
    .filter((memo) => (
      memo.marker?.visible
      && memo.marker.userData.stamp?.visible
      && memoMatchesFilters(memo)
    ))
    .map((memo) => memo.marker.userData.stamp);
  if (!clickableStamps.length) return null;

  const rect = canvas.getBoundingClientRect();
  pointer.set(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1,
  );
  raycaster.setFromCamera(pointer, activeCamera);
  return raycaster.intersectObjects(clickableStamps, false)[0]?.object.userData.memo ?? null;
}

function makeSelectionHalo(color, stamp) {
  if (!selectionHaloTexture) {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext("2d");
    const gradient = context.createRadialGradient(64, 64, 24, 64, 64, 60);
    gradient.addColorStop(0, "rgba(255, 255, 255, 0)");
    gradient.addColorStop(0.5, "rgba(255, 255, 255, 0.08)");
    gradient.addColorStop(0.68, "rgba(255, 255, 255, 1)");
    gradient.addColorStop(0.82, "rgba(255, 255, 255, 0.24)");
    gradient.addColorStop(1, "rgba(255, 255, 255, 0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
    selectionHaloTexture = new THREE.CanvasTexture(canvas);
    selectionHaloTexture.colorSpace = THREE.SRGBColorSpace;
  }

  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: selectionHaloTexture,
    color,
    transparent: true,
    opacity: 0.9,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  halo.position.copy(stamp.position);
  halo.scale.copy(stamp.scale).multiplyScalar(1.75);
  halo.userData.baseScale = halo.scale.clone();
  halo.renderOrder = 31;
  halo.visible = false;
  return halo;
}

function updateTimeline(seconds, { playback = false, refreshOnly = false } = {}) {
  if (!refreshOnly) {
    if (playback) timelineRange.setPlaybackPosition(seconds);
    else timelineRange.setEnd(seconds);
  }
  const endSeconds = timelineRange.getEndSeconds();
  const currentTime = timelineStart + endSeconds * 1000;
  const rangeStartTime = timelineStart + timelineRange.getStartSeconds() * 1000;
  syncActiveTimeSpacePeriod(endSeconds);
  timeReadout.textContent = timelineRange.isActive()
    ? `${formatTime(rangeStartTime).slice(0, 5)}—${formatTime(currentTime).slice(0, 5)}`
    : formatTime(currentTime);
  const progress = THREE.MathUtils.clamp(endSeconds / Number(timeSlider.max), 0, 1);
  for (const fills of timeLaneFills) {
    for (const [index, fill] of fills.entries()) {
      const segmentProgress = THREE.MathUtils.clamp(progress * fills.length - index, 0, 1);
      fill.style.width = `${segmentProgress * 100}%`;
    }
  }

  for (const { fullRouteLine, line, head, points, sourceId } of elapsedRouteLines) {
    const sourceVisible = sourceIsVisible(sourceId);
    const routeStart = countPointsUntil(points, rangeStartTime, false);
    const routeCount = countPointsUntil(points, currentTime);
    const routeIsActive = currentTime >= points[0].time
      && currentTime <= points[points.length - 1].time;
    const visibleRouteCount = Math.max(0, routeCount - routeStart);
    const routeHasStarted = visibleRouteCount > 1;
    fullRouteLine.visible = !lapMode && sourceVisible && routeHasStarted;
    fullRouteLine.geometry.setDrawRange(routeStart, visibleRouteCount);
    line.visible = !lapMode && sourceVisible && routeHasStarted;
    line.geometry.setDrawRange(routeStart, visibleRouteCount);
    head.visible = !lapMode && sourceVisible && routeIsActive && visibleRouteCount > 0;
    head.userData.connector.visible = !lapMode;
    if (head.visible) {
      const headTime = Math.min(currentTime, points[points.length - 1].time);
      head.position.copy(getTrackPositionAtTime(points, headTime));
      const previousPoint = points[Math.min(routeCount - 1, points.length - 1)];
      const connectorStart = geoToWorld(previousPoint);
      connectorStart.y = timeToHeight(previousPoint.time);
      connectorStart.sub(head.position);
      const connectorPositions = head.userData.connector.geometry.getAttribute("position");
      connectorPositions.setXYZ(0, connectorStart.x, connectorStart.y, connectorStart.z);
      connectorPositions.setXYZ(1, 0, 0, 0);
      connectorPositions.needsUpdate = true;
    }
  }
  for (const { curtain, curtainDepth, points, sourceId } of elapsedCurtains) {
    const curtainStart = countPointsUntil(points, rangeStartTime, false);
    const routeCount = countPointsUntil(points, currentTime);
    const curtainSegmentCount = Math.max(0, routeCount - 1 - curtainStart);
    curtain.visible = !lapMode && sourceIsVisible(sourceId) && curtainSegmentCount > 0;
    curtain.geometry.setDrawRange(curtainStart * 6, curtainSegmentCount * 6);
    curtainDepth.visible = curtain.visible;
  }

  const windowEnd = timelineStart + timelineRange.getWindowEnd() * 1000;
  const filteredMemos = memoFilterCache.get().filter(({ time }) => time >= rangeStartTime && time <= windowEnd);
  if (activeMemo && !filteredMemos.includes(activeMemo)) {
    activeMemo = null;
    coordinateConnector.hide();
  }
  const visibleMemos = filteredMemos.filter(
    (memo) => (
      memo.time >= rangeStartTime
      && (lapMode ? lapLayer?.hasReachedLap(memo, currentTime) : memo.time <= currentTime)
    ),
  );
  const deckMemos = lapMode
    ? lapLayer?.update(visibleMemos, getCurrentObservationVisual, playback ? performance.now() : null, refreshOnly) ?? []
    : visibleMemos;
  lapLayer?.setSelected(activeMemo);
  const visibleMemoSet = new Set(visibleMemos);
  const recentMemos = new Set(
    visibleMemos.slice(-10),
  );
  {
    for (const memo of memoPoints) {
      if (!memo.marker) continue;
      const matches = visibleMemoSet.has(memo);
      const isInTimeRange = memo.time >= rangeStartTime && memo.time <= currentTime;
      memo.marker.visible = sourceIsVisible(memo.sourceId);
      const isHovered = memo === hoveredMemo;
      const isEmphasized = memo === activeMemo || isHovered;
      memo.marker.userData.stamp.visible = matches && (isInTimeRange || isHovered);
      memo.marker.userData.selectionHalo.visible = matches && isEmphasized && (isInTimeRange || isHovered);
      const isRecent = recentMemos.has(memo);
      syncMemoMarkerScale(memo, isRecent);
      syncMemoMarkerOpacity(memo, isRecent);
    }
  }

  renderMemoPanel({
    list: memoList,
    memos: deckMemos,
    activeMemo,
    suppressedMemo: hoverSuppressedMemo,
    categories: CATEGORY_STYLES,
    getVisual: getCurrentObservationVisual,
    visualMode: markerVisualMode,
    visualKey: markerVisualMode,
    formatTime,
    onSelect: selectMemo,
    onHover: setHoveredMemo,
    onHoverSuppressionEnd: clearHoverSuppression,
    language: currentLanguage,
    translateText: translateDataText,
  });

}

function syncActiveTimeSpacePeriod(seconds) {
  const periodCount = 3;
  const maxSeconds = Number(timeSlider.max);
  const periodIndex = seconds <= 0
    ? -1
    : Math.min(Math.floor(seconds / (maxSeconds / periodCount)), periodCount - 1);
  if (periodIndex === activeTimeSpacePeriodIndex) return;
  activeTimeSpacePeriodIndex = periodIndex;

  const periodHours = (TIME_END_HOUR - TIME_START_HOUR) / periodCount;
  const periodStart = TIME_START_HOUR + periodIndex * periodHours;
  const periodEnd = periodStart + periodHours;
  for (const level of timeAxisLevels) {
    const highlighted = periodIndex >= 0
      && (level.hour === periodStart || level.hour === periodEnd);
    level.frame.material.color.setHex(highlighted ? 0x7dd3fc : MAP_BLUE_COLOR);
    level.frame.material.opacity = highlighted ? 0.78 : 0.32;
    level.label.userData.setEmphasized?.(highlighted);
    level.label.scale.copy(level.label.userData.baseScale).multiplyScalar(
      highlighted ? 1.18 : 1,
    );
  }
}

function syncMemoMarkerOpacity(memo, isRecent) {
  const stamp = memo.marker?.userData.stamp;
  const head = memo.marker?.userData.head;
  const halo = memo.marker?.userData.selectionHalo;
  const isFocused = memo === activeMemo || memo === hoveredMemo;
  const opacity = memo === activeMemo ? 1 : isFocused || isRecent ? 0.78 : 0.68;
  const renderOrder = isFocused ? 37 : isRecent ? 36 : 32;
  if (stamp?.material) {
    stamp.userData.setSolid?.(isFocused || isRecent);
    stamp.material.opacity = opacity;
    stamp.renderOrder = renderOrder;
  }
  if (head?.material) {
    head.material.opacity = opacity;
    head.renderOrder = renderOrder;
  }
  if (halo?.material) {
    halo.material.color.set(memo.marker.userData.visual.color);
  }
}

function renderTimelineMarkers() {
  const collisionCounts = new Map(
    [...timeEventMarkerLanes.keys()].map((lane) => [lane, new Map()]),
  );
  const markersByLane = new Map(
    [...timeEventMarkerLanes.keys()].map((lane) => [lane, []]),
  );
  const offsets = [0, -3, 3, -6, 6, -9, 9];
  const duration = timelineEnd - timelineStart;
  const visibleMemos = memoPoints.filter(
    (memo) => memo.time >= timelineStart
      && memo.time <= timelineEnd
      && memoMatchesFilters(memo),
  );

  for (const memo of visibleMemos) {
    const lane = sourcesById.get(memo.sourceId)?.lane || "unassigned";
    const laneCollisions = collisionCounts.get(lane);
    if (!laneCollisions) continue;
    const collisionKey = Math.floor((memo.time - timelineStart) / 30_000);
    const collisionIndex = laneCollisions.get(collisionKey) || 0;
    laneCollisions.set(collisionKey, collisionIndex + 1);

    const marker = document.createElement("i");
    const position = ((memo.time - timelineStart) / duration) * 100;
    const height = memo.isPeople
      ? THREE.MathUtils.clamp(7 + (memo.count || 1) * 1.7, 9, 28)
      : 6;
    marker.className = `time-event-marker${memo.isPeople ? "" : " is-neutral"}`;
    marker.style.left = `${position}%`;
    marker.style.height = `${height}px`;
    marker.style.setProperty("--marker-color", getCurrentObservationVisual(memo).color);
    marker.style.setProperty("--marker-offset", `${offsets[collisionIndex % offsets.length]}px`);
    markersByLane.get(lane).push(marker);
  }

  for (const [lane, container] of timeEventMarkerLanes) {
    const markers = markersByLane.get(lane);
    container.replaceChildren(...markers);
    container.setAttribute("aria-label", `${markers.length}件の観察データの時刻`);
  }
}

function getCurrentObservationVisual(memo) {
  const visual = getObservationVisual(memo, "attribute");
  if (!memo.isPeople) return visual;
  if (markerVisualMode === "activity") {
    const tags = cubeActivityTags(memo);
    const tag = tags.find(({ id }) => legendFilter?.state.activityTypes.has(id)) ?? tags[0];
    return { ...visual, color: tag.color };
  }
  if (markerVisualMode === "impression") {
    const tags = cubeEmotionTags(memo);
    const selected = legendFilter?.state.emotionTags;
    const tag = tags.find(({ id, group }) => selected?.has(id) || selected?.has(group)) ?? tags[0];
    return { ...visual, color: tag?.color ?? "#aab8c2" };
  }
  return visual;
}

function memoMatchesFilters(memo) {
  return legendFilter?.matches(memo) ?? true;
}

function sourceIsVisible(sourceId) {
  return legendFilter?.state.sources.has(sourceId) ?? true;
}

function applyFilters() {
  memoFilterCache.invalidate();
  legendFilter?.updateCount(memoPoints);
  updateCurtainFilterStyles();
  renderTimelineMarkers();
  updateTimeline(timelineRange.getEndSeconds(), { refreshOnly: true });
}

function refreshObservationVisuals() {
  for (const memo of memoPoints) {
    if (!memo.marker) continue;
    const visual = getCurrentObservationVisual(memo);
    memo.marker.userData.visual = visual;
    memo.marker.userData.stamp?.userData.setVisual?.(visual);
    memo.marker.userData.selectionHalo?.material.color.set(visual.color);
  }

  for (const { line, points, sourceId } of elapsedRouteLines) {
    const colors = line.geometry.getAttribute("color");
    points.forEach((point, index) => {
      const color = getRouteColor(point.time, sourceId);
      colors.setXYZ(index, color.r, color.g, color.b);
    });
    colors.needsUpdate = true;
  }
  updateCurtainFilterStyles();
  renderTimelineMarkers();
  updateTimeline(timelineRange.getEndSeconds());
}

function selectMemo(memo) {
  if (activeMemo === memo) {
    deselectMemo(memo);
    return;
  }

  hoverSuppressedMemo = null;
  activeMemo = memo;
  updateTimeline(timelineRange.getEndSeconds(), { refreshOnly: true });
  revealSelectedMemoCard();
}

function revealSelectedMemoCard() {
  memoStorage?.setStored(false);
  window.requestAnimationFrame(() => {
    const card = memoList.querySelector(".memo-item.is-current");
    if (card) scrollMemoItemVertically(card);
  });
}

function deselectMemo(memo) {
  coordinateConnector.hide();
  activeMemo = null;
  hoveredMemo = null;
  hoverSuppressedMemo = memo;
  updateTimeline(timelineRange.getEndSeconds(), { refreshOnly: true });
}

function setHoveredMemo(memo) {
  if (hoveredMemo === memo || (memo && hoverSuppressedMemo === memo)) return;
  hoveredMemo = memo;
  updateTimeline(timelineRange.getEndSeconds(), { refreshOnly: true });
}

function clearHoverSuppression(memo) {
  if (hoverSuppressedMemo !== memo) return;
  hoverSuppressedMemo = null;
}

function focusCameraOnMemo(memo) {
  if (!memo.marker || !cameraState) return;

  cameraMode = "free";
  syncCameraModeUi();

  if (viewMode !== "3d") return;
  const focus = memo.marker.position.clone();
  activeCamera = memoTopDownView.activate({
    mapFocus: focus,
    maxSize: cameraState.maxSize,
    viewportWidth: Math.max(canvas.clientWidth, 1),
    viewportHeight: Math.max(canvas.clientHeight, 1),
  });
}

function togglePlayback() {
  if (playToggle.disabled) return;
  if (isPlaying) {
    stopPlayback();
    return;
  }

  if (playbackEnded) {
    updateTimeline(timelineRange.resetPlayback());
    playbackEnded = false;
  }
  startPlayback({ preserveView: lapMode });
}

function startPlayback({ preserveView = false } = {}) {
  if (!preserveView && returnToDefaultViewOnPlay) {
    coordinateConnector.hide();
    activeMemo = null;
    setCameraMode("free");
    returnToDefaultViewOnPlay = false;
  }
  playbackEnded = false;
  isPlaying = true;
  syncPlaybackButton();
  const playbackRange = timelineRange.beginPlayback();
  playStartOffset = playbackRange.offset;
  playbackStopOffset = playbackRange.max;
  playStartMs = performance.now();
}

function stopPlayback({ ended = false } = {}) {
  isPlaying = false;
  playbackEnded = ended;
  syncPlaybackButton();
}

function setHighlightedTimeSegments(segmentIndexes) {
  for (const lane of timeLaneElements) {
    const activeSegments = new Set(segmentIndexes);
    const segments = [...lane.querySelectorAll(".time-gauge-segments > i")];
    for (const [index, segment] of segments.entries()) {
      segment.classList.toggle("is-muted", !activeSegments.has(index));
    }
  }
}

function syncPlaybackButton() {
  playToggle.classList.toggle("is-playing", isPlaying);
  playToggle.classList.toggle("is-ended", playbackEnded);
  playToggle.setAttribute("aria-pressed", String(isPlaying));
  const label = isPlaying ? "一時停止" : playbackEnded ? "リピート" : "再生";
  playToggle.setAttribute("aria-label", label);
  playToggle.title = label;
}

function toggleTimelineStorage() {
  const stored = timelinePanel.classList.toggle("is-stored");
  timelinePanel.inert = stored;
  timelineMinimize.setAttribute("aria-expanded", String(!stored));
  const label = stored ? "タイムラインを開く" : "タイムラインを収納";
  timelineMinimize.setAttribute("aria-label", label);
  timelineMinimize.title = label;
}

function setPlaybackRate(nextRate) {
  const rate = THREE.MathUtils.clamp(nextRate, Number(speedSlider.min), Number(speedSlider.max));
  if (rate === playbackRate) return;
  const now = performance.now();
  if (isPlaying) {
    const elapsedSeconds = ((now - playStartMs) / 1000) * playbackScale * playbackRate;
    playStartOffset = Math.min(playbackStopOffset, playStartOffset + elapsedSeconds);
    playStartMs = now;
    if (!lapMode) updateTimeline(Math.floor(playStartOffset), { playback: true });
  }

  playbackRate = rate;
  speedDial.update(rate);
}

function countPointsUntil(points, time, inclusive = true) {
  let low = 0;
  let high = points.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const pointTime = points[mid].time;
    if (pointTime < time || (inclusive && pointTime === time)) low = mid + 1;
    else high = mid;
  }
  return low;
}

function getTrackPositionAtTime(points, time) {
  const nextIndex = countPointsUntil(points, time);
  const beforeIndex = THREE.MathUtils.clamp(nextIndex - 1, 0, points.length - 1);
  const afterIndex = THREE.MathUtils.clamp(nextIndex, 0, points.length - 1);
  const before = points[beforeIndex];
  const after = points[afterIndex];
  const duration = Math.max(after.time - before.time, 1);
  const progress = THREE.MathUtils.clamp((time - before.time) / duration, 0, 1);
  const position = geoToWorld(before).lerp(geoToWorld(after), progress);
  position.y = timeToHeight(time);
  return position;
}

function timeToHeight(time) {
  const ratio = THREE.MathUtils.clamp((time - timelineStart) / (timelineEnd - timelineStart), 0, 1);
  return TIME_BASE_Y + ratio * TIME_AXIS_HEIGHT;
}

function getActiveRouteTrack(time, sourceId = null) {
  const candidates = sourceId
    ? routeTracks.filter((track) => track.sourceId === sourceId)
    : routeTracks;
  return candidates.reduce((closest, track) => {
    const start = track.points[0].time;
    const end = track.points[track.points.length - 1].time;
    const distance = time < start ? start - time : time > end ? time - end : 0;
    return !closest || distance < closest.distance ? { track, distance } : closest;
  }, null)?.track || routeTracks[0];
}

function getRouteFrameAtTime(time, sourceId = null) {
  const track = getActiveRouteTrack(time, sourceId);
  const points = track.points;
  const nextIndex = countPointsUntil(points, time);
  const beforeIndex = THREE.MathUtils.clamp(nextIndex - 1, 0, points.length - 1);
  const afterIndex = THREE.MathUtils.clamp(nextIndex, 0, points.length - 1);
  const before = points[beforeIndex];
  const after = points[afterIndex];
  const duration = Math.max(after.time - before.time, 1);
  const progress = THREE.MathUtils.clamp((time - before.time) / duration, 0, 1);
  const position = geoToWorld(before).lerp(geoToWorld(after), progress);

  const tangentStart = geoToWorld(points[Math.max(0, beforeIndex - 1)]);
  const tangentEnd = geoToWorld(points[Math.min(points.length - 1, afterIndex + 1)]);
  const tangent = tangentEnd.sub(tangentStart);
  tangent.y = 0;
  if (tangent.lengthSq() < 0.001) tangent.set(1, 0, 0);
  tangent.normalize();
  const normal = new THREE.Vector3(-tangent.z, 0, tangent.x);
  return { position, tangent, normal, points };
}

function getRoutePointAhead(time, distance) {
  const frame = getRouteFrameAtTime(time);
  const points = frame.points;
  let current = frame.position.clone();
  let remaining = distance;
  const startIndex = countPointsUntil(points, time);

  for (let index = startIndex; index < points.length; index += 1) {
    const next = geoToWorld(points[index]);
    const segmentLength = current.distanceTo(next);
    if (segmentLength >= remaining && segmentLength > 0) {
      return current.lerp(next, remaining / segmentLength);
    }
    remaining -= segmentLength;
    current = next;
  }

  return current;
}

function updateFollowCamera(deltaSeconds) {
  if (cameraMode === "free" || viewMode !== "3d" || !trackPoints.length) return;

  const config = CAMERA_MODES[cameraMode];
  const currentTime = timelineStart + timelineRange.getEndSeconds() * 1000;
  const frame = getRouteFrameAtTime(currentTime);
  const routePosition = frame.position.clone();
  routePosition.y = TIME_BASE_Y;
  const ahead = getRoutePointAhead(currentTime, config.lookAhead);
  ahead.y = TIME_BASE_Y + config.targetHeight;

  const desiredDirection = ahead.clone().sub(routePosition);
  desiredDirection.y = 0;
  if (desiredDirection.lengthSq() < 0.001) desiredDirection.copy(frame.tangent);
  desiredDirection.normalize();

  const headingAlpha = 1 - Math.exp(-config.damping * 0.72 * deltaSeconds);
  followDirection.lerp(desiredDirection, headingAlpha).normalize();
  const normal = new THREE.Vector3(-followDirection.z, 0, followDirection.x);
  const desiredPosition = routePosition.clone()
    .addScaledVector(followDirection, -config.distance)
    .addScaledVector(normal, config.shoulder);
  desiredPosition.y += config.height;

  const positionAlpha = 1 - Math.exp(-config.damping * deltaSeconds);
  perspectiveCamera.position.lerp(desiredPosition, positionAlpha);
  followTarget.lerp(ahead, positionAlpha);
  perspectiveCamera.lookAt(followTarget);
}

function resize() {
  const width = Math.max(canvas.clientWidth, 1);
  const height = Math.max(canvas.clientHeight, 1);
  const pixelRatio = getMapPixelRatio({ width, height, devicePixelRatio: window.devicePixelRatio, mode: markerVisualMode });
  if (renderer.getPixelRatio() !== pixelRatio) renderer.setPixelRatio(pixelRatio);
  perspectiveCamera.aspect = width / height;
  perspectiveCamera.updateProjectionMatrix();
  map2d.resize(width, height);
  memoTopDownView.resize(width, height);
  renderer.setSize(width, height, false);
}

function advanceLapPlayback(frameMs) {
  const elapsed = (frameMs - playStartMs) / 1000 * playbackScale * playbackRate;
  const next = nextLapPlaybackStep(
    timelineRange.getEndSeconds(), playStartOffset + elapsed, playbackStopOffset,
  );
  if (next === null) return;
  updateTimeline(next, { playback: true });
  if (next === playbackStopOffset) stopPlayback({ ended: true });
}

function animate() {
  const frameMs = performance.now();
  const deltaSeconds = Math.min((frameMs - lastFrameMs) / 1000, 0.1);
  lastFrameMs = frameMs;

  if (isPlaying && lapMode) {
    advanceLapPlayback(frameMs);
  } else if (isPlaying) {
    const nextSeconds = Math.min(
      playbackStopOffset,
      playStartOffset + Math.floor(((frameMs - playStartMs) / 1000) * playbackScale * playbackRate),
    );
    if (playbackCadence.shouldUpdate({ seconds: nextSeconds, run: playStartMs, now: frameMs, ended: nextSeconds >= playbackStopOffset })) {
      updateTimeline(nextSeconds, { playback: true });
    }
    if (nextSeconds >= playbackStopOffset) {
      stopPlayback({ ended: true });
    }
  }

  if (cameraMode === "free" || viewMode !== "3d") {
    controls.update();
  } else if (!lapMode) {
    updateFollowCamera(deltaSeconds);
  }
  const emphasizedMemos = new Set([activeMemo, hoveredMemo].filter(Boolean));
  for (const memo of emphasizedMemos) {
    const halo = memo.marker?.userData.selectionHalo;
    if (!halo?.visible) continue;
    const pulseWave = Math.sin(frameMs * 0.007);
    const pulse = memo === activeMemo
      ? 1.02 + pulseWave * 0.05
      : 1 + pulseWave * 0.05;
    halo.scale.copy(halo.userData.baseScale).multiplyScalar(pulse);
    halo.material.opacity = memo === activeMemo
      ? 0.9 + pulseWave * 0.08
      : 0.58 + pulseWave * 0.12;
  }
  if (lapMode) lapLayer?.animate(frameMs);
  if (activeMemo && !lapMode) {
    coordinateConnector.update(activeMemo, activeCamera);
  } else {
    coordinateConnector.hide();
  }
  renderer.render(scene, activeCamera);
  requestAnimationFrame(animate);
}

