import * as THREE from "three";
import { aggregateBands, bandVertices, locateSection, routeFootprint, routeSegments } from "./fieldwork-bands.js";

const LAP_MS = 30 * 60 * 1000;
const SEGMENT_LENGTH = 25;
const MAX_ROUTE_DISTANCE = 15;

export function createLapObservationLayer({ parent, tracks, memos, project, start, end, heightForTime }) {
  const group = new THREE.Group();
  group.visible = false;
  parent.add(group);
  const route = routeSegments(routeFootprint(tracks, project, start), SEGMENT_LENGTH);
  const placements = new Map();
  for (const memo of memos) {
    if (!memo.hasLocation || Math.abs(memo.lat) > 90 || Math.abs(memo.lon) > 180 ||
        memo.time < start || memo.time >= end) continue;
    const point = project(memo);
    placements.set(memo, {
      memo, point, lap: Math.floor((memo.time - start) / LAP_MS),
      location: locateSection(point, route, MAX_ROUTE_DISTANCE),
    });
  }
  const dotGeometry = new THREE.SphereGeometry(1.7, 10, 8);
  let previous = [];
  let previousColors = [];
  const arrivals = new Map();
  const materials = new Map();
  const lapHeight = (lap) => heightForTime(start + (lap + .5) * LAP_MS);
  const margin = (heightForTime(start + LAP_MS) - heightForTime(start)) * .15;

  function material(color) {
    if (!materials.has(color)) materials.set(color, new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: .58, depthWrite: false, side: THREE.DoubleSide,
    }));
    return materials.get(color);
  }

  function update(selected, getVisual, playbackFrame = null) {
    if (!group.visible) return;
    const records = selected.flatMap((memo) => {
      const placement = placements.get(memo);
      if (!placement) return [];
      const { id, color } = getVisual(memo);
      return [{ ...placement, category: id, color }];
    });
    if (playbackFrame === null) arrivals.clear();
    else {
      const seen = new Set(previous);
      for (const { memo } of records) {
        if (!seen.has(memo)) arrivals.set(memo, playbackFrame + 420);
      }
    }
    if (records.length === previous.length && records.every((record, i) =>
      record.memo === previous[i] && record.category === previousColors[i][0] &&
      record.color === previousColors[i][1])) return;
    previous = records.map(({ memo }) => memo);
    previousColors = records.map(({ category, color }) => [category, color]);
    for (const mesh of group.children) {
      if (mesh.geometry !== dotGeometry) mesh.geometry.dispose();
      mesh.userData.highlight?.dispose();
    }
    group.clear();
    for (const entry of materials.values()) entry.dispose();
    materials.clear();

    const runs = aggregateBands(records);
    const baseline = aggregateBands([...placements.values()].map((placement) => ({
      ...placement, category: getVisual(placement.memo).id,
    })));
    const maximum = Math.max(1, ...baseline.flatMap((run) => run.map(({ records }) => records.length)));
    for (const run of runs) {
      const first = run[0].records[0];
      const levels = run.map(({ lap, records }) => ({
        y: lapHeight(lap), width: SEGMENT_LENGTH * .45 * records.length / maximum,
      }));
      const bottom = levels[0];
      const top = levels.at(-1);
      levels.unshift({ y: bottom.y - margin, width: bottom.width });
      levels.push({ y: top.y + margin, width: top.width });
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(bandVertices(first.location.section, levels), 3));
      const mesh = new THREE.Mesh(geometry, material(first.color));
      mesh.userData.levels = run;
      group.add(mesh);
    }
    for (const record of records) {
      if (record.location) continue;
      const dot = new THREE.Mesh(dotGeometry, material(record.color));
      dot.position.set(record.point.x, lapHeight(record.lap), record.point.z);
      dot.userData.memo = record.memo;
      group.add(dot);
    }
  }

  function animate(now) {
    for (const [memo, until] of arrivals) if (until <= now) arrivals.delete(memo);
    if (!group.visible) return;
    for (const mesh of group.children) {
      const { memo, levels, highlight } = mesh.userData;
      if (!arrivals.size && !highlight) continue;
      let until = memo ? arrivals.get(memo) ?? 0 : 0;
      for (const level of levels ?? []) {
        for (const record of level.records) until = Math.max(until, arrivals.get(record.memo) ?? 0);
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
      const strength = (until - now) / 420;
      mesh.material.opacity = .58 + .37 * strength;
      mesh.material.color.copy(mesh.userData.baseMaterial.color).lerp(white, .28 * strength);
    }
  }

  const white = new THREE.Color(0xffffff);

  function pick(raycaster) {
    if (!group.visible) return null;
    const hit = raycaster.intersectObjects(group.children, false)[0];
    if (!hit) return null;
    if (hit.object.userData.memo) return hit.object.userData.memo;
    const nearest = hit.object.userData.levels.reduce((best, level) =>
      Math.abs(lapHeight(level.lap) - hit.point.y) < Math.abs(lapHeight(best.lap) - hit.point.y) ? level : best);
    return nearest.records[0].memo;
  }

  return { setVisible(visible) { group.visible = visible; arrivals.clear(); }, update, animate, pick };
}
