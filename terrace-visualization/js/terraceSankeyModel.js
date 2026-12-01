/** ファイル概要: テラスの観察記録をサンキー図の4段にまとめる。 */
import { classifyImpression } from "../../backend/impressionClassifier.js";
import { storedEmotionReview } from "../../backend/storedEmotion.js";

export const SANKEY_STAGES = ["who", "action", "where", "feeling"];
const PEOPLE = [
  ["female-student", "女子学生", "#e4a9cc"],
  ["female-worker", "女子社会人", "#d393ba"],
  ["female-other", "女子（属性不詳）", "#bb9bab"],
  ["couple", "カップル", "#f6c57e"],
  ["group", "集団", "#9fdbbf"],
  ["family", "家族（混合）", "#c5abd8"],
  ["male-student", "男子学生", "#94bae6"],
  ["male-worker", "男子社会人", "#7b9bd2"],
  ["male-other", "男子（属性不詳）", "#879bab"],
  ["unknown", "年齢不詳", "#a4aead"],
  ["object", "物", "#a7b1ae"],
];
const AGES = ["child", "high_school", "university", "young", "adult", "senior"];
const AGE_CODES = ["C", "H", "U", "Y", "A", "S"];
const AGE_TAGS = [
  /^(子供|子ども|小学生|中学生|幼児)$/u, /^高校生$/u, /^(大学生|専門学校生)$/u,
  /^若い社会人$/u, /^中高年$/u, /^高齢者$/u,
];
const SCHOOL = /^(?:女子|男子)?(中学生|高校生|大学生|専門学校生)$/u;
const ACTIVITY_ORDER = [
  "rest_phone_wait", "food_shopping", "movement", "conversation", "call", "filming",
  "skateboard", "performance", "security", "solicitation", "ナンパ", "その他", "口論", "protest",
];
const EMOTION = [
  ["positive", "ポジティブ", "#f5aa84"],
  ["neutral", "中立", "#badb73"],
  ["ambivalent", "アンビバレント", "#8bd894"],
  ["negative", "ネガティブ", "#85aedc"],
  ["unknown", "未記録・判定保留", "#8e969a"],
];
const ACTIVITY_COLORS = ["#a9d4ac", "#c3d78f", "#81d6cd", "#90c1e6", "#a7b4db", "#b6a1db",
  "#dbacde", "#d2a8b9", "#c3c3ad", "#e3ab73", "#dfaa8a", "#a6a7a8", "#ed896a", "#e16777"];

const activityRank = ({ id, label }) => {
  if (/喧嘩|口論/u.test(label)) return ACTIVITY_ORDER.indexOf("口論");
  const rank = ACTIVITY_ORDER.indexOf(id);
  const labelRank = ACTIVITY_ORDER.indexOf(label);
  return rank >= 0 ? rank : labelRank >= 0 ? labelRank : ACTIVITY_ORDER.indexOf("その他");
};
const placeRank = (code) => /^TR-?(\d+)$/u.exec(code)?.[1] ?? Number.MAX_SAFE_INTEGER;

function feelingGroups(record, analysis = record.emotionAnalysis, observed = false) {
  const confirmed = analysis && !analysis.needsReview && analysis.outcome === "emotion";
  const broad = confirmed && analysis.polarity === "ambivalent" ? "ambivalent"
    : classifyImpression(observed ? { emotionAnalysis: analysis } : record);
  const order = EMOTION.findIndex(([id]) => id === broad);
  const [, label, color] = EMOTION[order];
  const categories = new Map();
  if (confirmed && broad !== "unknown" && Array.isArray(analysis.categories)) {
    const ids = Array.isArray(analysis.categoryIds) ? new Set(analysis.categoryIds) : null;
    for (const item of analysis.categories) {
      if (typeof item?.id !== "string" || !item.id || (ids && !ids.has(item.id))) continue;
      const name = typeof item.label === "string" ? item.label.trim() : "";
      if (name) categories.set(item.id, name.replace(/^[\x20-\x7e]+?\s+\/\s+(?=.*[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/u, ""));
    }
  }
  return {
    broad, label, color, order,
    sections: categories.size ? [...categories].map(([id, name]) => [JSON.stringify([broad, id]), name])
      : [[broad, label]],
  };
}

export function observationFields(record) {
  const original = !record.isObject && typeof record.desc === "string" ? record.desc.split("、") : [];
  return original.length === 4 ? [original[0], original[2], original[1], original[3]]
    : [record.subject, record.activity, record.place, record.impression];
}

export function sankeyOverviewTracks(graph) {
  const labels = new Map();
  const tracks = graph.paths.map(({ nodes, observations }, id) => {
    nodes.forEach((category, stage) => labels.set(category, { id: category, category, stage, text: "" }));
    return { id, nodes, labels: nodes, observations };
  });
  return { labels, tracks };
}

export function sankeyTrackObservations(tracks) {
  return [...new Set(tracks.flatMap((track) => track.observations ?? [track.record]))]
    .sort((a, b) => a.time - b.time);
}

export function formatSankeyPerson(text) {
  const source = typeof text === "string" ? text : "";
  const tags = source.replace(/((?:女子|男子)?(?:中学生|高校生|大学生|専門学校生))(?=(?:女子|男子)?(?:中学生|高校生|大学生|専門学校生))/gu, "$1・")
    .split(/[・、,，]/u).map((part) => part.trim()).filter(Boolean);
  const schoolCounts = new Map();
  for (const tag of tags) {
    const school = SCHOOL.exec(tag)?.[1];
    if (school) schoolCounts.set(school, (schoolCounts.get(school) ?? 0) + 1);
  }
  const display = [...new Set(tags.map((tag) => {
    const school = SCHOOL.exec(tag)?.[1];
    return schoolCounts.get(school) > 1 ? school : tag;
  }))];
  return { text: display.join("・"), tagCount: display.length };
}

function personAge(record) {
  const age = AGES.indexOf(record.age);
  if (age >= 0) return age;
  const codes = (record.ageCodes ?? []).map((code) => AGE_CODES.indexOf(code)).filter((rank) => rank >= 0);
  if (codes.length) return Math.min(...codes);
  const tagAge = AGE_TAGS.findIndex((pattern) => (record.personTags ?? []).some((tag) => pattern.test(tag)));
  return tagAge >= 0 ? tagAge : AGES.length;
}

function personGroup(record) {
  const type = record.groupType, tags = record.personTags ?? [];
  const female = tags.some((tag) => /^(女性|女子)/u.test(tag));
  const male = tags.some((tag) => /^(男性|男子)/u.test(tag));
  if (type === "family" || tags.includes("家族")) return "family";
  if (type === "couple" || tags.includes("カップル")) return "couple";
  if (type === "mixed_group" || type === "XG" || record.gender === "mixed" || (female && male) || tags.includes("集団")) return "group";
  const gender = record.gender === "female" || type === "G" || type === "GG" || female ? "female"
    : record.gender === "male" || type === "B" || type === "BG" || male ? "male" : null;
  if (gender) {
    const student = tags.some((tag) => /^(?:女子|男子)?(?:学生|小学生|中学生|高校生|大学生|専門学校生)$/u.test(tag));
    const worker = tags.some((tag) => /^(?:(?:若い|女子|男子)?社会人|会社員)$/u.test(tag));
    if (student && worker) return `${gender}-other`;
    if (student) return `${gender}-student`;
    if (worker) return `${gender}-worker`;
    const age = personAge(record);
    if (age === AGES.length) return "unknown";
    if (age === 1 || age === 2) return `${gender}-student`;
    return `${gender}-other`;
  }
  if (personAge(record) === AGES.length) return "unknown";
  return Number(record.count) > 1 ? "group" : "unknown";
}

export function buildTerraceSankey(records, catalog, { includeAllPlaces = false } = {}) {
  const places = new Map(catalog.map(({ code, name, color }) =>
    [code, { name: name === `意味名未登録（${code}）` ? "意味名未登録" : name, color }]));
  const nodes = new Map(), links = new Map(), paths = new Map();
  const observations = [];
  const put = (stage, key, label, color, order, extra = {}) => {
    const id = `${stage}:${key}`;
    if (!nodes.has(id)) nodes.set(id, { id, stage, label, color, order, ...extra });
    return id;
  };
  for (const [code, { name, color }] of places) put(2, code, name, color, Number(placeRank(code)));
  for (const record of records) {
    if (record.isObject && !includeAllPlaces) continue;
    const codes = [...new Set(record.placeCodes)];
    if (!codes.length) {
      if (!includeAllPlaces) continue;
      codes.push("");
    }
    const role = record.isObject ? "object" : personGroup(record);
    const personOrder = PEOPLE.findIndex(([id]) => id === role);
    const [roleId, roleLabel, roleColor] = PEOPLE[personOrder];
    const person = put(0, roleId, roleLabel, roleColor, personOrder);
    observations.push(record);
    const analysis = storedEmotionReview(record);
    const observed = analysis?.experiencer === "observed";
    const { sections, color, order, broad, label: broadLabel } = feelingGroups(record, analysis, observed);
    const ends = sections.map(([id, label]) => put(3, observed ? `observed:${id}` : id, label, color, order,
      { broad, broadLabel, observed }));
    const tags = [...new Map(record.activityCategories.map((tag) => [tag.id, tag])).values()];
    if (!tags.length) tags.push({ id: "untagged", label: "タグなし" });
    const value = 1 / (codes.length * tags.length * ends.length);
    for (const code of codes) for (const tag of tags) for (const end of ends) {
      const place = places.get(code);
      const location = put(2, code, place?.name ?? (code ? "意味名未登録" : "場所コードなし"),
        place?.color ?? "#a6a7a8", Number(placeRank(code)));
      const rank = activityRank(tag);
      const activity = put(1, tag.id, tag.label, ACTIVITY_COLORS[rank], rank);
      const chain = [person, activity, location, end];
      const key = JSON.stringify(chain);
      const flow = paths.get(key) ?? { nodes: chain, links: [], observations: [] };
      flow.observations.push(record);
      for (let index = 0; index < chain.length - 1; index++) {
        const [source, target] = chain.slice(index, index + 2);
        const id = JSON.stringify([source, target]);
        if (!links.has(id)) links.set(id, { id, source, target, value: 0, threads: [] });
        const band = links.get(id);
        band.value += value;
        if (index === 0) band.threads.push(value);
        if (!paths.has(key)) flow.links.push(id);
      }
      paths.set(key, flow);
    }
  }
  return { count: observations.length, observations, nodes: [...nodes.values()], links: [...links.values()], paths: [...paths.values()] };
}

export function sankeyObservations(graph, selection) {
  if (!selection) return graph.observations;
  if (selection.kind === "record") return [selection.record];
  const matching = new Set();
  for (const path of graph.paths) {
    const ids = selection.kind === "node" ? path.nodes : path.links;
    if (ids.includes(selection.id)) for (const record of path.observations) matching.add(record);
  }
  return graph.observations.filter((record) => matching.has(record));
}

export function sankeyRecordTracks(graph) {
  const labels = new Map(), tracks = [];
  for (const path of graph.paths) for (const record of path.observations) {
    const original = observationFields(record);
    const person = formatSankeyPerson(original[0]);
    const age = personAge(record);
    const parts = original.map((value, stage) => {
      const category = path.nodes[stage];
      const fragments = stage === 0 ? [person.text] :
        typeof value === "string" ? value.split(/[、,，]/u).map((part) => part.trim()).filter(Boolean) : [];
      return (fragments.length ? fragments : [""]).map((text) => {
        const id = JSON.stringify([category, text]);
        if (!labels.has(id)) labels.set(id, { id, category, stage, text, ...(stage === 0 ? { tagCount: person.tagCount, age } : {}) });
        else if (stage === 0) labels.get(id).age = Math.min(labels.get(id).age, age);
        return id;
      });
    });
    // Join the ordered fragments without multiplying them into a Cartesian product.
    const offsets = parts.map(() => 0);
    while (true) {
      tracks.push({ id: tracks.length, record, nodes: path.nodes, originalPerson: original[0],
        labels: parts.map((labels, stage) => labels[offsets[stage]]) });
      const boundaries = parts.map((labels, stage) => (offsets[stage] + 1) / labels.length);
      const next = Math.min(...boundaries);
      if (next >= 1) break;
      for (const [stage, boundary] of boundaries.entries()) if (boundary === next) offsets[stage]++;
    }
  }
  return { labels, tracks };
}

export function selectSankeyTracks(tracks, selection) {
  if (!selection) return tracks;
  return tracks.filter((track) => {
    if (selection.kind === "track") return track.id === selection.id;
    if (selection.kind === "label") return track.labels.includes(selection.id);
    return track.nodes.includes(selection.id);
  });
}
