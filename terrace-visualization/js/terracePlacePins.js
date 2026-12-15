/** Projects the names of the deck's authored places above their 3D pins. */
import * as THREE from "three";
import { placeText, ui } from "./terraceLanguage.js?v=20261215-wd-place-codes";
import { readPeopleAreas } from "./peopleRegionGeometry.js";
import { expandPlaceFootprint, placeComponentCenters } from "./terracePlaceDotModel.js?v=20261206-central-bench";
import { createTerracePlaceDots } from "./terracePlaceDots.js?v=20261206-layer-fade";

const MAP_LAYER_FADE_MS = 360;

export function createTerracePlacePins({ app, view, model, canvas, catalog, impressionCloud }) {
  const overlay = app.querySelector("#terrace-place-labels");
  const buttons = [...app.querySelectorAll("[data-terrace-layer]")];
  const names = new Map(catalog.map(({ code, label }) => [code, label]));
  const pins = new THREE.Group();
  pins.name = "terrace-place-pins";
  const height = model.peopleHeight * 1.15;
  const clearance = height * 0.85;
  const geometry = new THREE.ConeGeometry(height * 0.4, height, 3);
  geometry.rotateX(Math.PI);
  const material = new THREE.MeshStandardMaterial({
    color: 0xb6e2cc, emissive: 0x254b3d, roughness: 0.75, flatShading: true,
    transparent: true, depthWrite: false,
  });
  const placeCodes = new Set(impressionCloud.placeCodes.filter((code) => code !== "TR-02"));
  const areas = readPeopleAreas(model.regionSources.filter(({ code }) => placeCodes.has(code)));
  const ray = new THREE.Raycaster();
  ray.ray.direction.set(0, -1, 0);
  const anchors = [...placeCodes].flatMap((code) => {
    const existing = { code, anchor: impressionCloud.getAnchor(code) };
    if (code !== "TR-05") return [existing];
    const benches = placeComponentCenters(areas.get(code) ?? []).flatMap((component) => {
      for (const { x, y, z } of component) {
        ray.ray.origin.set(x, y + 2, z);
        const hit = ray.intersectObjects(model.focusMeshes, false)[0];
        if (hit) return [{ code, anchor: hit.point }];
      }
      return [];
    });
    return benches.length ? benches : [existing];
  });
  const places = anchors.map(({ code, anchor }) => {
    const pin = new THREE.Mesh(geometry, material);
    pin.position.copy(anchor).y += clearance + height / 2;
    pins.add(pin);
    const label = document.createElement("span");
    label.className = "terrace-place-label";
    overlay.append(label);
    return { code, label, top: anchor.clone().add(new THREE.Vector3(0, clearance + height, 0)) };
  });
  view.scene.add(pins);
  const displayAreas = new Map(areas);
  const centralBench = impressionCloud.getAnchor("TR-05");
  if (centralBench && areas.has("TR-05")) {
    // Widen the floor marking around the central bench without changing its observation area.
    displayAreas.set("TR-05", expandPlaceFootprint(areas.get("TR-05"), centralBench,
      { x: 0.23, negativeZ: 0.32, positiveZ: 0.13 }));
  }
  const footprints = createTerracePlaceDots(model, displayAreas);
  view.scene.add(footprints);

  let mode = "places", visible = false, guided = false, timer;
  let labelsDirty = true;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let placeBlend = 1, fade;
  function applyBlend() {
    const placesOpacity = visible ? placeBlend ** 1.3 : 0;
    const feelingsOpacity = visible ? (1 - placeBlend) ** 1.3 : 0;
    pins.visible = footprints.visible = placesOpacity > 0;
    overlay.hidden = placesOpacity === 0;
    overlay.style.opacity = placesOpacity;
    material.opacity = footprints.material.opacity = placesOpacity;
    impressionCloud.setOpacity(feelingsOpacity);
  }
  function sync(animate = false) {
    const showPlaces = !guided && mode === "places";
    const target = showPlaces ? 1 : 0;
    if (animate && visible && !reducedMotion.matches && !document.hidden && placeBlend !== target) {
      fade = { from: placeBlend, target, started: performance.now() };
    } else {
      fade = undefined;
      placeBlend = target;
      applyBlend();
    }
    app.dataset.terraceLayer = visible && showPlaces ? "places" : "feelings";
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(button.dataset.terraceLayer === app.dataset.terraceLayer));
    }
    view.invalidate();
  }
  for (const button of buttons) {
    button.addEventListener("click", () => {
      clearTimeout(timer);
      if (mode === button.dataset.terraceLayer) return;
      mode = button.dataset.terraceLayer;
      sync(true);
    });
  }
  function refreshLanguage() {
    labelsDirty = true;
    buttons[0].parentElement.setAttribute("aria-label", ui("3Dマップの表示", "3D map display"));
    buttons[0].textContent = ui("場所", "Places");
    buttons[1].textContent = ui("感情", "Feelings");
    for (const { code, label } of places) {
      label.textContent = placeText(code, names.get(code) ?? code);
    }
  }
  view.onAnimate((time) => {
    if (!fade) return false;
    const t = reducedMotion.matches ? 1 : Math.min(1, Math.max(0, (time - fade.started) / MAP_LAYER_FADE_MS));
    placeBlend = THREE.MathUtils.lerp(fade.from, fade.target, t * t * (3 - 2 * t));
    if (t === 1) fade = undefined;
    applyBlend();
    return true;
  });
  let lastSpin;
  view.onAnimate((time) => {
    if (!pins.visible || !places.length || reducedMotion.matches || document.hidden) {
      lastSpin = undefined;
      return false;
    }
    const elapsed = lastSpin === undefined ? 0 : time - lastSpin;
    if (lastSpin !== undefined && elapsed < 30) return false;
    for (const pin of pins.children) pin.rotation.y = (pin.rotation.y + Math.min(elapsed, 100) * Math.PI / 4500) % (2 * Math.PI);
    lastSpin = time;
    return true;
  });
  const screen = new THREE.Vector3();
  const projection = new THREE.Matrix4(), previousProjection = new THREE.Matrix4();
  let previousWidth = 0, previousHeight = 0;
  view.onRender(() => {
    if (overlay.hidden) return;
    const camera = view.getCamera();
    const width = canvas.clientWidth, height = canvas.clientHeight;
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (!labelsDirty && width === previousWidth && height === previousHeight && previousProjection.equals(projection)) return;
    labelsDirty = false;
    previousWidth = width;
    previousHeight = height;
    previousProjection.copy(projection);
    const occupied = [];
    const candidates = [];
    for (const { label, top } of places) {
      screen.copy(top).project(camera);
      label.hidden = Math.abs(screen.x) >= 1 || Math.abs(screen.y) >= 1 || Math.abs(screen.z) >= 1;
      if (label.hidden) continue;
      candidates.push({ label, x: (screen.x + 1) * width / 2, y: (1 - screen.y) * height / 2 - 4 });
    }
    for (const { label, x, y } of candidates.sort((a, b) => b.y - a.y)) {
      const half = label.offsetWidth / 2;
      const h = label.offsetHeight;
      const left = Math.max(half + 4, Math.min(x, width - half - 4));
      let bottom = y;
      for (const box of occupied) {
        if (left + half + 2 > box.left && left - half - 2 < box.right &&
          bottom > box.top - 2 && bottom - h < box.bottom + 2) bottom = box.top - 2;
      }
      occupied.push({ left: left - half, right: left + half, top: bottom - h, bottom });
      label.style.left = `${left}px`;
      label.style.top = `${bottom}px`;
    }
  });
  refreshLanguage();
  sync();
  return {
    refreshLanguage,
    setVisible(value) { visible = value; sync(); },
    setGuided(value) { guided = value; sync(); },
    startIntro() {
      timer = setTimeout(() => { mode = "feelings"; sync(true); }, 3000);
    },
  };
}
