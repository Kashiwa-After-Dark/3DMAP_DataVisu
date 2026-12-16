/**
 * ファイル概要: 年齢、グループ、性別、人数、データソース、キーワードの条件を判定する。
 */
import { normalizeObservationQuery, observationSearchText } from "../../../../backend/apiObservationFilters.js";

const AGE_CATEGORIES = new Set(["C", "H", "U", "Y", "A", "S", "UN"]);

export function matchesAttributeFilter(memo, state) {
  if (memo.category === "OBJ") {
    if (state.groupCategories.size && !state.groupCategories.has("OBJ")) return false;
  } else {
    if (state.genders?.size && !state.genders.has(memo.gender || "U")) return false;
    const ageCategory = memo.ageCategory || memo.category || "UN";
    if (state.groupCategories.size && !state.groupCategories.has(memo.groupCategory || "UN")) return false;
    const codes = (memo.ageCodes?.length ? memo.ageCodes : [ageCategory]).filter((code) => AGE_CATEGORIES.has(code));
    if (state.ageCategories.size && !(codes.length ? codes : ["UN"]).some((code) => state.ageCategories.has(code))) return false;
  }

  if (!state.sources.has(memo.sourceId)) return false;
  if ((memo.count || 0) < state.minCount) return false;
  if ((memo.count || 0) > state.maxCount) return false;
  if (!state.keyword) return true;

  return (memo.searchText ?? observationSearchText(memo)).includes(normalizeObservationQuery(state.keyword));
}
