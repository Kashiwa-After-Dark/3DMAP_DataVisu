import * as THREE from "three";
import { createMapDisplay } from "./screen-control/map-display.js";
import { getTimeRange, loadRouteDataset } from "../../backend/routeData.js";
import { TIME_START_HOUR, TIME_END_HOUR } from "./screen-control/settings.js";
import { PUBLIC_SURVEY_DATE } from "../../backend/surveyConfig.js";
import { getActivityType } from "../../backend/activityClassifier.js";
import { storedEmotionId } from "../../backend/storedEmotion.js";
import { routeSegments, locateSection, aggregateBands, bandVertices } from "./fieldwork-bands.js";

const element = (id) => document.getElementById(id);
const canvas = element("cube");
const status = element("status");
const mode = element("mode");
const period = element("period");
const records = element("records");
const detail = element("detail");
const heightMode = element("height-mode");
const LAP_MS = 30 * 60 * 1000;
const LAYER_HEIGHT = 20;
const REFERENCE_ROUTE = "6beef4fc-fbe7-4925-a1af-0c1406cf4f0f";
const colors = new Map();
const marks = [];
const enabled = new Set();
const emotions = {
  positive: { label: "ポジティブ", color: "#19845e" },
  neutral: { label: "中立・感情なし", color: "#326eb9" },
  negative: { label: "ネガティブ", color: "#bd4465" },
  unknown: { label: "未分類・要確認", color: "#748190" },
};
const format = (options) => new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", ...options });
const clock = format({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dateTime = format({ dateStyle: "medium", timeStyle: "medium" });
const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo", dateStyle: "short" });
const hour = format({ hour: "2-digit", hourCycle: "h23" });
element("date").textContent = PUBLIC_SURVEY_DATE + " / 柏駅周辺";

function classification(memo) {
  if (mode.value === "emotion") {
    const id = storedEmotionId(memo, "observer") || "unknown";
    return { id, ...emotions[id] };
  }
  if (memo.recordType === "objects") return { id: "objects", label: "物の観察", color: "#567b8c" };
  return getActivityType(memo);
}

function routeFootprint(tracks, project, surveyStart) {
  const track = tracks.find(({ routeId }) => routeId === REFERENCE_ROUTE);
  if (!track) return [];
  const points = track.points.filter(({ lat, lon }) => Math.abs(lat) <= 90 && Math.abs(lon) <= 180);
  const first = points[0];
  if (!first || Math.abs(first.time - surveyStart) > 60000) return [];
  const origin = project(first);
  let finish = -1;
  let nearest = 8;
  for (const [index, point] of points.entries()) {
    const elapsed = (point.time - first.time) / 60000;
    if (elapsed < 29 || elapsed > 32) continue;
    const distance = origin.distanceTo(project(point));
    if (distance < nearest) {
      nearest = distance;
      finish = index;
    }
  }
  return finish >= 3 ? points.slice(0, finish + 1).map(project) : [];
}

function makeLapWall(footprint, bottom, top) {
  const group = new THREE.Group();
  const vertices = [];
  for (let index = 0; index < footprint.length; index++) {
    const a = footprint[index];
    const b = footprint[(index + 1) % footprint.length];
    vertices.push(a.x, bottom, a.z, b.x, bottom, b.z, a.x, top, a.z,
      b.x, bottom, b.z, b.x, top, b.z, a.x, top, a.z);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  group.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    color: "#849aaa", transparent: true, opacity: .035, depthWrite: false, side: THREE.DoubleSide,
  })));
  return group;
}

async function main() {
  const map = createMapDisplay(canvas);
  const { scene, renderer, perspectiveCamera: camera, controls, geoToWorld, raycaster, pointer } = map;
  scene.background.set("#f1f4f8");
  map.groundGrid.visible = false;
  const center = new THREE.Vector3();
  let distance = 350;
  function reset() {
    controls.target.copy(center);
    const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    camera.position.copy(center).add(new THREE.Vector3(1, .88, 1.2).normalize().multiplyScalar(distance / Math.min(1, aspect)));
    camera.far = Math.max(5000, distance * 10);
    camera.updateProjectionMatrix();
    controls.update();
  }
  element("reset").onclick = reset;
  reset();
  const observer = new ResizeObserver(() => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  });
  observer.observe(canvas);
  renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
  let mapError = false;
  let refreshStatus = () => {};
  map.loadModel((model) => {
    const gray = new THREE.MeshBasicMaterial({ color: "#dce1e7", side: THREE.DoubleSide });
    model.traverse((object) => {
      if (!object.isMesh) return;
      for (const material of [object.material].flat()) material?.dispose();
      object.material = gray;
    });
  }, () => { mapError = true; refreshStatus(); });

  const dataset = await loadRouteDataset([]);
  const { start, end } = getTimeRange(Date.parse(PUBLIC_SURVEY_DATE + "T12:00:00+09:00"), TIME_START_HOUR, TIME_END_HOUR);
  const footprint = routeFootprint(dataset.tracks, geoToWorld, start);
  const segmentSize = element("segment-size");
  const bands = new THREE.Group();
  const offRouteGeometry = new THREE.SphereGeometry(1.7, 10, 8);
  const offRoute = new THREE.Group();
  scene.add(bands, offRoute);
  const laps = [];
  const originalMaterial = new THREE.MeshBasicMaterial();
  const valid = dataset.memos.filter((memo) => memo.hasLocation && Math.abs(memo.lat) <= 90 &&
    Math.abs(memo.lon) <= 180 && memo.time >= start && memo.time < end && day.format(memo.time) === PUBLIC_SURVEY_DATE);
  const yAt = (time) => (time - start) / LAP_MS * LAYER_HEIGHT;
  const bounds = new THREE.Box3();
  const shape = new THREE.BoxGeometry(4, 1.3, 4);
  const outline = new THREE.LineSegments(new THREE.EdgesGeometry(shape), new THREE.LineBasicMaterial({ color: "#1c3557" }));
  outline.visible = false;
  scene.add(outline);

  for (const memo of valid) {
    const mesh = new THREE.Mesh(shape, originalMaterial);
    mesh.position.copy(geoToWorld(memo));
    bounds.expandByPoint(mesh.position);
    scene.add(mesh);
    marks.push({ memo, mesh, hour: hour.format(memo.time), lap: Math.floor((memo.time - start) / LAP_MS) });
  }

  footprint.forEach((point) => bounds.expandByPoint(point));
  if (!bounds.isEmpty()) {
    bounds.expandByScalar(12);
    bounds.min.y = 0;
    bounds.max.y = yAt(end) + 2;
    const size = bounds.getSize(new THREE.Vector3());
    bounds.getCenter(center);
    distance = size.length() * 1.08;
    reset();
    if (footprint.length) {
      const base = new THREE.BufferGeometry().setFromPoints(
        footprint.map(({ x, z }) => new THREE.Vector3(x, .05, z)),
      );
      scene.add(new THREE.LineLoop(base, new THREE.LineBasicMaterial({
        color: "#647789", transparent: true, opacity: .16, depthWrite: false,
      })));
    }
    for (let time = start; time < end; time += LAP_MS) {
      const bottom = yAt(time);
      const top = yAt(time + LAP_MS);
      const wall = footprint.length ? makeLapWall(footprint, bottom, top) : new THREE.Group();
      const range = clock.format(time) + "–" + (time + LAP_MS === end && TIME_END_HOUR === 24 ? "24:00" : clock.format(time + LAP_MS));
      const title = (laps.length + 1) + "周目 " + range;
      scene.add(wall);
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = true;
      checkbox.onchange = () => {
        wall.visible = checkbox.checked;
        update();
      };
      const row = document.createElement("label");
      row.append(checkbox, title);
      element("laps").append(row);
      laps.push({ checkbox, title });
    }
  }
  for (const value of [...new Set(marks.map((mark) => mark.hour))].sort()) {
    period.add(new Option(value + "時台", value));
  }

  function select(mark) {
    detail.replaceChildren();
    outline.visible = Boolean(mark);
    records.value = mark ? String(marks.indexOf(mark)) : "";
    if (!mark) return;
    outline.position.copy(mark.mesh.position);
    const memo = mark.memo;
    const fields = [
      ["観察日時", dateTime.format(memo.time)], ["場所", memo.place],
      ["予定周回", laps[mark.lap].title],
      ["座標", memo.lat + ", " + memo.lon], ["観察対象", memo.subject || memo.name],
      ["行動", memo.activity], ["印象", memo.impression],
      ["観察内容", memo.desc], ["コメント", memo.recordMemo], ["その他", memo.other],
    ];
    for (const [label, value] of fields) {
      if (!value) continue;
      const line = document.createElement("p");
      const name = document.createElement("strong");
      name.textContent = label + " ";
      line.append(name, value);
      detail.append(line);
    }
  }
  function selectBand(run) {
    select(null);
    const summary = document.createElement("strong");
    const first = run[0].records[0];
    summary.textContent = "区間 " + (first.location.section.index + 1) + " / " + classification(first.memo).label;
    detail.append(summary);
    for (const level of run) {
      const heading = document.createElement("p");
      heading.textContent = laps[level.lap].title + " · " + level.records.length + "件";
      detail.append(heading);
      for (const mark of level.records) {
        const row = document.createElement("p");
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = clock.format(mark.memo.time) + " " + mark.memo.name;
        button.onclick = () => select(mark);
        row.append(button);
        detail.append(row);
      }
    }
  }
  function redrawBands(visible) {
    for (const mesh of [...bands.children]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      bands.remove(mesh);
    }
    offRoute.clear();
    if (heightMode.value === "time") return;
    for (const mark of visible) {
      mark.mesh.visible = false;
      if (mark.location) continue;
      const dot = new THREE.Mesh(offRouteGeometry, mark.mesh.material);
      dot.position.copy(mark.mesh.position);
      dot.userData.mark = mark;
      offRoute.add(dot);
    }
    for (const run of aggregateBands(visible)) {
      const first = run[0].records[0];
      const section = first.location.section;
      const levels = run.map(({ lap, records }) => ({
        y: (lap + .5) * LAYER_HEIGHT, width: Number(segmentSize.value) * .45 * records.length / maxCount,
      }));
      const bottom = levels[0];
      const top = levels.at(-1);
      levels.unshift({ y: bottom.y - 3, width: bottom.width });
      levels.push({ y: top.y + 3, width: top.width });
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(bandVertices(section, levels), 3));
      const material = first.mesh.material.clone();
      material.side = THREE.DoubleSide;
      material.opacity = .58;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.userData.run = run;
      bands.add(mesh);
    }
  }
  let maxCount = 1;
  let visibleCount = 0;
  function assignSections() {
    const route = routeSegments(footprint, Number(segmentSize.value));
    for (const mark of marks) mark.location = locateSection(mark.mesh.position, route, 15);
    maxCount = Math.max(1, ...aggregateBands(marks).flatMap((run) => run.map((level) => level.records.length)));
  }
  function update() {
    records.length = 1;
    const visible = [];
    for (const [index, mark] of marks.entries()) {
      mark.mesh.position.y = heightMode.value === "lap" ? (mark.lap + .5) * LAYER_HEIGHT : yAt(mark.memo.time);
      mark.mesh.visible = laps[mark.lap].checkbox.checked && enabled.has(mark.category) && (!period.value || period.value === mark.hour);
      if (!mark.mesh.visible) continue;
      visible.push(mark);
      records.add(new Option(clock.format(mark.memo.time) + " " + mark.memo.name, String(index)));
    }
    visibleCount = visible.length;
    redrawBands(visible);
    select(null);
    refreshStatus();
  }
  refreshStatus = () => {
    const count = visibleCount;
    const omitted = (dataset.counts ? dataset.counts.people + dataset.counts.objects : dataset.memos.length) - marks.length;
    status.textContent = (dataset.errors.length ? "調査データを取得できませんでした。" :
      count + "件表示 / 配置可能 " + marks.length + "件" + (omitted > 0 ? "、配置対象外 " + omitted + "件" : "")) +
      (!dataset.errors.length && !footprint.length ? " 一周の代表軌跡を確認できないため、側面は表示していません。" : "") +
      (mapError ? " 地図モデルを読み込めませんでした。" : "");
  };
  function recolor() {
    enabled.clear();
    element("legend").replaceChildren();
    for (const mark of marks) {
      const category = classification(mark.memo);
      mark.category = category.id;
      if (!colors.has(category.color)) {
        colors.set(category.color, new THREE.MeshBasicMaterial({
          color: category.color, transparent: true, opacity: .54, depthWrite: false,
        }));
      }
      mark.mesh.material = colors.get(category.color);
      if (enabled.has(category.id)) continue;
      enabled.add(category.id);
      const label = document.createElement("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = true;
      checkbox.onchange = () => {
        if (checkbox.checked) enabled.add(category.id);
        else enabled.delete(category.id);
        update();
      };
      const swatch = document.createElement("span");
      swatch.className = "swatch";
      swatch.style.backgroundColor = category.color;
      swatch.setAttribute("aria-hidden", "true");
      label.append(checkbox, swatch, category.label);
      element("legend").append(label);
    }
    assignSections();
    update();
  }
  recolor();
  originalMaterial.dispose();
  heightMode.onchange = update;
  segmentSize.onchange = () => { assignSections(); update(); };
  mode.onchange = recolor;
  period.onchange = update;
  records.onchange = () => select(records.value === "" ? null : marks[Number(records.value)]);

  let press;
  canvas.addEventListener("pointerdown", (event) => { press = event.isPrimary ? event : null; });
  canvas.addEventListener("pointerup", (event) => {
    if (!press || press.pointerId !== event.pointerId || press.button !== 0 ||
      Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) > 5) return;
    const box = canvas.getBoundingClientRect();
    pointer.set((event.clientX - box.left) / box.width * 2 - 1, 1 - (event.clientY - box.top) / box.height * 2);
    raycaster.setFromCamera(pointer, camera);
    const candidates = [...bands.children, ...offRoute.children, ...marks.filter(({ mesh }) => mesh.visible).map(({ mesh }) => mesh)];
    const hit = raycaster.intersectObjects(candidates, false)[0]?.object;
    if (hit?.userData.run) selectBand(hit.userData.run);
    else select(hit?.userData.mark ?? marks.find(({ mesh }) => mesh === hit));
  });
}

main().catch((error) => {
  console.error(error);
  status.textContent = "表示を初期化できませんでした。WebGLと通信環境を確認してください。";
});
