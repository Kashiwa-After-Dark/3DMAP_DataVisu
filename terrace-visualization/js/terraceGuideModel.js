/** ファイル概要: テラスの観察記録から、人と場所の相互作用をたどる解説を組み立てる。 */
const BENCH = "TR-05", V = "TR-06", SKATE = "TR-09", SPEECH = "TR-03";
const MID = 1;

export function buildTerraceGuide(records, catalog) {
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

  const steps = [{ mode: "3d", period: MID, chapter: "研究の問い", markers: compared,
    title: "場所が行動を支え、行動が場所を変える",
    text: "駅前デッキは移動するための道であると同時に、座る、滑る、撮る場所にもなります。設備や空間ができることを変え、そこで始まった行動が、周りの人にとっての場所の意味を変える。観察記録から、その両方向をたどります。" }];

  if (compared.includes(SKATE)) steps.push({ mode: "3d", period: MID, chapter: "場所から人へ", focus: SKATE, markers: [SKATE],
    title: "スケボーは、通路を滑る場所に変える",
    text: `${names[SKATE]}では、スケボー／運動の記録が18〜20時に${skateCounts[0]}件、20〜22時に${skateCounts[1]}件、22〜24時に${skateCounts[2]}件。平らで連続した床は、通行にも滑走にも使えます。`,
    note: "床の形が滑る場所の選択を支えた、という仮説です。他の通路と幅や通行量を比べないと、ここが選ばれた理由までは分かりません。" });

  if (compared.includes(BENCH)) steps.push({ mode: "3d", period: MID, chapter: "場所から人へ", focus: BENCH, markers: [BENCH],
    title: "ベンチがあると、通過だけではなくなる？",
    text: `${names[BENCH]}の人物観察${bench.length}件のうち、会話が${talk.length}件。座れる設備が立ち止まるきっかけになり、会話する人がいることで、通路の脇が待ち合わせや交流の場所に見えてくるかもしれません。`,
    note: "座れる設備の効果を調べるには、ベンチのない場所でも同じ時間だけ観察し、立ち止まった割合を比べます。" });

  if (compared.length > 1) steps.push({ mode: "2d", period: MID, chapter: "場所の使われ方", markers: compared,
    title: "同じデッキの中で、違う使い方が隣り合う",
    text: `${[compared.includes(SKATE) && `${names[SKATE]}のスケボー`, compared.includes(BENCH) && `${names[BENCH]}の会話`, compared.includes(V) && `${names[V]}の撮影`].filter(Boolean).join("、")}。真上から見ると、違う行動が近い範囲で起きていることが分かります。`,
    note: "色は行動の記録を場所コードや座標で割り当てたものです。滑った軌跡や、別々の行動が同時に起きた証拠ではありません。" });

  if (compared.includes(SKATE)) {
    const reactions = impressions(skating, [["楽しそう", /^楽しそう$/u], ["危ない", /危ない|あぶない/u]]);
    steps.push({ mode: "sankey", period: MID, chapter: "人から場所へ", highlight: [SKATE, "skateboard"],
      title: "スケボーは、楽しさにも危なさにも見える",
      text: `${names[SKATE]}のスケボー／運動の${skating.length}件を強調しています。${reactions ? `印象欄には${reactions}。` : ""}滑る人がいることで、通路が遊びの場に見える一方、通る側には進路を気にする場所になるかもしれません。`,
      note: "印象欄の記述は、滑った本人の気持ちや、通行者が実際に避けたことを示すものではありません。" });
    if (lateSkating.length) {
      const noise = impressions(lateSkating, [["うるさい", /うるさ/u]]);
      steps.push({ mode: "sankey", period: 2, chapter: "時間で見え方を比べる", highlight: [SKATE, "skateboard"],
        title: "同じ場所を、22〜24時の記録から見る",
        text: `${names[SKATE]}のスケボー／運動はこの時間帯に${lateSkating.length}件。${noise ? `印象欄に${noise}がありました。` : ""}床の形が同じでも、周りの音や通る人の状況が違えば、同じ行動の受け取られ方も変わるかもしれません。`,
        note: "記録が少ないため、夜が深まるほど印象が悪くなるとは言えません。別の日にも同じ場所・時間帯を比べる必要があります。" });
    }
  }

  if (compared.includes(V)) {
    const reactions = impressions(filming, [["楽しそう", /^楽しそう$/u], ["邪魔", /^邪魔$/u]]);
    steps.push({ mode: "sankey", period: MID, chapter: "別の行動と比べる", highlight: [V, "filming"],
      title: "V字は、通り道にも撮影の場にもなる",
      text: `${names[V]}では人物観察${local(V).length}件のうち${filming.length}件に撮影タグが付きました。${reactions ? `印象欄には${reactions}。` : ""}撮る人に都合のよい立ち位置と、通る人が歩きたい線が重なるかに注目できます。`,
      note: "撮影位置と通行の変化は、この記録だけでは確認できません。何を背景に撮り、どこに人が立ったかを次に測ります。" });
  }

  if (hasSpeech) {
    const noise = impressions(speech, [["うるさい／うるさいなぁ", /うるさ/u]]);
    steps.push({ mode: "sankey", period: 0, chapter: "音が場所を変える", highlight: [SPEECH, "protest"],
      title: "駅前では、声も場所の使われ方を変える",
      text: `${names[SPEECH]}で抗議活動タグが付いた記録は${speech.length}件。${noise ? `印象欄には${noise}。` : ""}人が通る場所だから声を届けられ、声が届くことで、通り過ぎるだけの場所が立ち止まって聞く場所になる可能性もあります。`,
      note: "声が届いた範囲や、立ち止まった人数は未計測です。記録された感想だけで、活動全体への評価はできません。" });
  }

  steps.push({ mode: "3d", period: MID, chapter: "次の調査", markers: compared,
    title: "「場所から人へ」と「人から場所へ」を別々に測る",
    text: "場所の影響は、床の幅や座れる設備の違う場所で、同じ時間帯に通過と滞在を比べる。行動の影響は、滑走や撮影がある時とない時で、迂回・立ち止まり・音がどう変わるかを測る。これを複数日で繰り返します。",
    note: "観察記録の件数は人数ではありません。実際の動きと、利用者・通行者それぞれの印象は分けて記録します。" });
  const places = Object.fromEntries([...compared, ...(hasSpeech ? [SPEECH] : [])].map((code) => [code, names[code]]));
  return { places, steps };
}
