/**
 * ファイル概要: 属性・感情・行動の独立した絞り込みを自動確認する。
 */
import assert from "node:assert/strict";
import test from "node:test";

import { matchesActivityFilter } from "../space-time-cube/js/filters/activities/activity-filter.js";
import { matchesAttributeFilter } from "../space-time-cube/js/filters/attributes/attribute-filter.js";
import { matchesEmotionFilter } from "../space-time-cube/js/filters/emotions/emotion-filter.js";

const memo = {
  ageCategory: "Y",
  category: "Y",
  groupCategory: "B",
  gender: "M",
  sourceId: "route-a",
  count: 1,
  name: "休憩",
  desc: "ベンチに座っている",
  sourceLabel: "18-20",
  symbol: "Y-B-M",
  impression: "落ち着いている",
  isPeople: true,
};

test("attribute filter owns demographic, source, count and keyword conditions", () => {
  const state = {
    ageCategories: new Set(["Y"]),
    groupCategories: new Set(["B"]),
    genders: new Set(["M"]),
    sources: new Set(["route-a"]),
    minCount: 1,
    maxCount: 2,
    keyword: "ベンチ",
  };
  assert.equal(matchesAttributeFilter(memo, state), true);
  assert.equal(matchesAttributeFilter(memo, { ...state, genders: new Set(["F"]) }), false);
});

test("activity filter owns activity classification and object visibility", () => {
  assert.equal(matchesActivityFilter(memo, { activityTypes: new Set(["rest"]) }), true);
  assert.equal(matchesActivityFilter(memo, { activityTypes: new Set(["passing"]) }), false);
  assert.equal(
    matchesActivityFilter({ ...memo, category: "OBJ", isPeople: false }, { activityTypes: new Set(["object"]) }),
    true,
  );
});

test("emotion filter owns combined classification and object visibility", () => {
  const state = { impressionTypes: new Set(["neutral"]) };
  assert.equal(matchesEmotionFilter(memo, state), true);
  assert.equal(matchesEmotionFilter(memo, { ...state, impressionTypes: new Set(["negative"]) }), false);
  assert.equal(
    matchesEmotionFilter({ ...memo, category: "OBJ", isPeople: false }, { impressionTypes: new Set(["object"]) }),
    true,
  );
});

test("saved activity filters match every saved tag without falling back to contradictory text", () => {
  const saved = { ...memo, activityClassification: { categories: [
    { id: "filming", label: "撮影" }, { id: "call", label: "通話" },
  ] } };
  assert.equal(matchesActivityFilter(saved, { activityTypes: new Set(["call"]) }), true);
  assert.equal(matchesActivityFilter(saved, { activityTypes: new Set(["rest"]) }), false);
  assert.equal(matchesActivityFilter({ ...saved, activityClassification: null }, { activityTypes: new Set(["unclassified"]) }), true);
});

test("memo search recognizes published place codes, meanings and tags", () => {
  const saved = { ...memo, placeCodes: ["WD-00"], placeMeanings: [{ code: "WD-00", meaning: "デッキ" }],
    personAttributeTags: ["高校生"], activityClassification: { categories: [{ id: "call", label: "通話" }] } };
  const state = { ageCategories: new Set(), groupCategories: new Set(), sources: new Set(["route-a"]), minCount: 0, maxCount: 30 };
  for (const keyword of [":ＷＤ－００", "デッキ", ":高校生", ":通話"]) {
    assert.equal(matchesAttributeFilter(saved, { ...state, keyword }), true);
  }
  assert.equal(matchesAttributeFilter(saved, { ...state, keyword: "WD-99" }), false);
});

test("both saved perspectives match the same emotion filter, and unreviewed people stay unclassified", () => {
  const saved = { ...memo, recordType: "people", impression: "楽しそう", emotionAnalysis: null,
    observedEmotionAnalysis: { experiencer: "observed", outcome: "emotion", polarity: "normal" } };
  assert.equal(matchesEmotionFilter(saved, { impressionTypes: new Set(["neutral"]) }), true);
  const observer = { ...saved, observedEmotionAnalysis: null, emotionAnalysis: {
    experiencer: "observer", outcome: "emotion", polarity: "normal",
  } };
  assert.equal(matchesEmotionFilter(observer, { impressionTypes: new Set(["neutral"]) }), true);
  assert.equal(matchesEmotionFilter({ ...saved, observedEmotionAnalysis: null },
    { impressionTypes: new Set(["unknown"]) }), true);
});
