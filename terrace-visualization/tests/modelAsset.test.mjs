/**
 * ファイル概要: テラス3Dモデルの参照先とファイル存在を自動確認する。
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MODEL_URL, FOCUS_OBJECTS, CONTEXT_OBJECTS, MODEL_GEOREFERENCED } from "../js/config.js";
import { appearanceRole, STATION_MONITOR_NAME, WALKWAY_ROOF_OPACITY } from "../js/appearanceSettings.js";
import { buildDeckRouteNetwork, prepareDeckRoutePaths, sampleDeckSegment } from "../js/deckRouteNetwork.js";

const bytes = readFileSync(new URL(MODEL_URL));
const jsonLength = bytes.readUInt32LE(12);
const model = JSON.parse(bytes.subarray(20, 20 + jsonLength));

test("tactile tiles are distinguishable from the floor and stair surfaces", () => {
  const roles = (name) => {
    const node = model.nodes.find((item) => item.name === name);
    return model.meshes[node.mesh].primitives.map(({ material }) => appearanceRole([name], model.materials[material].name));
  };
  assert.deepEqual(roles("Tactile_Paving"), ["tactile-paving"]);
  assert.ok(roles("Deck_Floor").every((role) => role === "floor"));
  for (const name of ["Stairs_V_Junction", "Stairs_Bic_Camera_Building_Side", "Escalator_Bic_Camera_Diagonal_Outer"]) {
    const parts = roles(name);
    assert.equal(parts.filter((role) => role === "tactile-paving").length, 1);
    assert.ok(parts.includes("detail"));
  }
});

test("the large station monitor alone keeps its original screen and frame materials", () => {
  const monitor = model.nodes.find(({ name }) => name === STATION_MONITOR_NAME);
  assert.ok(monitor, "Missing separate monitor object");
  const materials = model.meshes[monitor.mesh].primitives.map(({ material }) => model.materials[material]);
  assert.deepEqual(materials.map(({ name }) => name.split(" | ").at(-1)).sort(), ["Display black", "satin stainless steel"]);
  for (const { name, alphaMode } of materials) {
    assert.ok(!alphaMode || alphaMode === "OPAQUE");
    assert.equal(appearanceRole(["mesh", monitor.name], name), "station-monitor");
    assert.equal(appearanceRole(["Kashiwa_Station"], name), "context");
    assert.equal(appearanceRole(["Sky_Plaza"], name), "context");
  }
});

test("only the walkway roof primitive gets the transparent roof appearance", () => {
  const node = model.nodes.find(({ name }) => name === "Covered_Walkway");
  const roles = model.meshes[node.mesh].primitives.map(({ material }) => appearanceRole([node.name], model.materials[material].name));
  assert.deepEqual(roles.sort(), ["detail", "walkway-roof"]);
  assert.ok(WALKWAY_ROOF_OPACITY > 0 && WALKWAY_ROOF_OPACITY <= 0.2);
});

test("terrace uses the supplied standalone, complete embedded GLB", () => {
  assert.ok(MODEL_URL.endsWith("/3Dmodel/teras.glb"));
  assert.equal(bytes.toString("ascii", 0, 4), "glTF");
  assert.equal(bytes.readUInt32LE(4), 2);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  assert.equal(bytes.toString("ascii", 16, 20), "JSON");
  assert.ok(20 + jsonLength < bytes.length);
  assert.ok(model.buffers.every((buffer) => !buffer.uri));
  assert.ok((model.images || []).every((image) => !image.uri));
  for (const view of model.bufferViews) assert.ok((view.byteOffset || 0) + view.byteLength <= model.buffers[view.buffer].byteLength);
});

test("floor, station, plaza and hidden helper match actual node names", () => {
  for (const name of [...FOCUS_OBJECTS, ...CONTEXT_OBJECTS, "Construction_Area"]) {
    assert.ok(model.nodes.some((node) => node.name === name), `Missing ${name}`);
  }
  for (const name of FOCUS_OBJECTS) {
    const node = model.nodes.find((node) => node.name === name);
    assert.ok(Number.isInteger(node.mesh));
    for (const primitive of model.meshes[node.mesh].primitives) {
      const accessor = model.accessors[primitive.attributes.POSITION];
      assert.ok(accessor.count > 0);
      assert.ok(accessor.min.every(Number.isFinite));
      assert.ok(accessor.max.every(Number.isFinite));
      assert.ok(accessor.max[0] > accessor.min[0]);
      assert.ok(accessor.max[2] > accessor.min[2]);
    }
  }
});

test("named furniture remains available and an uncalibrated model never claims georeferencing", () => {
  assert.ok(model.nodes.some((node) => node.name.startsWith("Benches_")));
  assert.ok(model.nodes.some((node) => node.name.startsWith("Escalator_")));
  assert.ok(model.nodes.some((node) => node.name.startsWith("Planting_")));
  assert.equal(MODEL_GEOREFERENCED, false);
  assert.equal(model.nodes.find((node) => node.name === "0-tr-00").mesh, undefined);
});
test("all ten place-code planes are included in the supplied model", () => {
  for (let index = 1; index <= 10; index += 1) {
    const name = `TR-${String(index).padStart(2, "0")}`;
    const node = model.nodes.find((node) => node.name === name);
    assert.ok(node && Number.isInteger(node.mesh), `Missing region ${name}`);
    for (const primitive of model.meshes[node.mesh].primitives) {
      const position = model.accessors[primitive.attributes.POSITION];
      assert.equal(position.max[1], position.min[1]);
    }
  }
});

test("the authored TR-02 road reaches all six terminals and both sides of the deck openings", () => {
  const node = model.nodes.find(({ name }) => name === "TR-02");
  const primitive = model.meshes[node.mesh].primitives[0];
  const bin = 28 + jsonLength;
  const readAccessor = (index, stride, read) => {
    const accessor = model.accessors[index], view = model.bufferViews[accessor.bufferView];
    const start = bin + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    return Array.from({ length: accessor.count }, (_, i) => read(start + i * (view.byteStride ?? stride)));
  };
  const vertices = readAccessor(primitive.attributes.POSITION, 12, (offset) => ({
    x: bytes.readFloatLE(offset) + (node.translation?.[0] ?? 0),
    z: bytes.readFloatLE(offset + 8) + (node.translation?.[2] ?? 0),
  }));
  const indices = readAccessor(primitive.indices, 2, (offset) => bytes.readUInt16LE(offset));
  const triangles = Array.from({ length: indices.length / 3 }, (_, i) => ({
    points: indices.slice(i * 3, i * 3 + 3).map((index) => vertices[index]),
  }));
  const paths = buildDeckRouteNetwork(triangles);
  assert.ok(paths.some((path) => path.length === 2 && path[0].z === path[1].z && Math.abs(path[0].x - path[1].x) > 6),
    "The bench corridor should run straight between its two junctions");
  const westCrossings = paths.flat().filter(({ x, z }) => x > -2 && x < -1.65 && z === -0.89);
  assert.equal(westCrossings.length, 2);
  assert.equal(westCrossings[0], westCrossings[1], "The west approaches share one crossing with the main route");
  const ends = [...new Set(paths.flatMap((path) => [path[0], path.at(-1)]))];
  for (const [x, z] of [[7.366, 1.986], [-3.403, -3.667], [-6.858, 3.943], [-0.370, 2.841], [8.8865, -2.7555], [8.12, -3.764]]) {
    assert.equal(ends.filter((end) => Math.hypot(end.x - x, end.z - z) < 0.02).length, 1, `Terminal ${x}, ${z}`);
  }
  const samples = paths.flatMap((path) => path.slice(1).flatMap((end, index) => sampleDeckSegment(path[index], end)));
  const middle = samples.filter(({ x }) => Math.abs(x - 4.5) < 0.06);
  assert.ok(middle.some(({ z }) => z > 0.15), "Bench side");
  assert.ok(middle.some(({ z }) => z < -1.2), "Plaza side");
  const v = samples.filter(({ z }) => Math.abs(z - 1.6) < 0.06);
  assert.ok(v.some(({ x }) => x > -1.4 && x < -0.65), "West side of the V");
  assert.ok(v.some(({ x }) => x > 0 && x < 1), "East side of the V");
  const display = prepareDeckRoutePaths(triangles, paths, 0.22);
  assert.equal(display.paths.length, paths.length - 1, "Join both V approaches with one curve");
  const joined = display.paths.find((path) => path.some(({ z }) => z > 2.3)
    && path.some(({ x, z }) => x > 0.6 && z > 0.5)
    && path.some(({ x, z }) => x < -1.5 && z > 0));
  assert.ok(joined);
  assert.ok(joined.filter(({ z }) => z > 2.3).length > 4, "The V tip is a broad sampled curve");
  assert.ok(joined.slice(1).some((end, i) => end.z > 2.3 && display.isCurve(joined[i], end)));
  assert.ok(display.paths.some((path) => path.length === 2 && !display.isCurve(path[0], path[1])));
  assert.ok(joined.every((point) => Math.hypot(point.x + 0.370, point.z - 2.841) > 0.02),
    "The old sharp endpoint does not remain in the visible route");
});

test("floor tile colors are embedded and mapped to every floor vertex", () => {
  const node = model.nodes.find((node) => node.name === "Deck_Floor");
  for (const primitive of model.meshes[node.mesh].primitives) {
    const uv = model.accessors[primitive.attributes.TEXCOORD_0];
    assert.ok(uv, "Floor requires texture coordinates");
    assert.equal(uv.count, model.accessors[primitive.attributes.POSITION].count);
    const material = model.materials[primitive.material];
    const texture = model.textures[material.pbrMetallicRoughness.baseColorTexture.index];
    const image = model.images[texture.source];
    assert.equal(image.mimeType, "image/png");
    assert.ok(Number.isInteger(image.bufferView));
    assert.deepEqual(material.pbrMetallicRoughness.baseColorFactor ?? [1, 1, 1, 1], [1, 1, 1, 1]);
  }
});

test("the V junction has a descending stair surface level with the deck at its entry", () => {
  const stair = model.nodes.find(({ name }) => name === "Stairs_V_Junction");
  assert.ok(stair);
  const surface = model.meshes[stair.mesh].primitives.find(({ material }) => /light warm concrete/i.test(model.materials[material].name));
  assert.ok(surface);
  const { min, max } = model.accessors[surface.attributes.POSITION];
  const deck = model.nodes.find(({ name }) => name === "Deck_Floor");
  const deckTop = model.accessors[model.meshes[deck.mesh].primitives[0].attributes.POSITION].max[1];
  assert.ok(Math.abs(max[1] - deckTop) < 0.01);
  assert.ok(max[1] - min[1] > 0.8 && max[0] - min[0] > 1.7);
});


test("procedural wood and roof surfaces use embedded GLB textures", () => {
  assert.equal(model.images.length, 6);
  for (const name of ["Benches_Area_A", "Benches_Hexagonal_Opening", "Sky_Plaza", "Kashiwa_Station"]) {
    const node = model.nodes.find((node) => node.name === name);
    const textured = model.meshes[node.mesh].primitives.filter((primitive) => model.materials[primitive.material].pbrMetallicRoughness?.baseColorTexture);
    assert.ok(textured.length, `Missing baked material: ${name}`);
    for (const primitive of textured) assert.ok(Number.isInteger(primitive.attributes.TEXCOORD_0));
  }
  const floor = model.nodes.find((node) => node.name === "Deck_Floor");
  assert.ok(model.materials[model.meshes[floor.mesh].primitives[0].material].normalTexture);
});
