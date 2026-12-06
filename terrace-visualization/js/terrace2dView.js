/** ファイル概要: 初めて2Dを開くときに行動メッシュ、真上の輪郭と観察詳細を準備する。 */
import { createActivityMeshLayer } from "./activityMeshLayer.js?v=20261204-inspection-link";
import { createTerraceTopAppearance } from "./terraceTopAppearance.js?v=20261123-tag-dial1";
import { TERRACE_MESH_PROJECT } from "./config.js?v=20261123-deck-grid1";
import { bindTerraceInspection } from "./terraceInspection.js?v=20261204-slide1";
import { activityText, ui } from "./terraceLanguage.js?v=20261202-language1";
import { bindTerraceComparison } from "./terraceComparison.js?v=20261203-place-charts1";

export function createTerrace2dView(view, model, canvas, records, { catalog, onTrace }) {
  const legend = document.querySelector(".terrace-activity-legend");
  let entries = [];
  function renderLegend() {
    legend.replaceChildren(...[...entries, { label: ui("該当記録なし", "No observations"), color: "#666a6c" }].map(({ id, tag, label, color }) => {
      const item = document.createElement("li");
      const swatch = document.createElement("span");
      swatch.style.setProperty("--swatch", color);
      item.append(swatch, activityText(id ?? tag, label));
      return item;
    }));
    legend.hidden = false;
  }
  const mesh = createActivityMeshLayer(view, model, TERRACE_MESH_PROJECT, (next) => {
    entries = next;
    renderLegend();
  });
  mesh.setRecords(records);
  view.onAnimate(mesh.animate);
  const inspection = bindTerraceInspection({ canvas, activityMesh: mesh, view, allRecords: records });
  const comparison = bindTerraceComparison({ records, catalog, canvas, mesh, inspection, onTrace });
  return {
    mesh,
    appearance: createTerraceTopAppearance(view, model, mesh),
    inspection,
    comparison,
    refreshLanguage() { renderLegend(); inspection.refreshLanguage(); comparison.refreshLanguage(); },
  };
}
