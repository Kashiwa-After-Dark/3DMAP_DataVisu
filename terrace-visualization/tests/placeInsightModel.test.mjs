/** ファイル概要: 場所の特定、時間帯別の集計と真上カメラの焦点を確認する。 */
import assert from "node:assert/strict";
import test from "node:test";
import { activityCountScale, compactPersonLabel, groupAttributePeers, placeActivityComparison, placeAttributeComparison, placeCodeForHit, placePeopleComposition, placeShareTone, proportionalIconSlots, rankPlaceAttributes, scopedPlaceAttributes, splitPlaceRecords, stackBoundaryLinks, summarizePlaceDemographics, summarizePlacePeriods, tallyPlaceAttributes } from "../js/placeInsightModel.js";
import { selectTerraceObservations } from "../js/observationModel.js";
import { summarizeDeckTimelineAttributes } from "../js/placeInsightModel.js";
import { timelineObservationCounts } from "../js/periodPlayback.js";
import { terrace2dPlaceCenter } from "../js/focused2dFrame.js";

test("place share shades use relative rank and give tied counts the same treatment", () => {
  assert.deepEqual(placeShareTone(6, [4, 6, 10]), { tone: 0.5, rank: 2, total: 4 });
  assert.deepEqual(placeShareTone(4, [6, 10]), { tone: 0, rank: 3, total: 3 });
  assert.deepEqual(placeShareTone(10, [4, 10]), { tone: 1, rank: 1, total: 3 });
  assert.deepEqual(placeShareTone(4, [4]), { tone: 0.5, rank: 1, total: 2 });
});

test("peer locations use unique place codes and only valid human observations", () => {
  const shared = { groupType: "GG", period: 1, placeCodes: ["TR-03", "TR-05", "TR-05"] };
  const records = [shared, { period: 0, placeCodes: ["TR-06"], isObject: true }, { period: -1, placeCodes: ["TR-07"] }];
  const peers = groupAttributePeers(records, "TR-03");
  assert.deepEqual(peers, [[shared]]);
  assert.deepEqual(tallyPlaceAttributes(peers[0], "group").map((slot) => slot.get("GG") ?? 0), [0, 1, 0]);
});

test("person labels shorten groups and student combinations without changing the input", () => {
  assert.equal(compactPersonLabel("女子大生男子大生"), "男/女子大学生");
  assert.equal(compactPersonLabel("男子高校生・女子高校生"), "男/女子高校生");
  assert.equal(compactPersonLabel("女子大学生高校生"), "女子学生");
  assert.equal(compactPersonLabel("男子大学生、男子高校生"), "男子学生");
  assert.equal(compactPersonLabel("男女高校生大学生"), "学生");
  assert.equal(compactPersonLabel("主婦・会社員"), "集団");
  assert.equal(compactPersonLabel("女子高校生"), "女子高校生");
});

test("group ranking follows local records while keeping the terrace denominators", () => {
  const local = [{ groupType: "GG", period: 1 }, { groupType: "GG", period: 2 },
    { groupType: "B", period: 1 }, { groupType: "G", period: 0, isObject: true }];
  const records = [...local, { groupType: "GG", period: 2 }, { groupType: "G", period: 0 },
    ...Array.from({ length: 4 }, () => ({ groupType: "B", period: 0 }))];
  assert.deepEqual(rankPlaceAttributes(records, local, "group", ["B", "GG", "G"]), [
    { id: "GG", deck: [0, 1, 2], area: [0, 1, 1] },
    { id: "B", deck: [4, 1, 0], area: [0, 1, 0] },
  ]);
});

test("stack links join cumulative boundaries across periods without duplicate or outer lines", () => {
  assert.deepEqual(stackBoundaryLinks([0, 2, 0, 6, 0], [0, 3, 0, 1, 0]), [[25, 75]]);
  assert.deepEqual(stackBoundaryLinks([1, 1], [0, 2]), [[50, 0]]);
  assert.deepEqual(stackBoundaryLinks([1, 1], [0, 0]), []);
  assert.deepEqual(stackBoundaryLinks([1, 2, 3, 4], [2, 0, 0, 2]), [[10, 50], [60, 50]]);
  assert.deepEqual(stackBoundaryLinks([1, 1], [1, 1], [100, 40]), [[50, 20]]);
});

test("activity bars use an integer record scale even when all counts are zero", () => {
  assert.deepEqual(activityCountScale([1, 4, 3]), { max: 4, ticks: [0, 1, 2, 3, 4] });
  assert.deepEqual(activityCountScale([191, 8]), { max: 200, ticks: [0, 50, 100, 150, 200] });
  assert.deepEqual(activityCountScale([0, 0, 0]), { max: 1, ticks: [0, 1] });
});

test("deck totals agree with the timeline and each attribute dimension counts a record only once", () => {
  const record = (time, period, fields) => ({ time: Date.parse(`2026-10-23T${time}:00+09:00`), period, ...fields });
  const records = [
    record("18:09", 0, { gender: "female", ageCodes: ["H", "U"] }),
    record("18:22", 0, { isObject: true }),
    record("20:00", 1, { ageCodes: ["H"] }),
    record("17:59", -1, { gender: "male" }),
  ];
  const groups = summarizeDeckTimelineAttributes(records);
  assert.deepEqual(groups.map(({ total }) => total), timelineObservationCounts(records).totals);
  assert.deepEqual([...groups[0].gender], [["female", 1], ["object", 1]]);
  assert.deepEqual([...groups[0].age], [["MX", 1], ["OBJ", 1]]);
  assert.deepEqual([...groups[1].gender], [["unknown", 1]]);
  assert.deepEqual(summarizePlacePeriods(records).totals, [1, 1, 0]);
});

test("attribute bars use half-hour slots and the activity bars retain two-hour groups", () => {
  const at = (hour, minute, period, tags = []) => ({
    time: Date.parse(`2026-10-23T${hour}:${minute}:00+09:00`), period, gender: "female", ageCodes: ["U"],
    activityCategories: tags,
  });
  const talk = { id: "conversation", label: "Conversation" };
  const rows = [at(18, 29, 0, [talk]), at(18, 30, 0, [talk]), at(20, "00", 1), at(23, 59, 2)];
  const bins = summarizeDeckTimelineAttributes(rows, { minutes: 30 });
  const grouped = [0, 4, 8].map((i) => bins.slice(i, i + 4).reduce((total, bin) => total + bin.total, 0));
  assert.deepEqual(grouped, timelineObservationCounts(rows).totals);
  assert.deepEqual(bins.map(({ total }) => total), [1, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1]);
  assert.equal(bins[1].age.get("U"), 1);
  const activity = summarizePlacePeriods(rows);
  assert.deepEqual(activity.totals, grouped);
  assert.deepEqual(activity.activities.find(({ id }) => id === talk.id).periods, [2, 0, 0]);
});

test("pins a definite place, without inventing a result for equally represented codes", () => {
  const together = { placeCodes: ["TR-05", "TR-06"] };
  assert.equal(placeCodeForHit([together]), null);
  assert.equal(placeCodeForHit([together, { placeCodes: ["TR-05", "TR-05"] }]), "TR-05");
});

test("time totals count records once while each distinct tag contributes its own bar", () => {
  const talk = { id: "conversation", label: "Conversation" };
  const move = { id: "movement", label: "Movement" };
  const result = summarizePlacePeriods([
    { period: 0, activityCategories: [talk, talk, move] },
    { period: 1, activityCategories: [] }, { period: 2, activityCategories: [talk] },
    { period: 2, isObject: true, activityCategories: [talk] }, { period: -1, activityCategories: [move] },
  ]);
  assert.deepEqual(result.totals, [1, 1, 1]);
  assert.deepEqual(result.activities.find(({ id }) => id === talk.id).periods, [1, 0, 1]);
  assert.deepEqual(result.activities.find(({ id }) => id === "untagged").periods, [0, 1, 0]);
});

test("2D pans the selected anchor to the requested screen fraction without changing scale", () => {
  const frame = { left: -5, right: 7, top: 4, bottom: -2 };
  const anchor = { x: 2, z: 3 };
  const center = terrace2dPlaceCenter(frame, anchor, 0.5, 0.75);
  assert.equal((anchor.x - center.x - frame.left) / (frame.right - frame.left), 0.5);
  assert.equal((anchor.z - center.z + frame.top) / (frame.top - frame.bottom), 0.75);
});

test("2D keeps the selected anchor at the same screen fraction when zoomed", () => {
  const frame = { left: -9, right: 11, top: 7, bottom: -3 };
  const anchor = { x: 4, z: 5 }, zoom = 1.17;
  const center = terrace2dPlaceCenter(frame, anchor, 0.5, 0.73, zoom);
  assert.ok(Math.abs(0.5 + (anchor.z - center.z + 2) / (10 / zoom) - 0.73) < 1e-9);
  assert.equal(anchor.x - center.x, 1);
});

test("active records come first without losing the remaining rows", () => {
  const rows = [0, 1, 1, 2].map((period, id) => ({ period, id }));
  const { current, other } = splitPlaceRecords(rows, 1);
  assert.deepEqual(current.map(({ id }) => id), [1, 2]);
  assert.deepEqual(other.map(({ id }) => id), [0, 3]);
  assert.deepEqual(splitPlaceRecords(rows, null), { current: rows, other: [] });
});

test("activity comparison switches the top rows while always keeping the three local time bands", () => {
  const talk = { id: "conversation", label: "Conversation" };
  const local = summarizePlacePeriods([0, 1, 1, 2].map((period) => ({ period, activityCategories: [talk] })));
  const deck = summarizePlacePeriods([0, 0, 1, 1, 1, 2].map((period) => ({ period, activityCategories: [talk] })));
  assert.deepEqual(placeActivityComparison(deck, local, 1), {
    comparison: [[3], [2]], comparisonTotals: [3, 2], byPeriod: [[1], [2], [1]], periodTotals: [1, 2, 1],
  });
  assert.deepEqual(placeActivityComparison(deck, local, null), {
    comparison: [[6], [4]], comparisonTotals: [6, 4], byPeriod: [[1], [2], [1]], periodTotals: [1, 2, 1],
  });
  const twoTags = summarizePlacePeriods([{ period: 1, activityCategories: [talk, { id: "move", label: "Movement" }] }]);
  assert.deepEqual(placeActivityComparison(twoTags, twoTags, 1).comparison, [[1, 1], [1, 1]]);
  assert.deepEqual(placeActivityComparison(twoTags, twoTags, 1).comparisonTotals, [1, 1]);
});

test("gender pictograms count people by saved group without splitting mixed groups", () => {
  const rows = [
    { period: 1, groupType: "GG", gender: "", count: 8 },
    { period: 1, groupType: "BG", count: 4 },
    { period: 1, groupType: "XG", count: 6 },
    { period: 1, groupType: "couple", count: 2 },
    { period: 1, groupType: "family", count: 3 },
    { period: 1, groupType: "mixed_group", count: 7 },
    { period: 1, gender: "female", count: 2 },
    { period: 1, count: 5 },
    { period: 1, gender: "female", count: null },
    { period: 0, gender: "female", count: 10 },
    { period: 1, isObject: true, count: 100 },
  ];
  assert.deepEqual(placePeopleComposition(rows, 1), {
    counts: new Map([["female", 10], ["male", 4], ["mixed", 6], ["couple", 2], ["family", 3], ["mixed_group", 7], ["unknown", 5]]),
    total: 37, missing: 1,
  });
  assert.equal(placePeopleComposition(rows, null).total, 47);
});

test("pictogram allocation fills one row without hiding small nonempty groups", () => {
  assert.deepEqual(proportionalIconSlots([15, 5, 0]), [15, 5, 0]);
  assert.deepEqual(proportionalIconSlots([500, 1, 0]), [19, 1, 0]);
  assert.deepEqual(proportionalIconSlots([0, 0]), [0, 0]);
});

test("attribute comparison retains terrace totals for the overlay and limits percentages to the active scope", () => {
  const local = [
    { period: 0, ageCodes: ["U"] }, { period: 1, ageCodes: ["H"], personTags: ["演奏者"] },
    { period: 2, ageCodes: ["H"] },
  ];
  const deck = [...local, { period: 1, ageCodes: ["U"] }, { period: 1, ageCodes: ["H"] }, { period: 1, ageCodes: ["C"] }];
  assert.deepEqual(placeAttributeComparison(deck, local, 1), [
    { id: "H", localTotal: 2, localActive: 1, deckTotal: 3, deckActive: 2 },
    { id: "U", localTotal: 1, localActive: 0, deckTotal: 2, deckActive: null },
    { id: "演奏者", localTotal: 1, localActive: 1, deckTotal: 1, deckActive: 1 },
  ]);
  assert.deepEqual(placeAttributeComparison(deck, local, null).map(({ id, deckActive }) => [id, deckActive]), [
    ["H", 3], ["U", 2], ["演奏者", 1],
  ]);
});

test("local attributes retain only age, saved occupations, and couples within the active time scope", () => {
  const rows = [
    { period: 0, ageCodes: ["U"], gender: "female", personTags: ["演奏者", "演奏者", "観光客"], groupType: "GG" },
    { period: 1, ageCodes: ["H"], gender: "mixed", personTags: ["カップル"], groupType: "CP" },
    { period: 1, isObject: true },
  ];
  assert.deepEqual(scopedPlaceAttributes(rows, 0), {
    total: 1, gender: new Map([["female", 1]]), attributes: new Map([["U", 1], ["演奏者", 1]]),
  });
  assert.deepEqual([...scopedPlaceAttributes(rows, null).attributes], [["U", 1], ["H", 1], ["演奏者", 1], ["couple", 1]]);
});

test("gender and age are counted separately from the saved fields, not inferred from activity tags", () => {
  const { records } = selectTerraceObservations([{
    time: "2026-10-23T20:00:00+09:00", placeCodes: ["TR-05"],
    gender: "female", ageCodes: ["H", "H", "U"], personTags: ["学生", "撮影"],
  }], "2026-10-23");
  const { total, gender, age } = summarizePlaceDemographics([...records, { age: "adult", gender: "mixed" }, {}, { isObject: true }]);
  assert.equal(total, 3);
  assert.deepEqual([...gender], [["female", 1], ["mixed", 1], ["unknown", 1]]);
  assert.deepEqual([...age], [["MX", 1], ["A", 1], ["UN", 1]]);
});
