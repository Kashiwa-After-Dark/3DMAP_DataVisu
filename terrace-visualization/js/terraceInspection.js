/** Connects observation details to 3D rings and 2D deck cells. */
import { Vector3 } from "three";
import { createIcons, X } from "https://cdn.jsdelivr.net/npm/lucide@0.468.0/+esm";
import { selectRingObservations } from "./ringInspectionModel.js";
import { activityText, isEnglish, placeText, recordText, ui } from "./terraceLanguage.js?v=20261215-wd-place-codes";
import { COMPARISON_PERIODS } from "./terraceComparisonModel.js?v=20261202-compare1";
import { compactPersonLabel, placeCodeForHit, splitPlaceRecords } from "./placeInsightModel.js?v=20261207-2d-period";
import { createPlaceInsights } from "./placeInsights.js?v=20261208-deck-layout";

const observationTime = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function renderObservationCard(record, showPlace) {
  const item = document.createElement("li");
  item.className = "inspection-record-card";
  if (Number.isFinite(record.time)) {
    const time = document.createElement("time");
    time.dateTime = new Date(record.time).toISOString();
    time.textContent = observationTime.format(record.time);
    item.append(time);
  }
  const fields = document.createElement("dl");
  const columns = [["人", "Who", 0, record.subject], ["行動", "Action", 1, record.activity], ["印象", "Impression", 3, record.impression]];
  if (showPlace) columns.unshift(["場所", "Where", 2, record.place]);
  for (const [label, en, stage, original] of columns) {
    const value = recordText(record, stage, original);
    const field = document.createElement("div");
    const term = document.createElement("dt");
    term.textContent = ui(label, en);
    const content = document.createElement("dd");
    content.textContent = (typeof value === "string" && value.trim()) || "—";
    content.title = content.textContent;
    if (!showPlace && stage === 0 && !record.isObject && !isEnglish()) {
      content.textContent = compactPersonLabel(content.textContent);
    }
    field.append(term, content);
    fields.append(field);
  }
  item.append(fields);
  return item;
}

export function bindTerraceInspection({ canvas, rings, activityMesh, view, allRecords = [], deckOverview }) {
  const panel = document.querySelector("#terrace-inspection");
  const title = panel.querySelector("h2");
  const caption = panel.querySelector(".inspection-caption");
  const tagList = panel.querySelector(".inspection-tag-list");
  const list = panel.querySelector("ul");
  const close = panel.querySelector("button");
  const connector = document.querySelector("#terrace-inspection-link");
  const lines = [...connector.querySelectorAll("line")], origin = connector.querySelector("circle");
  const projected = new Vector3();
  createIcons({ icons: { X }, nameAttr: "data-inspection-icon" });
  let context = null;
  let pinned = null;
  let press = null;
  const insightsRoot = document.querySelector("#terrace-place-insights");
  const comparisonPanel = document.querySelector("#terrace-compare");
  const insights = createPlaceInsights(insightsRoot, (id) => activityMesh.tagEntry(id)?.color);
  let linkedPanels = [];

  function updateConnector() {
    if (context?.mode !== "2d" || !pinned?.point || panel.hidden) return;
    const canvasRect = canvas.getBoundingClientRect();
    const overlay = connector.getBoundingClientRect();
    projected.copy(pinned.point).project(view.getCamera());
    const x = canvasRect.left + (projected.x + 1) * canvasRect.width / 2;
    const y = canvasRect.top + (1 - projected.y) * canvasRect.height / 2;
    const onScreen = Math.abs(projected.x) <= 1 && Math.abs(projected.y) <= 1 && Math.abs(projected.z) <= 1;
    let hasLink = false;
    lines.forEach((line, index) => {
      const box = linkedPanels[index]?.getBoundingClientRect();
      const cx = box ? box.left + box.width / 2 : x, cy = box ? box.top + box.height / 2 : y;
      const dx = x - cx, dy = y - cy;
      // Intersect the ray from the panel center with its border so it never crosses the text.
      const edge = box ? Math.min(box.width / (2 * Math.abs(dx)), box.height / (2 * Math.abs(dy))) : Infinity;
      const visible = onScreen && Boolean(box?.width && box.height) && edge < 1;
      line.style.display = visible ? "" : "none";
      if (!visible) return;
      hasLink = true;
      line.setAttribute("x1", x - overlay.left);
      line.setAttribute("y1", y - overlay.top);
      line.setAttribute("x2", cx + dx * edge - overlay.left);
      line.setAttribute("y2", cy + dy * edge - overlay.top);
    });
    connector.classList.toggle("is-linked", hasLink);
    origin.setAttribute("cx", x - overlay.left);
    origin.setAttribute("cy", y - overlay.top);
  }

  view.onRender(updateConnector);
  new ResizeObserver(updateConnector).observe(panel);
  panel.addEventListener("animationend", updateConnector);

  function renderPlaceList({ current, other }, period) {
    const total = current.length + other.length;
    caption.textContent = ui(`${total}件`, `${total} records`);
    list.replaceChildren();
    const section = (label) => {
      const divider = document.createElement("li");
      divider.className = "inspection-period-divider";
      divider.textContent = label;
      list.append(divider);
    };
    const label = period === null ? ui("全時間", "All times") : COMPARISON_PERIODS[period];
    section(`${label} · ${ui(`${current.length}件`, `${current.length} records`)}`);
    list.append(...current.map((record) => renderObservationCard(record, false)));
    if (other.length) {
      section(ui("選択時間帯外", "Outside the selected time band"));
      list.lastElementChild.classList.add("inspection-period-other");
      list.append(...other.map((record) => renderObservationCard(record, false)));
    }
    list.scrollTop = 0;
  }

  function show(hit, fixed = false) {
    if (!context || hit === null) { panel.hidden = true; return; }
    const { mode, records, catalog, periodIndex } = context;
    const ringView = mode === "3d";
    const detail = ringView
      ? { source: "code", records: selectRingObservations(records, hit) }
      : hit.detail;
    panel.dataset.mode = mode;
    const place = ringView ? hit.code : hit.place;
    const placeRecords = !ringView && place ? allRecords.filter(({ placeCodes }) => placeCodes.includes(place)) : detail.records;
    const recordsByPeriod = ringView ? null : splitPlaceRecords(placeRecords, periodIndex);
    const places = new Set(detail.records.map((record) => recordText(record, 2, record.place)?.trim()).filter(Boolean));
    title.textContent = ringView ? placeText(hit.code, catalog.find(({ code }) => code === hit.code)?.label ?? hit.code)
      : place ? placeText(place, catalog.find(({ code }) => code === place)?.label ?? place)
        : places.size === 1 ? places.values().next().value : ui("メッシュの観察記録", "Observations in this area");
    const tags = ringView ? [{ label: hit.label ?? "カテゴリなし", color: hit.color }]
      : [...new Map(recordsByPeriod.current.flatMap(({ activityCategories = [] }) => activityCategories)
        .map(({ id, label }) => [id, { id, ...activityMesh.tagEntry(id), label }])).values()];
    tagList.replaceChildren(...tags.map(({ id, label, color }) => {
      const chip = document.createElement("strong");
      chip.className = "inspection-tag-chip";
      chip.textContent = activityText(id, label);
      chip.style.setProperty("--inspection-tag-color", color ?? "#c8d0d5");
      return chip;
    }));
    tagList.hidden = tags.length === 0;
    caption.hidden = ringView;
    if (ringView) list.replaceChildren(...placeRecords.map((record) => renderObservationCard(record, true)));
    else {
      renderPlaceList(recordsByPeriod, periodIndex);
      insights.show({ local: placeRecords, records: allRecords, period: periodIndex, placeName: title.textContent });
      linkedPanels = [panel, ...insightsRoot.querySelectorAll("[data-place-connector]")];
    }
    panel.dataset.pinned = String(fixed);
    close.hidden = !fixed || !ringView;
    panel.hidden = false;
    updateConnector();
  }

  function clear() {
    if (pinned !== null && context?.mode === "3d") view.clearObservationFocus();
    if (pinned !== null && context?.mode === "2d") view.clearPlaceFocus();
    pinned = null;
    connector.classList.remove("is-linked");
    rings?.select(null);
    activityMesh.select(null);
    activityMesh.hover(null);
    panel.hidden = true;
    insights.hide();
    canvas.style.cursor = "";
  }

  rings?.onHover((hit) => {
    if (context?.mode !== "3d") return;
    canvas.style.cursor = hit ? "pointer" : "";
    if (pinned === null) show(hit);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (context?.mode !== "2d") return;
    const hit = event.buttons || event.pointerType === "touch" ? null
      : activityMesh.pickAt(event.clientX, event.clientY, canvas.getBoundingClientRect());
    activityMesh.hover(hit?.group ?? null, hit?.isGray);
    canvas.style.cursor = hit?.group || hit?.isGray ? "pointer" : "";
  });
  canvas.addEventListener("pointerleave", () => { activityMesh.hover(null); canvas.style.cursor = ""; });
  canvas.addEventListener("pointercancel", () => { press = null; activityMesh.hover(null); });
  canvas.addEventListener("pointerdown", (event) => {
    press = event.isPrimary && event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
  });
  canvas.addEventListener("pointerup", (event) => {
    const start = press;
    press = null;
    if (!context || (context.mode === "3d" && !rings) || !start || !event.isPrimary ||
        Math.hypot(start.x - event.clientX, start.y - event.clientY) > 5) return;
    if (context.mode === "2d" && comparisonPanel && !comparisonPanel.hidden) return;
    const { clientX, clientY } = event;
    const point = context.mode === "2d" ? new Vector3() : null;
    const meshPick = point && activityMesh.pickAt(clientX, clientY, canvas.getBoundingClientRect(), point);
    if (meshPick?.isGray && deckOverview) {
      clear();
      deckOverview.open();
      return;
    }
    if (context.mode === "2d") deckOverview?.close();
    const hit = context.mode === "3d" ? rings.hitAt(clientX, clientY)
      : meshPick?.group ?? null;
    const same = context.mode === "3d" ? hit?.code === pinned?.code && hit?.tag === pinned?.tag : hit === pinned?.id;
    if (hit === null || same) { clear(); return; }
    if (context.mode === "3d") {
      pinned = hit;
      rings.select(hit.code);
      view.focusObservation(hit.anchor);
    }
    else {
      const detail = activityMesh.detail(hit);
      pinned = { id: hit, detail, place: placeCodeForHit(detail.records), anchor: activityMesh.anchor(hit), point };
      activityMesh.select(hit);
      view.focusPlace(pinned.anchor);
    }
    show(pinned, true);
  });
  close.addEventListener("click", clear);
  canvas.addEventListener("keydown", (event) => {
    if (context?.mode !== "2d" || !deckOverview || !comparisonPanel?.hidden || !["Enter", " "].includes(event.key)) return;
    event.preventDefault();
    clear();
    deckOverview.open();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) clear();
  });
  return {
    clear,
    refreshLanguage() {
      setCanvasDescription();
      if (pinned !== null) show(pinned, true);
    },
    setContext(next) {
      const periodChanged = context?.periodIndex !== next.periodIndex;
      const modeChanged = context?.mode !== next.mode;
      if (modeChanged || (periodChanged && next.mode !== "2d")) {
        clear();
      }
      context = next;
      if (modeChanged && deckOverview) {
        if (next.mode === "2d") canvas.tabIndex = 0;
        else canvas.removeAttribute("tabindex");
        setCanvasDescription();
      }
      if (modeChanged || periodChanged) activityMesh.hover(null);
      if (!modeChanged && periodChanged && next.mode === "2d" && pinned) {
        const id = activityMesh.groupAt(pinned.anchor);
        pinned.id = pinned.place && placeCodeForHit(activityMesh.detail(id).records) === pinned.place ? id : null;
        activityMesh.select(pinned.id);
        show(pinned, true);
      }
    },
    isPinned: () => pinned !== null,
  };
  function setCanvasDescription() {
    if (!deckOverview) return;
    if (context?.mode === "2d") canvas.setAttribute("aria-description", ui("Enterキーでデッキ全体の集計を開く", "Press Enter to open the deck overview"));
    else canvas.removeAttribute("aria-description");
  }
}
