/** Verifies the shared display colors without changing Sankey activity lanes. */
import assert from "node:assert/strict";
import test from "node:test";
import { placeActivityEntries } from "../js/placeInsights.js";
import { buildTerraceSankey } from "../js/terraceSankeyModel.js";

test("all 17 saved activity tags have distinct and consistent colors in both views", () => {
  const tags = [
    ["movement", "移動", "#52a6ff"],
    ["skateboard", "スケボー/運動", "#eb6ea0"], ["protest", "抗議活動", "#f44567"], ["custom-argument", "喧嘩", "#dd3157"],
    ["custom-play", "遊戯", "#9664ff"], ["filming", "撮影", "#ae78ff"], ["performance", "パフォーマンス", "#cb71fa"],
    ["custom-grooming", "身だしなみ", "#ff9a48"], ["custom-affection", "スキンシップ", "#ff783f"],
    ["custom-flirting", "ナンパ", "#ffed62"], ["solicitation", "客引き", "#ffd232"],
    ["security", "警備", "#91dc42"], ["custom-study", "学業", "#b9ef50"],
    ["conversation", "会話", "#22efcf"], ["call", "通話", "#7bfff0"],
    ["rest_phone_wait", "休憩/スマホ/待機", "#2bbbae"], ["food_shopping", "飲食/買い物", "#51dac1"],
  ];
  const activities = tags.map(([id, label]) => ({ id, label, periods: [1, 0, 0] }));
  assert.deepEqual(placeActivityEntries(activities, () => undefined).map(({ color }) => color),
    tags.map(([, , color]) => color));
  const graph = buildTerraceSankey(activities.map((tag) => ({
    placeCodes: ["TR-02"], activityCategories: [tag],
  })), [], { tagLayout: true });
  const actionColors = new Map(graph.nodes.filter(({ stage }) => stage === 1).map(({ activityTag, color }) => [activityTag, color]));
  assert.deepEqual(tags.map(([id]) => actionColors.get(id)), tags.map(([, , color]) => color));
  assert.equal(new Set(actionColors.values()).size, 17);
});
