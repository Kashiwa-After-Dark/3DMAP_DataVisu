/** ファイル概要: テラスの観察記録をサンキー図の4段にまとめる。 */
import { classifyImpression } from "../../backend/impressionClassifier.js";
import { storedEmotionReview } from "../../backend/storedEmotion.js";
import { terraceActivityColor } from "./terraceActivityPalette.js";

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

export function summarizeSankeySelection(tracks, excludedStage, includeRecord = () => true) {
  const byRecord = new Map();
  for (const track of tracks) for (const record of track.observations ?? [track.record]) {
    if (!record || !includeRecord(record)) continue;
    if (!byRecord.has(record)) byRecord.set(record, SANKEY_STAGES.map(() => new Set()));
    const categories = byRecord.get(record);
    track.nodes.forEach((id, stage) => categories[stage].add(id));
  }
  const total = byRecord.size;
  const groups = SANKEY_STAGES.flatMap((_, stage) => {
    if (stage === excludedStage) return [];
    const weights = new Map();
    for (const categories of byRecord.values()) {
      const entries = categories[stage];
      for (const id of entries) weights.set(id, (weights.get(id) ?? 0) + 1 / entries.size);
    }
    const shares = [...weights].map(([id, weight]) => ({ id, share: weight / total }))
      .sort((a, b) => b.share - a.share);
    return [{ stage, shares }];
  });
  return { total, groups };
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

export function sankeyActivityLane(record, tag) {
  if (String(record.motion ?? "").split("|").some((motion) => ["walking", "running", "cycling"].includes(motion.trim()))) return 0;
  if (tag.id === "movement" || tag.label === "移動") return 0;
  if (["conversation", "call", "rest_phone_wait", "food", "eating", "food_shopping", "untagged"].includes(tag.id)
    || ["会話", "通話", "飲食", "飲食/買い物", "飲食／買い物"].includes(tag.label)) return 2;
  return 1;
}

const FEELING_LAYOUT = ["平穏", "関心", "楽しい", "羨望", "退屈", "中立", "未記録・判定保留", "同情", "不安", "疑念", "不快"];
const FEELING_DISPLAY_GROUP = {
  平穏: "positive", 関心: "positive", 楽しい: "positive",
  羨望: "ambivalent", 退屈: "ambivalent", 同情: "ambivalent",
  不安: "negative", 疑念: "negative", 不快: "negative",
};
const FALLBACK_FEELING_ORDER = { positive: 2.5, ambivalent: 4.5, neutral: 5, unknown: 6, negative: 10.5 };

export function sankeySavedFeelings(record) {
  const saved = storedEmotionReview(record);
  const confirmed = saved && !saved.needsReview && saved.outcome === "emotion";
  const polarity = { positive: "positive", ambivalent: "ambivalent", negative: "negative", normal: "neutral",
    neutral: "neutral" };
  const broad = confirmed ? polarity[saved.polarity] ?? "unknown"
    : saved && !saved.needsReview && saved.outcome === "no-emotion" ? "neutral" : "unknown";
  const ids = Array.isArray(saved?.categoryIds) ? new Set(saved.categoryIds) : null;
  const categories = new Map();
  if (confirmed) for (const category of saved.categories ?? []) {
    if (!category?.id || !category.label || (ids && !ids.has(category.id))) continue;
    categories.set(category.id, category.label.replace(/^[\x20-\x7e]+?\s+\/\s+(?=.*[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/u, "").trim());
  }
  if (!categories.size) categories.set(broad, EMOTION.find(([id]) => id === broad)[1]);
  return Array.from(categories, ([id, label]) => {
    const displayGroup = FEELING_DISPLAY_GROUP[label] ?? broad;
    const [, broadLabel, color] = EMOTION.find(([id]) => id === displayGroup);
    const rank = FEELING_LAYOUT.indexOf(label);
    const observed = saved?.experiencer === "observed";
    return { id: JSON.stringify([observed, displayGroup, label || id]), label, broadLabel, color, observed,
      order: rank < 0 ? FALLBACK_FEELING_ORDER[displayGroup] : rank, displayGroup };
  });
}

export const PERSON_OCCUPATIONS = [
  "アルバイト", "ガールズバー従業員", "客引き", "接客従事者", "教育関係者", "演奏者", "警備警察関連", "配送従事者",
];
const PERSON_OTHER = ["不良", "住民", "家事従事者", "観光客"];
const PERSON_AGE_ORDER = ["乳児", "幼児", "子供", "小学生", "中学生", "高校生", "学生", "大学生", "若い社会人", "社会人", "大人", "中高年", "高齢者"];
const CHILD_AGES = new Set(["乳児", "幼児", "子供", "小学生"]);
const SCHOOL_AGES = new Set(["小学生", "中学生", "高校生", "大学生"]);

function sankeyPersonProfile(record) {
  const tags = [...new Set((record.personTags ?? []).map((tag) => tag.trim()).filter(Boolean))];
  const explicitFemale = tags.some((tag) => /^(?:女性|女子)/u.test(tag));
  const explicitMale = tags.some((tag) => /^(?:男性|男子)/u.test(tag));
  const type = record.groupType;
  const family = type === "family" || tags.includes("家族");
  const couple = type === "couple" || type === "CP" || tags.includes("カップル");
  const mixed = explicitFemale && explicitMale || tags.some((tag) => /男女|混合/u.test(tag))
    || type === "XG" || type === "mixed_group" || family || couple;
  const sex = mixed ? null : explicitFemale ? "female" : explicitMale ? "male"
    : /^(?:G|GG)$/u.test(type ?? "") ? "female" : /^(?:B|BG)$/u.test(type ?? "") ? "male" : null;

  const ageTags = new Set(tags.map((tag) => tag.replace(/^(?:女性|男性|女子|男子)[・ ]*/u, ""))
    .map((tag) => tag === "子ども" ? "子供" : tag).filter((tag) => PERSON_AGE_ORDER.includes(tag)));
  if ([...ageTags].some((tag) => SCHOOL_AGES.has(tag) || CHILD_AGES.has(tag))) ageTags.delete("学生");
  if (ageTags.has("社会人") || ageTags.has("若い社会人") || ageTags.has("中高年") || ageTags.has("高齢者")) ageTags.delete("大人");
  if (ageTags.has("若い社会人")) ageTags.delete("社会人");
  const ages = [...ageTags];
  const onlyChildren = ages.length > 1 && ages.every((tag) => CHILD_AGES.has(tag));
  const multipleAges = ages.length > 1 && !onlyChildren;
  const age = onlyChildren ? "子供"
    : multipleAges ? (ages.every((tag) => SCHOOL_AGES.has(tag)) ? "学生" : null)
      : ages[0] ?? null;

  const roles = [...new Set([
    ...tags.filter((tag) => PERSON_OCCUPATIONS.includes(tag) || /従業員|従事者|警備|警察/u.test(tag) && !PERSON_OTHER.includes(tag)),
    ...tags.filter((tag) => PERSON_OTHER.includes(tag)),
  ])];
  const peopleCount = record.count ?? record.countMin;
  const highSchool = ageTags.has("高校生"), university = ageTags.has("大学生");
  const worker = ageTags.has("社会人") || ageTags.has("若い社会人");
  const student = highSchool || university || ageTags.has("学生");
  const groupLabel = family ? "家族" : couple ? "カップル"
    : student && worker ? "集団"
      : worker && ages.length === 1 && Number(peopleCount) >= 10 ? "社会人集団"
        : highSchool && university && ages.length === 2 ? "学生" : null;
  const group = groupLabel !== null;
  const occupation = roles.length === 1 && !PERSON_OTHER.includes(roles[0]);
  const lane = group ? 2 : occupation ? 1 : 0;
  const label = groupLabel ?? (roles.length ? roles.join("・")
    : age ?? (sex || tags.length ? "年齢不明" : "人物タグなし"));
  const ageRank = PERSON_AGE_ORDER.indexOf(age);
  const order = group ? 14 : sex === "female" && ageRank >= 0 ? ageRank
    : sex === "male" && ageRank >= 0 ? 28 - ageRank : 14;
  const displaySex = group ? null : sex;
  const color = displaySex === "female" ? "#d393ba" : displaySex === "male" ? "#7b9bd2" : group ? "#9fdbbf" : "#a4aead";
  const key = group ? [lane, label] : [lane, sex, age, label];
  const personStep = group ? 2 : sex === "male" ? 4 - lane : lane;
  return { id: JSON.stringify(key), label, color, order, group, personLane: lane, personStep };
}

function areaPlaceCode(code) {
  const prefix = /^([A-Z]+)(?:[-_]?\d+)?$/u.exec(code)?.[1];
  return prefix ? `${prefix}-00` : code;
}

export function buildTerraceSankey(records, catalog, {
  includeAllPlaces = false, tagLayout = false, groupPlaces = false, columnOrder = [0, 1, 2, 3],
} = {}) {
  const placeCode = groupPlaces ? areaPlaceCode : (code) => code;
  const places = new Map(catalog.map(({ code, name, color }) =>
    [code, { name: name === `意味名未登録（${code}）` ? "意味名未登録" : name, color }]));
  if (groupPlaces) {
    for (const { code, color } of catalog) {
      const area = placeCode(code);
      if (!places.has(area)) places.set(area, { name: area, color });
    }
  }
  const nodes = new Map(), links = new Map(), paths = new Map();
  const observations = [];
  const put = (stage, key, label, color, order, extra = {}) => {
    const id = `${stage}:${key}`;
    if (!nodes.has(id)) nodes.set(id, { id, stage, label, color, order, ...extra });
    return id;
  };
  for (const [code, { name, color }] of places) {
    if (placeCode(code) === code) put(2, code, name, color, Number(placeRank(code)));
  }
  for (const record of records) {
    if (record.isObject && (tagLayout || !includeAllPlaces)) continue;
    const codes = [...new Set(record.placeCodes.map(placeCode))];
    if (!codes.length) {
      if (!includeAllPlaces) continue;
      codes.push("");
    }
    let person;
    if (tagLayout) {
      const { id, label, color, order, ...extra } = sankeyPersonProfile(record);
      person = put(0, id, label, color, order, extra);
    } else {
      const role = record.isObject ? "object" : personGroup(record);
      const order = PEOPLE.findIndex(([id]) => id === role);
      const [id, label, color] = PEOPLE[order];
      person = put(0, id, label, color, order);
    }
    observations.push(record);
    const analysis = storedEmotionReview(record);
    const observed = analysis?.experiencer === "observed";
    let ends;
    if (tagLayout) {
      ends = [...new Set(sankeySavedFeelings(record).map(({ id, label, color, order, ...extra }) => put(3, id, label, color, order, extra)))];
    } else {
      const { sections, color, order, broad, label: broadLabel } = feelingGroups(record, analysis, observed);
      ends = sections.map(([id, label]) => put(3, observed ? `observed:${id}` : id, label, color, order, { broad, broadLabel, observed }));
    }
    const tags = [...new Map(record.activityCategories.map((tag) => [tag.id, tag])).values()];
    if (!tags.length) tags.push({ id: "untagged", label: "タグなし" });
    const value = 1 / (codes.length * tags.length * ends.length);
    for (const code of codes) for (const tag of tags) for (const end of ends) {
      const place = places.get(code);
      const location = put(2, code, place?.name ?? (code ? (groupPlaces ? code : "意味名未登録") : "場所コードなし"),
        place?.color ?? "#a6a7a8", Number(placeRank(code)));
      const rank = activityRank(tag);
      const lane = tagLayout ? sankeyActivityLane(record, tag) : null;
      const activity = put(1, tagLayout ? `${tag.id}/${lane}` : tag.id, tag.label, terraceActivityColor(tag.id, tag.label),
        tagLayout ? lane * 100 + rank : rank, { activityTag: tag.id, lane });
      const chain = [person, activity, location, end];
      // Keep semantic indices for details and filters while connecting visible neighbors.
      const displayed = columnOrder.map((stage) => chain[stage]);
      const key = JSON.stringify(chain);
      const flow = paths.get(key) ?? { nodes: chain, links: [], observations: [] };
      flow.observations.push(record);
      for (let index = 0; index < displayed.length - 1; index++) {
        const [source, target] = displayed.slice(index, index + 2);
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
