/**
 * ファイル概要: 行動分類と物体表示の条件だけを判定する絞り込み処理である。
 */
import { observationActivities } from "../../../../backend/apiObservationFilters.js";

export function matchesActivityFilter(memo, state) {
  const isObject = memo.isPeople === false || memo.category === "OBJ";
  if (isObject) return state.activityTypes.has("object");
  return observationActivities(memo).some(({ id }) => state.activityTypes.has(id));
}
