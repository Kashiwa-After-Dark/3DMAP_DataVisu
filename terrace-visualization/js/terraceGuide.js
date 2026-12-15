/** ファイル概要: 3D・2D・サンキー図をまたいで場所と行動の比較を案内する。 */
import { isEnglish, placeText, ui } from "./terraceLanguage.js?v=20261215-wd-place-codes";
import { createGuideSpotlight } from "./terraceGuideSpotlight.js?v=20261203-guide-light1";
const STEP_MS = 18_000;
const PERIOD_LABELS = ["18–20", "20–22", "22–24"];

export function bindTerraceGuide({ guide, app, view, canvas, getAnchor, sankey, periods, selectMode, getComparison }) {
  const trigger = document.querySelector("#terrace-guide-toggle");
  if (!guide) return;
  const panel = document.querySelector("#terrace-guide");
  const markerLayer = document.querySelector("#terrace-guide-markers");
  const spotlightLayer = document.querySelector("#terrace-guide-spotlight");
  const spotlight = createGuideSpotlight(spotlightLayer);
  const chartRegion = document.querySelector(".sankey-scroll");
  const comparisonPanel = document.querySelector("#terrace-compare");
  const allTimeButton = document.querySelector("#sankey-all-time");
  const allDataButton = document.querySelector("#sankey-all-data");
  const markers = Object.entries(guide.places).flatMap(([code, name]) => {
    const anchor = getAnchor(code);
    if (!anchor) return [];
    const label = document.createElement("span");
    label.className = "terrace-guide-marker";
    label.textContent = placeText(code, name);
    markerLayer.append(label);
    return [{ code, anchor, label }];
  });
  const projected = markers[0]?.anchor.clone();
  const heading = panel.querySelector("h2");
  const caption = panel.querySelector(".terrace-guide-text");
  const note = panel.querySelector(".terrace-guide-note");
  const counter = panel.querySelector(".terrace-guide-step");
  const progress = panel.querySelector("progress");
  const previous = panel.querySelector("[data-guide-previous]");
  const next = panel.querySelector("[data-guide-next]");
  const playback = panel.querySelector("[data-guide-playback]");
  const detail = panel.querySelector("[data-guide-detail]");
  let steps = guide.steps, slides = false;
  let index = 0, timer, revision = 0, active = false, paused = false, preparing = false;

  function positionGuide() {
    if (!active || preparing) return;
    const frame = steps[index];
    const points = [], panels = [];
    if (!markerLayer.hidden) {
      const camera = view.getCamera();
      camera.updateMatrixWorld();
      const { clientWidth: width, clientHeight: height } = canvas;
      const wideLight = frame.mode === "3d" ? 1.18 : 1;
      const radius = Math.max(38, Math.min(frame.focus ? 145 : 104, Math.min(width, height) * (frame.focus ? 0.22 : 0.15))) * wideLight;
      for (const { code, anchor, label } of markers) {
        if (!frame.markers?.includes(code)) { label.hidden = true; continue; }
        projected.copy(anchor).project(camera);
        const cx = (projected.x + 1) * width / 2;
        const cy = (1 - projected.y) * height / 2;
        label.hidden = Math.abs(projected.x) > 0.94 || Math.abs(projected.y) > 0.94 || Math.abs(projected.z) > 1;
        if (label.hidden) continue;
        label.style.left = `${cx}px`;
        label.style.top = `${cy}px`;
        if (!frame.focus || frame.focus === code) points.push({ cx: Math.round(cx), cy: Math.round(cy), r: Math.round(radius) });
      }
    }
    if (frame.comparison) panels.push(comparisonPanel);
    if (frame.mode === "sankey") panels.push(chartRegion.querySelector(".sankey-chart"));
    if (frame.allTime) panels.push(allTimeButton);
    if (frame.allData) panels.push(allDataButton);
    spotlight.show(points, panels);
  }
  view.onRender(positionGuide);
  const spotlightResize = new ResizeObserver(positionGuide);
  for (const target of [app, chartRegion, comparisonPanel, allTimeButton, allDataButton]) spotlightResize.observe(target);

  function schedule() {
    clearTimeout(timer);
    if (active && !slides && !paused && !preparing && !document.hidden && index < steps.length - 1) {
      timer = setTimeout(() => go(index + 1), STEP_MS);
    }
  }

  function refreshLanguage() {
    for (const { code, label } of markers) label.textContent = placeText(code, guide.places[code]);
    const frame = steps[index];
    const [chapter, title, text, qualification] = isEnglish() ? frame.en : [frame.chapter, frame.title, frame.text, frame.note];
    const period = frame.allTime ? "18–24" : PERIOD_LABELS[frame.period];
    counter.textContent = `${ui(`${period}時`, period)} · ${chapter} · ${index + 1}/${steps.length}`;
    heading.textContent = title;
    caption.textContent = text;
    note.textContent = qualification ?? "";
    note.hidden = !qualification;
    next.textContent = index === steps.length - 1 ? (slides ? ui("デッキを探索する", "Explore the deck") : ui("終了", "Finish")) : ui("次へ", "Next");
    previous.textContent = ui("戻る", "Back");
    detail.textContent = ui("詳しい解説", "Full guide");
    panel.querySelector("[data-guide-close]").textContent = ui("閉じる", "Close");
    playback.textContent = paused ? ui("再開", "Resume") : ui("一時停止", "Pause");
  }

  async function go(step) {
    clearTimeout(timer);
    const current = ++revision;
    index = step;
    preparing = true;
    spotlight.hide();
    const frame = steps[index];
    refreshLanguage();
    progress.value = index + 1;
    previous.disabled = index === 0;
    playback.hidden = slides || index === steps.length - 1;
    detail.hidden = !slides || !guide.steps.length || index !== steps.length - 1;
    sankey.clearGuide();
    if (!frame.comparison) getComparison()?.hide();
    if (frame.mode !== "3d" || !frame.focus) view.clearObservationFocus();
    markerLayer.hidden = true;
    const switching = app.dataset.mapView !== frame.mode || frame.mode === "sankey" || step === 0;
    const periodReady = periods.setSankeyScope({ period: frame.period, allTime: frame.allTime, allData: frame.allData }, !switching);
    const modeReady = switching ? await selectMode(frame.mode) : await periodReady;
    if (!active || current !== revision) return;
    if (modeReady === false) { close(true); return; }
    if (frame.comparison) getComparison()?.open(frame.comparison);
    if (frame.highlight) sankey.highlightPlace(...frame.highlight);
    const anchor = markers.find(({ code }) => code === frame.focus)?.anchor;
    if (anchor) view.focusObservation(anchor);
    markerLayer.hidden = !frame.markers;
    preparing = false;
    positionGuide();
    view.invalidate();
    schedule();
  }

  function close(restoreFocus = false) {
    if (!active) return;
    active = false;
    revision++;
    clearTimeout(timer);
    panel.hidden = markerLayer.hidden = true;
    spotlight.hide();
    app.classList.remove("is-guided", "is-slide-guide");
    chartRegion.inert = false;
    comparisonPanel.inert = false;
    trigger.setAttribute("aria-expanded", "false");
    sankey.clearGuide();
    if (steps[index].comparison) getComparison()?.hide();
    if (app.dataset.mapView === "3d") view.reset();
    else view.clearObservationFocus();
    periods.setGuided(false);
    if (restoreFocus) trigger.focus();
  }
  function start(detailed = false) {
    if (active) close();
    slides = !detailed && Boolean(guide.slides?.length);
    steps = slides ? guide.slides : guide.steps;
    progress.max = steps.length;
    active = true;
    paused = false;
    periods.setGuided(true);
    app.classList.add("is-guided");
    app.classList.toggle("is-slide-guide", slides);
    chartRegion.inert = slides;
    comparisonPanel.inert = slides;
    trigger.setAttribute("aria-expanded", "true");
    panel.hidden = false;
    go(0);
    panel.querySelector("[data-guide-close]").focus({ preventScroll: true });
  }
  trigger.hidden = false;
  refreshLanguage();
  trigger.addEventListener("click", () => active ? close(true) : start());
  previous.addEventListener("click", () => go(index - 1));
  next.addEventListener("click", () => {
    if (index < steps.length - 1) return go(index + 1);
    close(true);
    if (slides) selectMode("3d");
  });
  detail.addEventListener("click", () => start(true));
  playback.addEventListener("click", () => {
    paused = !paused;
    refreshLanguage();
    schedule();
  });
  panel.querySelector("[data-guide-close]").addEventListener("click", () => close(true));
  // Restore the normal camera before map controls start a new gesture.
  canvas.addEventListener("pointerdown", () => {
    if (app.dataset.mapView === "3d") close();
  }, { capture: true });
  canvas.addEventListener("pointerdown", () => close());
  document.addEventListener("visibilitychange", schedule);
  document.addEventListener("keydown", (event) => {
    if (!active) return;
    if (event.key === "Escape") close(true);
    if (!slides || event.target.closest("select, input, textarea")) return;
    if (event.key === "ArrowLeft" && index > 0) { event.preventDefault(); go(index - 1); }
    if (event.key === "ArrowRight" && index < steps.length - 1) { event.preventDefault(); go(index + 1); }
  });
  return {
    close, refreshLanguage,
    refreshHighlight() {
      const highlight = steps[index].highlight;
      if (active && highlight) sankey.highlightPlace(...highlight);
    },
  };
}
