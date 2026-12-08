/** Shares the terrace return location with the standalone slide deck. */
const VIEWS = ["3d", "2d", "sankey"];
const PERIODS = ["0", "1", "2"];

export function readDeckView(search) {
  const query = new URLSearchParams(search);
  const view = query.get("view");
  const period = query.get("period");
  return {
    lang: query.get("lang") === "en" ? "en" : "ja",
    view: VIEWS.includes(view) ? view : null,
    period: PERIODS.includes(period) ? Number(period) : null,
    allTime: (view === "sankey" || view === "2d") && query.get("allTime") === "1",
    allData: view === "sankey" && query.get("allData") === "1",
  };
}

export function deckViewParams({ lang, view, period, allTime, allData }) {
  const params = new URLSearchParams({ lang: lang === "en" ? "en" : "ja" });
  if (VIEWS.includes(view)) params.set("view", view);
  if (PERIODS.includes(String(period))) params.set("period", period);
  if ((view === "sankey" || view === "2d") && allTime) params.set("allTime", "1");
  if (view === "sankey" && allData) params.set("allData", "1");
  return params;
}
