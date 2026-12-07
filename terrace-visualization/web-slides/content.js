/** Content and page order follow the supplied terrace presentation. */
const chapters = [
  {
    figure: "scope", prompt: "$ ./observe --area deck --time 18:00-24:00",
    ja: ["表紙", "柏駅東口前\nデッキ", "夜の観察記録を地図で読み解く", ""],
    en: ["Cover", "Kashiwa Station\nEast Exit Deck", "Reading nighttime observations through maps", ""],
  },
  {
    figure: "location", prompt: "$ ./research --scope deck",
    ja: ["調査範囲", "柏駅東口前のデッキに絞って観察を見る", "", ""],
    en: ["Research scope", "Observing the deck at Kashiwa Station’s East Exit", "", ""],
  },
  {
    figure: "levels", prompt: "$ ./deck --section",
    ja: ["デッキとは", "デッキはどのような場所か",
      "柏駅は大学の近くに位置する、柏市の中心的なターミナル駅である。\n東口の歩行者専用通路は「ダブルデッキ」と呼ばれている。\n本プロジェクトでは「デッキ」と記す。[1]",
      "デッキは、駅から周辺の商業施設へ向かう通路であり、待ち合わせや休憩で人が滞在する広場でもある。柏市まちづくり公社は「柏市の玄関口にふさわしい魅力ある憩いの空間づくり」[3]を掲げ、「KASHIWA W DECK」でデッキの活用を進めている。[1]"],
    en: ["What is the deck?", "What kind of place is the deck?",
      "Kashiwa Station is a central transport hub for the city and is near the university.\nThe pedestrian walkway at its East Exit is known as the Double Deck.\nThis project calls it the deck. [1]",
      "The deck connects the station to nearby shops and serves as a plaza where people meet and take breaks. Through KASHIWA W DECK, the Kashiwa Urban Development Corporation works to make the deck an inviting public space at the city’s gateway. [1][3]"],
  },
  {
    figure: "overview", prompt: "$ ./deck --views",
    ja: ["可視化画面", "三つの画面で見る",
      "空間の形、時間帯ごとの行動、記録のつながりを三つの視点から読む。", ""],
    en: ["Views", "Three views of the deck",
      "Explore the physical setting, activities by time band, and connections between observations.", ""],
  },
  {
    figure: "analysis", view: "3d", prompt: "$ ./results --view 3d",
    chart: { ja: ["青山とビックカメラの間｜スケボー／運動", "18–20時", "20–22時", "22–24時"], en: ["Skateboarding / exercise between Aoyama and Bic Camera", "18–20", "20–22", "22–24"], counts: [1, 3, 1] },
    guide: {
      ja: ["デッキの空間と雰囲気を伝える。", "3Dモデルを使用して「感情」を文字で、\n特に印象に残った「行動」をGIFで表す。", "「場所」／「感情」\n➤ 分類した場所の範囲を見る。\n➤ 「感情」と印象に残っている「行動」を見る。", "時間ごとの観察者の印象を比較する。"],
      en: ["Explore the setting and atmosphere of the deck.", "The 3D model uses text for feelings and animated figures for memorable activities.", "Places / Feelings\n➤ See the boundaries of the named areas.\n➤ See feelings and memorable activities.", "Compare the observers’ impressions across time bands."],
    },
    ja: ["3Dマップ", "通り抜ける床が、滑る場所にもなる",
      "青山とビックカメラの間では、3つの時間帯すべてにスケボー／運動の記録があった。18–20時に1件、20–22時に3件、22–24時に1件である。",
      "平らで連続した床は、歩行にも滑走にも使える。ただし、床の形が滑走場所の選択を左右したかを判断するには、他の通路の幅や通行量との比較が必要である。"],
    en: ["3D map", "A walkway can also be a place to skate",
      "Between Aoyama and Bic Camera, skateboarding or exercise was recorded in all three time bands: once at 18–20, three times at 20–22, and once at 22–24.",
      "A flat, continuous surface can serve walking and skating. Comparing it with other walkways is necessary to determine whether its shape influenced where people skated."],
  },
  {
    figure: "analysis", view: "2d", prompt: "$ ./results --view 2d",
    chart: { ja: ["ベンチ｜20–22時の人物観察", "会話タグあり", "会話タグなし"], en: ["Bench · Person observations, 20–22", "Conversation tagged", "Conversation not tagged"], counts: [18, 12] },
    guide: {
      ja: ["場所ごとに記録された行動を色で表す。", "地図をメッシュで区切り、記録された行動を色で表す。", "場所を選択\nその場所の「記録内容」「行動構成」「属性構成」\nの内訳を確認できる。", "色で時間ごとの行動の変化を確認する。\n内訳を見たいときは、場所を選ぶ。"],
      en: ["Colors show the activities recorded at each place.", "A grid divides the map into cells. Color shows the recorded activity.", "Select a place\nSee its observations, activity mix, and person attributes.", "Compare colors across time bands to see changes in activity.\nSelect a place for a breakdown."],
    },
    ja: ["2Dマップ", "ベンチの周りに、会話が生まれる",
      "20–22時、ベンチの人物観察30件のうち18件（60%）に会話のタグが付いた。通過とは別の使われ方が記録されている。",
      "座れる設備が立ち止まるきっかけとなり、会話する人が通路の脇を交流の場にしている可能性がある。確かめるには、ベンチのない場所でも同じ時間だけ観察する必要がある。"],
    en: ["2D map", "Conversation around the benches",
      "From 20 to 22, conversation was tagged in 18 of 30 person observations at the benches. Comparing locations reveals uses beyond passing through.",
      "Seating may encourage people to stop, and conversation may turn the edge of a walkway into a meeting place. Equal observation times at sites without benches would help test this."],
  },
  {
    figure: "analysis", view: "sankey", prompt: "$ ./results --view sankey",
    chart: { ja: ["青山とビックカメラの間｜滑走に関連する印象", "対象：楽しそう", "観察者：危ない"], en: ["Skating impressions between Aoyama and Bic Camera", "Subject: looked fun", "Observer: felt risky"], counts: [2, 1] },
    guide: {
      ja: ["観察記録の中で、誰の行動がどの場所や感情につながるかを読む画面である。", "「誰 → 行動 → 場所 → 感情」を左から順に並べ、記録のつながりを帯で表す。", "項目をクリックすると、関連するつながりが強調され、円グラフで内訳を確認できる。", "気になる行動や場所から帯をたどる。円グラフの割合は選んだ項目につながる記録の内訳である。"],
      en: ["Explore how people, activities, places, and feelings are connected in the observations.", "Bands connect four columns from left to right: who, activity, place, and feeling.", "Click an item to highlight its connections and see the breakdown in donut charts.", "Follow a band from an activity or place of interest. Chart percentages refer to records linked to your selection."],
    },
    ja: ["サンキー図", "同じ滑走が、楽しさにも危なさにも見える",
      "20–22時、青山とビックカメラの間の関連記録3件のうち、対象についての「楽しそう」が2件、観察者自身の「危ない」が1件であった。",
      "人の行動によって、同じ通路が遊びの場にも、注意して通る場所にも見える。「楽しそう」は本人の自己申告ではなく、「危ない」は実際の迂回や事故を示すものではない。"],
    en: ["Sankey diagram", "Skating can look both fun and risky",
      "From 20 to 22, two of three related records between Aoyama and Bic Camera described skaters as looking like they were having fun. One recorded the observer’s sense of danger.",
      "An activity can make the same walkway look inviting or risky. These impressions are neither skaters’ self-reports nor evidence of detours or accidents."],
  },
];

const placeDetails = {
  figure: "tutorial-details", view: "2d", prompt: "$ ./guide --view 2d --place",
  ja: ["2Dマップ", "2D画面 ― 場所ごとに確認", "「記録内容」「行動構成」「属性構成」の内訳を確認する。"],
  en: ["2D map", "2D map — Inspect a place", "Inspect the observations, activity mix, and person attributes for a selected place."],
  panels: [
    {
      id: "records",
      ja: ["記録", "選択した場所の観察記録を表示する。"],
      en: ["Records", "See the observations for the selected place."],
    },
    {
      id: "activity",
      ja: ["行動", "選択した場所で記録された行動を見る。\n・デッキ全体の行動構成と比較\n・時間帯ごとの行動構成を比較"],
      en: ["Activity", "See activities recorded at the selected place.\n• Compare with the whole deck\n• Compare across time bands"],
    },
    {
      id: "attributes",
      ja: ["人物属性", "性別やグループの内訳を見る。\n年代や学生などの属性ごとに、デッキ全体の同じ属性の記録のうち、選んだ場所が占める割合を確認する。"],
      en: ["Person attributes", "See the gender and group breakdown.\nFor each age group or attribute such as student, see the share of the deck’s matching records found at this place."],
    },
  ],
};

export const slides = chapters.flatMap((chapter) => {
  if (chapter.figure !== "analysis") return [chapter];
  const { view, ja, en, guide } = chapter;
  const tutorial = {
    figure: "tutorial", view, prompt: `$ ./guide --view ${view}`,
    ja: [ja[0], ({ "3d": "3D画面", "2d": "2D画面", sankey: "サンキー図" })[view], guide.ja[0]],
    en: [en[0], `How to read the ${en[0]}`, guide.en[0]],
    guideSections: { ja: guide.ja.slice(1), en: guide.en.slice(1) },
  };
  return view === "2d" ? [tutorial, placeDetails, chapter] : [tutorial, chapter];
});

export const deckSources = [
  { url: "https://kashiwa-wdeck.com/about/", ja: "KASHIWA W DECK「ABOUT」", en: "KASHIWA W DECK: About" },
  { url: "https://g.kyoto-art.ac.jp/reports/6577/", ja: "柳 久美子「日本で最初の柏駅東口ペディストリアンデッキ」", en: "Kumiko Yanagi: Kashiwa Station East Exit Pedestrian Deck" },
  { url: "https://kashiwa-wdeck.com/data/01_youryou.pdf#page=1", ja: "柏駅前デッキ利活用事業 実施要領", en: "Kashiwa Station Deck Project Guidelines" },
];

export const views = [
  { view: "3d", image: "terrace-3d.png", overviewImage: "deck-wide-3d.png", ja: ["3Dマップ", "場所の形・設備・印象"], en: ["3D map", "Setting, fixtures and impressions"] },
  { view: "2d", image: "terrace-2d.png", overviewImage: "deck-wide-2d.png", ja: ["2Dマップ", "場所と時間ごとの行動"], en: ["2D map", "Activities by place and time"] },
  { view: "sankey", image: "terrace-sankey.png", overviewImage: "deck-wide-sankey.png", ja: ["サンキー図", "誰・行動・場所・感情のつながり"], en: ["Sankey diagram", "Who, action, place and feeling"] },
];
