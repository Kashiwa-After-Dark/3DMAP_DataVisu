import * as THREE from "three";

export function createLapRouteTrail(parent, tracks, project, heightForTime) {
  const capacity = tracks.reduce((sum, track) => sum + track.points.length, 0) * 2;
  const positions = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3);
  const colors = new THREE.BufferAttribute(new Float32Array(capacity * 4), 4);
  positions.setUsage(THREE.DynamicDrawUsage);
  colors.setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", positions);
  geometry.setAttribute("color", colors);
  geometry.setDrawRange(0, 0);
  const trail = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
    transparent: true, depthWrite: false, vertexColors: true,
  }));
  trail.frustumCulled = false;
  trail.visible = false;
  parent.add(trail);
  const color = new THREE.Color("#79c9e4");
  const projected = tracks.map(({ sourceId, points }) => ({
    sourceId, points, positions: points.map(project),
  }));

  return function update(time, start, duration, elapsedAfterEnd, isSourceVisible) {
    trail.visible = false;
    if (time === null || duration <= elapsedAfterEnd) return;
    const fadeTime = time + elapsedAfterEnd;
    const cutoff = Math.max(start, fadeTime - duration);
    let index = 0;
    for (const track of projected) {
      if (!isSourceVisible(track.sourceId) || time < track.points[0].time ||
          cutoff >= track.points.at(-1).time) continue;
      for (let i = 1; i < track.points.length; i++) {
        const a = track.points[i - 1].time;
        const b = track.points[i].time;
        if (a >= time) break;
        if (b <= cutoff || b <= a || b - a > 90000) continue;
        const from = track.positions[i - 1];
        const to = track.positions[i];
        for (const t of [Math.max(a, cutoff), Math.min(b, time)]) {
          const fraction = (t - a) / (b - a);
          positions.setXYZ(index, THREE.MathUtils.lerp(from.x, to.x, fraction),
            heightForTime(t), THREE.MathUtils.lerp(from.z, to.z, fraction));
          colors.setXYZW(index++, color.r, color.g, color.b, .75 * (1 - (fadeTime - t) / duration));
        }
      }
    }
    geometry.setDrawRange(0, index);
    positions.needsUpdate = colors.needsUpdate = true;
    trail.visible = index > 0;
  };
}
