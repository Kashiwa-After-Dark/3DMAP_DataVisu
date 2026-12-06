/** ファイル概要: テラスの観察記録から、人と場所の相互作用をたどる解説を組み立てる。 */
import { compareTerracePlaces, COMPARISON_EXAMPLES, impressionPerspective } from "./terraceComparisonModel.js?v=20261202-compare1";
const BENCH = "TR-05", V = "TR-06", SKATE = "TR-09", SPEECH = "TR-03";
const MID = 1;

export function buildTerraceGuide(records, catalog, surveyRecords = null) {
  const names = Object.fromEntries(catalog.map(({ code, name }) => [code, name]));
  const local = (code, period = MID) => records.filter((record) =>
    !record.isObject && record.period === period && record.placeCodes.includes(code));
  const tagged = (rows, id) => rows.filter((record) => record.activityCategories?.some((tag) => tag.id === id));
  const impressions = (rows, examples) => examples.flatMap(([label, pattern]) => {
    const count = rows.filter(({ impression }) => typeof impression === "string" && pattern.test(impression.trim())).length;
    return count ? [`「${label}」${count}件`] : [];
  }).join("、");

  const skateCounts = [0, MID, 2].map((period) => tagged(local(SKATE, period), "skateboard").length);
  const skating = tagged(local(SKATE), "skateboard");
  const lateSkating = tagged(local(SKATE, 2), "skateboard");
  const bench = local(BENCH), talk = tagged(bench, "conversation");
  const filming = tagged(local(V), "filming");
  const speech = tagged(local(SPEECH, 0), "protest");
  const compared = [skating.length && SKATE, talk.length && BENCH, filming.length && V].filter((code) => code && names[code]);
  const hasSpeech = speech.length && names[SPEECH];
  if (!compared.length && !hasSpeech) return null;
  const primary = COMPARISON_EXAMPLES.find(({ a }) => compared.includes(a));

  const steps = [{ mode: "3d", period: MID, chapter: "研究の問い", markers: compared, focus: primary?.a,
    en: ["Research question", "Places shape behavior, and behavior reshapes places",
      "The station deck is not just a walkway. It is also a place to sit, skate, and film. Its layout makes those activities possible, and the activities change how people around them see the deck."],
    title: "場所が行動を支え、行動が場所を変える",
    text: "駅前デッキは移動するための道であると同時に、座る、滑る、撮る場所にもなります。設備や空間ができることを変え、そこで始まった行動が、周りの人にとっての場所の意味を変える。観察記録から、その両方向をたどります。" }];

  if (compared.includes(SKATE)) steps.push({ mode: "3d", period: MID, chapter: "場所から人へ", focus: SKATE, markers: [SKATE],
    en: ["From place to people", "Skateboarding turns a walkway into a place to skate",
      `Between Aoyama and Bic Camera, skateboarding or exercise was recorded ${skateCounts[0]} times from 18–20, ${skateCounts[1]} from 20–22, and ${skateCounts[2]} from 22–24. A flat, continuous surface can serve both walking and skating.`,
      "That is a hypothesis. To test it, compare the width and foot traffic of this area with other walkways."],
    title: "スケボーは、通路を滑る場所に変える",
    text: `${names[SKATE]}では、スケボー／運動の記録が18〜20時に${skateCounts[0]}件、20〜22時に${skateCounts[1]}件、22〜24時に${skateCounts[2]}件。平らで連続した床は、通行にも滑走にも使えます。`,
    note: "床の形が滑る場所の選択を支えた、という仮説です。他の通路と幅や通行量を比べないと、ここが選ばれた理由までは分かりません。" });

  if (compared.includes(BENCH)) steps.push({ mode: "3d", period: MID, chapter: "場所から人へ", focus: BENCH, markers: [BENCH],
    en: ["From place to people", "Does a bench turn a walkway into a place to stay?",
      `Conversation appeared in ${talk.length} of ${bench.length} observations at the bench. Seating may encourage people to stop, and those conversations may make the walkway feel like a meeting place.`,
      "Compare the share of people who stop with and without benches, using equal observation times."],
    title: "ベンチがあると、通過だけではなくなる？",
    text: `${names[BENCH]}の人物観察${bench.length}件のうち、会話が${talk.length}件。座れる設備が立ち止まるきっかけになり、会話する人がいることで、通路の脇が待ち合わせや交流の場所に見えてくるかもしれません。`,
    note: "座れる設備の効果を調べるには、ベンチのない場所でも同じ時間だけ観察し、立ち止まった割合を比べます。" });

  if (primary) {
    const { a, b } = compareTerracePlaces(records, primary);
    const ratio = ({ ids, total }) => `${ids.length}/${total}`;
    const [ja, en] = primary.a === V ? ["撮影", "filming"] : primary.a === BENCH ? ["会話", "conversation"] : ["スケボー／運動", "skateboarding or exercise"];
    steps.push({ mode: "2d", period: MID, chapter: "場所比較", markers: compared, comparison: primary,
      en: ["Compare places", `Is this where ${en} stands out?`,
        `The selected activity appears in ${ratio(a)} observations at place A and ${ratio(b)} on the rest of the deck. The three time columns show whether that pattern persists. Select a bar to see the observations behind it.`,
        "A higher share of observations does not necessarily mean more people did it. Compare both the numerator and the denominator."],
      title: `${names[primary.a]}で「${ja}」は目立つ？`,
      text: `場所Aは${ratio(a)}件、デッキのそれ以外は${ratio(b)}件。3つの時間帯を並べると、この傾向がいつ見られるかも追えます。棒を選ぶと、該当する記録をサンキー図で読めます。`,
      note: "人数や通行量の割合ではありません。割合が高くても、分母が小さい場合は慎重に読みます。" });
  }

  if (compared.includes(SKATE)) {
    const reactions = impressions(skating, [["楽しそう", /^楽しそう$/u], ["危ない", /危ない|あぶない/u]]);
    steps.push({ mode: "sankey", period: MID, chapter: "人から場所へ", highlight: [SKATE, "skateboard"],
      en: ["From people to place", "Skateboarding can look fun and risky",
        `The diagram highlights ${skating.length} records tagged as skateboarding or exercise. The same walkway can look like a place to play or a place where passing pedestrians need to watch their step.`,
        "These impressions do not tell us how the skaters felt or whether passersby actually changed their route."],
      title: "スケボーは、楽しさにも危なさにも見える",
      text: `${names[SKATE]}のスケボー／運動の${skating.length}件を強調しています。${reactions ? `印象欄には${reactions}。` : ""}滑る人がいることで、通路が遊びの場に見える一方、通る側には進路を気にする場所になるかもしれません。`,
      note: "印象欄の記述は、滑った本人の気持ちや、通行者が実際に避けたことを示すものではありません。" });
    if (lateSkating.length) {
      const noise = impressions(lateSkating, [["うるさい", /うるさ/u]]);
      steps.push({ mode: "sankey", period: 2, chapter: "時間で見え方を比べる", highlight: [SKATE, "skateboard"],
        en: ["Compare by time", "The same place from 22:00 to midnight",
          `There are ${lateSkating.length} records tagged as skateboarding or exercise in this period. Even when the layout stays the same, sound and foot traffic may change how people perceive the activity.`,
          "This is too small a sample to conclude that impressions get worse later at night. Compare the same places and times on other days."],
        title: "同じ場所を、22〜24時の記録から見る",
        text: `${names[SKATE]}のスケボー／運動はこの時間帯に${lateSkating.length}件。${noise ? `印象欄に${noise}がありました。` : ""}床の形が同じでも、周りの音や通る人の状況が違えば、同じ行動の受け取られ方も変わるかもしれません。`,
        note: "記録が少ないため、夜が深まるほど印象が悪くなるとは言えません。別の日にも同じ場所・時間帯を比べる必要があります。" });
    }
  }

  if (compared.includes(V)) {
    const reactions = impressions(filming, [["楽しそう", /^楽しそう$/u], ["邪魔", /^邪魔$/u]]);
    steps.push({ mode: "sankey", period: MID, chapter: "別の行動と比べる", highlight: [V, "filming"],
      en: ["Compare another activity", "The V-shaped terrace is both a route and a filming spot",
        `Filming was tagged in ${filming.length} of ${local(V).length} records here. Compare where people stand to film with the paths others take through the terrace.`,
        "These observations alone do not show whether people changed their route. A next step is to record filming positions and pedestrian paths."],
      title: "V字は、通り道にも撮影の場にもなる",
      text: `${names[V]}では人物観察${local(V).length}件のうち${filming.length}件に撮影タグが付きました。${reactions ? `印象欄には${reactions}。` : ""}撮る人に都合のよい立ち位置と、通る人が歩きたい線が重なるかに注目できます。`,
      note: "撮影位置と通行の変化は、この記録だけでは確認できません。何を背景に撮り、どこに人が立ったかを次に測ります。" });
  }

  if (hasSpeech) {
    const noise = impressions(speech, [["うるさい／うるさいなぁ", /うるさ/u]]);
    steps.push({ mode: "sankey", period: 0, chapter: "音が場所を変える", highlight: [SPEECH, "protest"],
      en: ["Sound changes a place", "Voices can change how people use the station plaza",
        `There are ${speech.length} records tagged as protest. A busy route provides an audience, and people who would otherwise pass through may stop to listen.`,
        "We did not measure how far the voices carried or how many people stopped. The recorded impressions are not an evaluation of the protest itself."],
      title: "駅前では、声も場所の使われ方を変える",
      text: `${names[SPEECH]}で抗議活動タグが付いた記録は${speech.length}件。${noise ? `印象欄には${noise}。` : ""}人が通る場所だから声を届けられ、声が届くことで、通り過ぎるだけの場所が立ち止まって聞く場所になる可能性もあります。`,
      note: "声が届いた範囲や、立ち止まった人数は未計測です。記録された感想だけで、活動全体への評価はできません。" });
  }

  if (surveyRecords && records.length) {
    const deckCount = records.filter(({ isObject }) => !isObject).length;
    const slotCount = records.filter(({ period, isObject }) => period === MID && !isObject).length;
    const deckIds = new Set(records.map(({ id }) => id));
    const outside = surveyRecords.filter(({ id }) => !deckIds.has(id)).length;
    const objects = surveyRecords.filter(({ isObject }) => isObject).length;
    steps.push({ mode: "sankey", period: MID, allTime: true, chapter: "時間の範囲",
      en: ["Time scope", "All times keeps the same places",
        `The 20–22 view has ${slotCount} terrace person observations. All times brings together ${deckCount}. It still excludes records outside the deck.`,
        "For differences between time periods, read the three columns in the place comparison rather than the combined diagram."],
      title: "「全時間」は、場所を変えずに時間を広げる",
      text: `20–22時のデッキの人物観察${slotCount}件から、全時間の${deckCount}件に切り替えました。デッキ外の記録はまだ含めていません。`,
      note: "時間による違いは、合計の図よりも場所比較の3つの時間列で確かめやすくなります。" });
    steps.push({ mode: "sankey", period: MID, allTime: true, allData: true, chapter: "場所と記録の範囲",
      en: ["Place and record scope", "All data adds context beyond the deck",
        `The full survey has ${surveyRecords.length} records. ${outside} are outside the deck selection, and ${objects} are object records. The diagram groups similar paths; selecting a group still opens the original records.`,
        "Not all places were observed for the same amount of time. Use this view for context, not as a ranking of foot traffic."],
      title: "「すべてのデータ」は、デッキの外まで広げる",
      text: `対象日の調査全体${surveyRecords.length}件を表示しました。デッキ表示の対象外は${outside}件、物の記録は全体で${objects}件です。図は同じ経路をまとめますが、選ぶと元の記録を読めます。`,
      note: "場所によって観察条件が違うので、件数の差をそのまま人通りの差としては読みません。" });
  }

  steps.push({ mode: "3d", period: MID, chapter: "次の調査", markers: compared,
    en: ["Next steps", "Measure the two directions separately",
      "To study the effect of place, compare walking and stopping at places with different widths and seating. To study the effect of behavior, measure changes in routes, stops, and sound with and without skating or filming. Repeat on several days.",
      "Records are not headcounts. Record actual movements separately from the impressions of people using and passing through the space."],
    title: "「場所から人へ」と「人から場所へ」を別々に測る",
    text: "場所の影響は、床の幅や座れる設備の違う場所で、同じ時間帯に通過と滞在を比べる。行動の影響は、滑走や撮影がある時とない時で、迂回・立ち止まり・音がどう変わるかを測る。これを複数日で繰り返します。",
    note: "観察記録の件数は人数ではありません。実際の動きと、利用者・通行者それぞれの印象は分けて記録します。" });
  const places = Object.fromEntries([...compared, ...(hasSpeech ? [SPEECH] : [])].map((code) => [code, names[code]]));
  const slides = [];
  if (compared.includes(SKATE)) {
    const comparison = { a: SKATE, tag: "skateboard" };
    const { a, b } = compareTerracePlaces(records, comparison);
    const localSlot = a.periods[MID], restSlot = b.periods[MID];
    const fun = skating.filter((row) => impressionPerspective(row) === "observed" && /^(楽しそう|たのしそう)$/u.test(row.impression?.trim())).length;
    const risk = skating.filter((row) => impressionPerspective(row) === "observer" && /危ない|あぶない/u.test(row.impression)).length;
    slides.push(
      { mode: "3d", period: MID, markers: [SKATE], focus: SKATE, chapter: "場所を見る",
        title: "この通路は、通るだけの場所？",
        text: `${names[SKATE]}。駅へ向かう人が通る床が、スケートボードで滑る場所にもなっていました。`,
        note: "人型とドットの道は模式表示です。観察対象者の実測軌跡ではありません。",
        en: ["Look at the place", "Is this walkway only for passing through?", "Between Aoyama and Bic Camera, the same deck used by people heading to the station was also used for skateboarding.", "The figures and dotted routes are illustrative, not measured paths."] },
      { mode: "2d", period: MID, markers: [SKATE], focus: SKATE, comparison, chapter: "場所を比べる",
        title: "滑走の記録は、どこにあった？",
        text: `この場所では${localSlot.total}件中${localSlot.ids.length}件、それ以外のデッキでは${restSlot.total}件中${restSlot.ids.length}件に「スケボー／運動」のタグが付きました。`,
        note: "20〜22時の人物観察記録の比較です。通行人数や利用率を示す値ではありません。",
        en: ["Compare places", "Where was skating recorded?", `${localSlot.ids.length} of ${localSlot.total} observations here and ${restSlot.ids.length} of ${restSlot.total} on the rest of the deck were tagged skateboarding or exercise.`, "These are 20:00–22:00 observation records, not pedestrian counts or usage rates."] },
      { mode: "sankey", period: MID, highlight: [SKATE, "skateboard"], chapter: "印象を読む",
        title: "同じ行動でも、どう見えた？",
        text: fun && risk ? `関連する${skating.length}件のうち、対象についての「楽しそう」が${fun}件、観察者自身の「危ない」が${risk}件。同じ通路でも、遊びの場にも、注意して通る場所にも見えます。`
          : `関連する${skating.length}件を強調しています。場所と行動から、記録された印象をたどれます。`,
        note: "「楽しそう」は本人の自己申告ではなく、「危ない」は実際に迂回したことを示すものではありません。",
        en: ["Read impressions", "How did the same activity come across?", fun && risk
          ? `Of ${skating.length} records, ${fun} described the skaters as looking like they were having fun and ${risk} recorded the observer's sense of danger. The same walkway can look like a place to play or a place to pass with care.`
          : `The diagram highlights ${skating.length} records linking the activity, place, and recorded impressions.`, "These descriptions are not skaters' self-reports or evidence that pedestrians changed course."] },
    );
  }
  return { places, steps, slides };
}
