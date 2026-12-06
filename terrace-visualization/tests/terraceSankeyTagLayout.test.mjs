/** Tests the terrace-only placement rules and conservation of record weight. */
import assert from "node:assert/strict";
import test from "node:test";
import { buildTerraceSankey, sankeyActivityLane, sankeySavedFeelings } from "../js/terraceSankeyModel.js";

test("movement motion overrides every activity tag; other activities use saved tags", () => {
  const lanes = (motion, id, label) => sankeyActivityLane({ motion }, { id, label });
  for (const motion of ["walking", "standing|running", "cycling"]) {
    assert.equal(lanes(motion, "call", "通話"), 0);
    assert.equal(lanes(motion, "filming", "撮影"), 0);
  }
  assert.equal(lanes("standing", "call", "通話"), 2);
  assert.equal(lanes("", "food", "飲食"), 2);
  assert.equal(lanes("", "shopping", "買い物"), 1);
  assert.equal(lanes("", "argument", "口論"), 1);
  assert.equal(lanes("", "food_shopping", "飲食／買い物"), 2);
});

test("saved boredom is displayed between envy and sympathy without rewriting the review", () => {
  const review = (label, polarity) => ({ outcome: "emotion", polarity, categories: [{ id: label, label }] });
  const input = review("退屈", "negative");
  const get = (label, polarity) => sankeySavedFeelings({ emotionAnalysis: review(label, polarity) })[0];
  const boredom = sankeySavedFeelings({ emotionAnalysis: input })[0];
  assert.equal(boredom.displayGroup, "ambivalent");
  assert.equal(input.polarity, "negative");
  assert.ok(get("羨望", "ambivalent").order < boredom.order && boredom.order < get("同情", "ambivalent").order);
  assert.equal(sankeySavedFeelings({ impression: "たのしそう" })[0].displayGroup, "unknown");
});

test("objects are excluded and multitag paths contribute one record per column", () => {
  const row = { personTags: ["女子高校生", "女性"], gender: "female", age: "high_school", motion: "running",
    activityCategories: [{ id: "call", label: "通話" }, { id: "filming", label: "撮影" }], placeCodes: ["TR-02", "TR-03"] };
  const graph = buildTerraceSankey([row, { ...row, isObject: true }], [],
    { tagLayout: true, includeAllPlaces: true });
  assert.equal(graph.count, 1);
  assert.equal(graph.nodes.filter((node) => node.stage === 0).length, 1);
  assert.ok(graph.nodes.filter((node) => node.stage === 1).every((node) => node.lane === 0));
  for (let stage = 0; stage < 3; stage++) {
    assert.equal(graph.links.filter(({ source }) => source.startsWith(stage + ":")).reduce((sum, link) => sum + link.value, 0), 1);
  }
});

const person = (personTags, extra = {}) => buildTerraceSankey([
  { personTags, placeCodes: ["TR-02"], activityCategories: [], ...extra },
], [], { tagLayout: true }).nodes.find(({ stage }) => stage === 0);

test("agreed age combinations preserve one node and use the broader age only where needed", () => {
  const expected = [
    [["小学生", "学生", "幼児", "子供"], "子供", 0],
    [["高校生", "学生"], "高校生", 0],
    [["学生"], "学生", 0],
    [["高校生", "大学生"], "学生", 2],
    [["大学生", "社会人"], "集団", 2],
  ];
  for (const [tags, expectedLabel, expectedLane] of expected) {
    const { label, personLane } = person(tags);
    assert.deepEqual([label, personLane], [expectedLabel, expectedLane]);
  }
});

test("unlisted occupation and group combinations stay outside the group lane", () => {
  assert.deepEqual([person(["男性", "社会人", "警備警察関連"]).label, person(["男性", "社会人", "警備警察関連"]).personLane],
    ["警備警察関連", 1]);
  assert.equal(person(["観光客"]).personLane, 0);
  assert.equal(person(["警備警察関連", "住民"]).label, "警備警察関連・住民");
  assert.equal(person(["警備警察関連", "住民"]).personLane, 0);
  const groupWorker = person(["警備警察関連", "集団"]);
  assert.deepEqual([groupWorker.label, groupWorker.personLane], ["警備警察関連", 1]);
});

test("group type can inform the label but does not make an unlisted group eligible", () => {
  assert.equal(person([], { groupType: "GG" }).label, "年齢不明");
  assert.equal(person([], { groupType: "BG" }).personStep, 4);
  assert.equal(person(["女性", "集団"], { groupType: "BG" }).personStep, 0);
  const mixed = person(["女性", "男性", "集団"]);
  assert.equal(mixed.personLane, 0);
  assert.ok(person(["女性", "高校生"]).order < person(["女性", "高齢者"]).order);
  assert.ok(person(["男性", "高齢者"]).order < person(["男性", "高校生"]).order);
  assert.equal(person([], { gender: "female", subject: "女子高校生", personAttributeTags: ["女性"] }).label, "人物タグなし");
});

test("the same display label in the group lane aggregates regardless of age and gender", () => {
  const base = { placeCodes: ["TR-02"], activityCategories: [] };
  const graph = buildTerraceSankey([
    { ...base, personTags: ["男性", "高校生", "大学生"], groupType: "BG" },
    { ...base, personTags: ["女性", "大学生", "高校生", "学生"], groupType: "GG" },
  ], [], { tagLayout: true });
  const people = graph.nodes.filter(({ stage }) => stage === 0);
  assert.deepEqual(people.map(({ label, personLane }) => [label, personLane]), [["学生", 2]]);
  assert.equal(graph.links.find(({ source }) => source === people[0].id).value, 2);
});

test("only the five selected groups use the group lane and workers require ten confirmed people", () => {
  const cases = [
    [["高校生"], { count: 1 }, "高校生", 0],
    [["大学生"], { count: 2 }, "大学生", 0],
    [["高校生", "集団"], { count: 4 }, "高校生", 0],
    [["学生", "集団"], { count: 4 }, "学生", 0],
    [["高校生", "大学生"], {}, "学生", 2],
    [["小学生"], { count: 10 }, "小学生", 0],
    [["家族"], {}, "家族", 2],
    [[], { groupType: "couple" }, "カップル", 2],
    [["社会人", "集団"], { count: 9, countMax: 10 }, "社会人", 0],
    [["社会人"], { count: 10 }, "社会人集団", 2],
    [["社会人", "高校生"], {}, "集団", 2],
    [["高校生", "高齢者"], {}, "年齢不明", 0],
  ];
  for (const [tags, fields, label, lane] of cases) {
    const node = person(tags, fields);
    assert.deepEqual([node.label, node.personLane], [label, lane]);
  }
});

test("person steps mirror the two outside levels and omit sex from display labels", () => {
  const rows = [["女性", "高校生"], ["女性", "警備警察関連"],
    ["家族"], ["男性", "警備警察関連"], ["男性", "高校生"]];
  const nodes = rows.map((tags) => person(tags));
  assert.deepEqual(nodes.map((node) => node.personStep), [0, 1, 2, 3, 4]);
  assert.deepEqual(nodes.map((node) => node.label), ["高校生", "警備警察関連", "家族", "警備警察関連", "高校生"]);
  assert.notEqual(nodes[0].id, nodes[4].id);
});
