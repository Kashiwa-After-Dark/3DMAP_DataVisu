/** ファイル概要: 場所詳細でデッキ全体との比較と時間帯別の積み上げを表示する。 */
import { activityText, ui } from "./terraceLanguage.js?v=20261202-language1";
import { COMPARISON_PERIODS } from "./terraceComparisonModel.js?v=20261202-compare1";
import { AGE_STYLES } from "../../backend/visualEncoding.js";
import { groupAttributePeers, placeShareTone, rankPlaceAttributes, stackBoundaryLinks, summarizePlacePeriods, tallyPlaceAttributes } from "./placeInsightModel.js?v=20261203-place-dots14";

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
const fallbackColors = ["#5cbed3", "#db9c63", "#a692d6", "#8bbf82", "#d69cbb"];
const genderLabels = {
  female: ["女性", "Female"], male: ["男性", "Male"], mixed: ["混合", "Mixed"], unknown: ["不明", "Unknown"],
};
const ageLabels = {
  C: "Middle school or younger", H: "High school", U: "University", Y: "Young adults",
  A: "Middle-aged adults", S: "Older adults", MX: "Mixed ages", UN: "Unknown",
};

export function createPlaceInsights(root, colorForTag) {
  let attribute = "group";
  function bar(parts, total) {
    const track = node("div", null, "place-insight-bar");
    track.setAttribute("aria-hidden", "true");
    for (const { count, color, label } of parts) {
      if (!count) continue;
      const segment = node("span");
      segment.style.width = `${count / total * 100}%`;
      segment.style.backgroundColor = color;
      if (label) segment.title = `${label}: ${count}`;
      track.append(segment);
    }
    return track;
  }
  function stackChart(labels, activities, counts, wide = false) {
    const rows = node("ul", null, `place-stack-rows${wide ? " place-stack-comparison" : ""}`);
    labels.forEach((label, index) => {
      const parts = activities.map((activity, i) => ({ ...activity, count: counts[index][i] }));
      const count = sum(counts[index]);
      const row = node("li", null, "place-stack-row");
      row.append(node("span", label), bar(parts, count || 1), node("b", count));
      const links = wide && counts[index + 1] ? stackBoundaryLinks(counts[index], counts[index + 1]) : [];
      if (links.length) {
        const overlay = svgNode("svg", {
          class: "place-stack-links", viewBox: "0 0 100 1", preserveAspectRatio: "none", "aria-hidden": "true",
        });
        for (const [x1, x2] of links) {
          overlay.append(svgNode("line", { x1, x2, y1: 0, y2: 1, "vector-effect": "non-scaling-stroke" }));
        }
        row.append(overlay);
      }
      row.title = parts.filter((part) => part.count).map((part) => `${part.label}: ${part.count}`).join(" · ");
      row.setAttribute("aria-label", `${label}: ${row.title || ui("該当記録なし", "No records")}`);
      rows.append(row);
    });
    const scale = node("div", null, "place-stack-scale");
    for (const tick of [0, 25, 50, 75, 100]) scale.append(node("span", `${tick}%`));
    const chart = node("div", null, wide ? "place-stack-comparison" : "");
    chart.append(rows, scale);
    return chart;
  }

  function legend(entries, className = "place-stack-key") {
    const key = node("div", null, className);
    for (const { label, color } of entries) {
      const item = node("span", label);
      item.style.setProperty("--activity-color", color);
      key.append(item);
    }
    return key;
  }

  const colors = [
    { base: "#aec8d4", selected: "#4e9cf3" },
    { base: "#d3c590", selected: "#f39a4a" },
    { base: "#ceacbf", selected: "#ac78ee" },
  ];
  const dotLanes = 3;
  const dotColumns = (count) => Math.ceil(count / dotLanes);
  const groupLabels = {
    B: ["男性（1人）", "Man alone"], G: ["女性（1人）", "Woman alone"],
    BG: ["男性グループ", "Male group"], GG: ["女性グループ", "Female group"],
    XG: ["男女混合グループ", "Mixed-gender group"], couple: ["カップル", "Couple"],
    family: ["家族", "Family"], mixed_group: ["年齢・属性混合", "Mixed ages or attributes"],
    unknown: ["不明", "Unknown"],
  };
  const deckLabel = () => ui("テラス全体", "Whole terrace");
  const placeLabel = () => ui("選択場所", "Selected place");

  function dotBar(counts, selected, maximumColumns) {
    const graph = node("div", null, "place-dot-bar");
    graph.style.setProperty("--dot-lanes", dotLanes);
    graph.style.setProperty("--dot-columns", maximumColumns);
    graph.setAttribute("aria-hidden", "true");
    let index = 0;
    counts.forEach((count, slot) => {
      const { base, selected: accent } = colors[slot];
      for (let i = 0; i < count; i++, index++) {
        const dot = node("span");
        dot.style.gridColumn = Math.floor(index / dotLanes) + 1;
        dot.style.gridRow = dotLanes - index % dotLanes;
        dot.style.backgroundColor = i < selected[slot] ? accent : base;
        graph.append(dot);
      }
    });
    return graph;
  }

  function demographics(panel, records, local, period, place) {
    const options = [
      { key: "group", title: ui("グループ", "Group"), entries: Object.entries(groupLabels).map(([id, names]) => [id, ui(...names)]) },
      { key: "gender", title: ui("性別", "Gender"), entries: Object.entries(genderLabels).map(([id, names]) => [id, ui(...names)]) },
      { key: "age", title: ui("年齢区分", "Age group"), entries: Object.entries(ageLabels).map(([id, en]) => [id, ui(AGE_STYLES[id].label, en)]) },
    ];
    const rankings = new Map(options.map(({ key, entries }) => [
      key, rankPlaceAttributes(records, local, key, entries.map(([id]) => id)),
    ]));
    const peerGroups = groupAttributePeers(records, place);
    const peersByAttribute = new Map();
    const maximumColumns = Math.max(1, ...[...rankings.values()].flatMap((rows) =>
      rows.map(({ deck }) => dotColumns(sum(deck)))));
    const controls = node("div", null, "place-attribute-switch");
    controls.setAttribute("role", "group");
    controls.setAttribute("aria-label", ui("人物属性の種類", "Person attribute type"));
    const chart = node("div", null, "place-dot-chart");
    const buttons = options.map(({ key, title }) => {
      const button = node("button", title);
      button.type = "button";
      button.addEventListener("click", () => {
        if (attribute === key) return;
        attribute = key;
        render();
      });
      return button;
    });
    function render() {
      const { key, entries } = options.find(({ key }) => key === attribute);
      buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(options[i].key === key)));
      const labels = new Map(entries);
      const ranking = rankings.get(key);
      if (!peersByAttribute.has(key)) {
        peersByAttribute.set(key, peerGroups.map((rows) => tallyPlaceAttributes(rows, key)));
      }
      const peers = peersByAttribute.get(key);
      chart.replaceChildren();
      if (!ranking.length) {
        chart.append(node("p", ui("該当記録なし", "No records")));
        return;
      }
      const periodLabel = COMPARISON_PERIODS[period];
      const allLabel = ui("全時間", "All times");
      const headers = node("div", null, "place-dot-cell place-dot-head");
      const headings = node("div", null, "place-dot-shares");
      headings.title = ui("同じ属性の件数：選択場所 ÷ テラス全体", "Same attribute: selected place / whole terrace");
      headings.append(node("strong", periodLabel), node("strong", allLabel));
      headers.append(node("strong", deckLabel()), headings);
      chart.append(node("span"), headers);
      for (const { id, deck, area } of ranking) {
        const name = labels.get(id);
        chart.append(node("span", name, "place-dot-label"));
        const selectedCount = Math.min(area[period], deck[period]) || 0;
        const cell = node("div", null, "place-dot-cell");
        const breakdown = deck.map((n, i) => `${COMPARISON_PERIODS[i]}: ${n}`).join(" / ");
        const total = sum(deck);
        const shares = node("div", null, "place-dot-shares");
        const comparisons = [
          [periodLabel, selectedCount, deck[period], peers.filter((peer) => peer[period].size).map((peer) => peer[period].get(id) ?? 0)],
          [allLabel, sum(area), total, peers.map((peer) => sum(peer.map((slot) => slot.get(id) ?? 0)))],
        ];
        const descriptions = comparisons.map(([label, count, denominator, peerCounts]) => {
          const ratio = denominator ? count / denominator : null;
          const share = ratio === null ? "—" : percent.format(ratio);
          const size = ratio >= 0.6 ? "is-major-share" : ratio >= 0.3 ? "is-high-share" : "";
          const value = node("b", share, size);
          value.title = `${label}: ${count}/${denominator} (${share})`;
          if (ratio !== null && place) {
            const { tone, rank, total: places } = placeShareTone(count, peerCounts);
            value.style.setProperty("--share-whiteness", `${tone * 100}%`);
            if (places > 1) value.title += ui(` · 場所別 ${rank}位/${places}か所`, ` · Place rank ${rank}/${places}`);
          }
          shares.append(value);
          return value.title;
        });
        cell.title = `${name} · ${deckLabel()}: ${total} (${breakdown}) · ${placeLabel()} / ${deckLabel()}: ${descriptions.join(" / ")}`;
        cell.setAttribute("role", "img");
        cell.setAttribute("aria-label", cell.title);
        cell.append(dotBar(deck, area, maximumColumns), shares);
        chart.append(cell);
      }
    }
    controls.append(...buttons);
    const heading = node("header", null, "place-attribute-heading");
    const periodKey = legend(
      COMPARISON_PERIODS.map((label, index) => {
        const { base, selected } = colors[index];
        return { label, color: `linear-gradient(to right, ${base} 50%, ${selected} 50%)` };
      }), "place-stack-key place-period-key",
    );
    periodKey.title = ui("淡い色：テラス全体のベース／濃い色：選択場所", "Muted colors: terrace base / vivid colors: selected place");
    heading.append(panel.querySelector("h3"), periodKey);
    panel.append(heading, controls, chart);
    render();
  }

  function show({ local, records, period, place }) {
    const localSummary = summarizePlacePeriods(local), deckSummary = summarizePlacePeriods(records);
    const makePanel = (ja, en) => {
      const section = node("section", null, "place-insight-panel");
      section.append(node("h3", ui(ja, en)));
      return section;
    };
    const activity = makePanel("行動", "Activity");
    activity.setAttribute("data-place-connector", "activity");
    const activityEntry = ({ id, label, periods }, index) => ({
      id, label: activityText(id, label), periods, color: colorForTag(id) ?? fallbackColors[index % fallbackColors.length],
    });
    const activities = deckSummary.activities.map(activityEntry);
    const localById = new Map(localSummary.activities.map(({ id, periods }) => [id, periods]));
    for (const slot of ["all", period]) {
      const group = node("section", null, "place-stack-group");
      group.append(node("h4", slot === "all" ? ui("全時間", "All times") : COMPARISON_PERIODS[slot]));
      const countsFor = (periods) => slot === "all" ? (periods ? sum(periods) : 0) : periods?.[slot] ?? 0;
      group.append(stackChart([deckLabel(), placeLabel()], activities, [
        activities.map(({ periods }) => countsFor(periods)),
        activities.map(({ id }) => countsFor(localById.get(id))),
      ], true));
      activity.append(group);
    }
    const compare = makePanel("人物属性", "Person attributes");
    compare.setAttribute("data-place-connector", "attributes");
    compare.classList.add("place-attribute-panel");
    demographics(compare, records, local, period, place);

    const stacks = makePanel("行動内訳", "Activity breakdown");
    stacks.setAttribute("data-place-connector", "breakdown");
    const colorById = new Map(activities.map(({ id, color }) => [id, color]));
    const localActivities = localSummary.activities.map(activityEntry)
      .map((entry) => ({ ...entry, color: colorById.get(entry.id) ?? entry.color }));
    const counts = COMPARISON_PERIODS.map((_, i) => localActivities.map(({ periods }) => periods[i]));
    stacks.append(stackChart(COMPARISON_PERIODS, localActivities, counts));
    const breakdown = node("div", null, "place-breakdown-column");
    breakdown.append(stacks);
    if (activities.length) {
      const key = node("section", null, "place-insight-panel place-activity-key");
      key.setAttribute("aria-label", ui("行動タグの色凡例", "Activity tag color key"));
      key.tabIndex = 0;
      key.append(legend(activities));
      breakdown.append(key);
    }
    root.replaceChildren(activity, compare, breakdown);
    root.hidden = false;
  }
  return { show, hide() { root.hidden = true; } };
}
