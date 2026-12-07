/** ファイル概要: 選択地点の人物観察を時間帯と行動タグで集計する。 */
import { COMPARISON_PERIODS } from "./terraceComparisonModel.js?v=20261202-compare1";
import { PERSON_OCCUPATIONS } from "./terraceSankeyModel.js?v=20261207-occupation-tags";
import { eveningObservationBin } from "./periodPlayback.js?v=20261208-deck-intervals";

export function placeCodeForHit(records) {
  const counts = new Map();
  for (const { placeCodes } of records) for (const code of new Set(placeCodes)) {
    counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  const ranked = [...counts].sort((a, b) => b[1] - a[1]);
  return ranked[0] && ranked[0][1] !== ranked[1]?.[1] ? ranked[0][0] : null;
}

export function summarizePlacePeriods(records) {
  const totals = COMPARISON_PERIODS.map(() => 0);
  const activities = new Map();
  for (const row of records) {
    if (row.isObject || !Number.isInteger(row.period) || !(row.period in totals)) continue;
    totals[row.period]++;
    const tags = row.activityCategories?.length ? row.activityCategories : [{ id: "untagged", label: "タグなし" }];
    for (const { id, label } of new Map(tags.map((tag) => [tag.id, tag])).values()) {
      if (!activities.has(id)) activities.set(id, { id, label, periods: totals.map(() => 0), count: 0 });
      const item = activities.get(id);
      item.periods[row.period]++;
      item.count++;
    }
  }
  return { totals, activities: [...activities.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "ja")) };
}

export function stackBoundaryLinks(current, next, [fromWidth, toWidth] = [100, 100]) {
  const total = (row) => row.reduce((sum, count) => sum + count, 0);
  const fromTotal = total(current), toTotal = total(next);
  if (!fromTotal || !toTotal) return [];
  const links = [];
  let from = 0, to = 0;
  for (let i = 0; i < current.length - 1; i++) {
    from += current[i];
    to += next[i];
    if ((!current[i] && !current[i + 1]) || (!next[i] && !next[i + 1])) continue;
    if ((!from && !to) || (from === fromTotal && to === toTotal)) continue;
    const x1 = from / fromTotal * fromWidth, x2 = to / toTotal * toWidth;
    if (links.at(-1)?.[0] !== x1 || links.at(-1)?.[1] !== x2) links.push([x1, x2]);
  }
  return links;
}

export function activityCountScale(counts) {
  const max = Math.max(0, ...counts);
  if (!max) return { max: 1, ticks: [0, 1] };
  const target = Math.max(1, max / 4);
  const unit = 10 ** Math.floor(Math.log10(target));
  const step = [1, 2, 5, 10].find((factor) => factor * unit >= target) * unit;
  const intervals = Math.ceil(max / step);
  return { max: intervals * step, ticks: Array.from({ length: intervals + 1 }, (_, i) => i * step) };
}

export function placeActivityComparison(deck, local, period) {
  const localById = new Map(local.activities.map(({ id, periods }) => [id, periods]));
  const counts = (slot, atPlace) => deck.activities.map(({ id, periods }) => {
    const values = atPlace ? localById.get(id) : periods;
    return slot === null ? values?.reduce((total, count) => total + count, 0) ?? 0 : values?.[slot] ?? 0;
  });
  return {
    comparison: [counts(period, false), counts(period, true)],
    comparisonTotals: [deck, local].map(({ totals }) => period === null
      ? totals.reduce((total, count) => total + count, 0) : totals[period]),
    byPeriod: COMPARISON_PERIODS.map((_, i) => counts(i, true)),
    periodTotals: local.totals,
  };
}

export function splitPlaceRecords(records, period) {
  const current = [], other = [];
  for (const record of records) (period === null || record.period === period ? current : other).push(record);
  return { current, other };
}

export function compactPersonLabel(original) {
  const fields = [...new Set(original.split(/[、,，・/／]+/u)
    .map((part) => part.trim()).filter(Boolean))];
  const studentPattern = /(男女|女子|男子|女性|男性)?(高校生|大学生|大生|学生)/gu;
  const students = [];
  const allStudents = fields.length > 0 && fields.every((field) => {
    const matches = [...field.matchAll(studentPattern)];
    students.push(...matches);
    return matches.length && matches.map(([text]) => text).join("") === field.replace(/\s+/gu, "");
  });
  if (allStudents && students.length > 1) {
    const genders = new Set(students.flatMap(([, gender]) => gender === "男女" ? ["男", "女"] : gender ? [gender[0]] : []));
    const ages = new Set(students.map(([, , age]) => age === "大生" ? "大学生" : age));
    const age = ages.size === 1 ? [...ages][0] : "学生";
    if (genders.size === 1) return `${[...genders][0]}子${age}`;
    if (ages.size === 1 && genders.has("男") && genders.has("女")) return `男/女子${age}`;
    return age;
  }
  return fields.length > 1 ? "集団" : original;
}

const GROUP_TYPES = new Set(["B", "G", "BG", "GG", "XG", "couple", "family", "mixed_group"]);

export function tallyPlaceAttributes(rows, key) {
  return COMPARISON_PERIODS.map((_, period) => {
    const people = rows.filter((record) => !record.isObject && record.period === period);
    if (key !== "group") return summarizePlaceDemographics(people)[key];
    const groups = new Map();
    for (const { groupType } of people) {
      const id = GROUP_TYPES.has(groupType) ? groupType : "unknown";
      groups.set(id, (groups.get(id) ?? 0) + 1);
    }
    return groups;
  });
}

export function groupAttributePeers(records, selectedPlace) {
  const places = new Map();
  for (const record of records) {
    if (record.isObject || !Number.isInteger(record.period) || !COMPARISON_PERIODS[record.period]) continue;
    for (const code of new Set(record.placeCodes ?? [])) {
      if (code === selectedPlace) continue;
      if (!places.has(code)) places.set(code, []);
      places.get(code).push(record);
    }
  }
  return [...places.values()];
}

export function placeShareTone(count, peers) {
  const levels = [...new Set([count, ...peers])].sort((a, b) => a - b);
  const rank = 1 + peers.filter((value) => value > count).length;
  const tone = count === 0 ? 0 : levels.length === 1 ? 0.5 : levels.indexOf(count) / (levels.length - 1);
  return { tone, rank, total: peers.length + 1 };
}

export function rankPlaceAttributes(records, local, key, ids) {
  const deck = tallyPlaceAttributes(records, key), area = tallyPlaceAttributes(local, key);
  const total = (counts) => counts.reduce((sum, count) => sum + count, 0);
  return ids.map((id) => ({
    id, deck: deck.map((period) => period.get(id) ?? 0), area: area.map((period) => period.get(id) ?? 0),
  })).filter(({ area }) => area.some(Boolean))
    .sort((a, b) => total(b.area) - total(a.area));
}

const AGE_BY_VALUE = new Map([
  ["child", "C"], ["high_school", "H"], ["university", "U"], ["young", "Y"], ["adult", "A"], ["senior", "S"],
]);
const AGE_CODES = new Set(AGE_BY_VALUE.values());
const GENDERS = new Set(["male", "female", "mixed"]);

const PEOPLE_COMPOSITION_GROUPS = new Map([
  ["G", "female"], ["GG", "female"], ["B", "male"], ["BG", "male"],
  ["XG", "mixed"], ["CP", "couple"], ["couple", "couple"], ["FM", "family"], ["family", "family"],
  ["MX", "mixed_group"], ["mixed_group", "mixed_group"],
]);

export function placePeopleComposition(records, period) {
  const counts = new Map();
  let total = 0, missing = 0;
  for (const record of records) {
    if (record.isObject || (period !== null && record.period !== period)) continue;
    const count = Number(record.count);
    if (!Number.isFinite(count) || count <= 0) {
      missing++;
      continue;
    }
    const group = PEOPLE_COMPOSITION_GROUPS.get(record.groupType)
      ?? (GENDERS.has(record.gender) ? record.gender : "unknown");
    counts.set(group, (counts.get(group) ?? 0) + count);
    total += count;
  }
  return { counts, total, missing };
}

export function proportionalIconSlots(counts, capacity = 20) {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (!total) return counts.map(() => 0);
  const ideal = counts.map((count) => count / total * capacity);
  // Keep small nonempty groups visible; the label still shows their exact share.
  const slots = counts.map((count) => count > 0 ? 1 : 0);
  for (let assigned = slots.reduce((sum, count) => sum + count, 0); assigned < capacity; assigned++) {
    let index = counts.findIndex((count) => count > 0);
    for (let i = index + 1; i < counts.length; i++) {
      if (counts[i] > 0 && ideal[i] - slots[i] > ideal[index] - slots[index]) index = i;
    }
    slots[index]++;
  }
  return slots;
}

export function scopedPlaceAttributes(records, period) {
  const people = records.filter((record) => !record.isObject && (period === null || record.period === period));
  const { total, gender, age } = summarizePlaceDemographics(people);
  const attributes = new Map(age);
  for (const { personTags = [], groupType } of people) {
    for (const occupation of new Set(personTags)) {
      if (PERSON_OCCUPATIONS.includes(occupation)) attributes.set(occupation, (attributes.get(occupation) ?? 0) + 1);
    }
    if (["couple", "CP"].includes(groupType) || personTags.includes("カップル")) {
      attributes.set("couple", (attributes.get("couple") ?? 0) + 1);
    }
  }
  return { total, gender, attributes };
}

export function placeAttributeComparison(records, local, period) {
  const place = scopedPlaceAttributes(local, null).attributes;
  const active = period === null ? place : scopedPlaceAttributes(local, period).attributes;
  const terraceAll = scopedPlaceAttributes(records, null).attributes;
  const terrace = period === null ? terraceAll : scopedPlaceAttributes(records, period).attributes;
  return [...place].sort((a, b) => b[1] - a[1]).map(([id, localTotal]) => ({
    id, localTotal, localActive: active.get(id) ?? 0,
    deckTotal: terraceAll.get(id) ?? 0,
    deckActive: active.has(id) ? terrace.get(id) ?? 0 : null,
  }));
}

export function summarizePlaceDemographics(records) {
  let total = 0;
  const gender = new Map(), age = new Map();
  for (const record of records) {
    if (record.isObject) continue;
    total++;
    const genderKey = GENDERS.has(record.gender) ? record.gender : "unknown";
    gender.set(genderKey, (gender.get(genderKey) ?? 0) + 1);
    const codes = [...new Set((record.ageCodes ?? []).filter((code) => AGE_CODES.has(code)))];
    const ageKey = record.age === "mixed" || codes.length > 1 ? "MX" : codes[0] ?? AGE_BY_VALUE.get(record.age) ?? "UN";
    age.set(ageKey, (age.get(ageKey) ?? 0) + 1);
  }
  return { total, gender, age };
}

export function summarizeDeckTimelineAttributes(records, { minutes = 120 } = {}) {
  const groups = Array.from({ length: 360 / minutes }, () => []);
  for (const record of records) {
    const slot = minutes === 120 ? record.period : eveningObservationBin(record.time, record.period, minutes);
    groups[slot]?.push(record);
  }
  return groups.map((rows) => {
    const { total, gender, age } = summarizePlaceDemographics(rows);
    const objects = rows.length - total;
    if (objects) {
      gender.set("object", objects);
      age.set("OBJ", objects);
    }
    return { total: rows.length, gender, age };
  });
}
