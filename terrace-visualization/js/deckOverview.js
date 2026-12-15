/** ファイル概要: 2D地図でデッキ全体の時間帯別の観察件数と行動内訳を表示する。 */
import { AGE_STYLES } from "../../backend/visualEncoding.js";
import { createIcons, X } from "https://cdn.jsdelivr.net/npm/lucide@0.468.0/+esm";
import { COMPARISON_PERIODS } from "./terraceComparisonModel.js?v=20261202-compare1";
import { createPlaceStackCharts, placeActivityEntries, placeAgeLabel } from "./placeInsights.js?v=20261208-deck-layout";
import { summarizeDeckTimelineAttributes, summarizePlacePeriods } from "./placeInsightModel.js?v=20261208-deck-layout";
import { renderColorKey } from "./terraceFooter.js?v=20261206-sankey-footer-controls";
import { ui } from "./terraceLanguage.js?v=20261215-wd-place-codes";

const genderCategories = [
  ["female", "女性", "Female", "#ffc27a"],
  ["male", "男性", "Male", "#8fd0f2"],
  ["mixed", "混合", "Mixed", "#e879f9"],
  ["unknown", "不明", "Unknown", "#a7b9b3"],
  ["object", "物の記録", "Object record", "#e6edf0"],
];
const compactAgeLabels = {
  C: ["中学以下", "≤MS"], H: ["高校", "HS"], U: ["大学", "Uni"],
  Y: ["若手", "Young"], A: ["中高年", "Middle"], S: ["高齢", "Older"],
  MX: ["混合", "Mixed"], UN: ["不明", "N/A"], OBJ: ["物", "Obj"],
};
const node = (type, text, className) => {
  const element = document.createElement(type);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
};
const countLabel = (count) => ui(`${count}件`, `${count} records`);
const halfHour = (index) => `${18 + Math.floor(index / 2)}:${index % 2 ? "30" : "00"}`;
const intervalLabels = Array.from({ length: 12 }, (_, index) => `${halfHour(index)}–${halfHour(index + 1)}`);
const binsPerPeriod = 4;

export function bindDeckOverview(records, colorForTag, canvas) {
  const panel = document.querySelector("#deck-overview-panel");
  const attributes = summarizeDeckTimelineAttributes(records, { minutes: 30 });
  const deck = summarizePlacePeriods(records);
  const observationTotals = summarizeDeckTimelineAttributes(records).map(({ total }) => total);
  const maximum = Math.max(1, ...attributes.map(({ total }) => total));
  const { stackChart, tooltip } = createPlaceStackCharts(panel);
  function renderAttributes(field) {
    const section = node("section", undefined, "deck-attribute-chart");
    const isGender = field === "gender";
    const title = isGender ? ui("性別", "Gender") : ui("年齢", "Age");
    const categories = isGender
      ? genderCategories.map(([id, ja, en, color]) => ({ id, label: ui(ja, en), color }))
      : Object.entries(AGE_STYLES).map(([id, { color }]) => ({ id, label: placeAgeLabel(id), color }));
    const visible = categories.filter(({ id }) => attributes.some((group) => group[field].has(id)));
    const chart = node("ul", undefined, "deck-observation-bars");
    COMPARISON_PERIODS.forEach((period, index) => {
      const periodItem = node("li", undefined, "deck-observation-period");
      const total = node("div", undefined, "deck-observation-total");
      total.append(node("span", period), node("strong", countLabel(observationTotals[index])));
      const group = node("div", undefined, "deck-observation-slots");
      const start = index * binsPerPeriod;
      attributes.slice(start, start + binsPerPeriod).forEach((bin, offset) => {
        const slot = node("div", undefined, "deck-observation-slot");
        const plot = node("div", undefined, "deck-observation-plot");
        const bar = node("div", undefined, "deck-observation-stack");
        const label = intervalLabels[start + offset];
        bar.style.setProperty("--observation-height", `${bin.total / maximum * 100}%`);
        plot.title = `${label} · ${countLabel(bin.total)}`;
        const summary = [plot.title];
        for (const { id, label: name, color } of visible) {
          const count = bin[field].get(id) ?? 0;
          if (!count) continue;
          const segment = node("span");
          segment.style.setProperty("--observation-share", `${count / bin.total * 100}%`);
          segment.style.setProperty("--observation-color", color);
          segment.title = `${label} · ${name} · ${countLabel(count)}`;
          summary.push(`${name} ${countLabel(count)}`);
          bar.append(segment);
        }
        plot.setAttribute("role", "img");
        plot.setAttribute("aria-label", summary.join(" · "));
        plot.append(bar);
        slot.append(plot, node("span", offset % 2 === 0 ? String(18 + index * 2 + offset / 2) : ""));
        group.append(slot);
      });
      periodItem.append(total, group);
      chart.append(periodItem);
    });
    const key = node("ul", undefined, "terrace-color-key deck-overview-key");
    renderColorKey(key, title, visible);
    if (!isGender) [...key.children].forEach((item, index) => {
      const { id, label } = visible[index];
      item.title = label;
      item.setAttribute("aria-label", label);
      item.lastChild.remove();
      item.append(node("b", label, "deck-key-full"), node("b", ui(...compactAgeLabels[id]), "deck-key-compact"));
    });
    section.append(chart, key);
    return section;
  }

  function render() {
    const title = node("h2", ui("デッキ全体", "Whole deck"));
    title.id = "deck-overview-title";
    const header = node("header", undefined, "deck-overview-subhead");
    const closeButton = node("button", undefined, "deck-overview-close");
    closeButton.type = "button";
    closeButton.title = ui("デッキ全体の集計を閉じる", "Close deck overview");
    closeButton.setAttribute("aria-label", closeButton.title);
    const closeIcon = node("i");
    closeIcon.dataset.deckIcon = "x";
    closeButton.append(closeIcon);
    closeButton.addEventListener("click", () => close(true));
    header.append(title, closeButton);
    const attributeSection = node("section", undefined, "deck-attribute-section");
    attributeSection.append(node("h3", ui("観察件数", "Observation counts"), "deck-attribute-title"));
    const columns = node("div", undefined, "deck-attribute-columns");
    columns.append(renderAttributes("gender"), renderAttributes("age"));
    attributeSection.append(columns);

    const activitySection = node("section", undefined, "place-activity-panel deck-activity-section");
    const activities = placeActivityEntries(deck.activities, colorForTag);
    const counts = COMPARISON_PERIODS.map((_, index) => activities.map(({ periods }) => periods[index]));
    activitySection.append(node("h3", ui("行動構成", "Activity mix")),
      stackChart(COMPARISON_PERIODS, activities, counts, deck.totals, { percentAxis: true }));
    const charts = node("div", undefined, "deck-overview-charts");
    charts.append(attributeSection, activitySection);
    tooltip.hidden = true;
    panel.replaceChildren(header, charts, tooltip);
    createIcons({ icons: { X }, nameAttr: "data-deck-icon" });
  }
  function close(restoreFocus = false) {
    if (!panel.open) return;
    panel.close();
    tooltip.hidden = true;
    if (restoreFocus) canvas.focus({ preventScroll: true });
  }
  function open() {
    if (panel.open) return;
    render();
    panel.showModal();
    panel.scrollTop = 0;
    panel.focus({ preventScroll: true });
  }
  panel.addEventListener("cancel", (event) => {
    event.preventDefault();
    close(true);
  });
  panel.addEventListener("click", (event) => {
    if (event.target !== panel) return;
    const bounds = panel.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) close(true);
  });
  function refreshLanguage() {
    if (panel.open) render();
  }
  return { open, close, isOpen: () => panel.open, refreshLanguage };
}
