/** Tests the standalone guide and the terrace state carried across navigation. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { deckViewParams, readDeckView } from "../js/deckViewState.js";
import { slides } from "../web-slides/content.js";

test("the guide preserves the terrace view, language, period and Sankey scope", () => {
  const state = { view: "sankey", lang: "en", period: 2, allTime: true, allData: true };
  assert.deepEqual(readDeckView(deckViewParams(state).toString()), state);
  assert.deepEqual(readDeckView("?view=bogus&period=99&allData=1"), {
    view: null, lang: "ja", period: null, allTime: false, allData: false,
  });
  assert.equal(deckViewParams({ ...state, view: "2d" }).has("allData"), false);
});

test("the terrace guide links to eight standalone bilingual slides", async () => {
  const terrace = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const guide = await readFile(new URL("../web-slides/index.html", import.meta.url), "utf8");
  assert.match(terrace, /<a id="terrace-guide-toggle" href="\.\/web-slides\/"/);
  assert.match(terrace, /class="terrace-guide-tools">\s*<button id="terrace-language-toggle"[\s\S]*?<\/button>\s*<a id="terrace-guide-toggle"/);
  assert.match(terrace, /<dialog id="terrace-slides"/);
  assert.doesNotMatch(terrace, /<iframe/);
  assert.doesNotMatch(guide, /<(header|footer)\b/);
  assert.equal(slides.length, 8);
  assert.ok(slides.every((slide) => slide.ja.length === 4 && slide.en.length === 4));
  assert.deepEqual(slides.map(({ view }) => view).filter(Boolean), ["3d", "2d", "sankey"]);
  assert.deepEqual(slides.at(-1).steps.map(({ view }) => view), ["3d", "2d", "sankey"]);
});
