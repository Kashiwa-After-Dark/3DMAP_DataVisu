/** ファイル概要: 解説が対象時間と場所の公開記録だけを数えることを確認する。 */
import assert from "node:assert/strict";
import test from "node:test";
import { buildTerraceGuide } from "../js/terraceGuideModel.js";

const place = [{ code: "TR-05", name: "ベンチ" }, { code: "TR-06", name: "テラスV字" },
  { code: "TR-09", name: "青山とビックカメラの間" }, { code: "TR-03", name: "駅前広場・駅前通路" }];
const row = (impression, more = {}) => ({
  period: 1, placeCodes: ["TR-06"], impression, activityCategories: [{ id: "filming" }], ...more,
});

test("guides all three periods and highlights the exact location and activity of each case", () => {
  const bench = row("楽しそう", { placeCodes: ["TR-05"], activityCategories: [{ id: "conversation" }] });
  const skate = (impression, period, extra = {}) => row(impression, { placeCodes: ["TR-09"], period,
    activityCategories: [{ id: "skateboard" }], ...extra });
  const speech = row("ちょっとうるさいなぁ", { placeCodes: ["TR-03"], period: 0, activityCategories: [{ id: "protest" }] });
  const records = [row("楽しそう"), row("楽しそう"), row("邪魔"), row("寒そう", { activityCategories: [] }),
    row("邪魔", { period: 0 }), row("邪魔", { placeCodes: ["TR-07"] }), row("邪魔", { isObject: true }),
    bench, skate("あぶないな", 0), skate("楽しそう", 1), skate("危ない", 1), skate("うるさい", 2),
    skate("危ない", 1, { isObject: true }), skate("危ない", 1, { placeCodes: ["TR-01"] }), speech];
  const guide = buildTerraceGuide(records, place);
  assert.deepEqual(guide.steps.map(({ mode, period }) => [mode, period]),
    [["3d", 1], ["3d", 1], ["3d", 1], ["2d", 1], ["sankey", 1], ["sankey", 2], ["sankey", 1], ["sankey", 0], ["3d", 1]]);
  assert.match(guide.steps[1].text, /18〜20時に1件、20〜22時に2件、22〜24時に1件/);
  assert.match(guide.steps[2].text, /1件のうち、会話が1件/);
  assert.match(guide.steps[4].text, /「楽しそう」1件、「危ない」1件/);
  assert.match(guide.steps[5].text, /「うるさい」1件/);
  assert.match(guide.steps[6].text, /4件のうち3件に撮影タグ/);
  assert.deepEqual(guide.steps.flatMap(({ highlight }) => highlight ? [highlight] : []),
    [["TR-09", "skateboard"], ["TR-09", "skateboard"], ["TR-06", "filming"], ["TR-03", "protest"]]);
  assert.equal(buildTerraceGuide([], place), null);
});

test("the guide still runs when one case or one matching impression is missing", () => {
  const guide = buildTerraceGuide([row("楽しそう")], place);
  assert.equal(guide.steps.filter((step) => step.highlight).length, 1);
  const filming = guide.steps.find((step) => step.highlight);
  assert.match(filming.text, /「楽しそう」1件/);
  assert.doesNotMatch(filming.text, /邪魔/);
  assert.ok(!guide.steps.some((step) => step.focus === "TR-09"));
  assert.deepEqual(guide.slides, []);
});

test("the short slides follow one place and period and distinguish impression perspectives", () => {
  const skate = (id, impression, experiencer, extra = {}) => row(impression, { id, placeCodes: ["TR-09"],
    activityCategories: [{ id: "skateboard" }], emotionAnalysis: { experiencer }, ...extra });
  const { slides } = buildTerraceGuide([
    skate(1, "楽しそう", "observed"), skate(2, "危ない", "observer"),
    skate(3, "危ない", "observer", { period: 0 }), skate(4, "楽しそう", "observer", { isObject: true }),
    row("楽しそう", { id: 5 }),
  ], place);
  assert.deepEqual(slides.map(({ mode, period }) => [mode, period]), [["3d", 1], ["2d", 1], ["sankey", 1]]);
  assert.deepEqual(slides[1].comparison, { a: "TR-09", tag: "skateboard" });
  assert.match(slides[1].text, /2件中2件、それ以外のデッキでは1件中0件/);
  assert.match(slides[2].text, /関連する2件.*「楽しそう」が1件.*「危ない」が1件/);
});
