/** ファイル概要: TR-02の通り道を3Dデッキ上の細かなドットで示す。 */
import * as THREE from "three";
import { DECK_DOT_LIFT, DECK_DOT_PITCH, deckDotSize, deckRouteDots } from "./deckRouteDots.js?v=20261206-shared-dots";
import { buildDeckRouteNetwork, prepareDeckRoutePaths, sampleDeckSegment,
  DECK_ROUTE_STATION } from "./deckRouteNetwork.js?v=20261202-dot-flow1";
import { readPeopleAreas } from "./peopleRegionGeometry.js";

function addVStairPath(paths, model, ray) {
  const stairs = model.root.getObjectByName("Stairs_V_Junction");
  if (!stairs) return;
  const bounds = new THREE.Box3();
  const treads = [];
  stairs.traverse((mesh) => {
    if (!mesh.isMesh || !/light warm concrete/i.test(mesh.material?.name || "")) return;
    treads.push(mesh);
    bounds.union(new THREE.Box3().setFromObject(mesh));
  });
  if (bounds.isEmpty()) return;

  const z = (bounds.min.z + bounds.max.z) / 2;
  const entry = new THREE.Vector3(bounds.max.x - 0.01, bounds.max.y, z);
  const approach = paths.flat().reduce((nearest, point) =>
    !nearest || entry.distanceToSquared(point) < entry.distanceToSquared(nearest) ? point : nearest, null);
  if (!approach || entry.distanceTo(approach) > 0.45) return;

  const path = [approach, entry];
  for (const { x } of sampleDeckSegment(entry, { x: bounds.min.x + 0.02, z }, 0.012).slice(1)) {
    ray.ray.origin.set(x, bounds.max.y + 0.1, z);
    const hit = ray.intersectObjects(treads, false)[0];
    if (!hit) break;
    path.push(hit.point);
  }
  if (path.length > 2) paths.push(path);
}

export function createDeckRouteLayer(view, model) {
  const { peopleHeight: scale, focusMeshes } = model;
  const triangles = readPeopleAreas(model.regionSources.filter(({ code }) => code === "TR-02")).get("TR-02") ?? [];
  const paths = [];
  const ray = new THREE.Raycaster();
  ray.ray.direction.set(0, -1, 0);
  const network = buildDeckRouteNetwork(triangles);
  const { paths: rounded, isCurve } = prepareDeckRoutePaths(triangles, network, scale);
  for (const path of rounded) {
    let section = [];
    for (let i = 1; i < path.length; i++) {
      const curved = isCurve(path[i - 1], path[i]);
      const samples = sampleDeckSegment(path[i - 1], path[i]);
      for (const { x, z } of i === 1 ? samples : samples.slice(1)) {
        ray.ray.origin.set(x, model.deckBounds.max.y + 0.5, z);
        const hit = ray.intersectObjects(focusMeshes, false)[0];
        if (hit && hit.point.y >= model.deckBounds.max.y - 0.025) {
          section.push({ ...hit.point, curved });
        } else {
          if (section.length > 1) paths.push(section);
          section = [];
        }
      }
    }
    if (section.length > 1) paths.push(section);
  }
  addVStairPath(paths, model, ray);
  const layer = new THREE.Group();
  layer.name = "terrace-tr02-deck-route";
  layer.renderOrder = -1;
  const lift = scale * DECK_DOT_LIFT;
  const pitch = scale * DECK_DOT_PITCH;
  const centerHalfWidth = pitch * 2;
  const dots = deckRouteDots(paths, pitch, centerHalfWidth, pitch * 1.05, DECK_ROUTE_STATION);
  if (dots.length) {
    const pixel = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const routePattern = new Float32Array(dots.length * 2);
    dots.forEach(({ flow, grain }, i) => {
      routePattern[i * 2] = flow / (scale * 8);
      routePattern[i * 2 + 1] = grain;
    });
    pixel.setAttribute("routePattern", new THREE.InstancedBufferAttribute(routePattern, 2));
    const markerMaterial = new THREE.MeshBasicMaterial({
      opacity: 0.84, transparent: true, depthWrite: false, toneMapped: false,
    });
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    const phase = { value: 0 };
    const strength = { value: reducedMotion.matches ? 0 : 1 };
    markerMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.routePhase = phase;
      shader.uniforms.routeStrength = strength;
      shader.vertexShader = `attribute vec2 routePattern;
        uniform float routePhase;
        varying float vRouteGlow;
        ${shader.vertexShader}`.replace("#include <begin_vertex>", `#include <begin_vertex>
        float stagger = fract(routePattern.y * 17.17) * 0.19;
        float cycle = fract(routePattern.x - routePhase + stagger);
        float grainPulse = smoothstep(0.16, 0.72, fract(routePattern.y * 31.73));
        vRouteGlow = smoothstep(0.54, 0.71, cycle) * (1.0 - smoothstep(0.71, 0.93, cycle)) * grainPulse;`);
      shader.fragmentShader = `uniform float routeStrength;
        varying float vRouteGlow;
        ${shader.fragmentShader}`.replace("#include <color_fragment>", `#include <color_fragment>
        diffuseColor.rgb *= 1.0 + vRouteGlow * routeStrength * 1.15;`);
    };
    const transform = new THREE.Matrix4();
    const tint = new THREE.Color();
    const markers = new THREE.InstancedMesh(pixel, markerMaterial, dots.length);
    dots.forEach(({ x, y, z, grain }, i) => {
      const size = deckDotSize(scale, grain);
      markers.setMatrixAt(i, transform.makeScale(size, 1, size).setPosition(x, y + lift, z));
      markers.setColorAt(i, tint.setHSL(0.13, 0.08 + grain * 0.2, 0.32 + grain * 0.09, THREE.SRGBColorSpace));
    });
    layer.add(markers);
    let lastTick = null;
    view.onAnimate((time) => {
      if (!layer.visible || document.hidden || reducedMotion.matches) {
        lastTick = null;
        if (strength.value === 0) return false;
        strength.value = 0;
        return layer.visible && !document.hidden;
      }
      if (lastTick === null) lastTick = time;
      const elapsed = time - lastTick;
      if (elapsed < 42 && strength.value === 1) return false;
      phase.value = (phase.value + Math.min(elapsed, 100) / 3500) % 1;
      strength.value = 1;
      lastTick = time;
      return true;
    });
  }
  view.scene.add(layer);
  return layer;
}
