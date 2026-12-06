/** Draws the place-mode dot footprints on the model's actual deck surface. */
import * as THREE from "three";
import { DECK_DOT_LIFT, DECK_DOT_PITCH, deckDotGrain, deckDotSize } from "./deckRouteDots.js?v=20261206-shared-dots";
import { samplePlaceDots } from "./terracePlaceDotModel.js?v=20261206-central-bench";

export function createTerracePlaceDots(model, areas) {
  const scale = model.peopleHeight;
  const spacing = scale * DECK_DOT_PITCH;
  const dots = samplePlaceDots(areas, spacing);
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const halfSizes = new Float32Array(dots.length);
  geometry.setAttribute("placeDotHalfSize", new THREE.InstancedBufferAttribute(halfSizes, 1));
  const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });
  // The white gaps share the same floor grid and rounded silhouette as the green dots.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `
      attribute float placeDotHalfSize;
      varying vec2 vPlaceCell;
      varying float vPlaceDotHalfSize;
      ${shader.vertexShader}`.replace("#include <begin_vertex>", `#include <begin_vertex>
      vPlaceCell = uv - vec2(0.5);
      vPlaceDotHalfSize = placeDotHalfSize;`);
    shader.fragmentShader = `
      varying vec2 vPlaceCell;
      varying float vPlaceDotHalfSize;
      ${shader.fragmentShader}`.replace("#include <color_fragment>", `#include <color_fragment>
      float edge = max(abs(vPlaceCell.x), abs(vPlaceCell.y));
      float aa = clamp(fwidth(edge) * 0.45, 0.001, 0.09);
      float dotMask = 1.0 - smoothstep(vPlaceDotHalfSize - aa, vPlaceDotHalfSize + aa, edge);
      diffuseColor.rgb = mix(vec3(1.0), diffuseColor.rgb, dotMask);
      diffuseColor.a *= mix(0.43, 0.57, dotMask);`);
  };
  const layer = new THREE.InstancedMesh(geometry, material, dots.length);
  layer.name = "terrace-place-footprints";
  layer.renderOrder = -2;
  const tint = new THREE.Color();
  const ray = new THREE.Raycaster();
  ray.ray.direction.set(0, -1, 0);
  const matrix = new THREE.Matrix4();
  let count = 0;
  for (const { x, y, z } of dots) {
    ray.ray.origin.set(x, y + 2, z);
    const hit = ray.intersectObjects(model.focusMeshes, false)[0];
    if (!hit) continue;
    const grain = deckDotGrain(Math.round(x / spacing), Math.round(z / spacing));
    halfSizes[count] = deckDotSize(scale, grain) / (spacing * 2);
    matrix.makeScale(spacing, 1, spacing).setPosition(x, hit.point.y + scale * DECK_DOT_LIFT, z);
    layer.setMatrixAt(count, matrix);
    layer.setColorAt(count++, tint.setHSL(0.34, 0.47 + grain * 0.12, 0.54 + grain * 0.13, THREE.SRGBColorSpace));
  }
  layer.count = count;
  layer.computeBoundingSphere();
  return layer;
}
