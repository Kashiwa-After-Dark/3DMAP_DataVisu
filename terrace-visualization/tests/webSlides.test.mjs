/** Tests the standalone guide and the terrace state carried across navigation. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { deckViewParams, readDeckView } from "../js/deckViewState.js";
import { deckSources, slides, views } from "../web-slides/content.js";

test("the guide preserves the terrace view, language, period and Sankey scope", () => {
  const state = { view: "sankey", lang: "en", period: 2, allTime: true, allData: true };
  assert.deepEqual(readDeckView(deckViewParams(state).toString()), state);
  assert.deepEqual(readDeckView("?view=bogus&period=99&allData=1"), {
    view: null, lang: "ja", period: null, allTime: false, allData: false,
  });
  assert.equal(deckViewParams({ ...state, view: "2d" }).has("allData"), false);
});

test("the terrace guide merges classification into the bilingual scope slide", async () => {
  const terrace = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const guide = await readFile(new URL("../web-slides/index.html", import.meta.url), "utf8");
  assert.match(terrace, /<a id="terrace-guide-toggle" href="\.\/web-slides\/"/);
  assert.match(terrace, /class="terrace-guide-tools">\s*<button id="terrace-language-toggle"[\s\S]*?<\/button>\s*<a id="terrace-guide-toggle"/);
  assert.match(terrace, /<dialog id="terrace-slides"/);
  assert.doesNotMatch(terrace, /<iframe/);
  assert.doesNotMatch(guide, /<(header|footer)\b/);
  assert.doesNotMatch(guide, /id="(?:pages|previous|next)"/);
  assert.match(guide, /<output id="page-number" aria-live="polite"/);
  assert.match(guide, /<article class="slide-page"/);
  assert.equal(slides.length, 11);
  assert.deepEqual(slides.slice(0, 4).map(({ figure }) => figure), ["scope", "location", "levels", "overview"]);
  assert.equal(slides[3].prompt, "$ ./deck --views");
  assert.deepEqual(slides.slice(4).map(({ figure, view }) => [figure, view]),
    views.flatMap(({ view }) => [
      ["tutorial", view],
      ...(view === "2d" ? [["tutorial-details", view]] : []),
      ["analysis", view],
    ]));
  for (const slide of slides.slice(4)) {
    assert.ok(slide.ja[2] && slide.en[2]);
    if (slide.figure === "tutorial-details") {
      assert.deepEqual(slide.panels.map(({ id }) => id), ["records", "activity", "attributes"]);
      assert.ok(slide.panels.every(({ ja, en }) => ja[0] && ja[1] && en[0] && en[1]));
    }
    if (slide.figure === "analysis") {
      assert.ok(slide.ja[3] && slide.en[3]);
      assert.ok(["ja", "en"].every((lang) => slide.chart[lang].length === slide.chart.counts.length + 1));
    }
  }
  assert.equal(deckSources.length, 3);
  assert.deepEqual(views.map(({ view }) => view), ["3d", "2d", "sankey"]);
  assert.match(guide, /family=Kiwi\+Maru/);
});

test("each tutorial uses two full-size captures from the live view", async () => {
  for (const { view } of views) {
    const captures = await Promise.all(["before", "after"].map((state) =>
      readFile(new URL(`../web-slides/assets/deck-tutorial-${view}-${state}.png`, import.meta.url))));
    assert.notDeepEqual(...captures);
    for (const bytes of captures) {
      assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
      assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], view === "2d" ? [1440, 810] : [1128, 852]);
    }
  }
});

test("the cover and tutorials share the PowerPoint cursor asset", async () => {
  const root = new URL("../web-slides/", import.meta.url);
  const [cursor, css, script] = await Promise.all(["assets/deck-cursor.svg", "style.css", "slides.js"]
    .map((name) => readFile(new URL(name, root), "utf8")));
  assert.match(cursor, /fill="#fff2cc".*\n.*fill="#32302d"/);
  assert.match(css, /\.dot-pointer\s*\{[^}]+deck-cursor\.svg/);
  assert.match(script, /"dot-pointer cover-pointer"/);
  assert.match(script, /"dot-pointer tutorial-pointer"/);
});

test("all six reference pictures are served as original PNG assets", async () => {
  for (const file of ["world-dots.png", "kashiwa-map.png", "station-terminal.png", ...views.map(({ image }) => image)]) {
    const bytes = await readFile(new URL(`../web-slides/assets/${file}`, import.meta.url));
    assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  }
});

test("overview screenshots are separate landscape captures matching the display frames", async () => {
  for (const { image, overviewImage } of views) {
    assert.notEqual(overviewImage, image);
    const bytes = await readFile(new URL(`../web-slides/assets/${overviewImage}`, import.meta.url));
    assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [1128, 852]);
  }
});
