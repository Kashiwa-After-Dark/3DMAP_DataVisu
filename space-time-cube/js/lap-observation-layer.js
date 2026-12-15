import * as THREE from "three";
import { aggregateBands, bandVertices, locateSection, routeFootprint, routeSegments } from "./fieldwork-bands.js";

const LAP_MS = 30 * 60 * 1000;
const LAP_FADE_MS = 600;
const SEGMENT_LENGTH = 25;
const MAX_ROUTE_DISTANCE = 15;

export function recordedPeopleCount(record) {
  if (record.recordType !== "people" || record.inputFormat !== "field_csv") return null;
  const value = record.countMin;
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value.trim()))) return null;
  const count = Number(value);
  if (!Number.isSafeInteger(count) || count < 0) return null;
  return record.countOver30 ? Math.max(30, count) : count;
}

const sumPeople = (records) => records.reduce((sum, record) => sum + record.count, 0);

export function nextLapPlaybackStep(current, elapsedPosition, end) {
  const lapSeconds = LAP_MS / 1000;
  const boundary = (Math.floor(current / lapSeconds) + 1) * lapSeconds;
  const next = Math.min(boundary, end);
  return elapsedPosition >= next ? next : null;
}

export function createLapObservationLayer({ parent, tracks, memos, project, start, end, heightForTime, getCount }) {
  const group = new THREE.Group();
  group.renderOrder = 30;
  group.visible = false;
  parent.add(group);
  const selection = new THREE.Group();
  selection.renderOrder = 31;
  parent.add(selection);
  let selectedMemo = null;
  const selectionMaterial = new THREE.MeshBasicMaterial({
    transparent: true, opacity: .72, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
  });
  const route = routeSegments(routeFootprint(tracks, project, start), SEGMENT_LENGTH);
  const placements = new Map();
  const knownIds = new Set();
  for (const memo of memos) {
    if (!memo.hasLocation || Math.abs(memo.lat) > 90 || Math.abs(memo.lon) > 180 ||
        memo.time < start || memo.time >= end) continue;
    const point = project(memo);
    const count = getCount(memo);
    const duplicate = memo.id != null && knownIds.has(memo.id);
    if (memo.id != null) knownIds.add(memo.id);
    placements.set(memo, {
      memo, point, count, duplicate, lap: Math.floor((memo.time - start) / LAP_MS),
      location: locateSection(point, route, MAX_ROUTE_DISTANCE),
    });
  }
  const baseline = aggregateBands([...placements.values()]
    .filter(({ count, duplicate }) => count > 0 && !duplicate)
    .map((placement) => ({ ...placement, category: "all" })));
  const maximum = Math.max(1, ...baseline.flatMap((run) => run.map(({ records }) => sumPeople(records))));
  const widthPerPerson = SEGMENT_LENGTH * .60 / maximum;
  const dotGeometry = new THREE.SphereGeometry(1.7, 10, 8);
  const zeroGeometry = new THREE.TorusGeometry(1.7, .32, 6, 14);
  let previous = [];
  let previousColors = [];
  const arrivals = new Map();
  const materials = new Map();
  const lapHeight = (lap) => heightForTime(start + (lap + .5) * LAP_MS);
  const margin = (heightForTime(start + LAP_MS) - heightForTime(start)) * .15;

  function material(color) {
    if (!materials.has(color)) materials.set(color, new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: .58, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    }));
    return materials.get(color);
  }

  function update(selected, getVisual, playbackFrame, preserveArrivals = false) {
    if (!group.visible) return [];
    const records = selected.flatMap((memo) => {
      const placement = placements.get(memo);
      if (!placement || placement.duplicate) return [];
      const { id, color } = getVisual(memo);
      return [{ ...placement, category: id, color }];
    });
    if (playbackFrame === null && !preserveArrivals) arrivals.clear();
    if (playbackFrame !== null) {
      const seen = new Set(previous);
      for (const { memo } of records) {
        if (!seen.has(memo)) arrivals.set(memo, playbackFrame + LAP_FADE_MS);
      }
    }
    if (records.length === previous.length && records.every((record, i) =>
      record.memo === previous[i] && record.category === previousColors[i][0] &&
      record.color === previousColors[i][1])) return previous;
    previous = records.map(({ memo }) => memo);
    previousColors = records.map(({ category, color }) => [category, color]);
    for (const mesh of group.children) {
      if (mesh.geometry !== dotGeometry && mesh.geometry !== zeroGeometry) mesh.geometry.dispose();
      mesh.userData.highlight?.dispose();
    }
    group.clear();
    for (const entry of materials.values()) entry.dispose();
    materials.clear();

    const runs = aggregateBands(records.filter(({ count }) => count > 0));
    for (const run of runs) {
      const first = run[0].records[0];
      const levels = run.map(({ lap, records }) => ({
        y: lapHeight(lap), width: widthPerPerson * sumPeople(records),
      }));
      const bottom = levels[0];
      const top = levels.at(-1);
      levels.unshift({ y: bottom.y - margin, width: bottom.width });
      levels.push({ y: top.y + margin, width: top.width });
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(bandVertices(first.location.section, levels), 3));
      const mesh = new THREE.Mesh(geometry, material(first.color));
      mesh.userData.levels = run;
      mesh.userData.profile = { section: first.location.section, levels };
      group.add(mesh);
    }
    for (const record of records) {
      if (record.location && record.count > 0) continue;
      const dot = new THREE.Mesh(record.count === 0 ? zeroGeometry : dotGeometry, material(record.color));
      dot.position.set(record.point.x, lapHeight(record.lap), record.point.z);
      dot.userData.memo = record.memo;
      group.add(dot);
    }
    drawSelection();
    return previous;
  }

  function drawSelection() {
    for (const mesh of selection.children) if (mesh.geometry !== dotGeometry) mesh.geometry.dispose();
    selection.clear();
    if (!group.visible || !selectedMemo) return;
    for (const mesh of group.children) {
      const { memo, levels, profile } = mesh.userData;
      if (memo === selectedMemo) {
        selectionMaterial.color.copy(mesh.material.color);
        const overlay = new THREE.Mesh(dotGeometry, selectionMaterial);
        overlay.position.copy(mesh.position);
        selection.add(overlay);
        return;
      }
      const level = levels?.find(({ records }) => records.some((record) => record.memo === selectedMemo));
      if (!level) continue;
      const profileLevels = profile.levels;
      const y = recordHeight(selectedMemo, profile);
      const firstY = profileLevels[0].y;
      const lastY = profileLevels.at(-1).y;
      const height = Math.min(margin * 2, (lastY - firstY) / 2);
      const bottom = THREE.MathUtils.clamp(y - height / 2, firstY, lastY - height);
      const top = bottom + height;
      const at = (sampleY) => {
        const i = profileLevels.findIndex((point) => point.y >= sampleY);
        const b = profileLevels[i] ?? profileLevels.at(-1);
        const a = i > 0 ? profileLevels[i - 1] : b;
        return {
          y: sampleY,
          width: a === b ? b.width : THREE.MathUtils.lerp(a.width, b.width, (sampleY - a.y) / (b.y - a.y)),
        };
      };
      const slice = [at(bottom), ...profileLevels.filter(({ y }) => y > bottom && y < top), at(top)];
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(bandVertices(profile.section, slice), 3));
      const patch = new THREE.Mesh(geometry, selectionPatchMaterial);
      patch.renderOrder = 100;
      selection.add(patch);
      return;
    }
  }

  const selectionPatchMaterial = new THREE.MeshBasicMaterial({
    color: "#fff3aa", depthTest: false, depthWrite: false, transparent: true, opacity: .76,
    side: THREE.DoubleSide,
  });

  function recordHeight(memo, profile) {
    const { levels } = profile;
    return THREE.MathUtils.clamp(heightForTime(memo.time), levels[0].y, levels.at(-1).y);
  }

  function setSelected(memo) {
    if (selectedMemo === memo) return;
    selectedMemo = memo;
    drawSelection();
  }

  function animate(now) {
    for (const [memo, until] of arrivals) if (until <= now) arrivals.delete(memo);
    if (!group.visible) return;
    for (const mesh of group.children) {
      const { memo, levels, highlight } = mesh.userData;
      if (!arrivals.size && !highlight) continue;
      let until = memo ? arrivals.get(memo) ?? 0 : 0;
      let hasEarlierRecords = false;
      for (const level of levels ?? []) {
        for (const record of level.records) {
          const arrival = arrivals.get(record.memo) ?? 0;
          until = Math.max(until, arrival);
          if (!arrival) hasEarlierRecords = true;
        }
      }
      if (until <= now) {
        if (highlight) {
          mesh.material = mesh.userData.baseMaterial;
          highlight.dispose();
          mesh.userData.highlight = null;
        }
        continue;
      }
      if (!highlight) {
        mesh.userData.baseMaterial = mesh.material;
        mesh.userData.highlight = mesh.material.clone();
        mesh.material = mesh.userData.highlight;
      }
      const progress = THREE.MathUtils.clamp(1 - (until - now) / LAP_FADE_MS, 0, 1);
      const eased = progress * progress * (3 - 2 * progress);
      mesh.material.opacity = hasEarlierRecords ? .58 : .58 * (.12 + .88 * eased);
    }
  }

  function pick(raycaster) {
    if (!group.visible) return null;
    const hit = raycaster.intersectObjects(group.children, false)[0];
    if (!hit) return null;
    if (hit.object.userData.memo) return hit.object.userData.memo;
    const { levels, profile } = hit.object.userData;
    const ranked = levels.flatMap(({ records }) => records.map(({ memo }) => ({
      memo, distance: Math.abs(recordHeight(memo, profile) - hit.point.y),
    }))).sort((a, b) => a.distance - b.distance);
    const closest = ranked.filter(({ distance }) => distance - ranked[0].distance < 1e-6);
    return closest.length === 1 ? closest[0].memo :
      closest.find(({ memo }) => memo === selectedMemo)?.memo ?? null;
  }

  function hasReachedLap(memo, time) {
    const placement = placements.get(memo);
    return placement !== undefined && start + placement.lap * LAP_MS <= time;
  }

  return { setVisible(visible) { group.visible = visible; arrivals.clear(); drawSelection(); }, setSelected, update, animate, pick, hasReachedLap };
}
