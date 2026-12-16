import { ACTIVITY_TYPES, getActivityType } from "./activityClassifier.js?v=20261028-02";
import { terraceActivityColor } from "../terrace-visualization/js/terraceActivityPalette.js?v=20261207-activity-palette";

const unclassified = { id: "unclassified", label: "未分類", color: "#b8c4cc" };
const legacyColors = new Map(ACTIVITY_TYPES.map(({ id, color }) => [id, color]));
const originalColors = {
  movement: "passing", call: "phone", rest_phone_wait: "rest", food_shopping: "food",
  performance: "play", skateboard: "play", security: "work", solicitation: "work",
};

export function observationFilterFields(record) {
  return {
    ...(Object.hasOwn(record, "activityClassification") ? { activityClassification: record.activityClassification } : {}),
    placeCodes: record.placeCodes ?? [],
    placeMeanings: record.placeMeanings ?? [],
    personAttributeTags: record.personAttributeTags ?? record.personTags ?? [],
    activityTags: record.activityTags ?? [],
    emotionAnalysis: record.emotionAnalysis ?? null,
    observedEmotionAnalysis: record.observedEmotionAnalysis ?? null,
  };
}

export function observationActivities(record) {
  if (!Object.hasOwn(record, "activityClassification")) return [getActivityType(record)];
  const entries = new Map();
  for (const item of record.activityClassification?.categories ?? []) {
    if (typeof item?.id !== "string" || !item.id || typeof item.label !== "string" || !item.label.trim()) continue;
    entries.set(item.id, {
      id: item.id,
      label: item.label,
      color: legacyColors.get(originalColors[item.id] ?? item.id) ?? terraceActivityColor(item.id, item.label),
    });
  }
  return entries.size ? [...entries.values()] : [unclassified];
}

export function activityLegend(records) {
  const entries = new Map();
  for (const record of records) {
    if (record.isPeople === false || record.recordType === "objects" || record.category === "OBJ") continue;
    for (const entry of observationActivities(record)) entries.set(entry.id, entry);
  }
  return [...entries.values()].sort((left, right) =>
    Number(left.id === "unclassified") - Number(right.id === "unclassified")
    || left.label.localeCompare(right.label, "ja"));
}

export function normalizeObservationQuery(query) {
  return String(query ?? "").normalize("NFKC").trim().toLowerCase().replace(/^:/u, "").trim();
}

export function observationSearchText(record) {
  const place = record.placeMeanings?.flatMap(({ code, meaning }) => [code, meaning]) ?? [];
  const activity = record.activityClassification?.categories?.flatMap(({ id, label }) => [id, label]) ?? [];
  const emotions = [record.emotionAnalysis, record.observedEmotionAnalysis]
    .flatMap((review) => review?.categories?.map(({ label }) => label) ?? []);
  return normalizeObservationQuery([
    record.name, record.desc, record.subject, record.place, record.activity, record.impression,
    record.objectName, record.state, record.memo, record.recordMemo, record.sourceLabel, record.symbol,
    ...(record.placeCodes ?? []), ...place, ...(record.personAttributeTags ?? record.personTags ?? []),
    ...(record.activityTags ?? []), ...activity, ...emotions, ...Object.values(record.translations?.en ?? {}),
  ].filter(Boolean).join(" "));
}
