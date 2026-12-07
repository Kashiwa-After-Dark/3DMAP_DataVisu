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
} from "./settings.js?v=20261028-02";
import { PUBLIC_SURVEY_DATE, ROUTE_SOURCES } from "../../../backend/surveyConfig.js?v=20261025-01";
import { createLegendFilter } from "../filters/filter-panel.js?v=20261124-tabs7";
import { createTimePeriodFilter } from "../timeline/time-period-filter.js?v=20261024-01";
import { createTimelineInstruments } from "../timeline/instruments.js?v=segment-clock1";
import { create2DMapController } from "./map-2d.js?v=20260809-31";
import { createMemoTopDownView } from "../data-display/memo-top-down-view.js?v=20261117-orbit2";
import { applyPerspectiveCameraConstraints } from "./camera.js?v=20260809-02";
import { createCoordinateConnector } from "../data-display/coordinate-connector.js?v=20260726-02";
import { createTimelineKeyboard } from "../timeline/timeline-keyboard.js?v=segment-clock1";
import { createTimelineRange } from "../timeline/timeline-range.js?v=range-hold4";
import { createRouteSelection } from "../data-display/route-selection.js?v=20260801-04";
import { createPanelStorage } from "../header-footer/panel-storage.js?v=20261123-card-deck-reset1";
import { createTaskbarVisibility } from "../header-footer/taskbar-visibility.js?v=20260801-02";
import { createHintMode } from "../hint-mode/hint-mode.js?v=20261029-08";
import { createToolbarMenus } from "../header-footer/toolbar-menus.js?v=20261124-language1";
import { createMarkerDisplayMode } from "../filters/filter-display-mode.js?v=20261029-db2";
import { createImpressionVolume } from "../impression-visualization/impression-volume.js?v=20261029-perf1";
import { getPerspectiveImpressionType } from "../impression-visualization/emotion-perspective.js?v=20261029-db1";
import { createActivityFlow } from "../movement-visualization/activity-flow.js?v=20261109-dots1";
import { createStationFlowView } from "../movement-visualization/station-flow-view.js?v=20261101-stack1";
import { createViewToggle } from "./view-mode.js";
import { formatTime } from "../shared/formatters.js";
import { getTimeRange, loadRouteDataset } from "../../../backend/routeData.js?v=20261029-db1";
import { createLapObservationLayer } from "../lap-observation-layer.js?v=selection-patch1";
import { createLapRouteTrail } from "../lap-route-trail.js?v=2";
import { createMapDisplay } from "./map-display.js?v=20261029-perf1";
import { makeAxisLabel, makeGraffitiStamp } from "../data-display/markers.js?v=20261029-perf1";
import { renderMemoPanel, scrollMemoItemVertically } from "../data-display/memo-panel.js?v=20261029-perf1";
import { createLanguageMode, translateDataText } from "../language-mode/language-mode.js?v=20261101-02";
import { getObservationVisual } from "../../../backend/visualEncoding.js?v=20261029-db2";
import { createMemoFilterCache } from "../data-display/memo-filter-cache.js?v=20261029-perf1";
import { createPlaybackCadence } from "../timeline/playback-cadence.js?v=20261029-perf1";
import { getMapPixelRatio } from "./render-quality.js?v=20261029-perf1";

const initialDataset = await loadRouteDataset(ROUTE_SOURCES);
const GPX_FILES = initialDataset.sources;
const canvas = document.querySelector("#scene");
const view3dButton = document.querySelector("#view-3d");
const view2dButton = document.querySelector("#view-2d");
const playToggle = document.querySelector("#play-toggle");
const timelinePanel = document.querySelector(".timeline");
const timelineMinimize = document.querySelector("#timeline-minimize");
const timeSlider = document.querySelector("#time-slider");
const timeRangeStart = document.querySelector("#time-range-start");
const timeRangeSelection = document.querySelector(".time-range-selection");
const timeReadout = document.querySelector("#time-readout");
const speedSlider = document.querySelector("#speed-slider");
const speedReadout = document.querySelector("#speed-readout");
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
const analogClock = document.querySelector("#analog-clock");
const compassCard = document.querySelector("#compass-card");
const speedEngine = document.querySelector("#speed-engine");
const timePeriodList = document.querySelector("#time-period-list");
const routeSummaryRoot = document.querySelector("#route-summary");
const siteResetButton = document.querySelector("#site-reset");
const topTaskbar = document.querySelector(".top-taskbar");
const bottomTaskbar = document.querySelector(".data-code-guide");
const hintModeButton = document.querySelector("#hint-mode");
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
let lapTrailStartedAt = 0;
let lapTrailEnd = null;
let updateLapRouteTrail = null;
let memosBySource = new Map();
let activeMemo = null;
let hoveredMemo = null;
let hoveredRouteLine = null;
let hoverSuppressedMemo = null;
let selectionHaloTexture = null;
let legendFilter = null;
let filterStoredBeforeHint = true;
let filterTabBeforeHint = "filter";
let timePeriodFilter = null;
let elapsedRouteLines = [];
let elapsedCurtains = [];
let playStartMs = 0;
let playStartOffset = 0;
let playbackStopOffset = 0;
let isPlaying = false;
let playbackEnded = false;
let returnToDefaultViewOnPlay = false;
let timelineTransition = null;
let timelineDragState = null;
const timelineDragOffset = { x: 0, y: 0 };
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
let activityFlow = null;
let impressionVolume = null;
let timeAxisLevels = [];
let timeAxisObjects = [];
let viewBeforeActivity = "3d";
const stationFlowView = createStationFlowView({ camera: perspectiveCamera, controls, groundGrid, mapGroup, scene, getAxes: () => timeAxisObjects });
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
const viewToggle = createViewToggle({
  view3dButton,
  view2dButton,
  onChange: setViewMode,
});
const timelineInstruments = createTimelineInstruments({
  clock: analogClock,
  compassCard,
  speedEngine,
});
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
createTaskbarVisibility({ bars: [topTaskbar, bottomTaskbar] });
const hintMode = createHintMode({
  button: hintModeButton,
  linkedButtons: [...document.querySelectorAll("[data-hint-mode-button]")],
  app: document.querySelector("#app"),
  onActiveChange: (active) => {
    if (active) {
      filterStoredBeforeHint = legendFilter?.isStored() ?? legendFilterRoot.classList.contains("is-stored");
      filterTabBeforeHint = legendFilter?.getActiveTab() ?? "filter";
      if (legendFilter) legendFilter.setStored(false);
      else setPendingFilterStored(false);
      legendFilter?.setActiveTab("filter");
    } else {
      legendFilter?.setActiveTab(filterTabBeforeHint);
      if (legendFilter) legendFilter.setStored(filterStoredBeforeHint);
      else setPendingFilterStored(filterStoredBeforeHint);
    }
  },
});
createToolbarMenus({ root: document.querySelector("#app") });
createLanguageMode({
  button: languageToggle,
  root: document.querySelector("#app"),
  onChange: (language) => {
    currentLanguage = language;
    hintMode?.setLanguage(language);
    activityFlow?.setLanguage(language);
    impressionVolume?.setLanguage(language);
    if (memoPoints.length) {
      updateTimeline(Number(timeSlider.value));
      if (activeMemo) revealSelectedMemoCard();
    }
  },
});

function setPendingFilterStored(stored) {
  legendFilterRoot.classList.toggle("is-stored", stored);
  const toggle = legendFilterRoot.querySelector(".legend-filter__toggle");
  toggle?.setAttribute("aria-expanded", String(!stored));
  toggle?.setAttribute("aria-label", stored ? "フィルターを開く" : "フィルターを閉じる");
}
timelineInstruments.updateSpeed(playbackRate);
viewToggle.setActive(viewMode);

loadModel(() => {
  fitCameraToModel();
  loadGpx();
});

playToggle.addEventListener("click", togglePlayback);
siteResetButton.addEventListener("click", () => window.location.reload());
timelineMinimize.addEventListener("click", toggleTimelineMinimized);
timelinePanel.addEventListener("pointerdown", startTimelineDrag);
timelinePanel.addEventListener("pointermove", moveTimelineDrag);
timelinePanel.addEventListener("pointerup", endTimelineDrag);
timelinePanel.addEventListener("pointercancel", endTimelineDrag);
speedSlider.addEventListener("input", () => setPlaybackRate(Number(speedSlider.value)));
createTimelineKeyboard({
  getCurrentSeconds: () => Number(timeSlider.value),
  getMaxSeconds: () => Number(timeSlider.max),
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
    lapTrailStartedAt = performance.now();
    lapTrailEnd = null;
    conventionalMarkers.visible = !compare;
    lapLayer?.setVisible(compare);
    for (const [key, selected] of [["cube-overview", !compare], ["cube-fieldwork", compare]]) {
      const button = document.getElementById(key);
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-pressed", String(selected));
    }
    if (lapLayer) updateTimeline(Number(timeSlider.value), { refreshOnly: true });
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
  viewToggle.setActive(viewMode);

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
  });
  lapLayer.setVisible(lapMode);
  updateLapRouteTrail = createLapRouteTrail(gpxGroup, routeTracks, geoToWorld, timeToHeight);
  timeSlider.max = String(Math.round((timelineEnd - timelineStart) / 1000));
  timelineRange.setMax(Number(timeSlider.max));
  timelineRange.configureWindow(0, Number(timeSlider.max));
  playbackScale = Number(timeSlider.max) / PLAYBACK_DURATION_SECONDS;

  addRouteLines();
  addTimeAxis();
  addMemoPins();
  activityFlow = createActivityFlow({
    parent: gpxGroup,
    tracks: routeTracks,
    memos: memoPoints,
    project: geoToWorld,
    startTime: timelineStart,
    endTime: timelineEnd,
    groundHeight: TIME_BASE_Y,
    heightForTime: timeToHeight,
  });
  activityFlow.setLanguage(currentLanguage);
  impressionVolume = createImpressionVolume({
    parent: gpxGroup, memos: memoPoints, project: geoToWorld,
    startTime: timelineStart, endTime: timelineEnd, heightForTime: timeToHeight,
  });
  impressionVolume.setLanguage(currentLanguage);
  legendFilter = createLegendFilter({
    root: legendFilterRoot,
    categories: CATEGORY_STYLES,
    sources: GPX_FILES,
    onChange: applyFilters,
    onSourcesReset: () => {
      markerDisplayModeController?.resetFilters({ notify: false });
      timePeriodFilter?.selectAll({ notify: false });
      setHighlightedTimeSegments([0, 1, 2]);
    },
  });
  markerDisplayModeController = createMarkerDisplayMode({
    root: legendFilter.displayModeRoot,
    tabs: legendFilter.displayModeTabs,
    flowLegend: activityFlow.legend,
    impressionLegend: impressionVolume.legend,
    onChange: (mode) => {
      if (mode === "activity" && markerVisualMode !== "activity") {
        viewBeforeActivity = viewMode;
        setViewMode("3d");
        stationFlowView.activate();
      } else if (mode !== "activity" && markerVisualMode === "activity") {
        stationFlowView.deactivate();
        if (viewBeforeActivity === "2d") setViewMode("2d");
      }
      markerVisualMode = mode;
      resize();
      refreshObservationVisuals();
    },
    onPerspectiveChange: (perspective) => impressionVolume.setPerspective(perspective),
    onFilterChange: (mode, selectedIds, perspective) => {
      legendFilter?.setVisualCategories(mode, selectedIds, perspective);
    },
  });
  timePeriodFilter = createTimePeriodFilter({
    root: timePeriodList,
    onChange: ({ segmentIndexes }) => {
      setHighlightedTimeSegments(segmentIndexes);
      applyFilters();
    },
  });
  setHighlightedTimeSegments(timePeriodFilter.getSelection().segmentIndexes);
  applyFilters();
  legendFilter.updateCount(memoPoints.filter((memo) => timePeriodFilter?.matches(memo) ?? true));
  renderTimelineMarkers();
  updateCameraVisualDensity();
  focusCameraOnRoute();
  updateTimeline(0);
  playToggle.disabled = false;
  togglePlayback();
}

function addRouteLines() {
  elapsedRouteLines = [];
  elapsedCurtains = [];

  for (const track of routeTracks) {
    const positions = [];
    const colors = [];
    for (const point of track.points) {
      const world = geoToWorld(point);
      positions.push(world.x, timeToHeight(point.time), world.z);
      colors.push(...getRouteColor(point.time, track.sourceId).toArray());
    }

    const routeGeometry = new THREE.BufferGeometry();
    routeGeometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    routeGeometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));

    const fullRouteLine = new THREE.Line(
      routeGeometry.clone(),
      new THREE.LineBasicMaterial({
        color: ROUTE_BASE_COLOR,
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

    const curtainGeometry = createCurtainGeometry(track.points, track.sourceId);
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

function createCurtainGeometry(points, sourceId) {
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

    pushCurtainVertex(positions, colors, firstBase, firstShadow);
    pushCurtainVertex(positions, colors, firstTop, firstColor);
    pushCurtainVertex(positions, colors, secondTop, secondColor);
    pushCurtainVertex(positions, colors, firstBase, firstShadow);
    pushCurtainVertex(positions, colors, secondTop, secondColor);
    pushCurtainVertex(positions, colors, secondBase, secondShadow);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  for (let index = 0; index < points.length - 1; index += 1) {
    geometry.addGroup(index * 6, 6, 0);
  }
  return geometry;
}

function pushCurtainVertex(positions, colors, point, color) {
  positions.push(point.x, point.y, point.z);
  colors.push(color.r, color.g, color.b);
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
  const firstAxisChild = gpxGroup.children.length;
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
  const axisColor = MAP_BLUE_COLOR;
  const frameMaterial = new THREE.LineBasicMaterial({
    color: axisColor,
    transparent: true,
    opacity: 0.22,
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
  timeAxisObjects = gpxGroup.children.slice(firstAxisChild);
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
  const mapAnchor = new THREE.Vector3(
    -offset.x,
    TIME_BASE_Y - group.position.y,
    -offset.z,
  );

  const leader = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([mapAnchor, new THREE.Vector3()]),
    new THREE.LineBasicMaterial({
      color: categoryColor,
      transparent: true,
      opacity: 0.28,
      depthTest: false,
    }),
  );
  leader.renderOrder = 29;
  leader.userData.routeSourceId = memo.sourceId;

  const stamp = makeGraffitiStamp(memo, visual);
  stamp.position.y = 2.2;
  stamp.userData.baseScale = stamp.scale.clone();
  const selectionHalo = makeSelectionHalo(categoryColor, stamp);
  group.userData.stamp = stamp;
  group.userData.leader = leader;
  group.userData.selectionHalo = selectionHalo;
  group.userData.visual = visual;
  stamp.userData.memo = memo;

  group.add(leader, selectionHalo, stamp);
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
  timelineInstruments.updateTime(currentTime);
  timeSlider.value = String(endSeconds);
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
    const routeStart = timelineRange.isActive()
      ? Math.max(0, countPointsUntil(points, rangeStartTime) - 1)
      : 0;
    const routeCount = countPointsUntil(points, currentTime);
    const routeIsActive = currentTime >= points[0].time
      && currentTime <= points[points.length - 1].time;
    const visibleRouteCount = Math.max(0, routeCount - routeStart);
    const routeHasStarted = visibleRouteCount > 1;
    fullRouteLine.visible = !lapMode && markerVisualMode === "attribute" && sourceVisible && routeHasStarted;
    fullRouteLine.geometry.setDrawRange(routeStart, visibleRouteCount);
    line.visible = !lapMode && markerVisualMode === "attribute" && sourceVisible && routeHasStarted;
    line.geometry.setDrawRange(routeStart, visibleRouteCount);
    head.visible = !lapMode && markerVisualMode === "attribute" && sourceVisible && routeIsActive;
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
    const curtainStart = timelineRange.isActive()
      ? Math.max(0, countPointsUntil(points, rangeStartTime) - 1)
      : 0;
    const routeCount = countPointsUntil(points, currentTime);
    const curtainSegmentCount = Math.max(0, routeCount - 1 - curtainStart);
    curtain.visible = !lapMode && markerVisualMode === "attribute" && sourceIsVisible(sourceId) && curtainSegmentCount > 0;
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
      && memo.time <= currentTime
    ),
  );
  if (lapMode) lapLayer?.update(visibleMemos, getCurrentObservationVisual, playback ? performance.now() : null, refreshOnly);
  lapLayer?.setSelected(activeMemo);
  const visibleMemoSet = new Set(visibleMemos);
  const recentMemos = new Set(
    visibleMemos.slice(-10),
  );
  {
    for (const memo of memoPoints) {
      if (!memo.marker) continue;
      if (markerVisualMode !== "attribute") {
        const selected = memo === activeMemo && visibleMemoSet.has(memo);
        memo.marker.visible = selected;
        memo.marker.userData.stamp.visible = selected;
        memo.marker.userData.selectionHalo.visible = selected;
        memo.marker.userData.leader.visible = false;
        if (selected) syncMemoMarkerOpacity(memo, false);
        continue;
      }
      const matches = visibleMemoSet.has(memo);
      const isInTimeRange = memo.time >= rangeStartTime && memo.time <= currentTime;
      memo.marker.visible = sourceIsVisible(memo.sourceId);
      memo.marker.userData.leader.visible = isInTimeRange;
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
    memos: filteredMemos,
    activeMemo,
    suppressedMemo: hoverSuppressedMemo,
    categories: CATEGORY_STYLES,
    getVisual: getCurrentObservationVisual,
    visualMode: markerVisualMode,
    visualKey: `${markerVisualMode}:${legendFilter?.state.impressionPerspective}`,
    formatTime,
    onSelect: selectMemo,
    onHover: setHoveredMemo,
    onHoverSuppressionEnd: clearHoverSuppression,
    language: currentLanguage,
    translateText: translateDataText,
  });
  activityFlow?.update({
    mode: lapMode ? null : markerVisualMode,
    currentTime,
    rangeStart: rangeStartTime,
    matches: memoFilterCache.has,
    isTrackVisible: (track) => sourceIsVisible(track.sourceId) && (timePeriodFilter?.matches({ time: currentTime }) ?? true),
  });
  impressionVolume?.update({ mode: lapMode ? null : markerVisualMode, currentTime, rangeStart: rangeStartTime, matches: memoFilterCache.has });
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
    level.frame.material.opacity = highlighted ? 0.78 : 0.22;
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
  const visual = getObservationVisual(memo, markerVisualMode);
  return markerVisualMode === "impression" && memo.isPeople
    ? { ...visual, ...getPerspectiveImpressionType(memo, legendFilter?.state.impressionPerspective) }
    : visual;
}

function memoMatchesFilters(memo) {
  return (legendFilter?.matches(memo) ?? true)
    && (timePeriodFilter?.matches(memo) ?? true);
}

function sourceIsVisible(sourceId) {
  return legendFilter?.state.sources.has(sourceId) ?? true;
}

function applyFilters() {
  memoFilterCache.invalidate();
  legendFilter?.updateCount(
    memoPoints.filter((memo) => timePeriodFilter?.matches(memo) ?? true),
  );
  updateCurtainFilterStyles();
  renderTimelineMarkers();
  updateTimeline(Number(timeSlider.value));
}

function refreshObservationVisuals() {
  for (const memo of memoPoints) {
    if (!memo.marker) continue;
    const visual = getCurrentObservationVisual(memo);
    memo.marker.userData.visual = visual;
    memo.marker.userData.stamp?.userData.setVisual?.(visual);
    memo.marker.userData.leader?.material.color.set(visual.color);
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
  updateTimeline(Number(timeSlider.value));
}

function selectMemo(memo) {
  if (activeMemo === memo) {
    deselectMemo(memo);
    return;
  }

  hoverSuppressedMemo = null;
  activeMemo = memo;
  updateTimeline(Number(timeSlider.value), { refreshOnly: true });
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
  updateTimeline(Number(timeSlider.value), { refreshOnly: true });
}

function setHoveredMemo(memo) {
  if (hoveredMemo === memo || (memo && hoverSuppressedMemo === memo)) return;
  hoveredMemo = memo;
  updateTimeline(Number(timeSlider.value), { refreshOnly: true });
}

function clearHoverSuppression(memo) {
  if (hoverSuppressedMemo !== memo) return;
  hoverSuppressedMemo = null;
}

function focusCameraOnMemo(memo) {
  if (markerVisualMode !== "attribute") return;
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
  if (returnToDefaultViewOnPlay) {
    coordinateConnector.hide();
    activeMemo = null;
    setCameraMode("free");
    returnToDefaultViewOnPlay = false;
  }
  isPlaying = true;
  syncPlaybackButton();
  const playbackRange = timelineRange.beginPlayback();
  playStartOffset = playbackRange.offset;
  playbackStopOffset = playbackRange.max;
  playStartMs = performance.now();
  lapTrailStartedAt = playStartMs;
  lapTrailEnd = null;
}

function stopPlayback({ ended = false } = {}) {
  lapTrailEnd = ended && isPlaying && lapMode ? {
    frame: performance.now(), offset: playbackStopOffset, rate: playbackScale * playbackRate,
  } : null;
  isPlaying = false;
  playbackEnded = ended;
  timelineRange.endPlayback({ preserveReplay: ended });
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

async function toggleTimelineMinimized() {
  if (timelineTransition) return;

  const shouldMinimize = !timelinePanel.classList.contains("is-minimized");
  if (shouldMinimize) alignMinimizedTimelineToButton();
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  timelineMinimize.disabled = true;

  if (!shouldMinimize && hasTimelineDragOffset()) {
    if (reducedMotion) {
      resetTimelineDragOffset();
    } else {
      await returnTimelineToAnchor();
    }
  }

  if (reducedMotion) {
    timelinePanel.classList.toggle("is-minimized", shouldMinimize);
    syncTimelineToggleUi(shouldMinimize);
    timelineMinimize.disabled = false;
    return;
  }

  timelinePanel.classList.add("is-morphing");
  let playTransition = null;

  if (shouldMinimize) {
    timelinePanel.classList.add("is-collapsing");
    await waitForTimelineFade();
    const expandedRect = timelinePanel.getBoundingClientRect();
    const expandedPlayRect = playToggle.getBoundingClientRect();
    timelinePanel.classList.add("is-minimized");
    const minimizedRect = timelinePanel.getBoundingClientRect();
    const minimizedPlayRect = playToggle.getBoundingClientRect();
    timelinePanel.classList.remove("is-minimized");
    const targetClip = getInsetClip(expandedRect, minimizedRect);
    const playTranslateX = minimizedPlayRect.left - expandedPlayRect.left;
    const playTranslateY = minimizedPlayRect.top - expandedPlayRect.top;

    timelineTransition = timelinePanel.animate(
      [
        { clipPath: "inset(0 0 0 0 round 999px)", opacity: 1 },
        { clipPath: targetClip, opacity: 0.88 },
      ],
      {
        duration: 420,
        easing: "cubic-bezier(0.4, 0, 0.15, 1)",
        fill: "forwards",
      },
    );
    playTransition = playToggle.animate(
      [
        { transform: "translate(0, 0)" },
        { transform: `translate(${playTranslateX}px, ${playTranslateY}px)` },
      ],
      {
        duration: 420,
        easing: "cubic-bezier(0.4, 0, 0.15, 1)",
        fill: "forwards",
      },
    );
    await Promise.all([
      timelineTransition.finished.catch(() => {}),
      playTransition.finished.catch(() => {}),
    ]);
    timelinePanel.classList.add("is-minimized");
  } else {
    const minimizedRect = timelinePanel.getBoundingClientRect();
    const minimizedPlayRect = playToggle.getBoundingClientRect();
    timelinePanel.classList.add("is-expanding");
    timelinePanel.classList.remove("is-minimized");
    const expandedRect = timelinePanel.getBoundingClientRect();
    const expandedPlayRect = playToggle.getBoundingClientRect();
    const sourceClip = getInsetClip(expandedRect, minimizedRect);
    const playTranslateX = minimizedPlayRect.left - expandedPlayRect.left;
    const playTranslateY = minimizedPlayRect.top - expandedPlayRect.top;

    timelineTransition = timelinePanel.animate(
      [
        { clipPath: sourceClip, opacity: 0.88 },
        { clipPath: "inset(0 0 0 0 round 999px)", opacity: 1 },
      ],
      {
        duration: 460,
        easing: "cubic-bezier(0.16, 0.82, 0.28, 1)",
        fill: "forwards",
      },
    );
    playTransition = playToggle.animate(
      [
        { transform: `translate(${playTranslateX}px, ${playTranslateY}px)` },
        { transform: "translate(0, 0)" },
      ],
      {
        duration: 460,
        easing: "cubic-bezier(0.16, 0.82, 0.28, 1)",
        fill: "forwards",
      },
    );
    await Promise.all([
      timelineTransition.finished.catch(() => {}),
      playTransition.finished.catch(() => {}),
    ]);
  }

  playTransition?.cancel();
  timelineTransition.cancel();
  timelineTransition = null;
  timelinePanel.classList.remove("is-morphing", "is-collapsing", "is-expanding");
  timelineMinimize.disabled = false;
  syncTimelineToggleUi(shouldMinimize);
}

function startTimelineDrag(event) {
  if (
    !timelinePanel.classList.contains("is-minimized")
    || timelineTransition
    || event.button !== 0
    || event.target.closest("button, input, label")
  ) {
    return;
  }

  const rect = timelinePanel.getBoundingClientRect();
  timelineDragState = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    baseX: timelineDragOffset.x,
    baseY: timelineDragOffset.y,
    rect,
  };
  timelinePanel.setPointerCapture(event.pointerId);
  timelinePanel.classList.add("is-dragging");
  event.preventDefault();
}

function moveTimelineDrag(event) {
  if (!timelineDragState || timelineDragState.pointerId !== event.pointerId) return;

  const rawX = event.clientX - timelineDragState.startX;
  const rawY = event.clientY - timelineDragState.startY;
  const minLeft = 8;
  const maxLeft = Math.max(minLeft, window.innerWidth - timelineDragState.rect.width - 8);
  const minTop = 8;
  const maxTop = Math.max(minTop, window.innerHeight - timelineDragState.rect.height - 8);
  const nextLeft = THREE.MathUtils.clamp(
    timelineDragState.rect.left + rawX,
    minLeft,
    maxLeft,
  );
  const nextTop = THREE.MathUtils.clamp(
    timelineDragState.rect.top + rawY,
    minTop,
    maxTop,
  );
  timelineDragOffset.x = timelineDragState.baseX + nextLeft - timelineDragState.rect.left;
  timelineDragOffset.y = timelineDragState.baseY + nextTop - timelineDragState.rect.top;
  syncTimelineDragOffset();
}

function endTimelineDrag(event) {
  if (!timelineDragState || timelineDragState.pointerId !== event.pointerId) return;
  if (timelinePanel.hasPointerCapture(event.pointerId)) {
    timelinePanel.releasePointerCapture(event.pointerId);
  }
  timelineDragState = null;
  timelinePanel.classList.remove("is-dragging");
}

function syncTimelineDragOffset() {
  timelinePanel.style.setProperty("--timeline-drag-x", `${timelineDragOffset.x}px`);
  timelinePanel.style.setProperty("--timeline-drag-y", `${timelineDragOffset.y}px`);
}

function hasTimelineDragOffset() {
  return Math.abs(timelineDragOffset.x) > 0.5 || Math.abs(timelineDragOffset.y) > 0.5;
}

function resetTimelineDragOffset() {
  timelineDragOffset.x = 0;
  timelineDragOffset.y = 0;
  syncTimelineDragOffset();
}

async function returnTimelineToAnchor() {
  timelinePanel.classList.add("is-returning");
  timelineTransition = timelinePanel.animate(
    [
      { transform: `translate(${timelineDragOffset.x}px, ${timelineDragOffset.y}px)` },
      { transform: "translate(0, 0)" },
    ],
    {
      duration: 320,
      easing: "cubic-bezier(0.16, 0.82, 0.28, 1)",
      fill: "forwards",
    },
  );
  await timelineTransition.finished.catch(() => {});
  resetTimelineDragOffset();
  timelineTransition.cancel();
  timelineTransition = null;
  timelinePanel.classList.remove("is-returning");
}

function alignMinimizedTimelineToButton() {
  const buttonRect = timelineMinimize.getBoundingClientRect();
  const buttonCenterY = buttonRect.top + buttonRect.height / 2;
  const minimizedHeight = 52;
  const bottom = Math.max(8, window.innerHeight - buttonCenterY - minimizedHeight / 2);
  timelinePanel.style.setProperty("--timeline-minimized-bottom", `${bottom}px`);
}

function getInsetClip(containerRect, targetRect) {
  const top = Math.max(0, targetRect.top - containerRect.top);
  const right = Math.max(0, containerRect.right - targetRect.right);
  const bottom = Math.max(0, containerRect.bottom - targetRect.bottom);
  const left = Math.max(0, targetRect.left - containerRect.left);
  return `inset(${top}px ${right}px ${bottom}px ${left}px round 999px)`;
}

function waitForTimelineFade() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      window.setTimeout(resolve, 140);
    });
  });
}

function syncTimelineToggleUi(isMinimized) {
  timelineMinimize.setAttribute("aria-expanded", String(!isMinimized));
  timelineMinimize.setAttribute(
    "aria-label",
    isMinimized ? "タイムラインを展開" : "タイムラインを最小化",
  );
  timelineMinimize.title = isMinimized ? "展開" : "最小化";
}

function setPlaybackRate(nextRate) {
  const now = performance.now();
  if (isPlaying) {
    const elapsedSeconds = ((now - playStartMs) / 1000) * playbackScale * playbackRate;
    playStartOffset = Math.min(playbackStopOffset, playStartOffset + elapsedSeconds);
    playStartMs = now;
    updateTimeline(Math.floor(playStartOffset), { playback: true });
  }

  playbackRate = THREE.MathUtils.clamp(nextRate, Number(speedSlider.min), Number(speedSlider.max));
  speedSlider.value = String(playbackRate);
  speedReadout.textContent = `${Number(playbackRate.toFixed(2))}×`;
  timelineInstruments.updateSpeed(playbackRate);
}

function countPointsUntil(points, time) {
  let low = 0;
  let high = points.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (points[mid].time <= time) low = mid + 1;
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
  const currentTime = timelineStart + Number(timeSlider.value) * 1000;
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

function animate() {
  const frameMs = performance.now();
  const deltaSeconds = Math.min((frameMs - lastFrameMs) / 1000, 0.1);
  lastFrameMs = frameMs;

  if (isPlaying) {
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
  } else {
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
  timelineInstruments.updateCompass(activeCamera);
  const tailAge = lapTrailEnd ? Math.max(0, frameMs - lapTrailEnd.frame) : 0;
  const showLapTrail = lapMode && (isPlaying || (lapTrailEnd && tailAge < 1000));
  const rate = lapTrailEnd?.rate ?? playbackScale * playbackRate;
  const trailOffset = lapTrailEnd?.offset ?? Math.min(playbackStopOffset,
    playStartOffset + Math.max(0, frameMs - playStartMs) / 1000 * rate);
  const trailTime = timelineStart + trailOffset * 1000;
  const lapStart = timelineStart + Math.floor((trailTime - timelineStart - (lapTrailEnd ? 1 : 0)) / 1800000) * 1800000;
  const playedMs = Math.max(0, (lapTrailEnd?.frame ?? frameMs) - lapTrailStartedAt);
  updateLapRouteTrail?.(showLapTrail ? trailTime : null, Math.max(lapStart,
    timelineStart + timelineRange.getStartSeconds() * 1000, trailTime - playedMs * rate),
  rate * 1000, tailAge * rate, sourceIsVisible);
  if (lapMode) {
    lapLayer?.animate(performance.now());
    for (const { head, points, sourceId } of elapsedRouteLines) {
      head.visible = isPlaying && sourceIsVisible(sourceId) &&
        trailTime >= points[0].time && trailTime <= points.at(-1).time;
      if (head.visible) head.position.copy(getTrackPositionAtTime(points, trailTime));
    }
  }
  if (activeMemo && !lapMode) {
    coordinateConnector.update(activeMemo, activeCamera);
  } else {
    coordinateConnector.hide();
  }
  activityFlow?.animate(frameMs);
  impressionVolume?.animate(frameMs);
  renderer.render(scene, activeCamera);
  requestAnimationFrame(animate);
}

