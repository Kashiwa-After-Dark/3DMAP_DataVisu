/** ファイル概要: 初めて2Dを開くときに行動メッシュ、真上の輪郭と観察詳細を準備する。 */
import { createActivityMeshLayer } from "./activityMeshLayer.js?v=20261206-annotation-footer";
import { createTerraceTopAppearance } from "./terraceTopAppearance.js?v=20261123-tag-dial1";
import { TERRACE_MESH_PROJECT } from "./config.js?v=20261123-deck-grid1";
import { bindTerraceInspection } from "./terraceInspection.js?v=20261206-annotation-footer";
import { activityText, ui } from "./terraceLanguage.js?v=20261202-language1";
import { bindTerraceComparison } from "./terraceComparison.js?v=20261203-place-charts1";
import { summarizePlacePeriods } from "./placeInsightModel.js?v=20261203-place-dots14";
import { placeActivityEntries } from "./placeInsights.js?v=20261206-annotation-footer";
import { renderColorKey } from "./terraceFooter.js?v=20261206-sankey-footer-controls";

export function createTerrace2dView(view, model, canvas, records, { catalog, onTrace }) {
  const legend = document.querySelector(".terrace-activity-legend");
  const mesh = createActivityMeshLayer(view, model, TERRACE_MESH_PROJECT);
  const meshEntries = mesh.setRecords(records);
  const activities = summarizePlacePeriods(records).activities;
  const chartIds = new Set(activities.map(({ id }) => id));
  function renderLegend() {
    const entries = [
      ...placeActivityEntries(activities, (id) => mesh.tagEntry(id)?.color),
      ...meshEntries.filter(({ tag }) => !chartIds.has(tag)).map(({ tag, label, color }) => ({
        label: activityText(tag, label), color,
      })),
      { label: ui("該当記録なし", "No observations"), color: "#666a6c" },
    ];
    renderColorKey(legend, ui("行動タグの色凡例", "Activity tag color key"), entries);
  }
  renderLegend();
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
