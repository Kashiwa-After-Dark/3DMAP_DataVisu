/** ファイル概要: 2D画面と同じ区画メッシュを調査範囲スライドに表示する。 */
import { Box3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createMeshGrid } from "../js/activityMeshModel.js?v=20261124-local-cells1";
import { FOCUS_OBJECTS, MODEL_URL } from "../js/config.js?v=20261112-regions1";
import { loadTerraceObservations } from "../js/observationData.js?v=20261215-wd-place-codes";
import { readPeopleAreas } from "../js/peopleRegionGeometry.js";
import { placeRegionCode } from "../js/placeRegionNames.js";
import { buildPlaceCatalog } from "../js/placeSummaryModel.js";
import { placeText } from "../js/terraceLanguage.js?v=20261215-wd-place-codes";

const svgNamespace = "http://www.w3.org/2000/svg";

function meshPaths(cells, width) {
  const grid = [];
  const outline = [];
  for (const cell of cells) {
    const x = cell % width;
    const y = Math.floor(cell / width);
    grid.push(`M${x} ${y}h1v1h-1z`);
    if (!cells.has(cell - width)) outline.push(`M${x} ${y}h1`);
    if (x === width - 1 || !cells.has(cell + 1)) outline.push(`M${x + 1} ${y}v1`);
    if (!cells.has(cell + width)) outline.push(`M${x} ${y + 1}h1`);
    if (x === 0 || !cells.has(cell - 1)) outline.push(`M${x} ${y}v1`);
  }
  return [grid.join(""), outline.join("")];
}

export async function buildScopeMap(target, ui) {
  const catalogRequest = loadTerraceObservations().then(({ records }) => buildPlaceCatalog(records)).catch(() => []);
  const { scene } = await new GLTFLoader().loadAsync(`${MODEL_URL}?v=20261123-monitor2`);
  scene.updateMatrixWorld(true);
  const regions = [];
  scene.traverse((object) => {
    const code = placeRegionCode(object.name);
    if (code) regions.push({ object, code });
  });
  const bounds = new Box3();
  for (const name of FOCUS_OBJECTS) bounds.expandByObject(scene.getObjectByName(name));
  const { width, cellsByCode } = createMeshGrid(bounds, readPeopleAreas(regions));
  const totalCells = new Set([...cellsByCode.values()].flat());
  if (!totalCells.size) throw new Error("No terrace mesh cells");
  const xs = Array.from(totalCells, (cell) => cell % width);
  const ys = Array.from(totalCells, (cell) => Math.floor(cell / width));
  const x = Math.min(...xs), y = Math.min(...ys);
  const map = document.createElementNS(svgNamespace, "svg");
  map.classList.add("scope-map");
  map.setAttribute("viewBox", `${x - 1} ${y - 1} ${Math.max(...xs) - x + 3} ${Math.max(...ys) - y + 3}`);
  map.setAttribute("role", "img");
  map.setAttribute("aria-label", ui("デッキの場所別2Dメッシュ図", "2D mesh map of deck places"));
  function addPaths(className) {
    return ["cells", "outline"].map((type) => {
      const path = document.createElementNS(svgNamespace, "path");
      path.classList.add(className, `scope-map-${type}`);
      map.append(path);
      return path;
    });
  }
  const base = addPaths("scope-map-base");
  meshPaths(totalCells, width).forEach((path, index) => base[index].setAttribute("d", path));
  const paths = new Map([...cellsByCode].map(([code, cells]) => [code, meshPaths(new Set(cells), width)]));
  for (const [, outlinePath] of paths.values()) {
    const outline = document.createElementNS(svgNamespace, "path");
    outline.classList.add("scope-map-outline", "scope-map-base");
    outline.setAttribute("d", outlinePath);
    map.append(outline);
  }
  const highlight = addPaths("scope-map-highlight");
  // TR-00 represents the whole terrace; the 2D grid reserves it as an aggregate.
  paths.set("TR-00", meshPaths(totalCells, width));
  const catalog = new Map((await catalogRequest).map(({ code, label }) => [code, placeText(code, label)]));
  const list = document.createElement("ul");
  list.className = "scope-places";
  let pinned, hovered, focused;
  function update() {
    const code = hovered || focused || pinned;
    const selected = paths.get(code) ?? ["", ""];
    highlight.forEach((path, index) => path.setAttribute("d", selected[index]));
    for (const button of list.querySelectorAll("button")) {
      button.classList.toggle("is-highlighted", button.dataset.code === code);
      button.setAttribute("aria-pressed", String(button.dataset.code === pinned));
    }
  }
  for (const code of [...new Set([...paths.keys(), ...catalog.keys()])].sort()) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.code = code;
    button.textContent = catalog.get(code) ?? code;
    if (!paths.has(code)) button.title = ui("2Dメッシュ範囲の登録なし", "No 2D mesh area");
    button.addEventListener("pointerenter", () => { hovered = code; update(); });
    button.addEventListener("pointerleave", () => { hovered = undefined; update(); });
    button.addEventListener("focus", () => { focused = code; update(); });
    button.addEventListener("blur", () => { focused = undefined; update(); });
    button.addEventListener("click", () => { pinned = pinned === code ? undefined : code; update(); });
    item.append(button);
    list.append(item);
  }
  update();
  target.replaceChildren(map, list);
}
