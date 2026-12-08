/**
 * ファイル概要: 統計画面のデータ取得、表示用集計、グラフ、ワードクラウド、ドリルダウン、画面操作をまとめて制御する。
 * 集計は表示用に元データから分離して行い、APIや保存データへは一切書き戻さない。
 */
// 共通データ（backend/ の既存関数を再利用し、対象日・ルート設定は変更しない）
import { fetchPublicRouteHistory, publicSourceLookup, PUBLIC_SURVEY_DATE } from "../backend/publicRouteApi.js?v=20261029-db1";
import { ROUTE_SOURCES, resolveSurveySources } from "../backend/surveyConfig.js?v=20261025-01";
import { ACTIVITY_TYPES, classifyActivity } from "../backend/activityClassifier.js?v=20261028-01";
import { IMPRESSION_TYPES, classifyImpression } from "../backend/impressionClassifier.js?v=20261029-db1";
import { storedEmotionId } from "../backend/storedEmotion.js?v=20261029-db1";
import { AGE_STYLES } from "../backend/visualEncoding.js?v=20261028-02";
// 観察者／観察対象の感情の区別はスペースタイムキューブと同じ判定を読み取り専用で使う
import { getPerspectiveImpressionType } from "../space-time-cube/js/impression-visualization/emotion-perspective.js?v=20261029-db1";
// 調査当日の天候・鉄道状況（テラス画面の定数を読み取りのみ）
import { getStationContext } from "../terrace-visualization/js/stationContextData.js";

/* ------------------------------------------------------------------
 * 定数
 * ------------------------------------------------------------------ */
const PERIODS = [
  { id: "18-20", label: "18–20", start: 18, end: 20 },
  { id: "20-22", label: "20–22", start: 20, end: 22 },
  { id: "22-24", label: "22–24", start: 22, end: 24 },
];
const PERIOD_IDS = ["all", ...PERIODS.map((period) => period.id)];
const VIEWS = ["people", "objects"];
const SMALL_SAMPLE = 5;
const MEMO_PAGE = 30;
const WORD_LIMIT = 60;
const RANK_LIMIT = 10;
const BIN_MINUTES = 30;
const BIN_COUNT = (6 * 60) / BIN_MINUTES;
const PLAY_INTERVAL = 900;
const COLOR_MODES = ["impression", "activity", "age"];
const MOTION_KEYS = ["standing", "sitting", "walking", "running", "cycling", "other", "UN"];
const DIRECTION_KEYS = ["to_station", "from_station", "crossing", "mixed"];
const SIZE_GROUP_KEYS = ["1", "2", "3-4", "5+"];
const PLACE_DIMS = ["motion", "activity", "age", "impression", "period"];
const PLACE_MIN = 8;
const PLACE_ROWS = 8;

const AGE_KEYS = ["C", "H", "U", "Y", "A", "S", "UN"];
const GROUP_KEYS = ["B", "G", "BG", "GG", "XG", "CP", "FM", "MX", "UN"];
const GENDER_KEYS = ["M", "F", "X", "U"];
const SIZE_BINS = [
  { key: "1", min: 1, max: 1 },
  { key: "2", min: 2, max: 2 },
  { key: "3-4", min: 3, max: 4 },
  { key: "5-9", min: 5, max: 9 },
  { key: "10-19", min: 10, max: 19 },
  { key: "20+", min: 20, max: Infinity },
  { key: "UN", min: NaN, max: NaN },
];
const GROUP_CODES = { B: "B", G: "G", BG: "BG", GG: "GG", XG: "XG", couple: "CP", family: "FM", mixed_group: "MX" };
const GENDER_CODES = { male: "M", female: "F", mixed: "X" };

// 既存画面（visualEncoding.js と旧統計画面）と同じ色の意味
const COLORS = {
  age: Object.fromEntries(AGE_KEYS.map((key) => [key, AGE_STYLES[key]?.color || AGE_STYLES.UN.color])),
  // 性別の色（男性＝青、女性＝オレンジ、混合＝紫）に合わせ、1人は明るく、グループは濃くする
  group: { B: "#8fd0f2", G: "#ffc27a", BG: "#3b9ad6", GG: "#e88a12", XG: "#e879f9", CP: "#ff6b9d", FM: "#00d084", MX: AGE_STYLES.MX.color, UN: AGE_STYLES.UN.color },
  gender: { M: "#56b4e9", F: "#ff9f1c", X: "#e879f9", U: AGE_STYLES.UN.color },
  activity: Object.fromEntries(ACTIVITY_TYPES.map((item) => [item.id, item.color])),
  impression: Object.fromEntries(IMPRESSION_TYPES.map((item) => [item.id, item.color])),
  // 動きは行動分類の色の意味に寄せる（立ち止まり＝待機、座る＝休憩、歩く＝移動）
  motion: { standing: "#f0e442", sitting: "#00d084", walking: "#60a5fa", running: "#e879f9", cycling: "#ff9f1c", other: "#b8c4cc", UN: "#6b7c8c" },
  // 駅との向きはスペースタイムキューブの流れの凡例（activity-flow.js）と同じ色
  direction: { to_station: "#88cfed", from_station: "#efba9b", crossing: "#c9b6e8", mixed: "#b8c4cc" },
  sizeGroup: { 1: "#72c7dc", 2: "#72c7dc", "3-4": "#72c7dc", "5+": "#72c7dc" },
  periodDim: { "18-20": "#bfe6f0", "20-22": "#5fb2d0", "22-24": "#2f6f96" },
  neutral: "#72c7dc",
};
COLORS.age.MX = AGE_STYLES.MX.color;

// 表示用の表記ゆれ対応表（集計時のみ使用。元データは書き換えない）
const ALIASES = {
  object: [
    [/^(?:ゴミ|ごみ|ゴミ袋|ごみ袋)$/u, "ごみ"],
    [/^(?:自転車|チャリ|ちゃり|チャリンコ)$/u, "自転車"],
    [/^(?:たばこ|タバコ|煙草|吸い殻|吸殻)$/u, "たばこ"],
  ],
  state: [
    [/^放置(?:されている|されてる|されていた|してある)?$/u, "放置"],
    [/^(?:止めてある|止められている|停められていた|停めてある|駐車)$/u, "駐車・駐輪"],
    [/^捨てられ(?:ている|てる|ていた)$/u, "捨てられている"],
  ],
  place: [
    [/^(?:セブン前|セブンイレブン前|セブンイレブン)$/u, "セブンイレブン前"],
    [/^(?:ビックカメラ前|ビックカメラの前)$/u, "ビックカメラ前"],
    [/^(?:青山前|青山の前)$/u, "青山前"],
    [/^(?:道端|路上)$/u, "道端"],
  ],
};
const ALIAS_NOTE_ROWS = [
  ["object", "ゴミ / ごみ / ゴミ袋 → ごみ、自転車 / チャリ → 自転車、たばこ / タバコ / 吸い殻 → たばこ"],
  ["state", "放置 / 放置されている / 放置されてる → 放置、止めてある / 停められていた / 駐車 → 駐車・駐輪"],
  ["place", "セブン前 / セブンイレブン → セブンイレブン前、ビックカメラの前 → ビックカメラ前、青山の前 → 青山前、道端 / 路上 → 道端"],
];

// オープンデータ（値は確認後に追加する。実行時の外部取得はしない）
// 例: { label: "柏駅 1日平均乗車人員", value: 0, unit: "人", dataset: "", provider: "", year: "" }
const OPEN_DATA = [];

/* ------------------------------------------------------------------
 * 文言（日本語・英語）
 * ------------------------------------------------------------------ */
const I18N = {
  ja: {
    pageTitle: "統計 | 柏駅 夜間調査",
    brand: "KASHIWA AFTER DARK",
    title: "統計",
    surveyDate: "調査日 {date}",
    navCube: "スペースタイムキューブ",
    navTerrace: "テラス",
    navLabel: "画面切り替え",
    langLabel: "Switch to English",
    skip: "本文へ移動",
    filterBar: "表示の絞り込み",
    recordType: "記録の種類",
    people: "人",
    objects: "物",
    period: "時間帯",
    periodAll: "全体",
    periodAllLong: "全体（18–24時）",
    export: "出力",
    csv: "集計CSV",
    loading: "{date} の公開データを読み込んでいます…",
    emptyTitle: "{date} の公開データはまだありません",
    emptyBody: "APIに対象日のデータが公開されると、ここに集計が表示されます。春学期（2026-07-07）のデータには切り替えません。",
    errorTitle: "公開APIに接続できませんでした",
    errorBody: "通信状況を確認して、もう一度お試しください。",
    retry: "再試行",
    unmatched: "設定済みのルートに一致しない記録 {n} 件は表示していません。",
    outside: "18–24時の外にある記録 {n} 件は「全体」にのみ含めています。",
    summary: "サマリー",
    kpiRecords: "観察件数",
    kpiPeople: "延べ人数（推計）",
    kpiRoutes: "ルート数",
    kpiRoutesSub: "GPS軌跡 {n} 本",
    kpiPeriod: "選択中の時間帯",
    kpiObjRecords: "記録件数",
    kpiObjQty: "数の合計",
    kpiPeopleNote: "人数が範囲で記録されている {n} 件は中間値で合計",
    secTime: "時間帯",
    q_time: "いつ、人が多かったか",
    q_overview: "この夜のあらまし",
    pgOverview: "概要",
    pageNav: "ページ切り替え",
    subNav: "このページのグラフ",
    backToChart: "← 元のグラフに戻る",
    tableView: "表で見る",
    tipTotal: "合計",
    tipOf: "{row} のうち",
    tipWord: "{n} 件のメモに登場",
    navRoute: "ルート履歴",
    sPeriod: "時間帯別の合計",
    sWho: "年齢・グループ",
    sWhat: "行動・感情",
    sMove: "動き・駅との向き",
    sPicto: "組み合わせ",
    sAgeSize: "年齢・人数",
    sActSubject: "行動・見え方",
    sSizeObserver: "人数別・観察者",
    sMoreEmotion: "人数×行動・総合",
    sPlaceChar: "過ごし方",
    sPlaceTable: "人と物の比較",
    sObjKinds: "種類・状態",
    sObjFeel: "感じたこと",
    placeDimAge: "年齢層",
    placeDimImpression: "感じたこと",
    q_findings: "全体（18–24時）のデータから自動で計算しています",
    secFindings: "この夜わかったこと",
    moreCharts: "もっと詳しく見る（{n} 枚のグラフ）",
    evidence: "根拠のグラフへ",
    fPeakBig: "{range}",
    fPeak: "観察がいちばん多かった30分（{n} 件）。20〜22時の2時間に全体の {pct} が集まっています。",
    fGroupBig: "{pct}",
    fGroup: "いちばん多い組み合わせは「{label}」（{n} 組）。1人で来ていた人は、男性が女性の {ratio} 倍でした。",
    fSoloBig: "{solo} → {group}",
    fSolo: "観察対象が「否定的・懸念」に見えた割合。1人では {solo}、3人以上のグループでは {group} でした（観察者から見た様子）。",
    fPlaceBig: "{pct}",
    fPlace: "「{place}」では記録の {pct} が座っていて、{talk} が会話でした。場所ごとに過ごし方がはっきり違います。",
    fObserverBig: "{n} 件",
    fObserver: "観察者自身が否定的に感じた記録 {total} 件のうち、いちばん多い言葉は「{word}」でした。",
    pictUnit: "1 アイコン ＝ 1 組。10 組ごとに区切っています。",
    pictSolo: "1人",
    pictGroups: "2人以上",
    q_attributes: "どんな人が、何人で来ていたか",
    q_activity: "何をしていて、どう見えたか",
    q_words: "記録によく出てくる言葉",
    q_places: "どこで、どう過ごしていたか",
    q_memos: "元の記録を読む",
    q_objects: "何が、どんな状態であったか",
    heroPeople: "{date}（金）{period}、柏駅周辺で {n} 組・延べ約 {people} 人を記録しました。",
    heroObjects: "{date}（金）{period}、柏駅周辺で {n} 件・{qty} 個の物を記録しました。",
    heroDate: "2026年10月23日",
    heroAll: "18〜24時",
    notesLabel: "数え方",
    pictTitle: "どんな組み合わせで来ていたか",
    pictLegend: "青のズボン＝男性、オレンジのスカート＝女性、〇＝2人以上のグループ（紫＝男女混合、灰＝年齢・属性混合）、ハート＝カップル、親子＝家族。",
    pictRow: "約 {people} 人・平均 {avg} 人",
    pictNote: "グループの種類は調査アプリのコード（B / G / BG / GG / XG など）です。B・Gは全件が1人、BG・GG・XGは2人以上で、記録された性別と対応しているため、男性1人／女性1人／男性グループ／女性グループ／男女混合グループと表示しています。",
    secAttr: "属性",
    secActEmo: "行動・感情",
    secWords: "言葉",
    secPlace: "場所の比較",
    secMemos: "観察メモ",
    secObjects: "物の記録",
    secObjPlace: "場所",
    conditions: "調査当日の条件",
    weather: "天候（{station}）",
    hour: "時刻",
    temp: "気温 ℃",
    precip: "降水量 mm",
    wind: "風速 m/s",
    rail: "鉄道の運行状況",
    source: "出典",
    noConditions: "この日の条件データはありません。",
    conditionsNote: "テラス画面の stationContextData.js の値を表示しています（当日のスナップショットで、リアルタイム情報ではありません）。",
    openData: "オープンデータ",
    periodCount: "時間帯別の件数",
    periodPeople: "時間帯別の延べ人数（推計）",
    crossAge: "時間帯 × 年齢層（延べ、100%積み上げ）",
    crossGroup: "時間帯 × グループ（100%積み上げ）",
    crossActivity: "時間帯 × 行動（100%積み上げ）",
    crossEmotion: "時間帯 × 感情・印象（100%積み上げ）",
    crossHighlight: "時間帯の比較のため3区分すべてを表示し、選択中の時間帯を強調しています。",
    age: "年齢層（延べ）",
    ageNote: "年齢は複数選択のため延べ件数です。割合の合計は100%を超えます（分母は観察件数）。",
    group: "グループ",
    gender: "性別",
    size: "1件あたりの人数",
    sizeNote: "範囲で記録された人数は中間値で区分しています。",
    activity: "行動分類",
    activityNote: "activityClassifier.js の分類（観察文から推定）です。",
    emotion: "感情・印象（総合）",
    emotionNote: "impressionClassifier.js の分類です。DBで確認済みの判定（{db} 件）を優先し、残り（{text} 件）は文言から推定しています。",
    observer: "観察者の感情",
    subject: "観察対象の感情",
    perspectiveNote: "スペースタイムキューブと同じ視点別判定です。視点が一致しない記録は「判定保留」になります。",
    wordCloud: "ワードクラウド",
    wordRanking: "頻出語ランキング",
    wordNote: "行動と印象の記述から語を抽出しています。語をクリックすると、その語を含む観察メモを表示します。",
    noWords: "表示できる語がありません",
    placeTable: "場所ごとの 人の件数 / 物の件数 / 主な感情",
    placeCol: "場所（どこ）",
    peopleCount: "人の件数",
    objectCount: "物の件数",
    mainEmotion: "主な感情",
    placeNote: "人の記録は場所コードの意味名（placeMeanings）を優先し、無いものは記述のまま集計しています。物の記録はすべて記述のままです。上位 {n} 件を表示。",
    placeAliasNote: "表示用の対応表で表記ゆれを寄せています（元データは変更していません）。",
    objType: "物の種類（数の合計）",
    objState: "状態",
    objFeeling: "自分の感情（記述）",
    objFeelingClass: "自分の感情（分類）",
    objPeriod: "時間帯別の件数",
    objPlace: "場所（どこ）別の件数",
    objQtyNote: "数が未記入の記録 {n} 件は合計に含めていません。",
    objQtyOver: "30以上として記録された {n} 件は記録値のまま合計しています。",
    aliasTitle: "表記ゆれの対応表（表示用）",
    memoCondition: "条件",
    memoAll: "すべての記録",
    memoClear: "条件を解除",
    memoMore: "さらに {n} 件表示",
    memoCount: "{n} 件",
    memoEmpty: "該当する観察メモはありません。",
    memoNote: "匿名化済みの記録をそのまま表示しています。",
    fieldSubject: "対象",
    fieldActivity: "行動",
    fieldImpression: "印象",
    fieldPlace: "どこ",
    fieldMemo: "メモ",
    fieldObject: "物",
    fieldQty: "数",
    fieldState: "状態",
    fieldFeeling: "自分の感情",
    smallSample: "件数が少ないため参考値",
    total: "合計",
    items: "件",
    personsUnit: "人",
    qtyUnit: "個",
    unknown: "不明",
    other: "その他",
    png: "PNG",
    pngLabel: "{title} をPNGで保存",
    summaryTop: "いちばん多いのは「{label}」で {value}（{pct}）。合計 {total}。",
    summaryTopMulti: "いちばん多いのは「{label}」で {value}。観察 {total} のうち {pct} に登場（延べ）。",
    summaryEmpty: "該当する記録はありません。",
    summaryStack: "いちばん多いのは、{rows}。",
    stackRow: "{period}で「{label}」{pct}",
    tableItem: "項目",
    tableCount: "件数",
    tableRate: "割合",
    drillHint: "項目を選ぶと該当する観察メモを下に表示します。",
    causalNote: "件数・割合の傾向を示すもので、因果関係を示すものではありません。",
    countOver30: "30人超として記録された {n} 件は記録上の範囲の中間値で、参考値です。",
    delta: "前の時間帯（{prev}）比 {diff}",
    timeline: "30分ごとの観察件数",
    colorMode: "色分け",
    modeImpression: "感情",
    modeActivity: "行動",
    modeAge: "年齢",
    play: "▶ 時刻順に再生",
    pause: "■ 停止",
    playLabel: "30分ごとの推移を時刻順に再生",
    playDone: "再生が終わりました。列を選ぶと、その30分の観察メモを表示します。",
    playLive: "{range}: {n} 件{top}",
    playTop: "（最多「{label}」{pct}）",
    timelineSummary: "ピークは {range} の {n} 件。",
    timelineNote: "列を選ぶとその30分の観察メモを表示します。再生すると、時刻順に列が進みます。年齢の色分けでは、複数の年齢が記録されたものを「複数年齢」にまとめています。",
    tempRow: "気温 ℃",
    memoSearch: "メモを検索",
    memoSearchPh: "例: スマホ、テラス",
    memoKeyword: "キーワード",
    crossMotion: "時間帯 × 動き（100%積み上げ）",
    crossDirection: "時間帯 × 駅との向き（100%積み上げ）",
    motionNote: "「立っている・座っている」のように複数の動きが記録されたものは、それぞれに数えています（延べ）。",
    directionNote: "駅との向きが記録された {n} 件だけを数えています（人の記録 {total} 件中）。",
    sizeTitle: "人数別に見ると",
    sizeActivity: "1件あたりの人数 × 行動（100%積み上げ）",
    sizeSubject: "1件あたりの人数 × 観察対象の感情（100%積み上げ）",
    sizeNote: "範囲で記録された人数は中間値で区分しています。観察対象の感情は観察者から見た様子で、本人の気持ちとは限りません。",
    rowSize: "人数",
    observerWords: "観察者が否定的に感じた記述",
    observerWordsNote: "観察者の感情が「否定的」と判定された記録の印象を、書かれたまま数えています（同じ文言だけをまとめ、言い換えは別に数えます）。",
    placeCharTitle: "場所ごとの過ごし方",
    placeDimLabel: "見る項目",
    placeDimMotion: "動き",
    placeDimActivity: "行動",
    placeDimSubject: "観察対象の感情",
    placeDimPeriod: "時間帯",
    placeCharNote: "選択中の時間帯で {min} 件以上記録された場所を、件数の多い順に最大 {rows} か所表示しています。場所名は場所コードの意味名を優先しています。",
    rowPlace: "場所",
  },
  en: {
    pageTitle: "Statistics | Kashiwa Night Survey",
    brand: "KASHIWA AFTER DARK",
    title: "STATISTICS",
    surveyDate: "Survey {date}",
    navCube: "Space-Time Cube",
    navTerrace: "Terrace",
    navLabel: "Switch screen",
    langLabel: "日本語に切り替え",
    skip: "Skip to content",
    filterBar: "Filters",
    recordType: "Record type",
    people: "People",
    objects: "Objects",
    period: "Time",
    periodAll: "All",
    periodAllLong: "All (18–24)",
    export: "Export",
    csv: "Summary CSV",
    loading: "Loading published data for {date}…",
    emptyTitle: "No published data for {date} yet",
    emptyBody: "Statistics appear here once the API publishes this survey date. The page never falls back to the spring survey (2026-07-07).",
    errorTitle: "Could not reach the public API",
    errorBody: "Check your connection and try again.",
    retry: "Retry",
    unmatched: "{n} records that match no configured route are not shown.",
    outside: "{n} records outside 18–24 are included only in “All”.",
    summary: "Summary",
    kpiRecords: "Observations",
    kpiPeople: "People (estimated total)",
    kpiRoutes: "Routes",
    kpiRoutesSub: "{n} GPS tracks",
    kpiPeriod: "Selected time",
    kpiObjRecords: "Records",
    kpiObjQty: "Total quantity",
    kpiPeopleNote: "{n} records with a count range are summed at the midpoint",
    secTime: "Time of night",
    q_time: "When were people around",
    q_overview: "The night at a glance",
    pgOverview: "Overview",
    pageNav: "Pages",
    subNav: "Charts on this page",
    backToChart: "← Back to the chart",
    tableView: "Show as table",
    tipTotal: "Total",
    tipOf: "of {row}",
    tipWord: "in {n} notes",
    navRoute: "Route history",
    sPeriod: "Totals by time",
    sWho: "Age & group",
    sWhat: "Activity & emotion",
    sMove: "Movement & direction",
    sPicto: "Make-up",
    sAgeSize: "Age & size",
    sActSubject: "Activity & how they looked",
    sSizeObserver: "By size & observer",
    sMoreEmotion: "Size × activity & overall",
    sPlaceChar: "How places are used",
    sPlaceTable: "People vs objects",
    sObjKinds: "Type & state",
    sObjFeel: "Feelings",
    placeDimAge: "Age",
    placeDimImpression: "Feeling",
    q_findings: "Computed automatically from all data (18–24)",
    secFindings: "What we found that night",
    moreCharts: "More detail ({n} charts)",
    evidence: "See the chart",
    fPeakBig: "{range}",
    fPeak: "The busiest half hour ({n} records). The two hours 20–22 hold {pct} of everything.",
    fGroupBig: "{pct}",
    fGroup: "The most common make-up is “{label}” ({n} groups). Men on their own outnumbered women on their own {ratio} to 1.",
    fSoloBig: "{solo} → {group}",
    fSolo: "Share of records where the subject looked negative: {solo} for people alone, {group} for groups of three or more (as seen by the observer).",
    fPlaceBig: "{pct}",
    fPlace: "At “{place}”, {pct} of records were sitting and {talk} were talking — places are used very differently.",
    fObserverBig: "{n}",
    fObserver: "Of {total} records where the observer felt negative, the most common word was “{word}”.",
    pictUnit: "1 icon = 1 group, in blocks of 10.",
    pictSolo: "Alone",
    pictGroups: "Two or more",
    q_attributes: "Who came, and with how many",
    q_activity: "What they did and how they looked",
    q_words: "Words that come up often",
    q_places: "Where, and how places were used",
    q_memos: "Read the original records",
    q_objects: "What was there, and in what state",
    heroPeople: "On {date} ({period}) we recorded {n} groups — about {people} people — around Kashiwa Station.",
    heroObjects: "On {date} ({period}) we recorded {n} object notes ({qty} items) around Kashiwa Station.",
    heroDate: "Fri 23 Oct 2026",
    heroAll: "18:00–24:00",
    notesLabel: "How this is counted",
    pictTitle: "Who came together",
    pictLegend: "Blue trousers = men, orange skirt = women. Two people in a circle = a group of two or more (purple circle: mixed gender, grey circle: mixed ages); a heart between two = couple; parent and child = family.",
    pictRow: "~{people} people · avg {avg}",
    pictNote: "Group types are the survey app's codes (B / G / BG / GG / XG …). B and G are always one person and BG, GG, XG two or more, matching the recorded gender, so they are shown as man alone, woman alone, group of men, group of women and mixed-gender group.",
    secAttr: "Attributes",
    secActEmo: "Activity & emotion",
    secWords: "Words",
    secPlace: "Place comparison",
    secMemos: "Observation notes",
    secObjects: "Object records",
    secObjPlace: "Places",
    conditions: "Conditions on the survey day",
    weather: "Weather ({station})",
    hour: "Hour",
    temp: "Temp ℃",
    precip: "Rain mm",
    wind: "Wind m/s",
    rail: "Railway operation",
    source: "Source",
    noConditions: "No condition data for this date.",
    conditionsNote: "Values from the terrace screen's stationContextData.js (a dated snapshot, not live data).",
    openData: "Open data",
    periodCount: "Records by time",
    periodPeople: "Estimated people by time",
    crossAge: "Time × age (multi-count, 100% stacked)",
    crossGroup: "Time × group (100% stacked)",
    crossActivity: "Time × activity (100% stacked)",
    crossEmotion: "Time × emotion (100% stacked)",
    crossHighlight: "All three periods stay visible for comparison; the selected one is highlighted.",
    age: "Age (multi-count)",
    ageNote: "Age allows multiple choices, so counts are multi-counts and shares can exceed 100% (base: observations).",
    group: "Group",
    gender: "Gender",
    size: "People per record",
    sizeNote: "Count ranges are binned at their midpoint.",
    activity: "Activity",
    activityNote: "Categories from activityClassifier.js (inferred from notes).",
    emotion: "Emotion (overall)",
    emotionNote: "Categories from impressionClassifier.js. DB-reviewed results ({db}) take priority; the rest ({text}) are inferred from text.",
    observer: "Observer feeling",
    subject: "Subject emotion",
    perspectiveNote: "Same perspective rules as the Space-Time Cube. Records from the other perspective are unclassified.",
    wordCloud: "Word cloud",
    wordRanking: "Frequent words",
    wordNote: "Words come from activity and impression notes. Select a word to list the notes that contain it.",
    noWords: "No words to show",
    placeTable: "Per place: people / objects / main emotion",
    placeCol: "Place",
    peopleCount: "People records",
    objectCount: "Object records",
    mainEmotion: "Main emotion",
    placeNote: "People records use place-code meanings where available, otherwise the written place. Object records use the written place. Top {n} shown.",
    placeAliasNote: "A small display-only table merges spelling variants (source data unchanged).",
    objType: "Object type (total quantity)",
    objState: "State",
    objFeeling: "My feeling (as written)",
    objFeelingClass: "My feeling (category)",
    objPeriod: "Records by time",
    objPlace: "Records by place",
    objQtyNote: "{n} records without a quantity are excluded from the total.",
    objQtyOver: "{n} records marked 30+ are summed at their recorded value.",
    aliasTitle: "Spelling-variant table (display only)",
    memoCondition: "Filter",
    memoAll: "All records",
    memoClear: "Clear filter",
    memoMore: "Show {n} more",
    memoCount: "{n} items",
    memoEmpty: "No matching notes.",
    memoNote: "Anonymised records are shown as stored.",
    fieldSubject: "Subject",
    fieldActivity: "Activity",
    fieldImpression: "Impression",
    fieldPlace: "Place",
    fieldMemo: "Memo",
    fieldObject: "Object",
    fieldQty: "Qty",
    fieldState: "State",
    fieldFeeling: "My feeling",
    smallSample: "Small sample — indicative only",
    total: "Total",
    items: " items",
    personsUnit: " people",
    qtyUnit: "",
    unknown: "Unknown",
    other: "Other",
    png: "PNG",
    pngLabel: "Save {title} as PNG",
    summaryTop: "“{label}” is the largest: {value} ({pct}) of {total}.",
    summaryTopMulti: "“{label}” is the largest: {value}, in {pct} of {total} observed (multi-count).",
    summaryEmpty: "No matching records.",
    summaryStack: "Largest: {rows}.",
    stackRow: "{period} “{label}” {pct}",
    tableItem: "Item",
    tableCount: "Count",
    tableRate: "Share",
    drillHint: "Select an item to list the matching notes below.",
    causalNote: "These show tendencies in counts and shares, not causal effects.",
    countOver30: "{n} records marked 30+ use the midpoint of the recorded range and are indicative only.",
    delta: "{diff} vs {prev}",
    timeline: "Records per 30 minutes",
    colorMode: "Color by",
    modeImpression: "Emotion",
    modeActivity: "Activity",
    modeAge: "Age",
    play: "▶ Play in time order",
    pause: "■ Stop",
    playLabel: "Play the 30-minute series in time order",
    playDone: "Playback finished. Select a column to list that half hour's notes.",
    playLive: "{range}: {n} records{top}",
    playTop: " (most: “{label}” {pct})",
    timelineSummary: "Peak: {range} with {n} records.",
    timelineNote: "Select a column to list that half hour's notes. Playback advances the columns in time order. When colored by age, records with several ages are grouped as “Multiple ages”.",
    tempRow: "Temp ℃",
    memoSearch: "Search notes",
    memoSearchPh: "e.g. phone, terrace",
    memoKeyword: "Keyword",
    crossMotion: "Time × movement (100% stacked)",
    crossDirection: "Time × direction to station (100% stacked)",
    motionNote: "Records with several movements (e.g. standing and sitting) count once for each (multi-count).",
    directionNote: "Only the {n} records with a direction are counted (of {total} people records).",
    sizeTitle: "By group size",
    sizeActivity: "People per record × activity (100% stacked)",
    sizeSubject: "People per record × subject emotion (100% stacked)",
    sizeNote: "Count ranges are binned at their midpoint. Subject emotion is how the observer saw them, not their own report.",
    rowSize: "People",
    observerWords: "What observers felt negative about",
    observerWordsNote: "Impressions of records whose observer feeling is negative, counted as written (only identical wording is merged).",
    placeCharTitle: "How each place is used",
    placeDimLabel: "Show",
    placeDimMotion: "Movement",
    placeDimActivity: "Activity",
    placeDimSubject: "Subject emotion",
    placeDimPeriod: "Time",
    placeCharNote: "Places with at least {min} records in the selected time, up to {rows}, most records first. Place-code meanings are used where available.",
    rowPlace: "Place",
  },
};

const LABELS = {
  ja: {
    age: { C: "中学生以下", H: "高校生", U: "大学生", Y: "若い社会人", A: "中高年", S: "高齢者", MX: "複数年齢", UN: "不明" },
    // B/G は全件が1人、BG/GG/XG は2人以上で、性別（gender）と一対一に対応している（APIの実データで確認）
    group: { B: "男性（1人）", G: "女性（1人）", BG: "男性グループ", GG: "女性グループ", XG: "男女混合グループ", CP: "カップル", FM: "家族", MX: "年齢・属性混合", UN: "不明" },
    gender: { M: "男性", F: "女性", X: "男女混合", U: "不明" },
    size: { 1: "1人", 2: "2人", "3-4": "3–4人", "5-9": "5–9人", "10-19": "10–19人", "20+": "20人以上", UN: "不明" },
    activity: Object.fromEntries(ACTIVITY_TYPES.map((item) => [item.id, item.label])),
    impression: Object.fromEntries(IMPRESSION_TYPES.map((item) => [item.id, item.label])),
    motion: { standing: "立ち止まり", sitting: "座っている", walking: "歩いている", running: "走っている", cycling: "自転車", other: "その他", UN: "不明" },
    direction: { to_station: "駅へ向かう", from_station: "駅から離れる", crossing: "横切る", mixed: "混在" },
    sizeGroup: { 1: "1人", 2: "2人", "3-4": "3–4人", "5+": "5人以上" },
    periodDim: { "18-20": "18–20", "20-22": "20–22", "22-24": "22–24" },
  },
  en: {
    age: { C: "Child", H: "High school", U: "University", Y: "Young worker", A: "Adult", S: "Senior", MX: "Multiple ages", UN: "Unknown" },
    group: { B: "Man alone", G: "Woman alone", BG: "Group of men", GG: "Group of women", XG: "Mixed-gender group", CP: "Couple", FM: "Family", MX: "Mixed ages", UN: "Unknown" },
    gender: { M: "Male", F: "Female", X: "Mixed", U: "Unknown" },
    size: { 1: "1", 2: "2", "3-4": "3–4", "5-9": "5–9", "10-19": "10–19", "20+": "20+", UN: "Unknown" },
    activity: { conversation: "Conversation", waiting: "Waiting", food: "Food / drink", rest: "Rest", play: "Play / expression", phone: "Phone", work: "Work", passing: "Moving", other: "Other" },
    impression: { positive: "Positive", neutral: "Neutral / calm", negative: "Negative / concern", unknown: "Unclassified" },
    motion: { standing: "Standing", sitting: "Sitting", walking: "Walking", running: "Running", cycling: "Cycling", other: "Other", UN: "Unknown" },
    direction: { to_station: "To station", from_station: "From station", crossing: "Crossing", mixed: "Mixed" },
    sizeGroup: { 1: "1", 2: "2", "3-4": "3–4", "5+": "5+" },
    periodDim: { "18-20": "18–20", "20-22": "20–22", "22-24": "22–24" },
  },
};

/* ------------------------------------------------------------------
 * 状態
 * ------------------------------------------------------------------ */
const state = {
  lang: readInitialLanguage(),
  view: "people",
  period: "all",
  status: "loading",
  records: [],
  routeCount: 0,
  trackCount: 0,
  unmatched: 0,
  drill: null,
  memoLimit: MEMO_PAGE,
  memoQuery: "",
  colorMode: "impression",
  placeDim: "motion",
  page: "overview",
  sub: 0,
  returnTo: null,
};
let currentPages = [];
let hideTip = () => {};
let chartLocation = new Map();
let playTimer = 0;
let playBins = [];
let animateNext = true;
let drillRegistry = new Map();
let chartRegistry = new Map();
let stationContext = null;

const elements = {
  content: document.querySelector("#statistics-content"),
  status: document.querySelector("#statistics-status"),
  viewGroup: document.querySelector("#view-switch"),
  periodGroup: document.querySelector("#period-switch"),
  langToggle: document.querySelector("#language-toggle"),
  csvButton: document.querySelector("#export-csv"),
  surveyDate: document.querySelector("#survey-date"),
  tabs: document.querySelector("#page-tabs"),
};

const t = (key, vars = {}) => String(I18N[state.lang][key] ?? I18N.ja[key] ?? key)
  .replace(/\{(\w+)\}/g, (_, name) => (vars[name] ?? ""));
const label = (dimension, key) => LABELS[state.lang][dimension]?.[key] ?? LABELS.ja[dimension]?.[key] ?? key;
const numberFormat = () => new Intl.NumberFormat(state.lang === "en" ? "en-US" : "ja-JP", { maximumFractionDigits: 1 });
const fmt = (value) => numberFormat().format(value);
const pct = (value, total) => (total ? `${new Intl.NumberFormat(state.lang === "en" ? "en-US" : "ja-JP", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format((value / total) * 100)}%` : "–");

/* ------------------------------------------------------------------
 * 起動
 * ------------------------------------------------------------------ */
readHash();
stationContext = safeStationContext();
bindControls();
render();
loadData();

function safeStationContext() {
  try {
    return getStationContext(PUBLIC_SURVEY_DATE);
  } catch (error) {
    console.warn("Station context unavailable:", error);
    return null;
  }
}

async function loadData() {
  state.status = "loading";
  state.drill = null;
  render();
  try {
    const data = await fetchPublicRouteHistory(PUBLIC_SURVEY_DATE, "ja");
    // 対象日以外のレスポンスは混在を避けるため使わない
    if (data.surveyDate && data.surveyDate !== PUBLIC_SURVEY_DATE) {
      console.warn(`API returned ${data.surveyDate}; expected ${PUBLIC_SURVEY_DATE}.`);
      state.records = [];
    } else {
      const sources = resolveSurveySources(data, ROUTE_SOURCES);
      const findSource = publicSourceLookup(sources);
      const matched = data.memos.filter((record) => findSource(record));
      state.unmatched = data.memos.length - matched.length;
      if (state.unmatched) console.warn("Unconfigured API sources:", data.memos.filter((record) => !findSource(record)).map((record) => record.sourceFilename));
      state.records = matched.map(toViewRecord).filter(Boolean);
      state.routeCount = sources.length;
      state.trackCount = data.tracks.filter((track) => findSource(track)).length;
    }
    state.status = state.records.length ? "ready" : "empty";
    animateNext = true;
  } catch (error) {
    console.error(error);
    state.records = [];
    state.status = "error";
  }
  render();
}

/* ------------------------------------------------------------------
 * 表示用レコード（元レコードは変更しない）
 * ------------------------------------------------------------------ */
function toViewRecord(record, index) {
  const time = Date.parse(record.time);
  if (!Number.isFinite(time)) return null;
  const isObject = record.recordType === "objects";
  const rawName = String(record.name ?? "").trim();
  const rawDesc = String(record.desc ?? "").trim();
  // 分類器へ渡す形は routeData.js と同じ組み立て方にそろえる
  const memo = {
    id: record.observationId || `row-${index}`,
    recordType: isObject ? "objects" : "people",
    time,
    hour: jstHour(time),
    name: rawName || record.subject || "",
    desc: [rawDesc || [record.activity, record.impression].filter(Boolean).join(" / "),
      isObject ? record.impression : "",
      record.memo ? `メモ: ${record.memo}` : ""].filter(Boolean).join(" / "),
    subject: record.subject || "",
    place: record.place || "",
    activity: record.activity || "",
    impression: record.impression || "",
    recordMemo: record.memo || "",
    emotionAnalysis: record.emotionAnalysis || null,
    translations: record.translations || {},
  };
  memo.period = PERIODS.find((period) => memo.hour >= period.start && memo.hour < period.end)?.id ?? null;
  memo.bin = memo.hour >= 18 && memo.hour < 24 ? Math.floor(((memo.hour - 18) * 60) / BIN_MINUTES) : null;
  memo.searchText = [record.subject, record.activity, record.impression, record.place, record.objectName, record.state, record.memo,
    ...Object.values(record.translations?.en || {})].filter(Boolean).join(" ").toLocaleLowerCase("ja");
  memo.placeKey = placeKeyFor(record);
  memo.impressionId = classifyImpression(memo);
  memo.emotionSource = storedEmotionId(memo) === null ? "text" : "db";
  memo.observerId = getPerspectiveImpressionType(memo, "observer")?.id || "unknown";
  if (isObject) {
    const quantity = Number(record.qty);
    memo.objectName = String(record.objectName || rawName || "").trim();
    memo.objectKey = alias("object", memo.objectName) || "UN";
    memo.quantity = record.qty == null || !Number.isFinite(quantity) ? null : quantity;
    memo.quantityOver30 = Boolean(record.qtyOver30);
    memo.state = String(record.state || "").trim();
    memo.stateKey = alias("state", memo.state) || "UN";
    memo.feelingKey = memo.impression.trim() || "UN";
    return memo;
  }
  const ages = [...new Set((record.ageCodes || []).filter((code) => AGE_KEYS.includes(code)))];
  memo.ages = ages.length ? ages : ["UN"];
  memo.primaryAge = memo.ages.length > 1 ? "MX" : memo.ages[0];
  memo.group = GROUP_CODES[record.groupType] || "UN";
  memo.gender = GENDER_CODES[record.gender] || "U";
  const min = Number(record.countMin);
  const max = Number(record.countMax);
  const hasMin = record.countMin != null && Number.isFinite(min) && min > 0;
  const hasMax = record.countMax != null && Number.isFinite(max) && max > 0;
  memo.countMin = hasMin ? min : null;
  memo.countMax = hasMax ? max : memo.countMin;
  memo.countOver30 = Boolean(record.countOver30);
  memo.isRange = hasMin && hasMax && max !== min;
  memo.count = hasMin ? (hasMax ? (min + max) / 2 : min) : null;
  memo.sizeKey = memo.count == null ? "UN" : SIZE_BINS.find((bin) => memo.count >= bin.min && memo.count <= bin.max)?.key || "UN";
  memo.activityId = classifyActivity(memo);
  const motions = String(record.motion || "").split("|").map((value) => value.trim()).filter(Boolean)
    .map((value) => (MOTION_KEYS.includes(value) ? value : "other"));
  memo.motions = motions.length ? [...new Set(motions)] : ["UN"];
  memo.direction = DIRECTION_KEYS.includes(record.direction) ? record.direction : null;
  memo.sizeGroup = memo.count == null ? null : memo.count <= 1 ? "1" : memo.count <= 2 ? "2" : memo.count <= 4 ? "3-4" : "5+";
  memo.subjectId = getPerspectiveImpressionType(memo, "subject")?.id || "unknown";
  memo.terms = termsFor(memo);
  return memo;
}

function placeKeyFor(record) {
  const meaning = (record.placeMeanings || []).find((item) => item.field === "place" && item.meaning)?.meaning;
  if (meaning) return String(meaning).trim();
  return alias("place", record.place) || "UN";
}

function alias(kind, value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  return ALIASES[kind].find(([pattern]) => pattern.test(text))?.[1] || text;
}

function jstHour(time) {
  const date = new Date(time + 9 * 3600_000);
  return date.getUTCHours() + date.getUTCMinutes() / 60;
}

/* ------------------------------------------------------------------
 * 操作
 * ------------------------------------------------------------------ */
function bindControls() {
  elements.viewGroup.addEventListener("click", (event) => {
    const button = event.target.closest("[data-view]");
    if (!button || button.dataset.view === state.view) return;
    state.view = button.dataset.view;
    state.returnTo = null;
    state.sub = 0;
    animateNext = true;
    state.drill = null;
    state.memoLimit = MEMO_PAGE;
    writeHash();
    render();
  });
  elements.periodGroup.addEventListener("click", (event) => {
    const button = event.target.closest("[data-period]");
    if (!button || button.dataset.period === state.period) return;
    state.period = button.dataset.period;
    animateNext = true;
    if (state.drill?.period) state.drill = null;
    state.memoLimit = MEMO_PAGE;
    writeHash();
    render();
  });
  elements.langToggle.addEventListener("click", () => {
    state.lang = state.lang === "ja" ? "en" : "ja";
    try { window.localStorage.setItem("kashiwa-language", state.lang); } catch { /* 保存できなくても切り替えは続ける */ }
    const url = new URL(window.location.href);
    if (url.searchParams.has("lang")) {
      url.searchParams.set("lang", state.lang);
      history.replaceState(null, "", url);
    }
    render();
  });
  elements.csvButton.addEventListener("click", exportCsv);
  window.addEventListener("hashchange", () => {
    readHash();
    state.drill = null;
    render();
  });
  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(layoutWordCloud, 160);
  });
  elements.content.addEventListener("click", (event) => {
    const drillButton = event.target.closest("[data-drill]");
    if (drillButton) {
      applyDrill(drillButton.dataset.drill);
      return;
    }
    const action = event.target.closest("[data-action]");
    if (!action) return;
    if (action.dataset.action === "retry") loadData();
    if (action.dataset.action === "clear-drill") {
      state.drill = null;
      state.memoLimit = MEMO_PAGE;
      render();
      document.querySelector("#memo-heading")?.focus();
    }
    if (action.dataset.action === "more") {
      state.memoLimit += MEMO_PAGE;
      updateMemoResults();
    }
    if (action.dataset.action === "png") exportPng(action.dataset.chart);
    if (action.dataset.action === "play") togglePlay();
    if (action.dataset.action === "goto") {
      const location = chartLocation.get(action.dataset.target);
      if (location) {
        state.returnTo = null;
        goToPage(location.page, location.sub);
        const heading = document.querySelector(`#${action.dataset.target} h3`);
        heading?.setAttribute("tabindex", "-1");
        heading?.focus();
      }
    }
    if (action.dataset.action === "sub") goToPage(state.page, Number(action.dataset.sub));
    if (action.dataset.action === "back" && state.returnTo) {
      const { page, sub } = state.returnTo;
      state.returnTo = null;
      state.drill = null;
      goToPage(page, sub);
    }
    if (action.dataset.action === "place-dim" && action.dataset.dim !== state.placeDim) {
      state.placeDim = action.dataset.dim;
      render();
      document.querySelector(`[data-action='place-dim'][data-dim='${state.placeDim}']`)?.focus();
    }
    if (action.dataset.action === "color-mode" && action.dataset.mode !== state.colorMode) {
      state.colorMode = action.dataset.mode;
      render();
      document.querySelector(`[data-action='color-mode'][data-mode='${state.colorMode}']`)?.focus();
    }
  });
  elements.tabs.addEventListener("click", (event) => {
    const button = event.target.closest("[data-page]");
    if (!button) return;
    state.returnTo = null;
    goToPage(button.dataset.page, 0);
  });
  bindTooltip();
  elements.content.addEventListener("input", (event) => {
    if (event.target.id !== "memo-search") return;
    state.memoQuery = event.target.value;
    state.memoLimit = MEMO_PAGE;
    updateMemoResults();
  });
}

function applyDrill(id) {
  const drill = drillRegistry.get(id);
  if (!drill) return;
  if (state.page !== "memos") state.returnTo = { page: state.page, sub: state.sub };
  if (drill.view && drill.view !== state.view) {
    state.view = drill.view;
    state.returnTo = null;
  }
  state.drill = drill;
  state.memoLimit = MEMO_PAGE;
  goToPage("memos", 0);
  document.querySelector("#memo-heading")?.focus();
}

function goToPage(page, sub = 0) {
  state.page = page;
  state.sub = sub;
  animateNext = true;
  writeHash();
  render();
  window.scrollTo(0, 0);
}

/* ------------------------------------------------------------------
 * カーソルを合わせたときの詳しい数字（data-tip を持つ要素に共通）
 * ------------------------------------------------------------------ */
function bindTooltip() {
  const tip = document.createElement("div");
  tip.className = "tip";
  tip.setAttribute("role", "tooltip");
  tip.hidden = true;
  document.body.append(tip);
  const place = (x, y) => {
    const width = tip.offsetWidth;
    const height = tip.offsetHeight;
    tip.style.left = `${Math.max(8, Math.min(x + 14, window.innerWidth - width - 8))}px`;
    tip.style.top = `${y + 18 + height > window.innerHeight ? Math.max(8, y - height - 12) : y + 18}px`;
  };
  const hide = () => { tip.hidden = true; };
  hideTip = hide;
  document.addEventListener("pointermove", (event) => {
    const target = event.pointerType === "touch" ? null : event.target.closest?.("[data-tip]");
    if (!target) {
      hide();
      return;
    }
    tip.textContent = target.dataset.tip;
    tip.hidden = false;
    place(event.clientX, event.clientY);
  });
  document.addEventListener("focusin", (event) => {
    const target = event.target.closest?.("[data-tip]");
    if (!target) return;
    const rect = target.getBoundingClientRect();
    tip.textContent = target.dataset.tip;
    tip.hidden = false;
    place(rect.left, rect.bottom - 10);
  });
  document.addEventListener("focusout", hide);
  document.addEventListener("pointerleave", hide);
  window.addEventListener("scroll", hide, true);
  document.addEventListener("keydown", (event) => { if (event.key === "Escape") hide(); });
}

function readHash() {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const view = params.get("view");
  const period = params.get("period");
  state.view = VIEWS.includes(view) ? view : "people";
  state.period = PERIOD_IDS.includes(period) ? period : "all";
  state.page = params.get("page") || "overview";
  state.sub = Number.parseInt(params.get("sub") || "0", 10) || 0;
}

function writeHash() {
  const params = new URLSearchParams({ view: state.view, period: state.period, page: state.page, sub: String(state.sub) });
  history.replaceState(null, "", `${window.location.pathname}${window.location.search}#${params}`);
}

function readInitialLanguage() {
  const query = new URLSearchParams(window.location.search).get("lang");
  if (query === "en" || query === "ja") return query;
  try {
    return window.localStorage.getItem("kashiwa-language") === "en" ? "en" : "ja";
  } catch {
    return "ja";
  }
}

/* ------------------------------------------------------------------
 * 描画
 * ------------------------------------------------------------------ */
function render() {
  stopPlay();
  hideTip();
  drillRegistry = new Map();
  chartRegistry = new Map();
  document.documentElement.lang = state.lang;
  document.title = t("pageTitle");
  for (const node of document.querySelectorAll("[data-i18n]")) node.textContent = t(node.dataset.i18n);
  for (const node of document.querySelectorAll("[data-i18n-aria]")) node.setAttribute("aria-label", t(node.dataset.i18nAria));
  elements.surveyDate.textContent = t("surveyDate", { date: PUBLIC_SURVEY_DATE });
  elements.langToggle.dataset.language = state.lang;
  elements.langToggle.setAttribute("aria-pressed", String(state.lang === "en"));
  elements.langToggle.setAttribute("aria-label", t("langLabel"));
  for (const button of elements.viewGroup.querySelectorAll("[data-view]")) {
    button.setAttribute("aria-pressed", String(button.dataset.view === state.view));
  }
  for (const button of elements.periodGroup.querySelectorAll("[data-period]")) {
    button.setAttribute("aria-pressed", String(button.dataset.period === state.period));
    if (button.dataset.period === "all") button.textContent = t("periodAll");
  }
  elements.csvButton.disabled = state.status !== "ready";
  if (state.status !== "ready") elements.tabs.innerHTML = "";

  if (state.status === "loading") {
    elements.status.innerHTML = `<div class="state-card state-card--loading"><span class="spinner" aria-hidden="true"></span><p>${esc(t("loading", { date: PUBLIC_SURVEY_DATE }))}</p></div>`;
    elements.content.innerHTML = "";
    elements.content.setAttribute("aria-busy", "true");
    return;
  }
  elements.content.removeAttribute("aria-busy");
  if (state.status === "error") {
    elements.status.innerHTML = `<div class="state-card state-card--error" role="alert"><h2>${esc(t("errorTitle"))}</h2><p>${esc(t("errorBody"))}</p><button type="button" class="button" data-action="retry">${esc(t("retry"))}</button></div>`;
    elements.content.innerHTML = "";
    bindStatusRetry();
    return;
  }
  if (state.status === "empty") {
    elements.status.innerHTML = `<div class="state-card state-card--empty"><h2>${esc(t("emptyTitle", { date: PUBLIC_SURVEY_DATE }))}</h2><p>${esc(t("emptyBody"))}</p><button type="button" class="button" data-action="retry">${esc(t("retry"))}</button></div>`;
    elements.content.innerHTML = "";
    bindStatusRetry();
    return;
  }
  const notes = [];
  if (state.unmatched) notes.push(t("unmatched", { n: fmt(state.unmatched) }));
  const outside = state.records.filter((record) => !record.period).length;
  if (outside) notes.push(t("outside", { n: fmt(outside) }));
  elements.status.innerHTML = notes.length ? `<p class="status-note">${notes.map(esc).join(" ")}</p>` : "";
  elements.content.classList.toggle("is-entering", animateNext);
  animateNext = false;
  // すべてのページを組み立て（CSV出力とグラフへのジャンプのため）、いまのページの1画面だけを表示する
  currentPages = state.view === "people" ? peoplePages() : objectPages();
  chartLocation = new Map();
  for (const page of currentPages) page.screens.forEach((item, index) => item.ids.forEach((id) => chartLocation.set(id, { page: page.id, sub: index })));
  const page = currentPages.find((item) => item.id === state.page) || currentPages[0];
  state.page = page.id;
  state.sub = Math.min(Math.max(state.sub, 0), page.screens.length - 1);
  elements.tabs.innerHTML = currentPages.map((item) => `<button type="button" data-page="${item.id}" aria-pressed="${item.id === page.id}">${esc(item.title)}</button>`).join("");
  const subNav = page.screens.length > 1 ? `
    <div class="sub-tabs" role="group" aria-label="${esc(t("subNav"))}">
      ${page.screens.map((item, index) => `<button type="button" data-action="sub" data-sub="${index}" aria-pressed="${index === state.sub}">${esc(item.label)}</button>`).join("")}
    </div>` : "";
  elements.content.innerHTML = `
    <section class="page page--${page.id}" aria-labelledby="${page.id === "memos" ? "memo-heading" : "page-heading"}">
      <header class="page__head">
        <h2 id="${page.id === "memos" ? "memo-heading" : "page-heading"}" tabindex="-1"><span class="sec-title">${esc(page.title)}</span>${page.q ? `<span class="sec-q">${esc(page.q)}</span>` : ""}</h2>
        ${page.id === "memos" && state.returnTo ? `<button type="button" class="button button--ghost" data-action="back">${esc(t("backToChart"))}</button>` : ""}
        ${subNav}
      </header>
      ${page.screens[state.sub].html}
      <p class="page-footnote">${esc(t("causalNote"))}</p>
    </section>`;
  layoutWordCloud();
}

function screen(labelText, panels, columns) {
  const html = panels.filter(Boolean).join("");
  return {
    label: labelText,
    html: `<div class="screen" style="--cols:${columns ?? panels.filter(Boolean).length}">${html}</div>`,
    ids: [...html.matchAll(/id="(chart-[\w-]+)"/g)].map((match) => match[1]),
  };
}

function bindStatusRetry() {
  elements.status.querySelector("[data-action='retry']")?.addEventListener("click", loadData, { once: true });
}

function viewRecords(view = state.view) {
  return state.records.filter((record) => record.recordType === view);
}

function periodRecords(records, period = state.period) {
  return period === "all" ? records : records.filter((record) => record.period === period);
}

function periodLabel(period = state.period) {
  return period === "all" ? t("periodAllLong") : `${PERIODS.find((item) => item.id === period)?.label}`;
}

/* ---------- 人 ---------- */
function peoplePages() {
  const all = viewRecords("people");
  const records = periodRecords(all);
  const people = sumCounts(records);
  const ranged = records.filter((record) => record.isRange).length;
  const over30 = records.filter((record) => record.countOver30).length;
  const dbCount = records.filter((record) => record.emotionSource === "db").length;

  const ageItems = AGE_KEYS.map((key) => ({ key, label: label("age", key), value: records.filter((record) => record.ages.includes(key)).length, color: COLORS.age[key] }));
  const genderItems = tally(records, (record) => record.gender, GENDER_KEYS, "gender");
  const sizeItems = tally(records, (record) => record.sizeKey, SIZE_BINS.map((bin) => bin.key), "size", COLORS.neutral);
  const activityItems = tally(records, (record) => record.activityId, ACTIVITY_TYPES.map((item) => item.id), "activity");
  const impressionKeys = IMPRESSION_TYPES.map((item) => item.id);
  const emotionItems = tally(records, (record) => record.impressionId, impressionKeys, "impression");
  const observerItems = tally(records, (record) => record.observerId, impressionKeys, "impression");
  const subjectItems = tally(records, (record) => record.subjectId, impressionKeys, "impression");

  const chart = {
    periodCount: barChart({ id: "period-count", title: t("periodCount"), items: periodItems(all, () => 1), total: all.length, unit: t("items"), highlight: state.period, drillFor: periodDrill }),
    periodPeople: barChart({ id: "period-people", title: t("periodPeople"), items: periodItems(all, (record) => record.count || 0), total: sumCounts(all), unit: t("personsUnit"), highlight: state.period, drillFor: periodDrill, note: t("kpiPeopleNote", { n: fmt(all.filter((record) => record.isRange).length) }) }),
    crossAge: stackedChart({ id: "cross-age", title: t("crossAge"), records: all, keys: AGE_KEYS, dimension: "age", valuesOf: (record) => record.ages, note: [t("ageNote"), t("crossHighlight")].join(" ") }),
    crossGroup: stackedChart({ id: "cross-group", title: t("crossGroup"), records: all, keys: GROUP_KEYS, dimension: "group", valuesOf: (record) => [record.group], note: t("crossHighlight") }),
    crossActivity: stackedChart({ id: "cross-activity", title: t("crossActivity"), records: all, keys: ACTIVITY_TYPES.map((item) => item.id), dimension: "activity", valuesOf: (record) => [record.activityId], note: t("crossHighlight") }),
    crossEmotion: stackedChart({ id: "cross-emotion", title: t("crossEmotion"), records: all, keys: impressionKeys, dimension: "impression", valuesOf: (record) => [record.impressionId], note: t("crossHighlight") }),
    crossMotion: stackedChart({ id: "cross-motion", title: t("crossMotion"), records: all, keys: MOTION_KEYS, dimension: "motion", valuesOf: (record) => record.motions, note: t("motionNote") }),
    crossDirection: stackedChart({ id: "cross-direction", title: t("crossDirection"), records: all.filter((record) => record.direction), keys: DIRECTION_KEYS, dimension: "direction", valuesOf: (record) => [record.direction], note: t("directionNote", { n: fmt(all.filter((record) => record.direction).length), total: fmt(all.length) }) }),
    age: barChart({ id: "age", title: t("age"), items: ageItems, total: records.length, unit: t("items"), note: t("ageNote"), multi: true, drillFor: (item) => ({ label: `${t("age")}: ${item.label}`, test: (record) => record.ages.includes(item.key) }) }),
    size: barChart({ id: "size", title: t("size"), items: sizeItems, total: records.length, unit: t("items"), note: t("sizeNote"), drillFor: dimensionDrill("size", (record) => record.sizeKey) }),
    gender: barChart({ id: "gender", title: t("gender"), items: genderItems, total: records.length, unit: t("items"), drillFor: dimensionDrill("gender", (record) => record.gender) }),
    activity: barChart({ id: "activity", title: t("activity"), items: activityItems, total: records.length, unit: t("items"), note: t("activityNote"), drillFor: dimensionDrill("activity", (record) => record.activityId) }),
    subject: barChart({ id: "subject", title: t("subject"), items: subjectItems, total: records.length, unit: t("items"), note: t("perspectiveNote"), drillFor: dimensionDrill("impression", (record) => record.subjectId, t("subject")) }),
    sizeSubject: stackedChart({ id: "size-subject", title: t("sizeSubject"), records, keys: impressionKeys, dimension: "impression", valuesOf: (record) => [record.subjectId], rowDefs: sizeRows(), rowTitle: t("rowSize"), note: t("sizeNote") }),
    observerWords: barChart({ id: "observer-words", title: t("observerWords"), items: rankItems(records.filter((record) => record.observerId === "negative"), (record) => record.impression.trim() || "UN", () => 1), total: records.filter((record) => record.observerId === "negative").length, unit: t("items"), note: t("observerWordsNote"), drillFor: (item) => ({ label: `${t("observerWords")}: ${item.label}`, test: item.keys ? (record) => record.observerId === "negative" && item.keys.has(record.impression.trim() || "UN") : (record) => record.observerId === "negative" && (record.impression.trim() || "UN") === item.key }) }),
    sizeActivity: stackedChart({ id: "size-activity", title: t("sizeActivity"), records, keys: ACTIVITY_TYPES.map((item) => item.id), dimension: "activity", valuesOf: (record) => [record.activityId], rowDefs: sizeRows(), rowTitle: t("rowSize"), note: t("sizeNote") }),
    emotion: barChart({ id: "emotion", title: t("emotion"), items: emotionItems, total: records.length, unit: t("items"), note: t("emotionNote", { db: fmt(dbCount), text: fmt(records.length - dbCount) }), drillFor: dimensionDrill("impression", (record) => record.impressionId, t("emotion")) }),
    observer: barChart({ id: "observer", title: t("observer"), items: observerItems, total: records.length, unit: t("items"), note: t("perspectiveNote"), drillFor: dimensionDrill("impression", (record) => record.observerId, t("observer")) }),
  };
  const overview = `
    <div class="overview">
      <p class="hero">${esc(t("heroPeople", { date: t("heroDate"), period: state.period === "all" ? t("heroAll") : `${periodLabel()}${state.lang === "en" ? "" : "時"}`, n: fmt(records.length), people: fmt(Math.round(people)) }))}</p>
      <div class="kpis">
        ${kpi(t("kpiRecords"), fmt(records.length), t("items").trim(), delta(all, () => 1, t("items")))}
        ${kpi(t("kpiPeople"), fmt(people), t("personsUnit").trim(), [delta(all, (record) => record.count || 0, t("personsUnit")), ranged ? t("kpiPeopleNote", { n: fmt(ranged) }) : ""].filter(Boolean).join(" / "))}
        ${kpi(t("kpiRoutes"), fmt(state.routeCount), "", t("kpiRoutesSub", { n: fmt(state.trackCount) }))}
        ${kpi(t("kpiPeriod"), periodLabel(), "")}
      </div>
      ${over30 ? `<p class="note">${esc(t("countOver30", { n: fmt(over30) }))}</p>` : ""}
      ${renderOpenData()}
      <h3 class="subheading">${esc(t("secFindings"))} <small>${esc(t("q_findings"))}</small></h3>
      ${renderFindings(all)}
    </div>`;
  return [
    { id: "overview", title: t("pgOverview"), q: t("q_overview"), screens: [screen(t("pgOverview"), [overview], 1)] },
    { id: "time", title: t("secTime"), q: t("q_time"), screens: [
      screen(t("timeline"), [renderTimeline(all)], 1),
      screen(t("conditions"), [renderConditions()], 1),
      screen(t("sPeriod"), [chart.periodCount, chart.periodPeople]),
      screen(t("sWho"), [chart.crossAge, chart.crossGroup]),
      screen(t("sWhat"), [chart.crossActivity, chart.crossEmotion]),
      screen(t("sMove"), [chart.crossMotion, chart.crossDirection]),
    ] },
    { id: "attributes", title: t("secAttr"), q: t("q_attributes"), screens: [
      screen(t("sPicto"), [renderGroupPictogram(records)], 1),
      screen(t("sAgeSize"), [chart.age, chart.size]),
      screen(t("gender"), [chart.gender], 1),
    ] },
    { id: "activity", title: t("secActEmo"), q: t("q_activity"), screens: [
      screen(t("sActSubject"), [chart.activity, chart.subject]),
      screen(t("sSizeObserver"), [chart.sizeSubject, chart.observerWords]),
      screen(t("sMoreEmotion"), [chart.sizeActivity, chart.emotion]),
      screen(t("observer"), [chart.observer], 1),
    ] },
    { id: "words", title: t("secWords"), q: t("q_words"), screens: [screen(t("secWords"), [renderWords(records)], 1)] },
    { id: "places", title: t("secPlace"), q: t("q_places"), screens: [
      screen(t("sPlaceChar"), [renderPlaceCharacter(records)], 1),
      screen(t("sPlaceTable"), [renderPlaceTable()], 1),
    ] },
    { id: "memos", title: t("secMemos"), q: t("q_memos"), screens: [screen(t("secMemos"), [`<div class="memo-panel">${renderMemoList(all)}</div>`], 1)] },
  ];
}

/* ---------- 物 ---------- */
function objectPages() {
  const all = viewRecords("objects");
  const records = periodRecords(all);
  const quantity = records.reduce((sum, record) => sum + (record.quantity ?? 0), 0);
  const missingQty = records.filter((record) => record.quantity == null).length;
  const over30 = records.filter((record) => record.quantityOver30).length;
  const typeItems = rankItems(records, (record) => record.objectKey, (record) => record.quantity ?? 0);
  const stateItems = rankItems(records, (record) => record.stateKey, () => 1);
  const feelingItems = rankItems(records, (record) => record.feelingKey, () => 1);
  const feelingClassItems = tally(records, (record) => record.impressionId, IMPRESSION_TYPES.map((item) => item.id), "impression");
  const placeItems = rankItems(records, (record) => record.placeKey, () => 1);
  const qtyNotes = [missingQty ? t("objQtyNote", { n: fmt(missingQty) }) : "", over30 ? t("objQtyOver", { n: fmt(over30) }) : ""].filter(Boolean).join(" ");

  const overview = `
    <div class="overview">
      <p class="hero">${esc(t("heroObjects", { date: t("heroDate"), period: state.period === "all" ? t("heroAll") : `${periodLabel()}${state.lang === "en" ? "" : "時"}`, n: fmt(records.length), qty: fmt(quantity) }))}</p>
      <div class="kpis">
        ${kpi(t("kpiObjRecords"), fmt(records.length), t("items").trim(), delta(all, () => 1, t("items")))}
        ${kpi(t("kpiObjQty"), fmt(quantity), t("qtyUnit").trim(), qtyNotes)}
        ${kpi(t("kpiRoutes"), fmt(state.routeCount), "", t("kpiRoutesSub", { n: fmt(state.trackCount) }))}
        ${kpi(t("kpiPeriod"), periodLabel(), "")}
      </div>
      ${renderOpenData()}
    </div>`;
  return [
    { id: "overview", title: t("pgOverview"), q: t("q_overview"), screens: [screen(t("pgOverview"), [overview], 1)] },
    { id: "time", title: t("secTime"), q: t("q_time"), screens: [
      screen(t("timeline"), [renderTimeline(all)], 1),
      screen(t("sPeriod"), [barChart({ id: "obj-period", title: t("objPeriod"), items: periodItems(all, () => 1), total: all.length, unit: t("items"), highlight: state.period, drillFor: periodDrill })], 1),
      screen(t("conditions"), [renderConditions()], 1),
    ] },
    { id: "objects", title: t("secObjects"), q: t("q_objects"), screens: [
      screen(t("sObjKinds"), [
        barChart({ id: "obj-type", title: t("objType"), items: typeItems, total: quantity, unit: t("qtyUnit") || "", note: qtyNotes, drillFor: freeDrill(t("fieldObject"), (record) => record.objectKey) }),
        barChart({ id: "obj-state", title: t("objState"), items: stateItems, total: records.length, unit: t("items"), drillFor: freeDrill(t("fieldState"), (record) => record.stateKey) }),
      ]),
      screen(t("sObjFeel"), [
        barChart({ id: "obj-feeling", title: t("objFeeling"), items: feelingItems, total: records.length, unit: t("items"), drillFor: freeDrill(t("fieldFeeling"), (record) => record.feelingKey) }),
        `<div>${barChart({ id: "obj-feeling-class", title: t("objFeelingClass"), items: feelingClassItems, total: records.length, unit: t("items"), note: t("activityNote").replace("activityClassifier.js", "impressionClassifier.js").replace("（観察文から推定）", "（記述から推定）"), drillFor: dimensionDrill("impression", (record) => record.impressionId, t("objFeelingClass")) })}${aliasNote()}</div>`,
      ]),
    ] },
    { id: "places", title: t("secObjPlace"), q: t("q_places"), screens: [
      screen(t("objPlace"), [barChart({ id: "obj-place", title: t("objPlace"), items: placeItems, total: records.length, unit: t("items"), drillFor: freeDrill(t("fieldPlace"), (record) => record.placeKey) })], 1),
      screen(t("sPlaceTable"), [renderPlaceTable()], 1),
    ] },
    { id: "memos", title: t("secMemos"), q: t("q_memos"), screens: [screen(t("secMemos"), [`<div class="memo-panel">${renderMemoList(all)}</div>`], 1)] },
  ];
}

/* ---------- 集計ヘルパー ---------- */
function tally(records, keyOf, keys, dimension, fixedColor) {
  return keys.map((key) => ({
    key,
    label: label(dimension, key),
    value: records.filter((record) => keyOf(record) === key).length,
    color: fixedColor || COLORS[dimension]?.[key] || COLORS.neutral,
  }));
}

function rankItems(records, keyOf, weightOf) {
  const totals = new Map();
  for (const record of records) {
    const key = keyOf(record);
    totals.set(key, (totals.get(key) || 0) + weightOf(record));
  }
  const sorted = [...totals.entries()]
    .sort((a, b) => (a[0] === "UN") - (b[0] === "UN") || b[1] - a[1] || a[0].localeCompare(b[0], "ja"));
  const head = sorted.slice(0, RANK_LIMIT);
  const rest = sorted.slice(RANK_LIMIT);
  const items = head.map(([key, value]) => ({ key, label: key === "UN" ? t("unknown") : key, value, color: COLORS.neutral }));
  if (rest.length) {
    const restKeys = new Set(rest.map(([key]) => key));
    items.push({ key: "__other", label: `${t("other")} (${rest.length})`, value: rest.reduce((sum, [, value]) => sum + value, 0), color: AGE_STYLES.UN.color, keys: restKeys });
  }
  return items;
}

function periodItems(records, weightOf) {
  return PERIODS.map((period) => ({
    key: period.id,
    label: period.label,
    value: records.filter((record) => record.period === period.id).reduce((sum, record) => sum + weightOf(record), 0),
    color: COLORS.neutral,
  }));
}

function sumCounts(records) {
  return records.reduce((sum, record) => sum + (record.count || 0), 0);
}

function periodDrill(item) {
  return { label: `${t("period")}: ${item.label}`, period: item.key, test: () => true };
}

function dimensionDrill(dimension, keyOf, title) {
  return (item) => ({ label: `${title || t(dimension)}: ${item.label}`, test: (record) => keyOf(record) === item.key });
}

function freeDrill(title, keyOf) {
  return (item) => ({
    label: `${title}: ${item.label}`,
    test: item.keys ? (record) => item.keys.has(keyOf(record)) : (record) => keyOf(record) === item.key,
  });
}

function registerDrill(drill) {
  const id = `d${drillRegistry.size}`;
  drillRegistry.set(id, drill);
  return id;
}

/* ---------- 部品 ---------- */
let sectionNumber = 0;
function section(id, title, body, headingId) {
  const question = I18N[state.lang][`q_${id}`];
  const number = ["summary", "findings"].includes(id) ? "" : String(++sectionNumber).padStart(2, "0");
  return `
    <section class="panel-section panel-section--${id}" id="section-${id}" aria-labelledby="${headingId || `heading-${id}`}">
      <h2 id="${headingId || `heading-${id}`}" ${headingId ? 'tabindex="-1"' : ""}>
        ${number ? `<span class="sec-no" aria-hidden="true">${number}</span>` : ""}
        <span class="sec-title">${esc(title)}</span>
        ${question ? `<span class="sec-q">${esc(question)}</span>` : ""}
      </h2>
      ${body}
    </section>`;
}

// 主要な発見（全体のデータから計算。時間帯の絞り込みに関係なく同じ）
function renderFindings(all) {
  if (all.length < SMALL_SAMPLE) return "";
  const cards = [];
  const bins = Array.from({ length: BIN_COUNT }, (_, index) => all.filter((record) => record.bin === index).length);
  const peak = bins.indexOf(Math.max(...bins));
  if (bins[peak]) {
    const start = 18 * 60 + peak * BIN_MINUTES;
    const range = `${clock(start)}–${clock(start + BIN_MINUTES)}`;
    cards.push({ big: t("fPeakBig", { range }), text: t("fPeak", { n: fmt(bins[peak]), pct: pct(all.filter((record) => record.period === "20-22").length, all.length) }), target: "chart-timeline" });
  }
  const groups = GROUP_KEYS.map((key) => ({ key, n: all.filter((record) => record.group === key).length })).sort((a, b) => b.n - a.n);
  const men = all.filter((record) => record.group === "B").length;
  const women = all.filter((record) => record.group === "G").length;
  if (groups[0].n && women) {
    cards.push({ big: t("fGroupBig", { pct: pct(groups[0].n, all.length) }), text: t("fGroup", { label: label("group", groups[0].key), n: fmt(groups[0].n), ratio: fmt(Math.round((men / women) * 10) / 10) }), target: "chart-group" });
  }
  const solo = all.filter((record) => record.sizeGroup === "1");
  const crowd = all.filter((record) => record.sizeGroup === "3-4" || record.sizeGroup === "5+");
  if (solo.length >= SMALL_SAMPLE && crowd.length >= SMALL_SAMPLE) {
    const neg = (list) => pct(list.filter((record) => record.subjectId === "negative").length, list.length);
    cards.push({ big: t("fSoloBig", { solo: neg(solo), group: neg(crowd) }), text: t("fSolo", { solo: neg(solo), group: neg(crowd) }), target: "chart-size-subject" });
  }
  const placeCounts = new Map();
  for (const record of all) if (record.placeKey !== "UN") placeCounts.set(record.placeKey, (placeCounts.get(record.placeKey) || 0) + 1);
  const sitting = [...placeCounts.entries()].filter(([, n]) => n >= PLACE_MIN).map(([place]) => {
    const list = all.filter((record) => record.placeKey === place);
    return { place, list, share: list.filter((record) => record.motions.includes("sitting")).length / list.length };
  }).sort((a, b) => b.share - a.share)[0];
  if (sitting) {
    const talk = sitting.list.filter((record) => record.activityId === "conversation").length;
    cards.push({ big: t("fPlaceBig", { pct: pct(sitting.share * sitting.list.length, sitting.list.length) }), text: t("fPlace", { place: sitting.place, pct: pct(sitting.share * sitting.list.length, sitting.list.length), talk: pct(talk, sitting.list.length) }), target: "chart-place-character" });
  }
  const negatives = all.filter((record) => record.observerId === "negative");
  if (negatives.length >= SMALL_SAMPLE) {
    const words = new Map();
    for (const record of negatives) {
      const word = record.impression.trim();
      if (word) words.set(word, (words.get(word) || 0) + 1);
    }
    const [word, n] = [...words.entries()].sort((a, b) => b[1] - a[1])[0] || [];
    if (word) cards.push({ big: t("fObserverBig", { n: fmt(n) }), text: t("fObserver", { total: fmt(negatives.length), word }), target: "chart-observer-words" });
  }
  return `
    <ol class="findings" role="list">
      ${cards.map((card, index) => `
        <li class="finding">
          <span class="finding__no" aria-hidden="true">${index + 1}</span>
          <strong class="finding__big">${esc(card.big)}</strong>
          <p>${esc(card.text)}</p>
          <button type="button" class="finding__link" data-action="goto" data-target="${card.target}">${esc(t("evidence"))} →</button>
        </li>`).join("")}
    </ol>`;
}

function notesBlock(...notes) {
  const list = notes.flat().filter(Boolean);
  if (!list.length) return "";
  return `<details class="chart__notes"><summary>${esc(t("notesLabel"))}</summary>${list.map((note) => `<p>${esc(note)}</p>`).join("")}</details>`;
}

function kpi(title, value, unit, sub = "") {
  return `
    <div class="kpi">
      <span class="kpi__label">${esc(title)}</span>
      <strong class="kpi__value">${esc(value)}${unit ? `<small>${esc(unit)}</small>` : ""}</strong>
      ${sub ? `<span class="kpi__sub">${esc(sub)}</span>` : ""}
    </div>`;
}

function barChart({ id, title, items, total, unit, note = "", highlight = null, drillFor = null, multi = false }) {
  const max = Math.max(...items.map((item) => item.value), 0);
  const recordCount = total;
  // 要約文の「最多」には、ランキング外をまとめた「その他 (n)」行を使わない
  const named = items.filter((item) => item.key !== "__other" && item.value > 0);
  const top = [...(named.length ? named : items)].sort((a, b) => b.value - a.value)[0];
  const summary = !max
    ? t("summaryEmpty", { title })
    : t(multi ? "summaryTopMulti" : "summaryTop", { title, label: top.label, value: `${fmt(top.value)}${unit}`, pct: pct(top.value, total), total: `${fmt(total)}${unit}` });
  chartRegistry.set(id, { type: "bars", title, unit, total, items: items.map(({ label: name, value, color }) => ({ label: name, value, color, share: pct(value, total) })) });
  const rows = items.map((item) => {
    const width = max ? (item.value / max) * 100 : 0;
    const drillId = drillFor && item.value > 0 ? registerDrill(drillFor(item)) : null;
    const current = highlight && highlight === item.key;
    const inner = `
      <span class="bar-row__label"><i class="swatch" style="--color:${item.color}" aria-hidden="true"></i>${esc(item.label)}</span>
      <span class="bar-row__track" aria-hidden="true"><span class="bar-row__fill" style="width:${width.toFixed(2)}%;--color:${item.color}"></span></span>
      <span class="bar-row__value">${fmt(item.value)}${esc(unit)}<small>${pct(item.value, total)}</small></span>`;
    const tip = esc(`${item.label}\n${fmt(item.value)}${unit}（${pct(item.value, total)}）\n${t("tipTotal")} ${fmt(total)}${unit}`);
    return drillId
      ? `<li><button type="button" class="bar-row${current ? " is-current" : ""}" data-drill="${drillId}" data-tip="${tip}" ${current ? 'aria-current="true"' : ""}>${inner}</button></li>`
      : `<li><div class="bar-row is-static${current ? " is-current" : ""}" data-tip="${tip}">${inner}</div></li>`;
  }).join("");
  return `
    <figure class="chart" id="chart-${id}">
      <header class="chart__header">
        <h3>${esc(title)}</h3>
        ${chartTools(id, title)}
      </header>
      ${recordCount < SMALL_SAMPLE ? `<p class="badge-small">${esc(t("smallSample"))}</p>` : ""}
      <ul class="bar-list" role="list">${rows}</ul>
      <figcaption>
        <p class="chart__summary">${esc(summary)}</p>
        ${notesBlock(note)}
      </figcaption>
    </figure>`;
}

function sizeRows() {
  return SIZE_GROUP_KEYS.map((key) => ({ key, label: label("sizeGroup", key), test: (record) => record.sizeGroup === key }));
}

function stackedChart({ id, title, records, keys, dimension, valuesOf, note = "", rowDefs = null, rowTitle = null, tools = "" }) {
  const defs = rowDefs || PERIODS.map((period) => ({ key: period.id, label: period.label, period: period.id, test: (record) => record.period === period.id }));
  const header = rowTitle || t("period");
  const rows = defs.map((def) => {
    const period = { id: def.period ?? null, label: def.label, def };
    const periodSet = records.filter(def.test);
    const segments = keys.map((key) => ({
      key,
      label: label(dimension, key),
      value: periodSet.reduce((sum, record) => sum + (valuesOf(record).includes(key) ? 1 : 0), 0),
      color: COLORS[dimension]?.[key] || COLORS.neutral,
    }));
    const total = segments.reduce((sum, segment) => sum + segment.value, 0);
    return { period, segments, total, records: periodSet.length };
  });
  const rowSummaries = rows.filter((row) => row.total).map((row) => {
    const top = [...row.segments].sort((a, b) => b.value - a.value)[0];
    return t("stackRow", { period: row.period.label, label: top.label, pct: pct(top.value, row.total) });
  });
  const summary = rowSummaries.length ? t("summaryStack", { title, rows: rowSummaries.join(state.lang === "en" ? "; " : "、") }) : t("summaryEmpty", { title });
  chartRegistry.set(id, { type: "stacked", title, rows: rows.map((row) => ({ label: row.period.label, total: row.total, segments: row.segments.map((segment) => ({ label: segment.label, value: segment.value, color: segment.color, share: pct(segment.value, row.total) })) })) });
  const visibleKeys = keys.filter((key) => rows.some((row) => row.segments.find((segment) => segment.key === key).value));
  const cellDrills = new Map();
  const cellDrill = (row, segment) => {
    const cellKey = `${row.period.def.key}|${segment.key}`;
    if (!cellDrills.has(cellKey)) {
      cellDrills.set(cellKey, registerDrill({
        label: `${header}: ${row.period.label} / ${segment.label}`,
        ...(row.period.id ? { period: row.period.id } : {}),
        test: (record) => row.period.def.test(record) && valuesOf(record).includes(segment.key),
      }));
    }
    return cellDrills.get(cellKey);
  };
  const bars = rows.map((row) => {
    const current = Boolean(row.period.id) && state.period === row.period.id;
    return `
      <div class="stack-row${current ? " is-current" : ""}">
        <span class="stack-row__label">${esc(row.period.label)}${row.records < SMALL_SAMPLE ? ' <abbr title="' + esc(t("smallSample")) + '">*</abbr>' : ""}</span>
        <span class="stack-row__bar" aria-hidden="true">${row.segments.filter((segment) => segment.value).map((segment) => {
          const share = (segment.value / row.total) * 100;
          const tip = esc(`${row.period.label} · ${segment.label}\n${fmt(segment.value)}${t("items")}（${pct(segment.value, row.total)}）\n${t("tipOf", { row: row.period.label })} ${fmt(row.total)}${t("items")}`);
          return `<span class="stack-row__seg" data-drill="${cellDrill(row, segment)}" data-tip="${tip}" style="width:${share.toFixed(2)}%;--color:${segment.color};--ink:${inkFor(segment.color)}">${share >= 16 ? `${Math.round(share)}%` : ""}</span>`;
        }).join("")}</span>
        <span class="stack-row__total">${fmt(row.total)}</span>
      </div>`;
  }).join("");
  const table = `
    <details class="chart__table">
    <summary>${esc(t("tableView"))}</summary>
    <div class="table-scroll" tabindex="0" role="region" aria-label="${esc(title)}">
      <table class="cross-table">
        <thead><tr><th scope="col">${esc(header)}</th>${visibleKeys.map((key) => `<th scope="col"><i class="swatch" style="--color:${COLORS[dimension]?.[key] || COLORS.neutral}" aria-hidden="true"></i>${esc(label(dimension, key))}</th>`).join("")}<th scope="col">${esc(t("total"))}</th></tr></thead>
        <tbody>${rows.map((row) => `
          <tr${row.period.id && state.period === row.period.id ? ' class="is-current" aria-current="true"' : ""}>
            <th scope="row">${esc(row.period.label)}</th>
            ${visibleKeys.map((key) => {
              const segment = row.segments.find((item) => item.key === key);
              if (!segment.value) return `<td><span class="cell-static">0</span></td>`;
              const drillId = cellDrill(row, segment);
              return `<td><button type="button" class="cell-button" data-drill="${drillId}">${fmt(segment.value)}<small>${pct(segment.value, row.total)}</small></button></td>`;
            }).join("")}
            <td><span class="cell-static">${fmt(row.total)}</span></td>
          </tr>`).join("")}
        </tbody>
      </table>
    </div>
    </details>`;
  return `
    <figure class="chart chart--stacked" id="chart-${id}">
      <header class="chart__header">
        <h3>${esc(title)}</h3>
        <div class="chart__tools">${tools}${chartTools(id, title)}</div>
      </header>
      <div class="stack">${bars}</div>
      <ul class="legend" aria-hidden="true">${visibleKeys.map((key) => `<li><i class="swatch" style="--color:${COLORS[dimension]?.[key] || COLORS.neutral}"></i>${esc(label(dimension, key))}</li>`).join("")}</ul>
      ${table}
      <figcaption>
        <p class="chart__summary">${esc(summary)}</p>
        ${notesBlock(note, rows.some((row) => row.records < SMALL_SAMPLE) ? `* ${t("smallSample")}` : "")}
      </figcaption>
    </figure>`;
}

// 色付きの面に重ねる文字色を、背景の明るさから黒／白で選ぶ（コントラスト確保）
function inkFor(hex) {
  const value = Number.parseInt(String(hex).replace("#", ""), 16);
  if (!Number.isFinite(value)) return "#020611";
  const channel = (shift) => {
    const c = ((value >> shift) & 255) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
  return (luminance + 0.05) / 0.0518 >= 1.05 / (luminance + 0.05) ? "#020611" : "#ffffff";
}

function chartTools(id, title) {
  return `<button type="button" class="tool-button" data-action="png" data-chart="${id}" aria-label="${esc(t("pngLabel", { title }))}">${esc(t("png"))}</button>`;
}

function aliasNote() {
  return `
    <details class="alias-note">
      <summary>${esc(t("aliasTitle"))}</summary>
      <p class="note">${esc(t("placeAliasNote"))}</p>
      <ul>${ALIAS_NOTE_ROWS.map(([kind, text]) => `<li><b>${esc({ object: t("fieldObject"), state: t("fieldState"), place: t("fieldPlace") }[kind])}</b> ${esc(text)}</li>`).join("")}</ul>
    </details>`;
}

/* ---------- 当日の条件・オープンデータ ---------- */
function renderConditions() {
  const context = stationContext;
  if (!context) return `<p class="note">${esc(t("noConditions"))}</p>`;
  const selected = PERIODS.find((period) => period.id === state.period);
  const hours = context.weather?.hours || [];
  return `
    <details class="conditions" open>
      <summary>${esc(t("conditions"))}</summary>
      <div class="grid grid--2">
        <div>
          <h3>${esc(t("weather", { station: context.weather?.station || "" }))}</h3>
          <div class="table-scroll" tabindex="0" role="region" aria-label="${esc(t("weather", { station: "" }))}">
            <table class="weather-table">
              <thead><tr><th scope="col">${esc(t("hour"))}</th>${hours.map((item) => `<th scope="col"${selected && item.hour >= selected.start && item.hour < selected.end ? ' class="is-current"' : ""}>${item.hour}:00</th>`).join("")}</tr></thead>
              <tbody>
                ${[["temp", "temperature"], ["precip", "precipitation"], ["wind", "wind"]].map(([key, field]) => `<tr><th scope="row">${esc(t(key))}</th>${hours.map((item) => `<td${selected && item.hour >= selected.start && item.hour < selected.end ? ' class="is-current"' : ""}>${fmt(item[field])}</td>`).join("")}</tr>`).join("")}
              </tbody>
            </table>
          </div>
          <p class="note">${esc(t("source"))}: <a href="${esc(context.weather?.source || "#")}" target="_blank" rel="noopener noreferrer">気象庁 過去の気象データ（${esc(context.weather?.station || "")}）</a></p>
        </div>
        <div>
          <h3>${esc(t("rail"))}</h3>
          <ul class="rail-list">${(context.operation || []).map((item) => `
            <li><b>${esc(item.name)}</b><span>${esc(item.text)}</span><a href="${esc(item.source)}" target="_blank" rel="noopener noreferrer">${esc(t("source"))}: ${esc(item.label)}</a></li>`).join("")}
          </ul>
          ${context.operationNote ? `<p class="note">${esc(context.operationNote)}</p>` : ""}
        </div>
      </div>
      <p class="note">${esc(t("conditionsNote"))}</p>
    </details>`;
}

function renderOpenData() {
  if (!OPEN_DATA.length) return "";
  return `
    <div class="open-data">
      <h3>${esc(t("openData"))}</h3>
      <ul>${OPEN_DATA.map((item) => `<li><b>${esc(item.label)}</b> ${fmt(item.value)}${esc(item.unit)} <small>${esc(t("source"))}: ${esc(item.dataset)}（${esc(item.provider)}、${esc(item.year)}）</small></li>`).join("")}</ul>
    </div>`;
}

/* ---------- 誰が来ていたか（ピクトグラム） ---------- */
// アイコン1つ＝1組。図形は自作のSVG（外部画像は使わない）。色に加えて服の形でも性別を区別する
const PICTO_SYMBOLS = `
  <svg class="picto-defs" aria-hidden="true" focusable="false" width="0" height="0">
    <defs>
      <symbol id="pi-m" viewBox="0 0 20 44"><circle cx="10" cy="5" r="4.3" fill="#56b4e9"/><rect x="3.5" y="11" width="13" height="15" rx="3.2" fill="#56b4e9"/><rect x="5" y="24" width="4.3" height="19" rx="1.6" fill="#56b4e9"/><rect x="10.7" y="24" width="4.3" height="19" rx="1.6" fill="#56b4e9"/></symbol>
      <symbol id="pi-f" viewBox="0 0 20 44"><circle cx="10" cy="5" r="4.3" fill="#ff9f1c"/><path d="M6.4 11h7.2c1.2 0 2 .7 2.3 1.8L19.4 31H0.6l3.5-18.2c.3-1.1 1.1-1.8 2.3-1.8z" fill="#ff9f1c"/><rect x="6" y="30" width="3.3" height="13" rx="1.4" fill="#ff9f1c"/><rect x="10.7" y="30" width="3.3" height="13" rx="1.4" fill="#ff9f1c"/></symbol>
      <symbol id="pi-n" viewBox="0 0 20 44"><circle cx="10" cy="5" r="4.3" fill="#b8c4cc"/><rect x="3.5" y="11" width="13" height="15" rx="3.2" fill="#b8c4cc"/><rect x="5" y="24" width="4.3" height="19" rx="1.6" fill="#b8c4cc"/><rect x="10.7" y="24" width="4.3" height="19" rx="1.6" fill="#b8c4cc"/></symbol>
      <symbol id="pi-c" viewBox="0 0 20 44"><circle cx="10" cy="19" r="3.6" fill="#00d084"/><rect x="5" y="24" width="10" height="11" rx="2.6" fill="#00d084"/><rect x="6.2" y="33" width="3.3" height="10" rx="1.3" fill="#00d084"/><rect x="10.5" y="33" width="3.3" height="10" rx="1.3" fill="#00d084"/></symbol>
      <symbol id="pi-mm" viewBox="0 0 44 44"><circle cx="22" cy="22" r="20.5" fill="none" stroke="#56b4e9" stroke-width="2.2"/><use href="#pi-m" x="8" y="7" width="13.6" height="30"/><use href="#pi-m" x="22.4" y="7" width="13.6" height="30"/></symbol>
      <symbol id="pi-ff" viewBox="0 0 44 44"><circle cx="22" cy="22" r="20.5" fill="none" stroke="#ff9f1c" stroke-width="2.2"/><use href="#pi-f" x="8" y="7" width="13.6" height="30"/><use href="#pi-f" x="22.4" y="7" width="13.6" height="30"/></symbol>
      <symbol id="pi-mf" viewBox="0 0 44 44"><circle cx="22" cy="22" r="20.5" fill="none" stroke="#e879f9" stroke-width="2.2"/><use href="#pi-m" x="8" y="7" width="13.6" height="30"/><use href="#pi-f" x="22.4" y="7" width="13.6" height="30"/></symbol>
      <symbol id="pi-nn" viewBox="0 0 44 44"><circle cx="22" cy="22" r="20.5" fill="none" stroke="#b8c4cc" stroke-width="2.2"/><use href="#pi-n" x="8" y="7" width="13.6" height="30"/><use href="#pi-n" x="22.4" y="7" width="13.6" height="30"/></symbol>
      <symbol id="pi-cp" viewBox="0 0 44 44"><use href="#pi-m" x="0" y="2" width="18.2" height="40"/><path d="M22 20.5c-2.6-2.4-5-4.2-5-6.6 0-1.6 1.2-2.8 2.7-2.8 1 0 1.8.5 2.3 1.3.5-.8 1.3-1.3 2.3-1.3 1.5 0 2.7 1.2 2.7 2.8 0 2.4-2.4 4.2-5 6.6z" fill="#ff6b9d"/><use href="#pi-f" x="25.8" y="2" width="18.2" height="40"/></symbol>
      <symbol id="pi-family" viewBox="0 0 44 44"><use href="#pi-m" x="0" width="20" height="44"/><use href="#pi-f" x="13" width="20" height="44"/><use href="#pi-c" x="27" width="17" height="44"/></symbol>
    </defs>
  </svg>`;

// 〇で囲んだ2人＝グループ（2人以上）、ハート＝カップル。1人の行は1人の図
const PICTO_ROWS = [
  { key: "B", unit: "pi-m" },
  { key: "G", unit: "pi-f" },
  { key: "BG", unit: "pi-mm" },
  { key: "GG", unit: "pi-ff" },
  { key: "XG", unit: "pi-mf" },
  { key: "CP", unit: "pi-cp" },
  { key: "FM", unit: "pi-family" },
  { key: "MX", unit: "pi-nn" },
  { key: "UN", unit: "pi-n" },
];

function pictoIcon(id, height) {
  const width = ["pi-m", "pi-f", "pi-n", "pi-c"].includes(id) ? 20 : 44;
  return `<svg class="picto" viewBox="0 0 ${width} 44" width="${((width / 44) * height).toFixed(1)}" height="${height}" aria-hidden="true" focusable="false"><use href="#${id}" width="${width}" height="44"/></svg>`;
}

function renderGroupPictogram(records) {
  const title = t("pictTitle");
  const rows = PICTO_ROWS.map((row) => {
    const list = records.filter((record) => record.group === row.key);
    const people = list.reduce((sum, record) => sum + (record.count || 0), 0);
    const counted = list.filter((record) => record.count != null).length;
    return { ...row, list, people, avg: counted ? people / counted : 0 };
  }).filter((row) => row.list.length);
  chartRegistry.set("group", {
    type: "bars",
    title,
    unit: t("items"),
    total: records.length,
    items: rows.map((row) => ({ label: label("group", row.key), value: row.list.length, color: COLORS.group[row.key], share: pct(row.list.length, records.length) })),
  });
  if (!rows.length) return "";
  const top = [...rows].sort((a, b) => b.list.length - a.list.length)[0];
  const summary = t("summaryTop", { label: label("group", top.key), value: `${fmt(top.list.length)}${t("items")}`, pct: pct(top.list.length, records.length), total: `${fmt(records.length)}${t("items")}` });
  const rowHtml = (row) => {
    const name = label("group", row.key);
    const detail = t("pictRow", { n: fmt(row.list.length), people: fmt(Math.round(row.people)), avg: fmt(Math.round(row.avg * 10) / 10) });
    const drillId = registerDrill({ label: `${t("group")}: ${name}`, test: (record) => record.group === row.key });
    // すべてのアイコンを同じ幅のマスに入れ、行の長さが組数に比例するようにする
    const cell = `<span class="picto-cell">${pictoIcon(row.unit, 22)}</span>`;
    const blocks = [];
    for (let start = 0; start < row.list.length; start += 10) blocks.push(`<span class="picto-block">${cell.repeat(Math.min(10, row.list.length - start))}</span>`);
    const cells = blocks.join("");
    return `
      <li>
        <button type="button" class="picto-row" data-drill="${drillId}" data-tip="${esc(`${name}
${fmt(row.list.length)}${t("items")}（${pct(row.list.length, records.length)}）
${detail}`)}" aria-label="${esc(`${name}: ${fmt(row.list.length)}${t("items")}（${pct(row.list.length, records.length)}）、${detail}`)}">
          <span class="picto-row__text"><b>${esc(name)}</b><small>${esc(detail)}</small></span>
          <span class="picto-row__units" aria-hidden="true">${cells}</span>
          <span class="picto-row__share"><b>${fmt(row.list.length)}</b><small>${pct(row.list.length, records.length)}</small></span>
        </button>
      </li>`;
  };
  const soloRows = rows.filter((row) => ["B", "G"].includes(row.key)).sort((a, b) => b.list.length - a.list.length);
  const groupRows = rows.filter((row) => !["B", "G"].includes(row.key)).sort((a, b) => b.list.length - a.list.length);
  const body = [
    soloRows.length ? `<li class="picto-group" aria-hidden="true">${esc(t("pictSolo"))}</li>${soloRows.map(rowHtml).join("")}` : "",
    groupRows.length ? `<li class="picto-group" aria-hidden="true">${esc(t("pictGroups"))}</li>${groupRows.map(rowHtml).join("")}` : "",
  ].join("");
  return `
    <figure class="chart chart--picto" id="chart-group">
      ${PICTO_SYMBOLS}
      <header class="chart__header">
        <h3>${esc(title)}</h3>
        <div class="chart__tools">${chartTools("group", title)}</div>
      </header>
      ${records.length < SMALL_SAMPLE ? `<p class="badge-small">${esc(t("smallSample"))}</p>` : ""}
      <p class="picto-legend"><b>${esc(t("pictUnit"))}</b> ${esc(t("pictLegend"))}</p>
      <ul class="picto-list" role="list">${body}</ul>
      <figcaption>
        <p class="chart__summary">${esc(summary)}</p>
        ${notesBlock(t("pictNote"))}
      </figcaption>
    </figure>`;
}

/* ---------- 場所ごとの過ごし方 ---------- */
function renderPlaceCharacter(records) {
  const counts = new Map();
  for (const record of records) if (record.placeKey !== "UN") counts.set(record.placeKey, (counts.get(record.placeKey) || 0) + 1);
  const places = [...counts.entries()].filter(([, count]) => count >= PLACE_MIN).sort((a, b) => b[1] - a[1]).slice(0, PLACE_ROWS).map(([place]) => place);
  const dims = state.period === "all" ? PLACE_DIMS : PLACE_DIMS.filter((dim) => dim !== "period");
  const dim = dims.includes(state.placeDim) ? state.placeDim : "motion";
  const config = {
    motion: { keys: MOTION_KEYS, dimension: "motion", valuesOf: (record) => record.motions, note: t("motionNote") },
    activity: { keys: ACTIVITY_TYPES.map((item) => item.id), dimension: "activity", valuesOf: (record) => [record.activityId], note: t("activityNote") },
    age: { keys: AGE_KEYS, dimension: "age", valuesOf: (record) => record.ages, note: t("ageNote") },
    impression: { keys: IMPRESSION_TYPES.map((item) => item.id), dimension: "impression", valuesOf: (record) => [record.impressionId], note: t("emotionNote", { db: fmt(records.filter((record) => record.emotionSource === "db").length), text: fmt(records.filter((record) => record.emotionSource !== "db").length) }) },
    period: { keys: PERIODS.map((period) => period.id), dimension: "periodDim", valuesOf: (record) => [record.period], note: "" },
  }[dim];
  const names = { motion: t("placeDimMotion"), activity: t("placeDimActivity"), age: t("placeDimAge"), impression: t("placeDimImpression"), period: t("placeDimPeriod") };
  const tools = `
    <div class="segmented segmented--small" role="group" aria-label="${esc(t("placeDimLabel"))}">
      ${dims.map((item) => `<button type="button" data-action="place-dim" data-dim="${item}" aria-pressed="${item === dim}">${esc(names[item])}</button>`).join("")}
    </div>`;
  if (!places.length) return `<p class="empty-inline">${esc(t("summaryEmpty", { title: t("placeCharTitle") }))}</p>`;
  return stackedChart({
    id: "place-character",
    title: `${t("placeCharTitle")}（${names[dim]}）`,
    records,
    keys: config.keys,
    dimension: config.dimension,
    valuesOf: config.valuesOf,
    rowDefs: places.map((place) => ({ key: place, label: place, test: (record) => record.placeKey === place })),
    rowTitle: t("rowPlace"),
    tools,
    note: [t("placeCharNote", { min: PLACE_MIN, rows: PLACE_ROWS }), config.note].filter(Boolean).join(" "),
  });
}

/* ---------- 場所の比較 ---------- */
function renderPlaceTable() {
  const people = periodRecords(viewRecords("people"));
  const objects = periodRecords(viewRecords("objects"));
  const places = new Map();
  for (const record of [...people, ...objects]) {
    const entry = places.get(record.placeKey) || { key: record.placeKey, people: 0, objects: 0, emotions: new Map() };
    entry[record.recordType === "people" ? "people" : "objects"] += 1;
    entry.emotions.set(record.impressionId, (entry.emotions.get(record.impressionId) || 0) + 1);
    places.set(record.placeKey, entry);
  }
  const limit = 15;
  const rows = [...places.values()]
    .sort((a, b) => (a.key === "UN") - (b.key === "UN") || (b.objects > 0) - (a.objects > 0) || (b.people + b.objects) - (a.people + a.objects))
    .slice(0, limit);
  const body = rows.map((row) => {
    const total = row.people + row.objects;
    const [emotionId, emotionCount] = [...row.emotions.entries()].sort((a, b) => b[1] - a[1])[0];
    const placeLabel = row.key === "UN" ? t("unknown") : row.key;
    const cell = (view, count) => {
      if (!count) return `<span class="cell-static">0</span>`;
      const drillId = registerDrill({ label: `${t("fieldPlace")}: ${placeLabel}`, view, test: (record) => record.placeKey === row.key });
      return `<button type="button" class="cell-button" data-drill="${drillId}">${fmt(count)}</button>`;
    };
    return `
      <tr>
        <th scope="row">${esc(placeLabel)}${total < SMALL_SAMPLE ? ' <abbr title="' + esc(t("smallSample")) + '">*</abbr>' : ""}</th>
        <td>${cell("people", row.people)}</td>
        <td>${cell("objects", row.objects)}</td>
        <td><span class="emotion-tag"><i class="swatch" style="--color:${COLORS.impression[emotionId]}" aria-hidden="true"></i>${esc(label("impression", emotionId))} <small>${fmt(emotionCount)}/${fmt(total)}</small></span></td>
      </tr>`;
  }).join("");
  chartRegistry.set("place-compare", { type: "table", title: t("placeTable"), header: [t("placeCol"), t("peopleCount"), t("objectCount"), t("mainEmotion")], rows: rows.map((row) => {
    const [emotionId, emotionCount] = [...row.emotions.entries()].sort((a, b) => b[1] - a[1])[0];
    return [row.key === "UN" ? t("unknown") : row.key, row.people, row.objects, `${label("impression", emotionId)} ${emotionCount}/${row.people + row.objects}`];
  }) });
  return `
    <figure class="chart chart--table" id="chart-place-compare">
      <header class="chart__header"><h3>${esc(t("placeTable"))}</h3></header>
      <div class="table-scroll" tabindex="0" role="region" aria-label="${esc(t("placeTable"))}">
        <table class="place-table">
          <thead><tr><th scope="col">${esc(t("placeCol"))}</th><th scope="col">${esc(t("peopleCount"))}</th><th scope="col">${esc(t("objectCount"))}</th><th scope="col">${esc(t("mainEmotion"))}</th></tr></thead>
          <tbody>${body}</tbody>
        </table>
      </div>
      <figcaption>
        ${notesBlock(t("placeNote", { n: limit }), t("placeAliasNote"), `* ${t("smallSample")}`)}
      </figcaption>
    </figure>`;
}

/* ---------- 観察メモ一覧 ---------- */
function renderMemoList(all) {
  return `
    <div class="memo-search">
      <label for="memo-search">${esc(t("memoSearch"))}</label>
      <input id="memo-search" type="search" value="${esc(state.memoQuery)}" placeholder="${esc(t("memoSearchPh"))}" autocomplete="off" />
    </div>
    <div id="memo-results">${renderMemoResults(all)}</div>`;
}

function updateMemoResults() {
  const container = document.querySelector("#memo-results");
  if (container) container.innerHTML = renderMemoResults(viewRecords());
}

function renderMemoResults(all) {
  const drill = state.drill;
  const period = drill?.period || state.period;
  const query = state.memoQuery.trim().toLocaleLowerCase("ja");
  const list = periodRecords(all, period)
    .filter((record) => !drill || drill.test(record))
    .filter((record) => !query || record.searchText.includes(query))
    .sort((a, b) => a.time - b.time);
  const shown = list.slice(0, state.memoLimit);
  const conditions = [`${t("period")}: ${periodLabel(period)}`, drill?.label, query ? `${t("memoKeyword")}: ${state.memoQuery.trim()}` : ""].filter(Boolean);
  return `
    <div class="memo-filter" aria-live="polite">
      <span class="memo-filter__label">${esc(t("memoCondition"))}</span>
      ${conditions.map((text) => `<span class="chip">${esc(text)}</span>`).join("")}
      <span class="memo-filter__count">${esc(t("memoCount", { n: fmt(list.length) }))}</span>
      ${drill ? `<button type="button" class="button button--ghost" data-action="clear-drill">${esc(t("memoClear"))}</button>` : ""}
    </div>
    <p class="note">${esc(drill ? t("memoNote") : `${t("drillHint")} ${t("memoNote")}`)}</p>
    ${list.length ? `<ol class="memo-list">${shown.map(memoItem).join("")}</ol>` : `<p class="empty-inline">${esc(t("memoEmpty"))}</p>`}
    ${list.length > shown.length ? `<button type="button" class="button" data-action="more">${esc(t("memoMore", { n: fmt(Math.min(MEMO_PAGE, list.length - shown.length)) }))}</button>` : ""}`;
}

function memoItem(record) {
  const time = new Intl.DateTimeFormat("ja-JP", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Tokyo" }).format(record.time);
  const en = state.lang === "en" ? record.translations?.en || {} : {};
  const period = PERIODS.find((item) => item.id === record.period)?.label || "–";
  const place = en.place || record.place || t("unknown");
  const field = (name, value) => (value ? `<div><dt>${esc(name)}</dt><dd>${esc(value)}</dd></div>` : "");
  if (record.recordType === "objects") {
    return `
      <li class="memo">
        <p class="memo__meta"><time>${time}</time><span>${period}</span><span>${esc(place)}</span></p>
        <dl>
          ${field(t("fieldObject"), record.objectName || t("unknown"))}
          ${field(t("fieldQty"), record.quantity == null ? t("unknown") : `${fmt(record.quantity)}${record.quantityOver30 ? "+" : ""}`)}
          ${field(t("fieldState"), record.state)}
          ${field(t("fieldFeeling"), en.impression || record.impression)}
          ${field(t("fieldMemo"), record.recordMemo)}
        </dl>
        <p class="memo__tags"><span class="tag"><i class="swatch" style="--color:${COLORS.impression[record.impressionId]}" aria-hidden="true"></i>${esc(label("impression", record.impressionId))}</span></p>
      </li>`;
  }
  const count = record.countMin == null ? t("unknown") : record.isRange ? `${fmt(record.countMin)}–${fmt(record.countMax)}${record.countOver30 ? "+" : ""}` : fmt(record.countMin);
  const tag = (color, text) => `<span class="tag"><i class="swatch" style="--color:${color}" aria-hidden="true"></i>${esc(text)}</span>`;
  return `
    <li class="memo">
      <p class="memo__meta"><time>${time}</time><span>${period}</span><span>${esc(place)}</span></p>
      <dl>
        ${field(t("fieldSubject"), en.person || record.subject)}
        ${field(t("fieldActivity"), en.activity || record.activity)}
        ${field(t("fieldImpression"), en.impression || record.impression)}
        ${field(t("fieldMemo"), record.recordMemo)}
      </dl>
      <p class="memo__tags">
        ${record.ages.map((key) => tag(COLORS.age[key], label("age", key))).join("")}
        ${tag(COLORS.group[record.group], label("group", record.group))}
        ${tag(COLORS.gender[record.gender], label("gender", record.gender))}
        <span class="tag">${esc(count)}${esc(t("personsUnit"))}</span>
        ${tag(COLORS.activity[record.activityId], label("activity", record.activityId))}
        ${tag(COLORS.impression[record.impressionId], label("impression", record.impressionId))}
      </p>
    </li>`;
}

/* ------------------------------------------------------------------
 * ワードクラウドと頻出語ランキング
 * ------------------------------------------------------------------ */
function renderWords(records) {
  const words = countWords(records);
  const cloudWords = words.slice(0, WORD_LIMIT);
  const ranking = words.slice(0, 10).map((word) => ({ key: word.key, label: word.label, value: word.count, color: sentimentColor(word.sentiment) }));
  const maxCount = Math.max(...cloudWords.map((word) => word.count), 1);
  const minCount = Math.min(...cloudWords.map((word) => word.count), maxCount);
  const span = Math.max(Math.sqrt(maxCount) - Math.sqrt(minCount), 1);
  const cloud = cloudWords.map((word) => {
    const ratio = (Math.sqrt(word.count) - Math.sqrt(minCount)) / span;
    const size = 12 + Math.round(Math.pow(ratio, 0.82) * 24);
    const drillId = registerDrill({ label: `${t("wordCloud")}: ${word.label}`, test: (record) => record.terms.has(word.key) });
    return `<button type="button" class="word${word.sentiment === "action" ? " word--action" : ""}" data-drill="${drillId}" data-size="${size}" data-tip="${esc(`${word.label}\n${t("tipWord", { n: fmt(word.count) })}`)}" style="--size:${size}px;--color:${sentimentColor(word.sentiment)}" aria-label="${esc(word.label)} ${fmt(word.count)}${esc(t("items"))}">${esc(word.label)}</button>`;
  }).join("");
  const top = cloudWords.slice(0, 5).map((word) => `${word.label}(${fmt(word.count)})`).join(state.lang === "en" ? ", " : "、");
  return `
    <div class="grid grid--words">
      <figure class="chart chart--cloud">
        <header class="chart__header"><h3>${esc(t("wordCloud"))}</h3></header>
        <ul class="legend">
          ${["positive", "neutral", "negative", "unknown"].map((key) => `<li><i class="swatch" style="--color:${COLORS.impression[key]}" aria-hidden="true"></i>${esc(label("impression", key))}</li>`).join("")}
          <li><i class="swatch" style="--color:${sentimentColor("action")}" aria-hidden="true"></i><span class="legend-action">${esc(t("fieldActivity"))}</span></li>
        </ul>
        ${cloudWords.length ? `<div class="word-cloud" id="word-cloud">${cloud}</div>` : `<p class="empty-inline">${esc(t("noWords"))}</p>`}
        <figcaption><p class="chart__summary">${esc(cloudWords.length ? top : t("noWords"))}</p>${notesBlock(t("wordNote"))}</figcaption>
      </figure>
      ${barChart({ id: "word-ranking", title: t("wordRanking"), items: ranking, total: records.length, unit: t("items"), note: state.lang === "en" ? "Share = notes containing the word / all notes." : "割合 = その語を含む観察メモの件数 / 観察件数。", multi: true, drillFor: (item) => ({ label: `${t("wordCloud")}: ${item.label}`, test: (record) => record.terms.has(item.key) }) })}
    </div>`;
}

function sentimentColor(sentiment) {
  // 行動語は旧統計画面と同じ淡色にし、下線（.word--action）でも区別する
  return sentiment === "action" ? "#c5d4da" : COLORS.impression[sentiment] || COLORS.impression.unknown;
}

function termsFor(memo) {
  const terms = new Map();
  const fields = memo.activity || memo.impression
    ? [{ text: memo.activity, sentiment: "action" }, { text: memo.impression, sentiment: memo.impressionId }]
    : [{ text: `${memo.name} ${memo.desc}`, sentiment: null }];
  for (const field of fields) {
    for (const term of extractContentTerms(field.text || "")) {
      const labelText = normalizeTerm(term.label);
      const key = labelText.toLocaleLowerCase("ja");
      if (!terms.has(key)) terms.set(key, { label: labelText, sentiment: field.sentiment || term.sentiment });
    }
  }
  memo.termInfo = terms;
  return new Set(terms.keys());
}

function countWords(records) {
  const counts = new Map();
  for (const record of records) {
    for (const [key, info] of record.termInfo) {
      const entry = counts.get(key) || { key, label: info.label, sentiment: info.sentiment, count: 0 };
      entry.count += 1;
      counts.set(key, entry);
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "ja"));
}

function layoutWordCloud() {
  const container = document.querySelector("#word-cloud");
  if (!container) return;
  const words = [...container.querySelectorAll(".word")];
  for (const word of words) {
    word.hidden = false;
    word.style.fontSize = `${word.dataset.size}px`;
  }
  const width = container.clientWidth;
  const height = container.clientHeight;
  if (!width || !height) return;
  const placed = [];
  words.forEach((word, index) => {
    let position = findWordPosition(word, index, width, height, placed);
    for (let attempt = 0; !position && attempt < 3; attempt += 1) {
      const size = Number.parseFloat(word.style.fontSize);
      if (size <= 12) break;
      word.style.fontSize = `${Math.max(12, size * 0.85)}px`;
      position = findWordPosition(word, index, width, height, placed);
    }
    if (!position) {
      // 配置できない語はクラウドから外す（ランキングには残る）
      word.hidden = true;
      return;
    }
    word.style.left = `${position.x}px`;
    word.style.top = `${position.y}px`;
    placed.push(position.rect);
  });
}

function findWordPosition(element, index, width, height, placed) {
  const wordWidth = element.offsetWidth;
  const wordHeight = element.offsetHeight;
  const centerX = width / 2;
  const centerY = height / 2;
  const aspect = Math.max(1, width / height);
  const maxRadius = Math.max(width, height);
  for (let step = index === 0 ? 0 : 3; step < 8000; step += 1) {
    const angle = step * 0.3;
    const radius = index === 0 ? 0 : 1.6 * Math.sqrt(step);
    if (radius > maxRadius) break;
    const x = centerX + Math.cos(angle) * radius * aspect - wordWidth / 2;
    const y = centerY + Math.sin(angle) * radius - wordHeight / 2;
    const rect = { left: x - 2, top: y - 1, right: x + wordWidth + 2, bottom: y + wordHeight + 1 };
    const inside = rect.left >= 0 && rect.right <= width && rect.top >= 0 && rect.bottom <= height;
    if (inside && placed.every((other) => rect.right < other.left || rect.left > other.right || rect.bottom < other.top || rect.top > other.bottom)) {
      return { x, y, rect };
    }
  }
  return null;
}

// 日本語の内容語抽出（旧統計画面の処理を踏襲）
const FUNCTION_WORDS = new Set(["が", "を", "に", "へ", "と", "で", "や", "の", "も", "は", "から", "まで", "より", "だけ", "ほど", "など", "って", "て", "たり", "だり", "し", "ながら", "ので", "のに", "けど", "けれど", "そして", "しかし", "また", "または", "および", "でも", "だから", "ため", "よう", "です", "ます", "でした", "ました", "だ", "だった", "である", "ない", "たい", "れる", "られる", "せる", "させる", "そう", "らしい", "ようだ", "いる", "ある", "いた", "する", "した", "して", "これ", "それ", "あれ", "この", "その", "あの", "ここ", "そこ", "ところ", "もの", "こと", "さん"]);
const ENGLISH_FUNCTION_WORDS = new Set(["the", "and", "or", "but", "for", "with", "from", "into", "onto", "over", "under", "outside", "inside", "this", "that", "these", "those", "there", "here", "just", "very", "more", "most", "was", "were", "are", "is", "been", "being", "have", "has", "had", "will", "would", "can", "could"]);
const DATA_CODE = /^(?:[huyas]|cp|fm|mx|un|am|af|ym|yf|um|uf|ax|yx)[-_.]?\d*(?:[._-]\d+)*$/iu;
const I_ADJECTIVE = /(?:しい|ない|たい|っぽい|多い|多か(?:った|なく|れば)?|少ない|少なか(?:った|なく|れば)?|良い|良か(?:った|なく|れば)?|よい|よか(?:った|なく|れば)?|悪い|悪か(?:った|なく|れば)?|高い|高か(?:った|なく|れば)?|低い|低か(?:った|なく|れば)?|大きい|大きか(?:った|なく|れば)?|小さい|小さか(?:った|なく|れば)?|近い|近か(?:った|なく|れば)?|遠い|遠か(?:った|なく|れば)?)$/u;
const WORD_BOUNDARIES = new Set(["が", "を", "に", "へ", "と", "で", "や", "の", "も", "は", "から", "まで", "より", "だけ", "ほど", "など", "ので", "のに", "けど", "けれど", "そして", "しかし", "また", "または", "および", "でも", "だから", "な"]);
const VERB_ENDING = /(?:していた|している|してる|された|される|させる|られる|っていた|っている|ってる|ていた|ている|てる|った|って|いた|れる|せる|する|した|して|て|く|ぐ|す|つ|ぬ|ぶ|む|る|う)$/u;
const ENGLISH_VERB = /(?:ing|ed|ize|ise)$/iu;
const POSITIVE_WORDS = /(?:笑顔|笑い|幸せ|安心|活気|賑わい|にぎわい|交流|会話|団らん|遊び|祭り|快適|人気|好評|happy|enjoy|fun|smile)/iu;
const NEGATIVE_WORDS = /(?:事故|危険|不安|恐怖|喧嘩|けんか|混雑|渋滞|騒音|迷惑|ごみ|ゴミ|酔客|泥酔|孤独|疲労|泣き|犯罪|捕ま|壊れ|汚れ|danger|accident|noise|crowd|trash)/iu;
const TERM_ALIASES = [
  [/(?:会話|談笑|話|chat|talk)/iu, "会話"], [/(?:座り|座る|腰掛|sitting|seated)/iu, "座る"],
  [/(?:立ち|立つ|standing)/iu, "立つ"], [/(?:待ち|待つ|waiting)/iu, "待つ"],
  [/(?:歩く|歩い|walking|walked|heading|leaving)/iu, "歩く"], [/(?:飲酒|飲み|呑み|drinking|drunk|beer)/iu, "飲酒"],
  [/(?:飲食|食事|食べ|eating|food)/iu, "飲食"], [/(?:喫煙|煙草|タバコ|smoking|smoke)/iu, "喫煙"],
  [/(?:呼び込み|キャッチ|catching|catch)/iu, "呼び込み"], [/(?:電話|スマホ|携帯|phone|cellphone)/iu, "スマホ"],
  [/(?:手をつな|holding|hands)/iu, "手をつなぐ"], [/(?:楽し|笑顔|笑い|happy|jovial|merrily)/iu, "楽しそう"],
  [/(?:女性|女の人|ladies|lady|women|woman)/iu, "女性"], [/(?:男性|男の人|dudes|dude|guys|guy|men|man)/iu, "男性"],
  [/(?:カップル|couples|couple)/iu, "カップル"], [/(?:駅前|station)/iu, "駅前"], [/(?:路上|道路|street|road)/iu, "路上"],
  [/(?:グループ|group)/iu, "グループ"], [/(?:居酒屋|飲み屋|bars|bar|izakaya)/iu, "飲食店"], [/(?:ごみ|ゴミ|trash)/iu, "ごみ"],
];
const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter("ja", { granularity: "word" }) : null;

function extractContentTerms(text) {
  const tokens = segmenter ? joinJapaneseSegments(segmenter.segment(text)) : text.split(/\s+/u);
  return tokens
    .map((token) => token.replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, "").trim())
    .map((word) => word.replace(/(?<=[\p{Script=Han}\p{Script=Katakana}ー])(?:だった|でした|です|だ)$/u, ""))
    .filter(isContentWord)
    .map((word) => {
      const isVerb = VERB_ENDING.test(word) || ENGLISH_VERB.test(word);
      return { label: word, sentiment: isVerb ? "action" : POSITIVE_WORDS.test(word) ? "positive" : NEGATIVE_WORDS.test(word) ? "negative" : "neutral" };
    });
}

function joinJapaneseSegments(segments) {
  const words = [];
  let current = "";
  const flush = () => {
    if (current) words.push(current);
    current = "";
  };
  for (const part of segments) {
    const token = part.segment.trim();
    if (!part.isWordLike || !token || WORD_BOUNDARIES.has(token)) {
      flush();
      continue;
    }
    const isLatin = /^[a-z]+$/iu.test(token);
    if (current && isLatin !== /^[a-z]+$/iu.test(current)) flush();
    if (current && (VERB_ENDING.test(current) || ENGLISH_VERB.test(current)) && /^[\p{Script=Han}\p{Script=Katakana}ー]/u.test(token)) flush();
    current += token;
  }
  flush();
  return words;
}

function isContentWord(word) {
  if (!word || word.length < 2) return false;
  const normalized = word.toLocaleLowerCase("ja");
  if (FUNCTION_WORDS.has(normalized) || ENGLISH_FUNCTION_WORDS.has(normalized)) return false;
  if (/^\d+(?:\.\d+)?$/u.test(normalized) || DATA_CODE.test(normalized) || I_ADJECTIVE.test(normalized)) return false;
  if (/^[a-z][a-z'-]+$/iu.test(normalized)) return normalized.length >= 3;
  if (/^[\p{Script=Hiragana}]+$/u.test(normalized)) return false;
  return /[\p{Script=Han}\p{Script=Katakana}ー]/u.test(normalized);
}

function normalizeTerm(value) {
  const text = String(value || "").toLocaleLowerCase("ja")
    .replace(/[’']s$/u, "").replace(/ies$/u, "y")
    .replace(/(?:sses|xes|ches|shes)$/u, (ending) => ending.slice(0, -2))
    .replace(/(?<=[a-z])s$/u, "");
  return TERM_ALIASES.find(([pattern]) => pattern.test(text))?.[1] || text;
}

/* ------------------------------------------------------------------
 * 出力（集計結果のみ。元データは出力しない）
 * ------------------------------------------------------------------ */
function exportCsv() {
  if (state.status !== "ready") return;
  const lines = [
    ["survey_date", PUBLIC_SURVEY_DATE],
    ["view", t(state.view)],
    ["period", periodLabel()],
    ["note", t("causalNote")],
    [],
  ];
  for (const chart of chartRegistry.values()) {
    lines.push([chart.title]);
    if (chart.type === "bars") {
      lines.push([t("tableItem"), t("tableCount"), t("tableRate")]);
      for (const item of chart.items) lines.push([item.label, item.value, item.share]);
    } else if (chart.type === "stacked") {
      lines.push([t("period"), t("tableItem"), t("tableCount"), t("tableRate")]);
      for (const row of chart.rows) for (const segment of row.segments) lines.push([row.label, segment.label, segment.value, segment.share]);
    } else if (chart.type === "table") {
      lines.push(chart.header);
      for (const row of chart.rows) lines.push(row);
    }
    lines.push([]);
  }
  const csv = lines.map((row) => row.map(csvCell).join(",")).join("\r\n");
  download(new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" }), `statistics_${PUBLIC_SURVEY_DATE}_${state.view}_${state.period}.csv`);
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function exportPng(id) {
  const chart = chartRegistry.get(id);
  if (!chart) return;
  const scale = 2;
  const width = 880;
  const rowHeight = 34;
  const rows = chart.type === "bars" ? chart.items.length : chart.rows.length;
  const legendRows = chart.type === "stacked" ? Math.ceil(chart.rows[0].segments.length / 4) : 0;
  const height = 96 + rows * rowHeight + legendRows * 22 + 36;
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const context = canvas.getContext("2d");
  context.scale(scale, scale);
  const font = (size, weight = 400) => `${weight} ${size}px Ubuntu, "Kiwi Maru", "Yu Gothic UI", sans-serif`;
  context.fillStyle = "#020611";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#e9f4f7";
  context.font = font(18, 500);
  context.fillText(chart.title, 24, 36);
  context.fillStyle = "#94a3b8";
  context.font = font(12);
  context.fillText(`${PUBLIC_SURVEY_DATE} · ${t(state.view)} · ${periodLabel()}`, 24, 58);
  const labelWidth = 200;
  const barX = 24 + labelWidth;
  const barWidth = width - barX - 150;
  let y = 84;
  if (chart.type === "bars") {
    const max = Math.max(...chart.items.map((item) => item.value), 1);
    for (const item of chart.items) {
      context.fillStyle = "#cbd5e1";
      context.font = font(13);
      context.fillText(truncate(item.label, 16), 24, y + 18);
      context.fillStyle = "rgba(114, 199, 220, 0.12)";
      context.fillRect(barX, y + 6, barWidth, 16);
      context.fillStyle = item.color;
      context.fillRect(barX, y + 6, (item.value / max) * barWidth, 16);
      context.fillStyle = "#e9f4f7";
      context.fillText(`${fmt(item.value)}${chart.unit} (${item.share})`, barX + barWidth + 10, y + 18);
      y += rowHeight;
    }
  } else if (chart.type === "stacked") {
    for (const row of chart.rows) {
      context.fillStyle = "#cbd5e1";
      context.font = font(13);
      context.fillText(row.label, 24, y + 18);
      let x = barX;
      for (const segment of row.segments) {
        if (!segment.value) continue;
        const w = (segment.value / row.total) * barWidth;
        context.fillStyle = segment.color;
        context.fillRect(x, y + 4, Math.max(w - 1, 0), 20);
        if (w > 36) {
          context.fillStyle = inkFor(segment.color);
          context.font = font(11, 500);
          context.fillText(segment.share, x + 4, y + 18);
        }
        x += w;
      }
      context.fillStyle = "#e9f4f7";
      context.font = font(13);
      context.fillText(`n=${fmt(row.total)}`, barX + barWidth + 10, y + 18);
      y += rowHeight;
    }
    chart.rows[0].segments.forEach((segment, index) => {
      const col = index % 4;
      const line = Math.floor(index / 4);
      const lx = 24 + col * 210;
      const ly = y + 8 + line * 22;
      context.fillStyle = segment.color;
      context.fillRect(lx, ly, 12, 12);
      context.fillStyle = "#cbd5e1";
      context.font = font(12);
      context.fillText(truncate(segment.label, 14), lx + 18, ly + 11);
    });
  }
  context.fillStyle = "#94a3b8";
  context.font = font(11);
  context.fillText(t("causalNote"), 24, height - 14);
  canvas.toBlob((blob) => blob && download(blob, `statistics_${PUBLIC_SURVEY_DATE}_${id}_${state.period}.png`), "image/png");
}

function truncate(text, length) {
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ------------------------------------------------------------------
 * 前の時間帯との差
 * ------------------------------------------------------------------ */
function delta(all, weightOf, unit) {
  const index = PERIODS.findIndex((period) => period.id === state.period);
  if (index < 1) return "";
  const sum = (periodId) => all.filter((record) => record.period === periodId).reduce((total, record) => total + weightOf(record), 0);
  const diff = sum(PERIODS[index].id) - sum(PERIODS[index - 1].id);
  const signed = `${diff > 0 ? "+" : diff < 0 ? "−" : "±"}${fmt(Math.abs(diff))}${unit}`;
  return t("delta", { prev: PERIODS[index - 1].label, diff: signed });
}

/* ------------------------------------------------------------------
 * 色分け（スペースタイムキューブの「年齢／行動／観察者印象」の表示モードと同じ色の意味）
 * ------------------------------------------------------------------ */
function colorDimension(mode) {
  return mode === "age" ? "age" : mode === "activity" ? "activity" : "impression";
}

function colorKeys(mode) {
  if (mode === "age") return ["C", "H", "U", "Y", "A", "S", "MX", "UN"];
  if (mode === "activity") return ACTIVITY_TYPES.map((item) => item.id);
  return IMPRESSION_TYPES.map((item) => item.id);
}

function colorKeyOf(record, mode) {
  if (record.recordType !== "people") return mode === "impression" || !mode ? record.impressionId : null;
  if (mode === "age") return record.primaryAge;
  if (mode === "activity") return record.activityId;
  return record.impressionId;
}

function colorFor(mode, key) {
  return COLORS[colorDimension(mode)]?.[key] || COLORS.neutral;
}

function activeColorMode() {
  // 物の記録には年齢・行動が無いため、感情（自分の感情の分類）だけで色分けする
  return state.view === "people" ? state.colorMode : "impression";
}

function modeSwitch() {
  if (state.view !== "people") return "";
  const names = { impression: t("modeImpression"), activity: t("modeActivity"), age: t("modeAge") };
  return `
    <div class="segmented segmented--small" role="group" aria-label="${esc(t("colorMode"))}">
      ${COLOR_MODES.map((mode) => `<button type="button" data-action="color-mode" data-mode="${mode}" aria-pressed="${mode === state.colorMode}">${esc(names[mode])}</button>`).join("")}
    </div>`;
}

function legendFor(mode, keysInUse) {
  return `<ul class="legend">${colorKeys(mode).filter((key) => keysInUse.has(key)).map((key) => `<li><i class="swatch" style="--color:${colorFor(mode, key)}" aria-hidden="true"></i>${esc(label(colorDimension(mode), key))}</li>`).join("")}</ul>`;
}

/* ------------------------------------------------------------------
 * 30分ごとの推移（再生で地図の点と連動）
 * ------------------------------------------------------------------ */
function clock(minutes) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function renderTimeline(all) {
  const mode = activeColorMode();
  const dimension = colorDimension(mode);
  const keys = colorKeys(mode);
  const title = t("timeline");
  const binsPerPeriod = 120 / BIN_MINUTES;
  const bins = Array.from({ length: BIN_COUNT }, (_, index) => {
    const records = all.filter((record) => record.bin === index);
    const startMinutes = 18 * 60 + index * BIN_MINUTES;
    const segments = keys.map((key) => ({
      key,
      label: label(dimension, key),
      color: colorFor(mode, key),
      value: records.filter((record) => colorKeyOf(record, mode) === key).length,
    }));
    return {
      index,
      total: records.length,
      segments,
      range: `${clock(startMinutes)}–${clock(startMinutes + BIN_MINUTES)}`,
      start: clock(startMinutes),
      period: PERIODS[Math.floor(index / binsPerPeriod)].id,
    };
  });
  playBins = bins;
  const max = Math.max(...bins.map((bin) => bin.total), 1);
  const peak = bins.reduce((best, bin) => (bin.total > best.total ? bin : best), bins[0]);
  const keysInUse = new Set(bins.flatMap((bin) => bin.segments.filter((segment) => segment.value).map((segment) => segment.key)));
  chartRegistry.set("timeline", {
    type: "stacked",
    title,
    rows: bins.map((bin) => ({ label: bin.range, total: bin.total, segments: bin.segments.map((segment) => ({ label: segment.label, value: segment.value, color: segment.color, share: pct(segment.value, bin.total) })) })),
  });
  const hours = stationContext?.weather?.hours?.filter((item) => item.hour >= 18 && item.hour < 24) || [];
  const columns = bins.map((bin) => {
    const current = state.period !== "all" && bin.period === state.period;
    const stack = bin.segments.filter((segment) => segment.value).map((segment) => `<span style="flex:${segment.value};--color:${segment.color}"></span>`).join("");
    const body = `
      <span class="tl-col__value">${fmt(bin.total)}</span>
      <span class="tl-col__stack" style="height:${((bin.total / max) * 100).toFixed(1)}%">${stack}</span>
      <span class="tl-col__label">${bin.start}</span>`;
    const tip = esc([`${bin.range}`, `${t("tipTotal")} ${fmt(bin.total)}${t("items")}`, ...bin.segments.filter((segment) => segment.value).map((segment) => `${segment.label}: ${fmt(segment.value)}（${pct(segment.value, bin.total)}）`)].join("\n"));
    if (!bin.total) return `<div class="tl-col is-empty${current ? " is-current" : ""}" data-bin="${bin.index}" data-tip="${tip}">${body}</div>`;
    const drillId = registerDrill({ label: `${t("period")}: ${bin.range}`, period: bin.period, test: (record) => record.bin === bin.index });
    return `<button type="button" class="tl-col${current ? " is-current" : ""}" data-bin="${bin.index}" data-drill="${drillId}" data-tip="${tip}" aria-label="${esc(`${bin.range} ${fmt(bin.total)}${t("items")}`)}">${body}</button>`;
  }).join("");
  const weather = hours.length ? `
    <div class="tl-weather" aria-label="${esc(t("tempRow"))}">
      <span class="tl-weather__label">${esc(t("tempRow"))}</span>
      ${hours.map((item) => `<span class="tl-weather__cell">${fmt(item.temperature)}</span>`).join("")}
    </div>` : "";
  return `
    <figure class="chart chart--timeline" id="chart-timeline">
      <header class="chart__header">
        <h3>${esc(title)}</h3>
        <div class="chart__tools">
          ${modeSwitch()}
          <button type="button" class="button button--ghost" data-action="play" aria-pressed="false" aria-label="${esc(t("playLabel"))}">${esc(t("play"))}</button>
          ${chartTools("timeline", title)}
        </div>
      </header>
      <div class="timeline-scroll" tabindex="0" role="region" aria-label="${esc(title)}">
        <div class="timeline">
          <div class="tl-axis" aria-hidden="true"><span>${fmt(max)}</span><span>${fmt(Math.round(max / 2))}</span><span>0</span></div>
          ${columns}
        </div>
        ${weather}
      </div>
      ${legendFor(mode, keysInUse)}
      <p class="timeline-live" id="timeline-live" aria-live="polite"></p>
      <figcaption>
        <p class="chart__summary">${esc(peak.total ? t("timelineSummary", { title, range: peak.range, n: fmt(peak.total) }) : t("summaryEmpty", { title }))}</p>
        ${notesBlock(t("timelineNote"))}
      </figcaption>
    </figure>`;
}

function togglePlay() {
  if (playTimer) {
    stopPlay();
    return;
  }
  const button = document.querySelector("[data-action='play']");
  if (!button || !playBins.length) return;
  button.setAttribute("aria-pressed", "true");
  button.textContent = t("pause");
  document.querySelector("#chart-timeline")?.classList.add("is-playing");
  let index = 0;
  const step = () => {
    if (index >= playBins.length) {
      stopPlay(true);
      return;
    }
    showBin(index);
    index += 1;
  };
  step();
  playTimer = window.setInterval(step, PLAY_INTERVAL);
}

function showBin(index) {
  const bin = playBins[index];
  for (const column of document.querySelectorAll(".tl-col")) {
    const value = Number(column.dataset.bin);
    column.classList.toggle("is-now", value === index);
    column.classList.toggle("is-future", value > index);
  }
  const top = [...bin.segments].sort((a, b) => b.value - a.value)[0];
  const live = document.querySelector("#timeline-live");
  if (live) live.textContent = t("playLive", { range: bin.range, n: fmt(bin.total), top: bin.total ? t("playTop", { label: top.label, pct: pct(top.value, bin.total) }) : "" });
}

function stopPlay(finished = false) {
  if (playTimer) window.clearInterval(playTimer);
  playTimer = 0;
  for (const element of document.querySelectorAll(".is-now, .is-future")) element.classList.remove("is-now", "is-future");
  document.querySelector("#chart-timeline")?.classList.remove("is-playing");
  const button = document.querySelector("[data-action='play']");
  if (button) {
    button.setAttribute("aria-pressed", "false");
    button.textContent = t("play");
  }
  if (finished) {
    const live = document.querySelector("#timeline-live");
    if (live) live.textContent = t("playDone");
  }
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}
