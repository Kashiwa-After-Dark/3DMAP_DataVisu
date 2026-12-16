/**
 * ファイル概要: 感情・印象分類と物体表示の条件を判定する。
 */
import { classifyImpression } from "../../../../backend/impressionClassifier.js?v=20261215-saved-filters";

export function matchesEmotionFilter(memo, state) {
  const isObject = memo.isPeople === false || memo.category === "OBJ";
  if (isObject) return state.impressionTypes.has("object");
  return state.impressionTypes.has(classifyImpression(memo));
}
