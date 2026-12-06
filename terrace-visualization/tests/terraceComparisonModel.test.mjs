/** ファイル概要: 場所比較の分母と、図で強調される個別記録を検証する。 */
import assert from "node:assert/strict";
import test from "node:test";
import { compareTerracePlaces, comparisonTrackMatches, impressionPerspective } from "../js/terraceComparisonModel.js";
import { buildTerraceGuide } from "../js/terraceGuideModel.js";

const row = (id, period, placeCodes, tags = ["filming"], extra = {}) => ({
  id, period, placeCodes, activityCategories: tags.map((id) => ({ id })), ...extra,
});
const a = "TR-06", b = "TR-05";
const records = [row("a0", 0, [a], ["filming", "filming"]), row("shared", 1, [a, b]),
  row("b1", 1, [b], []), row("b2", 2, [b]), row("object", 2, [a], [], { isObject: true }),
  row("outside", -1, [a])];

test("comparison shows unique matches with all person observations as each denominator", () => {
  const result = compareTerracePlaces(records, { a, b, tag: "filming" });
  assert.deepEqual(result.a.ids, ["a0", "shared"]);
  assert.deepEqual(result.b.ids, ["b2"]);
  assert.deepEqual(result.a.periods.map(({ total }) => total), [1, 1, 0]);
  assert.deepEqual(result.b.periods.map(({ total }) => total), [0, 1, 1]);
  assert.deepEqual(compareTerracePlaces(records, { a, tag: "filming" }).b, result.b);
});

test("a clicked bar matches the record, path place, and tag, not just the category", () => {
  const filter = { ids: new Set(["shared"]), place: a, tag: "filming" };
  const track = (id, place, tag) => ({ record: { id }, nodes: ["0:group", `1:${tag}`, `2:${place}`, "3:positive"] });
  assert.ok(comparisonTrackMatches(track("shared", a, "filming"), filter));
  assert.ok(!comparisonTrackMatches(track("shared", b, "filming"), filter));
  assert.ok(!comparisonTrackMatches(track("shared", a, "other"), filter));
  assert.ok(!comparisonTrackMatches(track("a0", a, "filming"), filter));
  assert.ok(!comparisonTrackMatches(track("shared", a, "filming"), { ...filter, place: null, exclude: a }));
});

test("impression perspective uses saved decisions only", () => {
  assert.equal(impressionPerspective({ emotionAnalysis: { experiencer: "observer" } }), "observer");
  assert.equal(impressionPerspective({ observedEmotionAnalysis: { experiencer: "observed" } }), "observed");
  assert.equal(impressionPerspective({ emotionAnalysis: { experiencer: "observer", needsReview: true } }), "unknown");
  assert.equal(impressionPerspective({ impression: "楽しそう" }), "unknown");
});

test("the tour opens a matching comparison and widens time before widening the survey scope", () => {
  const deck = records.slice(0, 2);
  const guide = buildTerraceGuide(deck, [{ code: a, name: "テラスV字" }], records);
  const comparison = guide.steps.find((step) => step.comparison);
  assert.deepEqual(comparison.comparison, { a, tag: "filming" });
  assert.match(comparison.text, /2\/2件/);
  assert.deepEqual(guide.steps.filter((step) => step.allTime).map((step) => Boolean(step.allData)), [false, true]);
});
