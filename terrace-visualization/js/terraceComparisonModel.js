/** ファイル概要: 保存済みの場所コードと行動タグから比較用の件数を算出する。 */
import { storedEmotionReview } from "../../backend/storedEmotion.js";

export const OTHER_PLACES = "other";
export const COMPARISON_PERIODS = ["18–20", "20–22", "22–24"];
export const COMPARISON_EXAMPLES = [
  { a: "TR-06", tag: "filming" }, { a: "TR-05", tag: "conversation" }, { a: "TR-09", tag: "skateboard" },
];

export function compareTerracePlaces(records, { a, b = OTHER_PLACES, tag }) {
  const summarize = (place, side) => {
    const eligible = records.filter((row) => !row.isObject && Number.isInteger(row.period)
      && row.period >= 0 && row.period < COMPARISON_PERIODS.length
      && (place === OTHER_PLACES ? !row.placeCodes.includes(a)
        : row.placeCodes.includes(place) && (side === "a" || !row.placeCodes.includes(a))));
    const count = (rows) => ({
      total: rows.length,
      ids: rows.filter((row) => row.activityCategories?.some(({ id }) => id === tag)).map(({ id }) => id),
    });
    return { ...count(eligible), periods: COMPARISON_PERIODS.map((_, index) => count(eligible.filter(({ period }) => period === index))) };
  };
  return { a: summarize(a, "a"), b: summarize(b, "b") };
}

export function comparisonTrackMatches(track, { ids, place, exclude, tag }) {
  const code = track.nodes[2]?.slice(2);
  return track.nodes.includes(`1:${tag}`) && (!place || code === place) && (!exclude || code !== exclude)
    && ids.has(track.record?.id);
}

export function impressionPerspective(record) {
  const saved = storedEmotionReview(record);
  if (saved?.needsReview) return "unknown";
  return saved?.experiencer === "observer" || saved?.experiencer === "observed" ? saved.experiencer : "unknown";
}
