/**
 * ファイル概要: 公開APIからテラス対象日の観察データを読み込む。
 */
import { fetchPublicRouteHistory, publicSourceLookup } from "../../backend/publicRouteApi.js?v=20261128-load-progress1";
import { PUBLIC_SURVEY_DATE, ROUTE_SOURCES } from "../../backend/surveyConfig.js?v=20261025-01";
import { selectTerraceObservations } from "./observationModel.js?v=20261203-place-comparison1";

export async function loadTerraceObservations(onProgress = () => {}, { includeSurvey = false } = {}) {
  const data = await fetchPublicRouteHistory(PUBLIC_SURVEY_DATE, "ja", {
    onResponse: () => onProgress(0.25, "API応答を受信・データ本体を読み込み中"),
  });
  await onProgress(0.6, "データを取得・テラスの観察記録を抽出中");
  const findSource = publicSourceLookup(ROUTE_SOURCES);
  const matchesSource = (record) => Boolean(findSource(record));
  const terrace = selectTerraceObservations(data.memos, PUBLIC_SURVEY_DATE, matchesSource);
  return includeSurvey ? {
    ...terrace,
    surveyRecords: selectTerraceObservations(data.memos, PUBLIC_SURVEY_DATE, matchesSource, { includeAllPlaces: true }).records,
  } : terrace;
}
