/** ファイル概要: 場所詳細でデッキ全体との比較と時間帯別の積み上げを表示する。 */
import { activityText, ui } from "./terraceLanguage.js?v=20261215-wd-place-codes";
import { COMPARISON_PERIODS } from "./terraceComparisonModel.js?v=20261202-compare1";
import { AGE_STYLES } from "../../backend/visualEncoding.js";
import { terraceActivityColor } from "./terraceActivityPalette.js";
import { activityCountScale, placeActivityComparison, placeAttributeComparison, placePeopleComposition, proportionalIconSlots, stackBoundaryLinks, summarizePlacePeriods } from "./placeInsightModel.js?v=20261208-deck-layout";

const node = (type, text, className) => {
  const item = document.createElement(type);
  if (text != null) item.textContent = text;
  if (className) item.className = className;
  return item;
};
const sum = (values) => values.reduce((a, b) => a + b, 0);
const percent = new Intl.NumberFormat("ja-JP", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
const svgNode = (name, attributes) => {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
};
const peopleKinds = {
  female: ["女性", "Female", "#ffc27a"], male: ["男性", "Male", "#8fd0f2"],
  mixed: ["男女混合", "Mixed-gender", "#e879f9"], couple: ["カップル", "Couple", "#ff8fb4"],
  family: ["家族", "Family", "#62dfb1"], mixed_group: ["属性混合", "Mixed attributes", "#bcafe4"],
  unknown: ["不明", "Unknown", "#bac7cd"],
};
const personSilhouettes = {
  male: "M1.3 2.8h2.4q.7 0 .7.7v3.2h-.6v4.1q0 .3-.3.3h-.65q-.3 0-.3-.3V7h-.6v3.8q0 .3-.3.3h-.65q-.3 0-.3-.3V6.7H.6V3.5q0-.7.7-.7Z",
  female: "M1.7 2.8h1.6q.55 0 .7.55l.95 4.45H3.7v3q0 .3-.3.3h-.55q-.3 0-.3-.3v-3h-.1v3q0 .3-.3.3H1.6q-.3 0-.3-.3v-3H.05L1 3.35q.15-.55.7-.55Z",
};

const isSoloIcon = (id) => ["female", "male", "unknown"].includes(id);

function peopleIcon(id) {
  const icon = svgNode("svg", { viewBox: isSoloIcon(id) ? "5 0 8 15" : "0 0 18 15", "aria-hidden": "true", focusable: "false" });
  const person = (type, x, y = 2, scale = 1, color = peopleKinds[type][2]) => {
    const figure = svgNode("g", { fill: color, transform: `translate(${x} ${y}) scale(${scale})` });
    figure.append(svgNode("circle", { cx: 2.5, cy: 1.15, r: 1.06 }), svgNode("path", { d: personSilhouettes[type] }));
    return figure;
  };
  if (id === "female" || id === "male") icon.append(person(id, 6.5));
  else if (id === "unknown") icon.append(person("male", 6.5, 2, 1, peopleKinds.unknown[2]));
  else if (id === "family") {
    icon.append(person("male", 1), person("female", 6.5), person("male", 12, 5.5, 0.68, peopleKinds.family[2]));
  } else if (id === "couple") {
    icon.append(person("male", 0.5), person("female", 12.5),
      svgNode("path", { d: "M9 8.7C7.7 7.6 6.6 6.8 6.6 5.8c0-1.3 1.7-1.6 2.4-.6.7-1 2.4-.7 2.4.6 0 1-1.1 1.8-2.4 2.9Z", fill: peopleKinds.couple[2] }));
  } else {
    const color = peopleKinds[id][2];
    icon.append(svgNode("circle", { cx: 9, cy: 7.5, r: 7, fill: "none", stroke: color, "stroke-width": 0.85 }));
    if (id === "mixed") icon.append(person("male", 5, 3.3, 0.78), person("female", 9.3, 3.3, 0.78));
    else icon.append(person("male", 5, 3.3, 0.78, color), person("male", 9.3, 3.3, 0.78, color));
  }
  return icon;
}
const occupationLabels = {
  "アルバイト": "Part-time worker", "ガールズバー従業員": "Girls' bar staff",
  "客引き": "Street solicitor", "接客従事者": "Customer service staff",
  "教育関係者": "Education worker", "演奏者": "Musician",
  "警備警察関連": "Security or police", "配送従事者": "Delivery worker",
};
const ageLabels = {
  C: "Middle school or younger", H: "High school", U: "University", Y: "Young adults",
  A: "Middle-aged adults", S: "Older adults", MX: "Mixed ages", UN: "Unknown",
};

export function placeAgeLabel(id) {
  return ui(AGE_STYLES[id].label, id === "OBJ" ? "Object record" : ageLabels[id]);
}

export function placeActivityEntries(activities, colorForTag) {
  return activities.map(({ id, label, periods }) => ({
    id, label: activityText(id, label), periods, color: colorForTag(id) ?? terraceActivityColor(id, label),
  }));
}

export function createPlaceStackCharts(panel) {
  const tooltip = node("span", null, "place-activity-tooltip");
  tooltip.setAttribute("role", "tooltip");
  tooltip.hidden = true;

  function showActivityTooltip(segment, label) {
    tooltip.textContent = label;
    tooltip.hidden = false;
    const { left, width, top, bottom } = segment.getBoundingClientRect();
    const half = tooltip.offsetWidth / 2;
    tooltip.style.left = `${Math.max(half + 4, Math.min(window.innerWidth - half - 4, left + width / 2))}px`;
    tooltip.style.top = `${top > tooltip.offsetHeight + 10 ? top - tooltip.offsetHeight - 5 : bottom + 5}px`;
  }

  function bar(parts, total, width, intervals) {
    const track = node("div", null, "place-insight-bar");
    const fill = node("div", null, "place-insight-fill");
    fill.style.width = `${width}%`;
    track.style.setProperty("--stack-grid-step", `${100 / intervals}%`);
    for (const { count, color, label } of parts) {
      if (!count) continue;
      const segment = node("span");
      segment.style.width = `${count / total * 100}%`;
      segment.style.backgroundColor = color;
      segment.tabIndex = 0;
      segment.setAttribute("aria-label", `${label}: ${count}`);
      const show = () => showActivityTooltip(segment, label);
      segment.addEventListener("pointerenter", show);
      segment.addEventListener("focus", show);
      segment.addEventListener("pointerleave", () => { if (document.activeElement !== segment) tooltip.hidden = true; });
      segment.addEventListener("blur", () => { tooltip.hidden = true; });
      fill.append(segment);
    }
    track.append(fill);
    return track;
  }
  function stackChart(labels, activities, counts, totals, { percentAxis = false } = {}) {
    const scale = percentAxis ? { max: 100, ticks: [0, 25, 50, 75, 100] } : activityCountScale(totals);
    const widths = totals.map((count) => percentAxis ? (count ? 100 : 0) : count / scale.max * 100);
    const rows = node("ul", null, "place-stack-rows");
    labels.forEach((label, index) => {
      const parts = activities.map((activity, i) => ({ ...activity, count: counts[index][i] }));
      const tagCount = sum(counts[index]);
      const row = node("li", null, "place-stack-row");
      const rowLabel = node("span", label);
      rowLabel.title = label;
      row.append(rowLabel, bar(parts, tagCount || 1, widths[index], scale.ticks.length - 1), node("b", totals[index]));
      const links = counts[index + 1] ? stackBoundaryLinks(counts[index], counts[index + 1], widths.slice(index, index + 2)) : [];
      if (links.length) {
        const overlay = svgNode("svg", {
          class: "place-stack-links", viewBox: "0 0 100 1", preserveAspectRatio: "none", "aria-hidden": "true",
        });
        for (const [x1, x2] of links) {
          overlay.append(svgNode("line", { x1, x2, y1: 0, y2: 1, "vector-effect": "non-scaling-stroke" }));
        }
        row.append(overlay);
      }
      const summary = parts.filter((part) => part.count).map((part) => `${part.label}: ${part.count}`).join(" · ");
      row.setAttribute("aria-label", `${label} · ${ui(`${totals[index]}件`, `${totals[index]} records`)}${summary ? `: ${summary}` : ""}`);
      rows.append(row);
    });
    const axis = node("div", null, "place-stack-scale");
    for (const tick of scale.ticks) {
      const label = percentAxis ? `${tick}%` : tick === scale.max ? ui(`${tick}件`, `${tick} rec.`) : tick;
      const mark = node("span", label);
      mark.style.left = `${tick / scale.max * 100}%`;
      axis.append(mark);
    }
    const chart = node("div");
    chart.append(rows, axis);
    return chart;
  }
  panel.addEventListener("scroll", () => { tooltip.hidden = true; });
  return { stackChart, tooltip };
}

export function createPlaceInsights(root, colorForTag) {
  const dotLanes = 3;
  const dotColumns = (count) => Math.ceil(count / dotLanes);
  const deckLabel = () => ui("テラス全体", "Whole terrace");

  function dotBar({ deckTotal, localTotal, localActive }, maximumColumns, period) {
    const graph = node("div", null, "place-dot-bar");
    graph.style.setProperty("--dot-lanes", dotLanes);
    graph.style.setProperty("--dot-columns", maximumColumns);
    graph.setAttribute("aria-hidden", "true");
    const highlighted = period === null ? 0 : localActive;
    for (let index = 0; index < deckTotal; index++) {
      const color = index < highlighted ? "active" : index < localTotal ? "local" : "terrace";
      const dot = node("span", null, `place-dot-${color}`);
      dot.style.gridColumn = Math.floor(index / dotLanes) + 1;
      dot.style.gridRow = dotLanes - index % dotLanes;
      graph.append(dot);
    }
    return graph;
  }

  function demographics(panel, records, local, period) {
    const ranking = placeAttributeComparison(records, local, period);
    if (!ranking.length) {
      panel.append(node("p", ui("該当記録なし", "No records")));
      return;
    }
    const maximumColumns = Math.max(1, ...ranking.map(({ deckTotal }) => dotColumns(deckTotal)));
    const chart = node("div", null, "place-dot-chart");
    const scope = period === null ? ui("全時間", "All times") : COMPARISON_PERIODS[period];
    const comparisonKey = node("div", null, "place-dot-key");
    comparisonKey.append(node("span", ui("テラス全体", "Whole terrace"), "place-dot-terrace"),
      node("span", ui("選択場所", "Selected place"), "place-dot-local"));
    if (period !== null) comparisonKey.append(node("span", ui("選択時間帯", "Selected time band"), "place-dot-active"));
    const header = node("div", null, "place-attribute-header");
    header.append(panel.querySelector("h3"), comparisonKey);
    panel.append(header);
    const heading = node("b", ui("対テラス比", "Share of terrace"), "place-dot-head");
    heading.title = ui("同じ属性の件数：選択場所 ÷ テラス全体", "Same attribute: selected place / whole terrace");
    chart.append(node("strong", scope, "place-dot-head"), heading);
    for (const attribute of ranking) {
      const { id, localTotal, localActive, deckTotal, deckActive } = attribute;
      const name = id === "couple" ? ui("カップル", "Couple")
        : ageLabels[id] ? placeAgeLabel(id) : ui(id, occupationLabels[id] ?? id);
      const share = deckActive ? percent.format(localActive / deckActive) : "—";
      const cell = node("div", null, "place-dot-cell");
      const value = node("b", share);
      const dots = dotBar(attribute, maximumColumns, period);
      if (deckActive !== null) value.title = `${localActive}/${deckActive}`;
      cell.append(dots, value);
      const label = node("span", name, "place-dot-label");
      const overview = ui(
        `${name}：全時間のテラス全体 ${deckTotal}件、選択場所 ${localTotal}件`,
        `${name}: all times, whole terrace ${deckTotal}, selected place ${localTotal} records`,
      );
      const details = period === null || deckActive === null ? overview : ui(
        `${overview}／${scope}のテラス全体 ${deckActive}件、選択場所 ${localActive}件（${share}）`,
        `${overview}; ${scope}: whole terrace ${deckActive}, selected place ${localActive} (${share})`,
      );
      cell.setAttribute("role", "img");
      cell.setAttribute("aria-label", details);
      dots.title = details;
      chart.append(label, cell);
    }

    const gender = node("div", null, "place-gender-composition");
    const { counts, total } = placePeopleComposition(local, period);
    if (total) {
      const parts = Object.entries(peopleKinds).map(([id, [ja, en]]) => ({
        id, label: ui(ja, en), count: counts.get(id) ?? 0,
      })).filter(({ count }) => count > 0);
      const capacity = parts.some(({ id }) => id !== "female" && id !== "male") ? 18 : 20;
      const slots = proportionalIconSlots(parts.map(({ count }) => count), capacity);
      const icons = node("div", null, "place-people-icons");
      icons.setAttribute("aria-hidden", "true");
      const key = node("ul", null, "place-people-key");
      parts.forEach(({ id, label, count }, index) => {
        const name = `${label} ${percent.format(count / total)}`;
        const icon = peopleIcon(id);
        const item = node("li");
        item.append(icon.cloneNode(true), name);
        key.append(item);
        for (let i = 0; i < slots[index]; i++) {
          const cell = node("span", null, isSoloIcon(id) ? "is-solo" : null);
          cell.title = name;
          cell.append(icon.cloneNode(true));
          icons.append(cell);
        }
      });
      gender.append(icons, key);
    }
    panel.append(chart);
    if (total) panel.append(gender);
  }

  function show({ local, records, period, placeName }) {
    const localSummary = summarizePlacePeriods(local), deckSummary = summarizePlacePeriods(records);
    const makePanel = (ja, en) => {
      const section = node("section", null, "place-insight-panel");
      section.append(node("h3", ui(ja, en)));
      return section;
    };
    const activity = makePanel("行動", "Activity");
    activity.classList.add("place-activity-panel");
    activity.setAttribute("data-place-connector", "activity");
    const { stackChart, tooltip } = createPlaceStackCharts(activity);
    const activities = placeActivityEntries(deckSummary.activities, colorForTag);
    const { comparison, comparisonTotals, byPeriod, periodTotals } = placeActivityComparison(deckSummary, localSummary, period);
    activity.append(node("h4", period === null ? ui("全時間", "All times") : COMPARISON_PERIODS[period]),
      stackChart([deckLabel(), placeName], activities, comparison, comparisonTotals, { percentAxis: true }));
    activity.append(node("h4", ui("時間帯別", "By time band")),
      stackChart(COMPARISON_PERIODS, activities, byPeriod, periodTotals));
    const compare = makePanel("人物属性", "Person attributes");
    compare.setAttribute("data-place-connector", "attributes");
    compare.classList.add("place-attribute-panel");
    demographics(compare, records, local, period);
    activity.append(tooltip);
    root.replaceChildren(activity, compare);
    root.hidden = false;
  }
  return { show, hide() { root.hidden = true; } };
}
