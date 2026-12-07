/** Tests deduplication of observations in the dense Sankey display. */
import assert from "node:assert/strict";
import test from "node:test";
import { groupSankeyActionPhrases, groupSankeyCallouts, groupSankeyTransitions, packSankeyActions, packSankeyFeelings,
  sankeyBundleGaps, sankeyLinkForm, sankeyRecordLineOffsets, sankeyRecordMark } from "../js/terraceSankey.js";

test("crowded upper callouts use the lower half on the same side of the ring", () => {
  const labels = [{ side: -1, y: 45 }, { side: 1, y: 70 }, { side: -1, y: 12 }, { side: -1, y: 32 }];
  assert.deepEqual(groupSankeyCallouts(labels).map(({ entries }) => entries.map(({ y }) => y)),
    [[12], [32, 45], [], [70]]);
});

test("balanced and single callouts stay on their original halves", () => {
  const labels = [{ side: -1, y: 20 }, { side: -1, y: 30 }, { side: -1, y: 70 }, { side: 1, y: 15 }];
  assert.deepEqual(groupSankeyCallouts(labels).map(({ entries }) => entries.map(({ y }) => y)),
    [[20, 30], [70], [15], []]);
});

test("flows switch at 5 and 10 records regardless of the endpoint totals", () => {
  assert.equal(sankeyLinkForm(4, 8, 9), "line");
  assert.equal(sankeyLinkForm(5, 5, 5), "taper");
  assert.equal(sankeyLinkForm(9, 12, 12), "taper");
  assert.equal(sankeyLinkForm(10, 12, 12), "band");
  assert.equal(sankeyLinkForm(3, 3, 10), "line");
  assert.equal(sankeyLinkForm(3, 3, 9), "line");
});

test("sparse links keep a distinct line position per record even in a narrow slot", () => {
  assert.deepEqual(sankeyRecordLineOffsets(1, 2), [0]);
  const lines = sankeyRecordLineOffsets(4, 2);
  assert.equal(new Set(lines).size, 4);
  assert.ok(lines.at(-1) < 1.875 && lines[0] === -lines.at(-1));
});

test("a ribbon opens into multiple strands only when more than one record is present", () => {
  assert.equal(sankeyBundleGaps(0, 20, 100, 55, 6, 10, 1, 0.5), "");
  const gaps = sankeyBundleGaps(0, 20, 100, 55, 6, 10, 5, 0.5);
  assert.equal((gaps.match(/M0,/g) ?? []).length, 4);
  assert.equal((gaps.match(/ 50,/g) ?? []).length, 4);
});

test("action nodes are packed evenly with extra space only at lane boundaries", () => {
  const nodes = [
    { id: "move", lane: 0, y0: 10, y1: 20 },
    { id: "film", lane: 1, y0: 50, y1: 60 },
    { id: "skate", lane: 1, y0: 120, y1: 130 },
    { id: "rest", lane: 2, y0: 160, y1: 170 },
  ];
  const shifts = packSankeyActions(nodes, 4, 8);
  const end = (node) => node.y1 + shifts.get(node.id);
  const gaps = nodes.slice(1).map((n, i) => n.y0 + shifts.get(n.id) - end(nodes[i]));
  assert.deepEqual(gaps, [12, 4, 12]);
});

test("the feeling column separates positive, middle and negative bands without splitting the middle", () => {
  const nodes = ["positive", "positive", "ambivalent", "unknown", "neutral", "negative"]
    .map((displayGroup, id) => ({ id, displayGroup, y0: 20 * id, y1: 20 * id + 10 }));
  const shifts = packSankeyFeelings(nodes, 6, 16);
  const gaps = nodes.slice(1).map((node, index) =>
    node.y0 + shifts.get(node.id) - (nodes[index].y1 + shifts.get(nodes[index].id)));
  assert.deepEqual(gaps, [6, 22, 6, 6, 22]);
});

test("action bands count identical phrases across groups without absorbing singletons in the same tag", () => {
  const chat = { activity: "雑談" }, otherChat = { activity: "雑談、雑談" }, song = { activity: "デモの歌にJKノリノリ" };
  const first = ["students", "activity-tag", "bench", "calm"];
  const second = ["workers", "activity-tag", "exit", "happy"];
  const labels = new Map([["chat", { text: "雑談" }], ["song", { text: song.activity }]]);
  const detailed = [{ nodes: first, record: chat, labels: ["", "chat"] },
    { nodes: first, record: chat, labels: ["", "chat"] },
    { nodes: second, record: otherChat, labels: ["", "chat"] },
    { nodes: second, record: song, labels: ["", "song"] }];
  const overview = [{ nodes: first, observations: [chat] }, { nodes: second, observations: [otherChat, song] }];
  for (const tracks of [detailed, overview]) {
    const groups = groupSankeyActionPhrases(tracks, labels);
    assert.equal(groups.size, 2);
    assert.deepEqual([...groups.values()].map(({ phrase, records, sources }) => [phrase, records.size, sources.size]),
      [["雑談", 2, 2], [song.activity, 1, 1]]);
  }
});

test("record marks keep the same width at both ends and grow in proportion to count", () => {
  assert.deepEqual(sankeyRecordMark(20, 40, 100, 0, 1, 0.5), {
    line: true, width: 0.5, d: "M20,100C20,50 40,50 40,0",
  });
  assert.deepEqual(sankeyRecordMark(20, 40, 100, 0, 6, 0.5), {
    line: false, width: 3, d: "M18.5,100C18.5,50 38.5,50 38.5,0L41.5,0C41.5,50 21.5,50 21.5,100Z",
  });
  assert.equal(sankeyRecordMark(20, 40, 100, 0, 3, 0.5).width, 1.5);
});

test("detailed transitions keep different raw action labels separate", () => {
  const record = {};
  const nodes = ["who", "action", "where", "feeling"];
  const tracks = ["chat", "call"].map((action) => ({ record, nodes, labels: ["student", action, "bench", "enjoyed"] }));
  const keys = [...groupSankeyTransitions(tracks, 1, true).keys()];
  assert.deepEqual(keys.map(JSON.parse), [["chat", "bench"], ["bench", "enjoyed"], ["call", "bench"]]);
});

test("dense transitions count records once per edge, not once per phrase or full route", () => {
  const a = {}, b = {}, c = {};
  const first = ["person", "talk", "bench", "calm"];
  const second = ["person", "talk", "bench", "happy"];
  const third = ["person", "talk", "exit", "calm"];
  const edges = groupSankeyTransitions([
    { nodes: first, record: a }, { nodes: first, record: a },
    { nodes: second, observations: [a, b] }, { nodes: third, record: c },
  ]);
  const records = (source, target) => [...edges.get(JSON.stringify([source, target])).records];
  assert.deepEqual(records("person", "talk"), [a, b, c]);
  assert.deepEqual(records("talk", "bench"), [a, b]);
  assert.deepEqual(records("talk", "exit"), [c]);
  assert.deepEqual(records("bench", "calm"), [a]);
  assert.deepEqual(records("bench", "happy"), [a, b]);
});
