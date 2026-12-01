/** ファイル概要: 3D・2D・サンキー図をまたいで場所と行動の比較を案内する。 */
const STEP_MS = 18_000;
const PERIOD_LABELS = ["18–20", "20–22", "22–24"];

export function bindTerraceGuide({ guide, app, view, canvas, getAnchor, sankey, periods, selectMode }) {
  const trigger = document.querySelector("#terrace-guide-toggle");
  if (!guide) return;
  const panel = document.querySelector("#terrace-guide");
  const markerLayer = document.querySelector("#terrace-guide-markers");
  const markers = Object.entries(guide.places).flatMap(([code, name]) => {
    const anchor = getAnchor(code);
    if (!anchor) return [];
    const label = document.createElement("span");
    label.className = "terrace-guide-marker";
    label.textContent = name;
    markerLayer.append(label);
    return [{ code, anchor, label }];
  });
  const projected = markers[0]?.anchor.clone();
  const heading = panel.querySelector("h2");
  const caption = panel.querySelector(".terrace-guide-text");
  const note = panel.querySelector(".terrace-guide-note");
  const counter = panel.querySelector(".terrace-guide-step");
  const progress = panel.querySelector("progress");
  progress.max = guide.steps.length;
  const previous = panel.querySelector("[data-guide-previous]");
  const next = panel.querySelector("[data-guide-next]");
  const playback = panel.querySelector("[data-guide-playback]");
  let index = 0, timer, revision = 0, active = false, paused = false, preparing = false;

  function positionMarker() {
    if (!active || markerLayer.hidden) return;
    const codes = guide.steps[index].markers;
    const camera = view.getCamera();
    camera.updateMatrixWorld();
    for (const { code, anchor, label } of markers) {
      if (!codes?.includes(code)) { label.hidden = true; continue; }
      projected.copy(anchor).project(camera);
      label.hidden = Math.abs(projected.x) > 0.94 || Math.abs(projected.y) > 0.94 || Math.abs(projected.z) > 1;
      label.style.left = `${(projected.x + 1) * canvas.clientWidth / 2}px`;
      label.style.top = `${(1 - projected.y) * canvas.clientHeight / 2}px`;
    }
  }
  view.onRender(positionMarker);

  function schedule() {
    clearTimeout(timer);
    if (active && !paused && !preparing && !document.hidden && index < guide.steps.length - 1) {
      timer = setTimeout(() => go(index + 1), STEP_MS);
    }
  }

  async function go(step) {
    clearTimeout(timer);
    const current = ++revision;
    index = step;
    preparing = true;
    const frame = guide.steps[index];
    const period = PERIOD_LABELS[frame.period];
    counter.textContent = `${period}時 · ${frame.chapter} · ${index + 1}/${guide.steps.length}`;
    progress.value = index + 1;
    heading.textContent = frame.title;
    caption.textContent = frame.text;
    note.textContent = frame.note ?? "";
    note.hidden = !frame.note;
    previous.disabled = index === 0;
    playback.hidden = index === guide.steps.length - 1;
    next.textContent = index === guide.steps.length - 1 ? "終了" : "次へ";
    sankey.clearGuide();
    if (frame.mode !== "3d" || !frame.focus) view.clearObservationFocus();
    markerLayer.hidden = true;
    const switching = app.dataset.mapView !== frame.mode || frame.mode === "sankey" || step === 0;
    const periodChanged = periods.getSelectedPeriod() !== period;
    const periodReady = periodChanged ? periods.setPeriod(frame.period, !switching) : null;
    const modeReady = switching ? await selectMode(frame.mode) : await periodReady;
    if (!active || current !== revision) return;
    if (modeReady === false) { close(true); return; }
    if (frame.highlight) sankey.highlightPlace(...frame.highlight);
    const anchor = markers.find(({ code }) => code === frame.focus)?.anchor;
    if (anchor) view.focusObservation(anchor);
    markerLayer.hidden = !frame.markers;
    positionMarker();
    view.invalidate();
    preparing = false;
    schedule();
  }

  function close(restoreFocus = false) {
    if (!active) return;
    active = false;
    revision++;
    clearTimeout(timer);
    panel.hidden = markerLayer.hidden = true;
    app.classList.remove("is-guided");
    trigger.setAttribute("aria-expanded", "false");
    sankey.clearGuide();
    view.clearObservationFocus();
    periods.setGuided(false);
    if (restoreFocus) trigger.focus();
  }
  function start() {
    active = true;
    paused = false;
    playback.textContent = "一時停止";
    periods.setGuided(true);
    app.classList.add("is-guided");
    trigger.setAttribute("aria-expanded", "true");
    panel.hidden = false;
    go(0);
    panel.querySelector("[data-guide-close]").focus({ preventScroll: true });
  }
  trigger.hidden = false;
  trigger.addEventListener("click", () => active ? close(true) : start());
  previous.addEventListener("click", () => go(index - 1));
  next.addEventListener("click", () => index === guide.steps.length - 1 ? close(true) : go(index + 1));
  playback.addEventListener("click", () => {
    paused = !paused;
    playback.textContent = paused ? "再開" : "一時停止";
    schedule();
  });
  panel.querySelector("[data-guide-close]").addEventListener("click", () => close(true));
  canvas.addEventListener("pointerdown", () => close());
  document.addEventListener("visibilitychange", schedule);
  document.addEventListener("keydown", (event) => {
    if (active && event.key === "Escape") close(true);
  });
  return { close };
}
