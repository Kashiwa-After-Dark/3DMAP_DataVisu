/** ファイル概要: 2D地図の比較操作と、サンキー図への記録の受け渡しを行う。 */
import { createIcons, Crosshair, X } from "https://cdn.jsdelivr.net/npm/lucide@0.468.0/+esm";
import { activityText, placeText, ui } from "./terraceLanguage.js?v=20261215-wd-place-codes";
import { compareTerracePlaces, COMPARISON_EXAMPLES, COMPARISON_PERIODS, OTHER_PLACES } from "./terraceComparisonModel.js?v=20261202-compare1";

const element = (name, text) => {
  const node = document.createElement(name);
  if (text) node.textContent = text;
  return node;
};

export function bindTerraceComparison({ records, catalog, canvas, mesh, inspection, onTrace }) {
  const panel = document.querySelector("#terrace-compare");
  const people = records.filter((row) => !row.isObject);
  const places = catalog.filter(({ code }) => people.some(({ placeCodes }) => placeCodes.includes(code)));
  const tags = [...new Map(people.flatMap(({ activityCategories }) => activityCategories ?? []).map(({ id, label }) => [id, label]))];
  const examples = COMPARISON_EXAMPLES.filter(({ a, tag }) => people.some((row) => row.placeCodes.includes(a)
    && row.activityCategories?.some(({ id }) => id === tag)));
  let a = examples[0]?.a ?? places[0]?.code, b = OTHER_PLACES, tag = examples[0]?.tag ?? tags[0]?.[0];
  let pick = null, press, mapHint = "";
  const usable = Boolean(a && tag);

  const placeName = (code) => code === OTHER_PLACES ? ui("それ以外のデッキ", "Rest of the deck")
    : placeText(code, places.find((place) => place.code === code)?.label ?? code);
  const tagName = (id) => activityText(id, tags.find(([key]) => key === id)?.[1] ?? id);
  const button = (text, action) => {
    const control = element("button", text);
    control.type = "button";
    control.addEventListener("click", action);
    return control;
  };
  function iconButton(icon, label, action) {
    const control = button(null, action);
    control.className = "comparison-icon";
    control.setAttribute("aria-label", label);
    control.title = label;
    const image = element("i");
    image.dataset.compareIcon = icon;
    control.append(image);
    return control;
  }
  function setPick(side) {
    pick = side;
    mapHint = "";
    canvas.classList.toggle("is-comparison-picking", Boolean(side));
    for (const control of panel.querySelectorAll("[data-pick-side]")) {
      control.setAttribute("aria-pressed", String(control.dataset.pickSide === side));
    }
    renderHint();
  }
  function renderHint() {
    const hint = panel.querySelector(".comparison-hint");
    if (!hint) return;
    hint.textContent = mapHint || (pick ? ui(`地図で場所 ${pick.toUpperCase()} のマスを選択`, `Select a map cell for place ${pick.toUpperCase()}`) : "");
    hint.hidden = !hint.textContent;
  }
  function setPlace(side, code) {
    if (side === "a") {
      a = code;
      if (a === b) b = OTHER_PLACES;
    } else b = code;
  }
  function render() {
    if (panel.hidden) return;
    const focusKey = panel.contains(document.activeElement) ? document.activeElement.dataset.compareFocus : null;
    const scrollTop = panel.scrollTop;
    const header = element("header");
    const title = element("h2", ui("場所比較", "Compare places"));
    title.id = "terrace-compare-title";
    header.append(title, iconButton("x", ui("場所比較を閉じる", "Close place comparison"), hide));
    const presets = element("div");
    presets.className = "comparison-presets";
    for (const example of examples) {
      const control = button(`${placeName(example.a)} · ${tagName(example.tag)}`, () => open(example));
      control.dataset.compareFocus = `preset-${example.a}`;
      control.setAttribute("aria-pressed", String(a === example.a && b === OTHER_PLACES && tag === example.tag));
      presets.append(control);
    }
    const filters = element("div");
    filters.className = "comparison-filters";
    function picker(label, key, choices, current, change) {
      const field = element("label", label);
      const select = element("select");
      select.dataset.compareFocus = key;
      for (const [value, name] of choices) {
        const option = element("option", name);
        option.value = value;
        select.append(option);
      }
      select.value = current;
      select.addEventListener("change", () => { setPick(null); change(select.value); render(); });
      field.append(select);
      return field;
    }
    for (const side of ["a", "b"]) {
      const row = element("div");
      const codes = places.map(({ code }) => code).filter((code) => side === "a" || code !== a);
      if (side === "b") codes.unshift(OTHER_PLACES);
      const map = iconButton("crosshair", ui(`場所 ${side.toUpperCase()} を地図で選択`, `Pick place ${side.toUpperCase()} on the map`),
        () => setPick(pick === side ? null : side));
      map.dataset.pickSide = side;
      map.dataset.compareFocus = `pick-${side}`;
      map.setAttribute("aria-pressed", String(pick === side));
      row.append(picker(side.toUpperCase(), side, codes.map((code) => [code, placeName(code)]),
        side === "a" ? a : b, (code) => setPlace(side, code)), map);
      filters.append(row);
    }
    filters.append(picker(ui("行動", "Activity"), "activity", tags.map(([id]) => [id, tagName(id)]), tag, (id) => { tag = id; }));
    const hint = element("p");
    hint.className = "comparison-hint";
    hint.setAttribute("role", "status");
    const results = element("div");
    results.className = "comparison-results";
    const stats = compareTerracePlaces(people, { a, b, tag });
    const columns = [ui("全時間", "All times"), ...COMPARISON_PERIODS];
    for (const name of ["", ...columns]) results.append(element("span", name));
    for (const side of ["a", "b"]) {
      const group = stats[side], code = side === "a" ? a : b;
      results.append(element("strong", side.toUpperCase()));
      for (const [i, value] of [group, ...group.periods].entries()) {
        const { ids, total } = value;
        const ratio = total ? ids.length / total : 0;
        const count = total ? `${ids.length}/${total}` : ui("記録なし", "No records");
        const activity = tag;
        const bar = button(null, () => onTrace({
          ids: new Set(ids), tag: activity, place: code === OTHER_PLACES ? null : code,
          exclude: code === OTHER_PLACES ? a : null, period: i === 0 ? null : i - 1,
          label: () => `${placeName(code)} · ${tagName(activity)}`,
        }));
        bar.className = `comparison-bar is-${side}`;
        bar.style.setProperty("--comparison-fill", `${ratio * 100}%`);
        bar.append(element("b", count), element("small", total ? `${Math.round(ratio * 100)}%` : "–"));
        bar.setAttribute("aria-label", `${placeName(code)} · ${tagName(tag)} · ${columns[i]} · ${count}`);
        bar.dataset.compareFocus = `${side}-${i}`;
        bar.disabled = ids.length === 0;
        results.append(bar);
      }
    }
    const note = element("small", ui("分母は人物観察の記録数。通行人数ではありません。場所が重なる記録はAに含めます。",
      "Denominators count observations, not pedestrians. Records shared by both places count toward A."));
    panel.replaceChildren(header, presets, filters, hint, results, note);
    renderHint();
    createIcons({ icons: { Crosshair, X }, nameAttr: "data-compare-icon" });
    panel.scrollTop = scrollTop;
    if (focusKey) [...panel.querySelectorAll("[data-compare-focus]")].find((item) => item.dataset.compareFocus === focusKey)?.focus({ preventScroll: true });
  }
  function open(example = null) {
    if (!usable) return;
    if (example) { a = example.a; b = OTHER_PLACES; tag = example.tag; }
    inspection.clear();
    panel.hidden = false;
    setPick(null);
    render();
  }
  function hide() {
    panel.hidden = true;
    setPick(null);
    press = null;
  }
  panel.addEventListener("keydown", (event) => {
    if (event.key === "Escape") { event.stopPropagation(); if (pick) setPick(null); else hide(); }
  });
  canvas.addEventListener("pointerdown", (event) => {
    if (pick && event.isPrimary && event.button === 0) {
      press = { x: event.clientX, y: event.clientY };
      event.stopImmediatePropagation();
    }
  }, true);
  canvas.addEventListener("pointercancel", () => { press = null; });
  canvas.addEventListener("pointerup", (event) => {
    if (!pick || !press || !event.isPrimary) return;
    event.stopImmediatePropagation();
    const moved = Math.hypot(press.x - event.clientX, press.y - event.clientY);
    press = null;
    if (moved > 5) return;
    const cell = mesh.hitAt(event.clientX, event.clientY, canvas.getBoundingClientRect());
    const codes = [...new Set(mesh.detail(cell).records.flatMap(({ placeCodes }) => placeCodes))]
      .filter((code) => places.some((place) => place.code === code) && (pick !== "b" || code !== a));
    if (codes.length !== 1) {
      mapHint = codes.length ? ui("複数の場所が重なっています。選択欄から指定してください。", "Several places overlap here. Choose one from the list.")
        : ui("このマスに選べる場所の記録がありません。", "No selectable place was recorded in this cell.");
      renderHint();
      return;
    }
    setPlace(pick, codes[0]);
    setPick(null);
    render();
  }, true);
  render();
  return {
    open, hide, refreshLanguage: render,
    isOpen: () => !panel.hidden,
    show(visible) { if (!visible) hide(); },
  };
}
