/** ファイル概要: 初めて2Dを開くときに行動メッシュ、真上の輪郭と観察詳細を準備する。 */
import { createActivityMeshLayer } from "./activityMeshLayer.js?v=20261124-neighbor-cells1";
import { createTerraceTopAppearance } from "./terraceTopAppearance.js?v=20261123-tag-dial1";
import { TERRACE_MESH_PROJECT } from "./config.js?v=20261123-deck-grid1";
import { bindTerraceInspection } from "./terraceInspection.js?v=20261124-local-cells1";

export function createTerrace2dView(view, model, canvas, records) {
  const legend = document.querySelector(".terrace-activity-legend");
  const mesh = createActivityMeshLayer(view, model, TERRACE_MESH_PROJECT, (entries) => {
    legend.replaceChildren(...[...entries, { label: "該当記録なし", color: "#666a6c" }].map(({ label, color }) => {
      const item = document.createElement("li");
      const swatch = document.createElement("span");
      swatch.style.setProperty("--swatch", color);
      item.append(swatch, label);
      return item;
    }));
    legend.hidden = false;
  });
  mesh.setRecords(records);
  view.onAnimate(mesh.animate);
  return {
    mesh,
    appearance: createTerraceTopAppearance(view, model, mesh),
    inspection: bindTerraceInspection({ canvas, activityMesh: mesh }),
  };
}
