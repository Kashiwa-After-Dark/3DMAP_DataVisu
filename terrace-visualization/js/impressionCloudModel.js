/** Groups saved observer impressions by authored terrace area. */
import { storedEmotionId } from "../../backend/storedEmotion.js";

export const IMPRESSION_COLORS = Object.freeze({
  positive: "#f5aa84",
  neutral: "#badb73",
  ambivalent: "#8bd894",
  negative: "#85aedc",
  unknown: "#8e969a",
});

function savedPolarity(record) {
  const analysis = record.emotionAnalysis;
  if (analysis?.outcome === "emotion" && !analysis.needsReview &&
    (analysis.polarity === "ambivalent" || analysis.polarity === "neutral")) return analysis.polarity;
  return storedEmotionId(record) ?? "unknown";
}

export function summarizePlaceImpressions(records, codes, limit = 7) {
  const groups = new Map();
  for (const record of records) {
    const { placeCodes, impression } = record;
    if (typeof impression !== "string") continue;
    const phrases = new Set(impression.split(/[、。！？\n]+/u).map((phrase) => phrase.trim()).filter(Boolean));
    const polarity = savedPolarity(record);
    for (const code of new Set(placeCodes)) {
      if (!codes.has(code) || !phrases.size) continue;
      if (!groups.has(code)) groups.set(code, new Map());
      const words = groups.get(code);
      for (const text of phrases) {
        if (!words.has(text)) words.set(text, { text, count: 0, polarities: new Map() });
        const word = words.get(text);
        word.count++;
        if (polarity !== "unknown") word.polarities.set(polarity, (word.polarities.get(polarity) ?? 0) + 1);
      }
    }
  }
  return new Map([...groups].map(([code, words]) => [code,
    [...words.values()].sort((a, b) => b.count - a.count || a.text.length - b.text.length || a.text.localeCompare(b.text, "ja"))
      .slice(0, limit).map(({ text, count, polarities }) => {
        const ranked = [...polarities].sort((a, b) => b[1] - a[1]);
        const [first, second] = ranked;
        return { text, count, polarity: first && first[1] !== second?.[1] ? first[0] : "unknown" };
      }),
  ]));
}
