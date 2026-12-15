/** Renders the view-specific color keys in the shared terrace footer. */
import { IMPRESSION_COLORS } from "./impressionCloudModel.js?v=20261126-calm-flow1";
import { ui } from "./terraceLanguage.js?v=20261215-wd-place-codes";

const feelings = [
  ["positive", "ポジティブ", "Positive"],
  ["neutral", "中立", "Neutral"],
  ["ambivalent", "アンビバレント", "Ambivalent"],
  ["negative", "ネガティブ", "Negative"],
  ["unknown", "未記録・判定保留", "Not recorded / unclassified"],
];

export function renderColorKey(list, label, entries) {
  list.setAttribute("aria-label", label);
  list.replaceChildren(...entries.map(({ label: text, color }) => {
    const item = document.createElement("li");
    const swatch = document.createElement("span");
    swatch.style.setProperty("--swatch", color);
    swatch.setAttribute("aria-hidden", "true");
    item.append(swatch, text);
    return item;
  }));
}

export function bindTerraceFooter(app) {
  const footer = app.querySelector(".terrace-footer");
  const legend = footer.querySelector(".terrace-feeling-legend");
  const refreshLanguage = () => renderColorKey(legend, ui("感情の色凡例", "Feeling color key"),
    feelings.map(([id, ja, en]) => ({ label: ui(ja, en), color: IMPRESSION_COLORS[id] })));
  refreshLanguage();
  new ResizeObserver(() => {
    app.style.setProperty("--terrace-footer-height", `${footer.offsetHeight}px`);
  }).observe(footer);
  return { refreshLanguage };
}
