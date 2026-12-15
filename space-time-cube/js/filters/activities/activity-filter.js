/**
 * ファイル概要: 行動分類と物体表示の条件だけを判定する絞り込み処理である。
 */
import { getActivityType } from "../../../../backend/activityClassifier.js?v=20261028-02";
import { terraceActivityColor } from "../../../../terrace-visualization/js/terraceActivityPalette.js";

export function cubeActivityTags(memo) {
  if (memo.activityClassification === undefined) return [getActivityType(memo)];
  const tags = (memo.activityClassification?.categories ?? []).filter(({ id, label }) => id && label);
  return tags.length ? tags.map(({ id, label }) => ({ id, label, color: terraceActivityColor(id, label) }))
    : [{ id: "untagged", label: "タグなし", color: "#a6a7a8" }];
}

export function cubeActivityLegend(records) {
  const tags = new Map();
  for (const memo of records) {
    if (memo.isPeople === false || memo.category === "OBJ") continue;
    for (const tag of cubeActivityTags(memo)) tags.set(tag.id, tag);
  }
  return [...tags.values()].sort((a, b) =>
    Number(a.id === "untagged") - Number(b.id === "untagged") || a.label.localeCompare(b.label, "ja"));
}

export function matchesActivityFilter(memo, state) {
  const isObject = memo.isPeople === false || memo.category === "OBJ";
  if (isObject) return state.activityTypes.has("object");
  return cubeActivityTags(memo).some(({ id }) => state.activityTypes.has(id));
}
