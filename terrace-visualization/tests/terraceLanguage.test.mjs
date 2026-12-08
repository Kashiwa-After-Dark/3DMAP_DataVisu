/** Tests the separation between original observations and display translations. */
import test from "node:test";
import assert from "node:assert/strict";
import { phraseTranslations } from "../js/terraceLanguage.js";
import { selectTerraceObservations } from "../js/observationModel.js";

test("normalizing a record retains English text without replacing the original", () => {
  const en = { activity: "Talking", impression: "Looks fun" };
  const { records: [record] } = selectTerraceObservations([{
    time: "2026-10-23T20:00:00+09:00", placeCodes: ["TR-05"],
    activity: "Conversation", impression: "Original impression", translations: { en },
  }], "2026-10-23");
  assert.equal(record.activity, "Conversation");
  assert.equal(record.impression, "Original impression");
  assert.deepEqual(record.translations, en);
});

test("aligns translated fragments only when both fields have the same number", () => {
  assert.deepEqual(phraseTranslations("a、b", "one, two"), [["a、b", "one, two"], ["a", "one"], ["b", "two"]]);
  assert.deepEqual(phraseTranslations("a、b", "one"), [["a、b", "one"]]);
});
