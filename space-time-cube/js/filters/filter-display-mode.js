/**
 * ファイル概要: 観察点を属性、感情、行動のどの色分けで表示するか切り替える。
 */
import { IMPRESSION_TYPES } from "../../../backend/impressionClassifier.js?v=20261215-saved-filters";
import { AGE_STYLES, VISUAL_MODES } from "../../../backend/visualEncoding.js?v=20261029-db2";

const LEGENDS = {
  attribute: Object.entries(AGE_STYLES).map(([id, style]) => ({ id, ...style })),
  impression: IMPRESSION_TYPES,
};

const SHAPE_LEGEND = [
  { symbol: "□", label: "男性" },
  { symbol: "○", label: "女性" },
  { symbol: "◇", label: "性別混合" },
  { symbol: "♡", label: "カップル" },
  { symbol: "△", label: "不明" },
  { symbol: "⬡", label: "物" },
];

export function createMarkerDisplayMode({ root, tabs = [], activityEntries, onChange, onFilterChange, flowLegend, impressionLegend }) {
  const getLegendEntries = (mode) => mode === "activity" ? activityEntries : LEGENDS[mode] ?? [];
  let activeMode = "attribute";
  const selectedByMode = new Map(
    ["activity", "impression"].map((mode) => [mode, new Set(getLegendEntries(mode).map((entry) => entry.id))]),
  );
  const legend = document.createElement("div");
  legend.className = "marker-display-mode__legend";
  legend.setAttribute("aria-live", "polite");
  const buttons = [...tabs];
  for (const button of buttons) {
    const mode = VISUAL_MODES.find((entry) => entry.id === button.dataset.markerMode);
    if (mode) button.title = mode.description;
    button.setAttribute("aria-pressed", String(button.dataset.markerMode === activeMode));
  }
  root?.replaceChildren(legend);
  const renderActiveLegend = () => renderLegend({
    root: legend,
    entries: getLegendEntries(activeMode),
    mode: activeMode,
    flowLegend,
    impressionLegend,
    selected: selectedByMode.get(activeMode),
    onToggle: (id) => {
      toggleSelection(selectedByMode.get(activeMode), getLegendEntries(activeMode), id);
      syncFilteredTabs(buttons, selectedByMode, getLegendEntries);
      renderActiveLegend();
      onFilterChange?.(activeMode, new Set(selectedByMode.get(activeMode)));
    },
  });
  renderActiveLegend();
  for (const button of buttons) button.addEventListener("click", () => {
    if (button.dataset.markerMode === activeMode) return;
    activeMode = button.dataset.markerMode;
    for (const peer of buttons) {
      const selected = peer === button;
      peer.setAttribute("aria-pressed", String(selected));
    }
    renderActiveLegend();
    onChange?.(activeMode);
  });
  return {
    getMode: () => activeMode,
    resetFilters: ({ notify = true } = {}) => {
      for (const mode of ["activity", "impression"]) {
        selectedByMode.set(mode, new Set(getLegendEntries(mode).map((entry) => entry.id)));
        if (notify) onFilterChange?.(mode, new Set(selectedByMode.get(mode)));
      }
      syncFilteredTabs(buttons, selectedByMode, getLegendEntries);
      renderActiveLegend();
    },
  };
}

function renderLegend({ root, entries, mode, selected, onToggle, flowLegend, impressionLegend }) {
  const title = document.createElement("b");
  title.textContent = mode === "activity" ? "行動の色" : mode === "impression" ? "感情の色" : "GENの色";
  const list = document.createElement("div");
  list.className = "marker-color-legend";
  list.append(...entries.map((entry) => {
    const filterable = mode === "activity" || mode === "impression";
    const item = document.createElement(filterable ? "button" : "span");
    if (filterable) {
      item.type = "button";
      item.dataset.legendId = entry.id;
      item.className = "marker-color-legend__filter";
      item.setAttribute("aria-pressed", String(selected?.has(entry.id)));
      item.title = `${entry.label}で絞り込み`;
      item.addEventListener("click", () => onToggle?.(entry.id));
    }
    const swatch = document.createElement("i");
    swatch.style.setProperty("--legend-swatch", entry.color);
    const label = document.createElement("em");
    label.textContent = entry.label;
    item.append(swatch, label);
    return item;
  }));
  if (mode === "activity" || mode === "impression") {
    const hint = document.createElement("small");
    hint.className = "marker-display-mode__hint";
    hint.textContent = mode === "activity" ? "保存済みの行動タグで絞り込み（複数タグに対応）" : "色を選択して絞り込み";
    list.append(hint);
  }
  const shapeTitle = document.createElement("b");
  shapeTitle.textContent = "形";
  const shapeList = document.createElement("div");
  shapeList.className = "marker-shape-legend";
  shapeList.append(...SHAPE_LEGEND.map((entry) => {
    const item = document.createElement("span");
    const symbol = document.createElement("i");
    symbol.textContent = entry.symbol;
    const label = document.createElement("em");
    label.textContent = entry.label;
    item.append(symbol, label);
    return item;
  }));
  root.replaceChildren(title, list);
  if (mode === "attribute") root.append(shapeTitle, shapeList);
  if (mode === "activity" && flowLegend) root.append(flowLegend);
  if (mode === "impression" && impressionLegend) root.append(impressionLegend);
}

function toggleSelection(selected, entries, id) {
  if (!selected) return;
  if (selected.size === entries.length) {
    selected.clear();
    selected.add(id);
  } else if (selected.has(id) && selected.size === 1) {
    selected.clear();
    for (const entry of entries) selected.add(entry.id);
  } else if (selected.has(id)) {
    selected.delete(id);
  } else {
    selected.add(id);
  }
}

function syncFilteredTabs(tabs, selectedByMode, getLegendEntries) {
  for (const tab of tabs) {
    const mode = tab.dataset.markerMode;
    if (!selectedByMode.has(mode)) continue;
    tab.classList.toggle("has-filter", selectedByMode.get(mode).size < getLegendEntries(mode).length);
  }
}
