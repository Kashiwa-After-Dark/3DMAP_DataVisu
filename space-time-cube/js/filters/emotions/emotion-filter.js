/**
 * ファイル概要: 選択した視点の感情・印象分類と物体表示の条件を判定する。
 */
import { getPerspectiveImpressionType } from "../../impression-visualization/emotion-perspective.js?v=api-perspective1";

export const CUBE_EMOTION_GROUPS = [
  { id: "positive", label: "ポジティブ", color: "#f5aa84" },
  { id: "ambivalent", label: "アンビバレント", color: "#8bd894" },
  { id: "negative", label: "ネガティブ", color: "#85aedc" },
];

const displayGroup = { 平穏: "positive", 関心: "positive", 楽しい: "positive", 羨望: "ambivalent", 退屈: "ambivalent",
  同情: "ambivalent", 不安: "negative", 疑念: "negative", 不快: "negative" };

export function cubeEmotionTags(memo) {
  const tags = new Map();
  for (const analysis of [memo.emotionAnalysis, memo.observedEmotionAnalysis]) {
    if (!analysis || analysis.needsReview || analysis.outcome !== "emotion") continue;
    const ids = Array.isArray(analysis.categoryIds) ? new Set(analysis.categoryIds) : null;
    let hasCategory = false;
    for (const { id, label } of analysis.categories ?? []) {
      if (!id || !label || (ids && !ids.has(id))) continue;
      hasCategory = true;
      const name = label.split(/\s+\/\s+/u).at(-1).trim();
      const group = CUBE_EMOTION_GROUPS.find((entry) => entry.id === (displayGroup[name] ?? analysis.polarity));
      if (group && name) {
        const key = `${group.id}:${name}`;
        tags.set(key, { id: key, label: name, group: group.id, color: group.color });
      }
    }
    if (!hasCategory) {
      const group = CUBE_EMOTION_GROUPS.find(({ id }) => id === analysis.polarity);
      if (group) tags.set(group.id, { ...group, group: group.id });
    }
  }
  return [...tags.values()];
}

export function cubeEmotionLegend(records) {
  const tags = new Map(records.flatMap(cubeEmotionTags).filter(({ id, group }) => id !== group).map((tag) => [tag.id, tag]));
  return CUBE_EMOTION_GROUPS.map((group) => ({
    ...group,
    children: [...tags.values()].filter((tag) => tag.group === group.id).sort((a, b) => a.label.localeCompare(b.label, "ja")),
  }));
}

export function matchesEmotionFilter(memo, state) {
  const isObject = memo.isPeople === false || memo.category === "OBJ";
  if ("emotionTags" in state) return isObject || !state.emotionTags?.size
    || cubeEmotionTags(memo).some(({ id, group }) => state.emotionTags.has(id) || state.emotionTags.has(group));
  if (isObject) return state.impressionTypes.has("object");
  return state.impressionTypes.has(
    getPerspectiveImpressionType(memo, state.impressionPerspective).id,
  );
}
