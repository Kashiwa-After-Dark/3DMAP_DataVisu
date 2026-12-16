/** Starts the research Sankey page without initializing a 3D map. */
import { loadTerraceObservations } from "./observationData.js?v=20261215-wd-place-codes";
import { buildPlaceCatalog } from "./placeSummaryModel.js";
import { bindPeoplePeriodControls } from "./peoplePeriodControls.js?v=sankey-scope-hidden1";
import { createTerraceSankey } from "./terraceSankey.js?v=sankey-restore1";
import { bindTerraceFooter } from "./terraceFooter.js?v=20261206-sankey-footer-controls";
import { bindTerraceLanguage } from "./terraceLanguage.js?v=20261215-wd-place-codes";
import { readDeckView } from "./deckViewState.js?v=20261207-2d-period";

const app = document.querySelector("#app");
app.dataset.mapView = "sankey";
document.querySelector("#terrace-reload").addEventListener("click", () => location.reload());
const footer = bindTerraceFooter(app);
const sankey = createTerraceSankey(document.querySelector("#terrace-sankey"));
const requested = readDeckView(location.search);
let controls;
bindTerraceLanguage(() => {
  footer.refreshLanguage();
  controls?.refreshLanguage();
});
sankey.show(true);
const { records, surveyRecords } = await loadTerraceObservations(undefined, { includeSurvey: true });
controls = bindPeoplePeriodControls({ sankey, records, surveyRecords, catalog: buildPlaceCatalog(records) });
if (requested.period !== null || requested.allTime || requested.allData) {
  controls.setSankeyScope({ period: requested.period ?? undefined, allTime: requested.allTime, allData: true }, false);
}
document.querySelector(".people-period-control").hidden = false;
await controls.setMode("sankey");
// The timeline only needs regular progress updates during playback.
setInterval(() => controls.animate(performance.now()), 66);
