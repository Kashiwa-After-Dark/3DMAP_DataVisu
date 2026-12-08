/** ファイル概要: サンキー図の並び順と観察記録の重みを確認する。 */
import assert from "node:assert/strict";
import test from "node:test";
import { buildPlaceCatalog } from "../js/placeSummaryModel.js";
import { selectTerraceObservations, filterTerraceObservations } from "../js/observationModel.js";
import { buildTerraceSankey, formatSankeyPerson, sankeyObservations, sankeyOverviewTracks,
  sankeyRecordTracks, sankeyTrackObservations, selectSankeyTracks, summarizeSankeySelection } from "../js/terraceSankeyModel.js";

const category = (id, label) => ({ id, label });
const row = (personTags, placeCodes, activityCategories, impression, more = {}) => ({
  personTags, placeCodes, activityCategories, impression,
  placeMeanings: [{ code: "TR-02", meaning: "通路" }, { code: "TR-10", meaning: "店舗前" }], ...more,
});

test("selection breakdown counts each record once and splits its weight among matched categories", () => {
  const first = { id: "first" }, second = { id: "second" };
  const conversation = ["0:student", "1:conversation", "2:TR-02", "3:positive"];
  const filming = ["0:student", "1:filming", "2:TR-02", "3:positive"];
  const original = [
    { record: first, nodes: conversation }, { record: first, nodes: conversation },
    { record: first, nodes: filming }, { record: second, nodes: conversation },
  ];
  const overview = [{ observations: [first, second], nodes: conversation }, { observations: [first], nodes: filming }];
  const result = summarizeSankeySelection(original, 0);
  assert.equal(result.total, 2);
  assert.deepEqual(result.groups.map(({ stage }) => stage), [1, 2, 3]);
  assert.deepEqual(result.groups[0].shares, [{ id: "1:conversation", share: 0.75 }, { id: "1:filming", share: 0.25 }]);
  assert.deepEqual(summarizeSankeySelection(overview, 0), result);
  assert.deepEqual(summarizeSankeySelection(original, 1, (record) => record === second).groups.map(({ stage }) => stage), [0, 2, 3]);
  assert.equal(summarizeSankeySelection([], 3).total, 0);
});

test("overview combines shared paths but preserves unique original records for selection", () => {
  const first = row([], ["TR-02"], [category("conversation", "会話")], "楽しそう", { time: 1 });
  const second = { ...first, time: 2, impression: "嬉しそう" };
  const multi = { ...first, time: 3, placeCodes: ["TR-02", "TR-10"] };
  const records = [second, multi, first];
  const graph = buildTerraceSankey(records, buildPlaceCatalog(records));
  const { labels, tracks } = sankeyOverviewTracks(graph);
  assert.equal(tracks.length, 2);
  assert.ok([...labels.values()].every(({ text }) => !text));
  assert.deepEqual(sankeyTrackObservations(selectSankeyTracks(tracks, { kind: "node", id: "2:TR-02" })),
    [first, second, multi]);
  assert.deepEqual(sankeyTrackObservations(tracks), [first, second, multi]);
});

test("survey scope keeps uncoded observations and objects without changing the date, source or terrace scope", () => {
  const date = "2026-10-23";
  const terrace = { observationId: "tr", time: `${date}T18:30:00+09:00`, placeCodes: ["TR-02"] };
  const street = { observationId: "street", time: `${date}T20:30:00+09:00`, place: "駅前の通り" };
  const object = { ...street, observationId: "object", recordType: "objects", objectName: "看板" };
  const otherSource = { ...street, observationId: "other", sourceId: "other" };
  const anotherDay = { ...street, observationId: "older", time: "2026-07-07T20:30:00+09:00" };
  const memos = [terrace, street, object, otherSource, anotherDay];
  const matchesSource = (record) => record.sourceId !== "other";
  const deck = selectTerraceObservations(memos, date, matchesSource).records;
  const all = selectTerraceObservations(memos, date, matchesSource, { includeAllPlaces: true }).records;
  assert.deepEqual(deck.map(({ id }) => id), ["tr"]);
  assert.equal(all.length, 3);
  const graph = buildTerraceSankey(filterTerraceObservations(all, "1"), buildPlaceCatalog(all), { includeAllPlaces: true });
  assert.deepEqual(graph.observations.map(({ id }) => id), ["object", "street"]);
  assert.ok(graph.nodes.some(({ label }) => label === "物"));
  assert.ok(graph.nodes.some(({ label }) => label === "場所コードなし"));
  assert.ok([...sankeyRecordTracks(graph).labels.values()].some(({ text }) => text === "駅前の通り"));
});

test("school pairs collapse only within the same school stage", () => {
  assert.deepEqual(formatSankeyPerson("女子高校生・男子高校生"), { text: "高校生", tagCount: 1 });
  assert.deepEqual(formatSankeyPerson("女子大学生男子大学生"), { text: "大学生", tagCount: 1 });
  assert.deepEqual(formatSankeyPerson("女子高校生男子大学生"), { text: "女子高校生・男子大学生", tagCount: 2 });
  assert.deepEqual(formatSankeyPerson("女子高校生・男子高校生・主婦・社会人"), { text: "高校生・主婦・社会人", tagCount: 3 });
});

test("collapsed labels within a group retain separate original-record tracks", () => {
  const people = ["女子高校生・男子高校生", "高校生", "女子高校生・男子大学生", "主婦・社会人"];
  const records = people.map((subject) => row(["学生"], ["TR-02"], [], "", { subject, groupType: "mixed_group" }));
  const graph = buildTerraceSankey(records, buildPlaceCatalog(records));
  const { labels, tracks } = sankeyRecordTracks(graph);
  assert.equal(tracks.length, people.length);
  assert.equal(tracks[0].labels[0], tracks[1].labels[0]);
  assert.deepEqual(tracks.map(({ originalPerson }) => originalPerson), people);
  assert.equal(labels.get(tracks[2].labels[0]).tagCount, 2);
  assert.ok(tracks.every(({ nodes }) => nodes[0] === "0:group"));
});

test("selecting a node or strand returns original matching records without repeating multi-tag observations", () => {
  const first = row(["学生"], ["TR-02"], [category("movement", "移動"), category("call", "通話")], "かなり急いでいるように見えた。");
  const second = row(["学生"], ["TR-02"], [category("call", "通話")], "少し心配になった。");
  const unrelated = row(["社会人"], ["TR-10"], [category("call", "通話")], "");
  const records = [first, second, unrelated];
  const graph = buildTerraceSankey(records, buildPlaceCatalog(records));
  const strand = graph.links.find(({ source, target }) => source === "1:call" && target === "2:TR-02");
  assert.equal(strand.value, 1.5);
  assert.deepEqual(sankeyObservations(graph, { kind: "link", id: strand.id }), [first, second]);
  assert.deepEqual(sankeyObservations(graph, { kind: "node", id: "1:movement" }), [first]);
  assert.deepEqual(sankeyObservations(graph, { kind: "record", record: second }), [second]);
  assert.deepEqual(sankeyObservations(graph, null), records);
});

test("the full place catalog remains present in a sparse or empty time interval", () => {
  const first = row(["学生"], ["TR-02"], [category("movement", "移動")], "");
  const later = row(["学生"], ["TR-10"], [category("call", "通話")], "");
  const catalog = buildPlaceCatalog([first, later]);
  for (const records of [[first], []]) {
    const graph = buildTerraceSankey(records, catalog);
    assert.deepEqual(graph.nodes.filter(({ stage }) => stage === 2).map(({ id }) => id), ["2:TR-02", "2:TR-10"]);
    assert.ok(!graph.links.some(({ source, target }) => [source, target].includes("2:TR-10")));
  }
});

test("the same action branches through different places before reaching their feelings", () => {
  const activity = category("conversation", "会話");
  const records = [
    row(["学生"], ["TR-02"], [activity], "楽しそう", { place: "通路", activity: "雑談" }),
    row(["学生"], ["TR-10"], [activity], "不安", { place: "店舗前", activity: "雑談" }),
  ];
  const graph = buildTerraceSankey(records, buildPlaceCatalog(records));
  const { labels, tracks } = sankeyRecordTracks(graph);
  const matching = selectSankeyTracks(tracks, { kind: "node", id: "1:conversation" });
  assert.deepEqual(matching.map(({ nodes }) => nodes.slice(1)), [
    ["1:conversation", "2:TR-02", "3:positive"],
    ["1:conversation", "2:TR-10", "3:negative"],
  ]);
  assert.deepEqual(matching.map((track) => track.labels.slice(1).map((id) => labels.get(id).text)), [
    ["雑談", "通路", "楽しそう"], ["雑談", "店舗前", "不安"],
  ]);
});

test("raw labels live in their own stage and highlighting never leaks across a shared category", () => {
  const first = row(["学生"], ["TR-02"], [category("food_shopping", "飲食/買い物")], "楽しそう", {
    desc: "大学生、通路、買い物、楽しそう",
  });
  const second = row(["学生"], ["TR-02"], [category("food_shopping", "飲食/買い物")], "落ち着いてる", {
    desc: "高校生、通路、食事、落ち着いてる",
  });
  const third = { ...first };
  const records = [first, second, third];
  const { labels, tracks } = sankeyRecordTracks(buildTerraceSankey(records, buildPlaceCatalog(records)));
  assert.equal(tracks.length, 3);
  const shopping = [...labels.values()].find(({ text }) => text === "買い物");
  assert.equal(shopping.stage, 1);
  assert.equal(shopping.category, "1:food_shopping");
  assert.equal([...labels.values()].filter(({ text }) => text === "通路").length, 1);
  const selected = selectSankeyTracks(tracks, { kind: "label", id: shopping.id });
  assert.deepEqual(selected.map(({ record }) => record), [first, third]);
  assert.deepEqual(selectSankeyTracks(tracks, { kind: "track", id: selected[0].id }), [selected[0]]);
  assert.ok(!selected.some(({ record }) => record === second));
});

test("keeps meaning names and respects numeric place codes and activity order", () => {
  const records = [
    row(["警察関係者"], ["TR-10"], [category("custom-id", "喧嘩")], "不安"),
    row(["社会人"], ["TR-02"], [category("movement", "移動")], "普通"),
    row(["高校生"], ["TR-02"], [category("rest_phone_wait", "休憩/スマホ/待機")], "楽しそう"),
    row(["子供"], ["TR-10"], [category("protest", "抗議活動")], ""),
    row([], ["TR-10"], [], "", { isObject: true }),
  ];
  const graph = buildTerraceSankey(records, buildPlaceCatalog(records));
  const labels = (stage) => graph.nodes.filter((node) => node.stage === stage).sort((a,b) => a.order-b.order).map(({ label }) => label);
  assert.equal(graph.count, 4);
  assert.deepEqual(labels(1), ["休憩/スマホ/待機", "移動", "喧嘩", "抗議活動"]);
  assert.deepEqual(labels(2), ["通路", "店舗前"]);
  assert.deepEqual(labels(3), ["ポジティブ", "中立", "ネガティブ", "未記録・判定保留"]);
});

test("who uses the requested group order and retains youngest recorded ages for labels", () => {
  const person = (subject, more) => row([], ["TR-02"], [], "", { subject, ...more });
  const records = [
    person("男子大学生", { gender: "male", groupType: "BG", age: "university" }),
    person("年齢不明の女性", { gender: "female" }),
    person("女子大学生", { gender: "female", groupType: "GG", age: "university" }),
    person("家族", { groupType: "family", age: "mixed", ageCodes: ["A", "C"] }),
    person("男女グループ", { groupType: "mixed_group", age: "mixed", ageCodes: ["U", "H"] }),
    person("カップル", { groupType: "couple", age: "high_school" }),
    person("女子高校生", { gender: "female", age: "high_school" }),
    person("女性会社員", { gender: "female", personTags: ["社会人"] }),
    person("男性会社員", { gender: "male", personTags: ["会社員"] }),
    person("成人女性", { gender: "female", age: "adult" }),
  ];
  const graph = buildTerraceSankey(records, buildPlaceCatalog(records));
  const who = graph.nodes.filter(({ stage }) => stage === 0).sort((a, b) => a.order - b.order);
  assert.deepEqual(who.map(({ label }) => label),
    ["女子学生", "女子社会人", "女子（属性不詳）", "カップル", "集団", "家族（混合）", "男子学生", "男子社会人", "年齢不詳"]);
  const { labels, tracks } = sankeyRecordTracks(graph);
  const ages = new Map([...labels.values()].filter(({ stage }) => stage === 0).map(({ text, age }) => [text, age]));
  assert.ok(ages.get("女子高校生") < ages.get("女子大学生"));
  assert.ok(ages.get("家族") < ages.get("男女グループ"));
  assert.ok(ages.get("年齢不明の女性") > ages.get("男子大学生"));
  assert.deepEqual(selectSankeyTracks(tracks, { kind: "node", id: "0:family" }).map(({ record }) => record), [records[3]]);
  assert.deepEqual(selectSankeyTracks(tracks, { kind: "node", id: "0:female-worker" }).map(({ record }) => record), [records[7]]);
});

test("a multi-tag multi-place observation still adds only one observation at each tier", () => {
  const records = [row(["学生"], ["TR-10", "TR-02", "TR-02"], [
    category("filming", "撮影"), category("filming", "撮影"), category("movement", "移動"),
  ], "楽しそう", { emotionAnalysis: { experiencer: "observer", polarity: "negative" } })];
  const graph = buildTerraceSankey(records, buildPlaceCatalog(records));
  assert.equal(graph.paths.length, 4);
  assert.ok(graph.nodes.some(({ id }) => id === "3:negative"));
  for (const stage of [0, 1, 2]) {
    assert.equal(graph.links.filter(({ source }) => source.startsWith(`${stage}:`))
      .reduce((sum, { value }) => sum + value, 0), 1);
  }
});

test("saved feeling tags split the rail but inherit the broad sentiment color", () => {
  const review = (polarity, ...categories) => ({ polarity, outcome: "emotion", categories });
  const glad = category("glad", "Glad / 嬉しい"), joy = category("joy", "Joy / 楽しい");
  const abstract = category("abstract-custom", "抽象的な懸念");
  const make = (emotionAnalysis) => row(["学生"], ["TR-02"], [], "原文", { emotionAnalysis });
  const records = [
    make(review("positive", glad)), make(review("positive", joy)),
    make(review("negative", abstract)), make(review("negative", category("fear", "怖い"))),
    make(review("ambivalent", glad, abstract)), make(review("ambivalent")),
  ];
  const graph = buildTerraceSankey(records, buildPlaceCatalog(records));
  const ends = graph.nodes.filter(({ stage }) => stage === 3);
  for (const [broad, expected] of [["positive", ["嬉しい", "楽しい"]], ["negative", ["抽象的な懸念", "怖い"]],
    ["ambivalent", ["嬉しい", "抽象的な懸念", "アンビバレント"]]]) {
    const sameBroad = ends.filter((node) => node.broad === broad);
    assert.deepEqual(sameBroad.map(({ label }) => label), expected);
    assert.equal(new Set(sameBroad.map(({ color }) => color)).size, 1);
  }
  const positiveGlad = ends.find(({ broad, label }) => broad === "positive" && label === "嬉しい");
  const { tracks } = sankeyRecordTracks(graph);
  assert.deepEqual(selectSankeyTracks(tracks, { kind: "node", id: positiveGlad.id }).map(({ record }) => record), [records[0]]);
  for (const stage of [0, 1, 2]) {
    assert.equal(graph.links.filter(({ source }) => source.startsWith(`${stage}:`))
      .reduce((sum, { value }) => sum + value, 0), records.length);
  }
});

test("pending reviews and inferred sentiment do not acquire saved subcategories", () => {
  const records = [
    row(["学生"], ["TR-02"], [], "楽しそう"),
    row(["学生"], ["TR-02"], [], "", { emotionAnalysis: {
      polarity: "ambivalent", outcome: "emotion", needsReview: true, categories: [category("joy", "楽しい")],
    } }),
  ];
  const graph = buildTerraceSankey(records, buildPlaceCatalog(records));
  assert.deepEqual(graph.nodes.filter(({ stage }) => stage === 3).map(({ id }) => id), ["3:positive", "3:unknown"]);
});

test("observed feelings have a separate endpoint even for identical wording", () => {
  const make = (experiencer) => row(["学生"], ["TR-02"], [], "楽しい", {
    emotionAnalysis: { experiencer, polarity: "positive", outcome: "emotion" },
  });
  const records = [make("observer"), make("observed"), make(undefined)];
  const graph = buildTerraceSankey(records, buildPlaceCatalog(records));
  const ends = graph.nodes.filter(({ stage }) => stage === 3);
  assert.deepEqual(ends.map(({ observed }) => observed), [false, true]);
  assert.equal(ends[0].color, ends[1].color);
  const { tracks } = sankeyRecordTracks(graph);
  assert.deepEqual(selectSankeyTracks(tracks, { kind: "node", id: ends[1].id })
    .map(({ record }) => record), [records[1]]);
});

test("an older dual API result keeps the saved observer path only", () => {
  const record = row(["学生"], ["TR-02"], [], "笑いながら話していた、楽しそうだった", {
    emotionAnalysis: { experiencer: "observer", polarity: "negative", outcome: "emotion" },
    observedEmotionAnalysis: { experiencer: "observed", polarity: "positive", outcome: "emotion",
      categories: [category("joy", "楽しい")] },
  });
  const graph = buildTerraceSankey([record], buildPlaceCatalog([record]));
  const ends = graph.nodes.filter(({ stage }) => stage === 3);
  assert.deepEqual(ends.map(({ broad, observed }) => [broad, observed]), [["negative", false]]);
  assert.equal(graph.count, 1);
  assert.equal(graph.links.filter(({ source }) => source.startsWith("2:")).reduce((sum, link) => sum + link.value, 0), 1);
  const { labels, tracks } = sankeyRecordTracks(graph);
  for (const end of ends) {
    const matching = selectSankeyTracks(tracks, { kind: "node", id: end.id });
    assert.deepEqual(matching.map((track) => labels.get(track.labels[3]).text),
      ["笑いながら話していた", "楽しそうだった"]);
  }
});

test("a saved observed review does not also create an inferred observer path", () => {
  const record = row(["学生"], ["TR-02"], [], "楽しそうだけどうるさい", {
    emotionAnalysis: null,
    observedEmotionAnalysis: { experiencer: "observed", polarity: "positive", outcome: "emotion" },
  });
  const graph = buildTerraceSankey([record], buildPlaceCatalog([record]));
  assert.deepEqual(graph.nodes.filter(({ stage }) => stage === 3).map(({ broad, observed }) =>
    [broad, observed]), [["positive", true]]);
});
