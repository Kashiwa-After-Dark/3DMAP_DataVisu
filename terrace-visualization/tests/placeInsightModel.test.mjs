/** ファイル概要: 場所の特定、時間帯別の集計と真上カメラの焦点を確認する。 */
import assert from "node:assert/strict";
import test from "node:test";
import { compactPersonLabel, groupAttributePeers, placeCodeForHit, placeShareTone, rankPlaceAttributes, splitPlaceRecords, stackBoundaryLinks, summarizePlaceDemographics, summarizePlacePeriods, tallyPlaceAttributes } from "../js/placeInsightModel.js";
import { selectTerraceObservations } from "../js/observationModel.js";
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
