/** デッキの表示言語と、保存済み英訳への切り替えを管理する。 */
import { displayPlaceCode } from "./observationModel.js?v=20261215-wd-place-codes";

let language = "ja";
const storageKey = "kashiwa-language";
const keys = ["person", "activity", "place", "impression"];

export const isEnglish = () => language === "en";
export const ui = (ja, en) => isEnglish() ? en : ja;
export function recordText(record, stage, original) {
  const translated = record.translations?.[keys[stage]];
  return isEnglish() && typeof translated === "string" && translated.trim() ? translated : original;
}
export function phraseTranslations(original, translated) {
  if (!original || !translated || original === translated) return [];
  const split = (text) => text.split(/[、,，]/u).map((part) => part.trim()).filter(Boolean);
  const ja = split(original), en = split(translated);
  return [[original, translated], ...(ja.length === en.length ? ja.map((part, i) => [part, en[i]]) : [])];
}

const labels = new Map(Object.entries({
  "デッキ | Kashiwa After Dark": "Deck | Kashiwa After Dark",
  "デッキ周辺の拡大3Dマップ": "3D map of the deck",
  "画面切り替え": "Other screens", "表示切り替え": "Deck views",
  "タイムキューブ": "Space-Time Cube", "統計": "Statistics",
  "3D地図": "3D map", "上からの2D地図": "2D map", "サンキー図": "Sankey diagram",
  "観察の時間帯": "Observation time", "表示する時間帯": "Time range",
  "サンキー図の表示": "Sankey options", "サンキー図の表示領域": "Sankey chart",
  "全時間": "All times", "すべてのデータ": "All data",
  "デッキ以外も含めた調査記録を表示": "Include observations outside the deck",
  "詳細を閉じる": "Close details", "さらに表示": "Show more",
  "解説": "Guided tour", "デッキの解説": "Deck guided tour", "解説の進み具合": "Tour progress",
  "戻る": "Back", "一時停止": "Pause", "次へ": "Next", "閉じる": "Close",
  "行動メッシュの凡例": "Activity legend", "観察記録の詳細": "Observation details",
  "観察記録を閉じる": "Close observations", "観察記録": "Observations",
}));

const activityNames = {
  conversation: "Conversation", call: "Phone call", filming: "Photography / filming",
  movement: "Movement", rest_phone_wait: "Resting / phone use / waiting",
  food_shopping: "Eating / shopping", solicitation: "Solicitation", security: "Security",
  skateboard: "Skateboarding / exercise", protest: "Protest", performance: "Performance",
};
export const activityText = (id, label) => ui(label, activityNames[id] ?? ({
  "喧嘩": "Argument", "口論": "Argument", "タバコ": "Smoking", "ナンパ": "Flirting",
  "カテゴリなし": "Uncategorized", "タグなし": "No tag",
})[label] ?? label);
const placeNames = {
  "TR-00": "Deck", "TR-01": "Escalator", "TR-03": "Station plaza / passage",
  "TR-04": "In front of the screen", "TR-05": "Bench", "TR-06": "V-shaped deck",
  "TR-07": "In front of Aoyama", "TR-08": "In front of the flower shop",
  "TR-09": "Between Aoyama and Bic Camera", "TR-10": "In front of Bic Camera",
};
export const placeText = (code, label) =>
  ui(displayPlaceCode(label.replaceAll("テラス", "デッキ")), placeNames[code] ?? displayPlaceCode(label.replace(/\bterrace\b/gi, "deck")));

const sankeyNames = new Map(Object.entries({
  "女子学生": "Female students", "女子社会人": "Working women", "女子（属性不詳）": "Women (unspecified)",
  "カップル": "Couple", "集団": "Group", "家族（混合）": "Family", "男子学生": "Male students",
  "男子社会人": "Working men", "男子（属性不詳）": "Men (unspecified)", "年齢不詳": "Unknown age", "物": "Object",
  "ポジティブ": "Positive", "中立": "Neutral", "アンビバレント": "Ambivalent", "ネガティブ": "Negative",
  "未記録・判定保留": "Not recorded / unclassified", "意味名未登録": "Unnamed place", "場所コードなし": "No place code",
  "楽しい": "Joy", "平穏": "Calm", "関心": "Interest", "同情": "Sympathy", "羨望": "Envy",
  "退屈": "Boredom", "不安": "Anxiety", "不快": "Discomfort", "疑念": "Doubt",
}));
export function sankeyNodeText({ stage, id, label }, labelOverride = label) {
  if (stage === 1) return activityText(id.slice(2), labelOverride);
  if (stage === 2) return placeText(id.slice(2), labelOverride);
  return ui(labelOverride, sankeyNames.get(labelOverride) || labelOverride);
}

export function bindTerraceLanguage(onChange) {
  const toggle = document.querySelector("#terrace-language-toggle");
  const sharedLinks = [...document.querySelectorAll(".model-screen-navigation a")].map((link) => [link, link.getAttribute("href")]);
  const roots = [".model-mode-tools", ".people-period-control", ".sankey-controls", ".sankey-scroll",
    ".sankey-details", "#terrace-guide", "#terrace-guide-toggle", "#terrace-inspection",
    ".terrace-activity-legend", "#terrace-sankey", "#map", "title"];
  const bindings = [];
  for (const root of document.querySelectorAll(roots.join(","))) {
    for (const name of ["aria-label", "title", "data-tooltip"]) {
      const ja = root.getAttribute(name);
      if (labels.has(ja)) bindings.push(() => root.setAttribute(name, ui(ja, labels.get(ja))));
    }
  }
  for (const element of document.querySelectorAll(roots.map((s) => `${s} :is(button, a, nav, progress, [aria-label])`).join(","))) {
    for (const name of ["aria-label", "title", "data-tooltip"]) {
      const ja = element.getAttribute(name);
      if (labels.has(ja)) bindings.push(() => element.setAttribute(name, ui(ja, labels.get(ja))));
    }
    if (element.childElementCount === 0 && labels.has(element.textContent)) {
      const ja = element.textContent;
      bindings.push(() => { element.textContent = ui(ja, labels.get(ja)); });
    }
  }
  const apply = () => {
    document.documentElement.lang = language;
    document.title = ui("サンキー図 | Kashiwa After Dark", "Sankey diagram | Kashiwa After Dark");
    toggle.setAttribute("aria-checked", String(isEnglish()));
    for (const update of bindings) update();
    for (const [link, path] of sharedLinks) link.setAttribute("href", `${path}?lang=${language}`);
  };
  const query = new URLSearchParams(location.search).get("lang");
  let saved;
  try { saved = localStorage.getItem(storageKey); } catch {}
  language = (query === "en" || (query !== "ja" && saved === "en")) ? "en" : "ja";
  apply();
  toggle.addEventListener("click", () => {
    language = ui("en", "ja");
    try { localStorage.setItem(storageKey, language); } catch {}
    const url = new URL(location.href);
    url.searchParams.set("lang", language);
    history.replaceState(history.state, "", url);
    apply();
    onChange();
  });
}
