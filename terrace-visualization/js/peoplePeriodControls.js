/**
 * ファイル概要: 10月23日の観察記録を3時間帯に分け、人型デモの表示と再生を操作する。
 */
import { createIcons, Play, Pause } from "https://cdn.jsdelivr.net/npm/lucide@0.468.0/+esm";
import { filterTerraceObservations } from "./observationModel.js?v=20261215-wd-place-codes";
import { advancePeriodPlayback, PERIOD_DURATION_MS, timelineObservationCounts } from "./periodPlayback.js?v=20261208-deck-intervals";
import { buildPlaceCatalog } from "./placeSummaryModel.js";
import { ui } from "./terraceLanguage.js?v=20261215-wd-place-codes";

const PERIODS = ["18–20", "20–22", "22–24"];

export function bindPeoplePeriodControls({ people, impressionCloud, placePins, getOverhead = () => null, sankey, records, catalog, surveyRecords,
  onDetailsProgress = () => {}, onManualChange = () => {} }) {
  const timeline = document.querySelector(".people-period-control");
  const buttons = [...timeline.querySelectorAll("[data-people-period]")];
  const pause = timeline.querySelector("#people-demo-pause");
  const minimize = timeline.querySelector("#deck-timeline-minimize");
  const track = timeline.querySelector("#deck-timeline-track");
  const current = timeline.querySelector(".deck-timeline-current");
  const allTimeButton = document.querySelector("#sankey-all-time");
  const mapAllTimeButton = document.querySelector("#map-all-time");
  const allDataButton = document.querySelector("#sankey-all-data");
  const placeLevelButton = document.querySelector("#sankey-place-level");
  let selectedPeriod = 0;
  let elapsed = 0;
  let lastFrame = null;
  let paused = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let chartPaused = true;
  let allTime = false;
  let mapAllTime = false;
  let allData = true;
  let groupPlaces = true;
  let surveyCatalog;
  let mode = "3d";
  let peoplePeriod = null;
  let cloudLanguageDirty = false;
  let meshPeriod = null;
  let chartPeriod = null;
  let chartReady;
  let guided = false;
  const terraceCounts = timelineObservationCounts(records);
  const chartCounts = timelineObservationCounts(records, { peopleOnly: true });
  let surveyCounts;
  let renderedCounts;
  let minimized = false;
  const isAllTime = () => mode === "2d" ? mapAllTime : mode === "sankey" && allTime;
  const isPaused = () => isAllTime() || (mode === "sankey" ? chartPaused : paused);

  function renderCounts() {
    const data = mode !== "sankey" ? terraceCounts : !(groupPlaces || allData) ? chartCounts
      : (surveyCounts ??= timelineObservationCounts(surveyRecords, { peopleOnly: true }));
    if (data === renderedCounts) return;
    renderedCounts = data;
    const timeLabel = (minutes) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
    const countLabel = (count) => ui(`${count}件`, `${count} records`);
    buttons.forEach((button, index) => {
      const count = button.querySelector(".deck-timeline-count");
      count.textContent = ui(`${data.totals[index]}件`, String(data.totals[index]));
      button.setAttribute("aria-label", `${PERIODS[index]} · ${countLabel(data.totals[index])}`);
      const bars = data.bins[index].map((amount, slot) => {
        const bar = document.createElement("span");
        const start = (18 + 2 * index) * 60 + slot * 10;
        bar.title = `${timeLabel(start)}–${timeLabel(start + 10)} · ${countLabel(amount)}`;
        bar.style.setProperty("--bin-height", `${amount / data.maximum * 100}%`);
        if (amount) bar.className = "has-records";
        return bar;
      });
      button.querySelector(".deck-timeline-bins").replaceChildren(...bars);
    });
  }

  function renderMode(initial = false) {
    const overhead = getOverhead();
    overhead?.mesh.setVisible(mode === "2d");
    const selected = filterTerraceObservations(records, String(selectedPeriod));
    const mapPeriod = mode === "2d" && mapAllTime ? null : selectedPeriod;
    const mapRecords = mapPeriod === null ? records : selected;
    if (mode === "2d" && overhead && meshPeriod !== (mapPeriod ?? "all")) {
      overhead.mesh.update(mapRecords);
      meshPeriod = mapPeriod ?? "all";
    }
    overhead?.inspection.setContext({ mode, periodIndex: mapPeriod, records: mapRecords, catalog });
    if (mode === "sankey") {
      const showAllAreas = groupPlaces || allData;
      const period = `${allData}:${groupPlaces}:${allTime ? "all" : selectedPeriod}`;
      if (chartPeriod !== period) {
        const scopeRecords = showAllAreas ? surveyRecords : records;
        const chartRecords = allTime ? scopeRecords : showAllAreas
          ? filterTerraceObservations(scopeRecords, String(selectedPeriod)) : selected;
        const chartCatalog = showAllAreas ? (surveyCatalog ??= buildPlaceCatalog(surveyRecords)) : catalog;
        chartReady = sankey.update(chartRecords, chartCatalog, { includeAllPlaces: showAllAreas, allTime, groupPlaces });
        chartPeriod = period;
      }
      return chartReady;
    } else if (mode === "3d" && (peoplePeriod !== selectedPeriod || cloudLanguageDirty)) {
      if (peoplePeriod !== selectedPeriod) {
        people.update(selected, catalog);
        peoplePeriod = selectedPeriod;
      }
      cloudLanguageDirty = false;
      const textReady = impressionCloud.update(selected);
      if (!initial) return textReady;
      let images = 0, fonts = 0, imageStatus = "";
      const report = () => onDetailsProgress(0.2 + images * 0.5 + fonts * 0.2,
        [imageStatus, fonts ? "文字の準備完了" : "文字を準備中"].filter(Boolean).join("・"));
      report();
      return Promise.all([
        textReady.then(() => { fonts = 1; report(); }),
        people.waitForTextures((done, total) => {
          images = total ? done / total : 1;
          imageStatus = total ? `人物イラスト ${done}/${total}` : "";
          report();
        }),
      ]);
    }
  }

  function renderProgress() {
    const fill = isAllTime() ? 0 : elapsed / PERIOD_DURATION_MS * 100;
    timeline.style.setProperty("--period-progress", `${fill.toFixed(2)}%`);
  }

  function renderMinimize() {
    const label = minimized ? ui("タイムラインを展開", "Expand timeline") : ui("タイムラインを最小化", "Minimize timeline");
    minimize.setAttribute("aria-label", label);
    minimize.setAttribute("aria-expanded", String(!minimized));
    minimize.title = label;
    timeline.classList.toggle("is-minimized", minimized);
    track.hidden = minimized;
    current.hidden = !minimized;
    current.textContent = isAllTime() ? "18–24" : PERIODS[selectedPeriod];
  }

  function renderPeriod(render = true, initial = false) {
    renderCounts();
    renderMinimize();
    const full = isAllTime();
    timeline.classList.toggle("is-all-time", full);
    buttons.forEach((button, index) => button.setAttribute("aria-pressed", String(!full && index === selectedPeriod)));
    mapAllTimeButton.setAttribute("aria-pressed", String(mapAllTime));
    allTimeButton.setAttribute("aria-pressed", String(allTime));
    renderPlaceControls();
    pause.disabled = full;
    renderProgress();
    if (render) return renderMode(initial);
  }

  function renderPlaceControls() {
    allDataButton.hidden = groupPlaces;
    allDataButton.textContent = !groupPlaces && allData ? ui("デッキに絞る", "Deck only") : ui("全エリア", "All areas");
    placeLevelButton.textContent = groupPlaces ? ui("エリア表記", "Area labels") : ui("場所表記", "Place labels");
    placeLevelButton.setAttribute("aria-label", groupPlaces
      ? ui("特定の場所ごとに表示", "Show specific places")
      : ui("場所をエリア単位で表示", "Group places by area"));
    placeLevelButton.setAttribute("aria-pressed", String(groupPlaces));
  }

  function renderPause() {
    const label = isPaused() ? ui("時間帯の自動送りを再開", "Resume time playback") : ui("時間帯の自動送りを一時停止", "Pause time playback");
    pause.setAttribute("aria-label", label);
    pause.title = label;
    pause.innerHTML = `<i data-period-icon="${isPaused() ? "play" : "pause"}"></i>`;
    createIcons({ icons: { Play, Pause }, nameAttr: "data-period-icon", attrs: { "stroke-width": 1.7 } });
  }

  function setPeriod(index, render = true) {
    if (mode === "2d") mapAllTime = false;
    renderPause();
    return setSankeyScope({ period: index, allData, allTime: false }, render);
  }
  function setMapAllTime(value, render = true) {
    mapAllTime = value;
    elapsed = 0;
    lastFrame = null;
    renderPause();
    return renderPeriod(render);
  }
  mapAllTimeButton.addEventListener("click", () => {
    onManualChange();
    setMapAllTime(!mapAllTime);
  });
  function setSankeyScope({ period = selectedPeriod, allTime: time = false, allData: data = false }, render = true) {
    const changed = allTime !== time;
    allTime = time;
    allData = data;
    selectedPeriod = period;
    elapsed = 0;
    lastFrame = null;
    if (changed) renderPause();
    return renderPeriod(render);
  }
  buttons.forEach((button, index) => button.addEventListener("click", () => {
    onManualChange();
    setPeriod(index);
  }));
  allTimeButton.addEventListener("click", () => {
    onManualChange();
    setSankeyScope({ allTime: !allTime, allData });
  });
  allDataButton.addEventListener("click", () => {
    onManualChange();
    setSankeyScope({ allTime, allData: !allData });
  });
  placeLevelButton.addEventListener("click", () => {
    onManualChange();
    groupPlaces = !groupPlaces;
    renderPeriod();
  });
  pause.addEventListener("click", () => {
    onManualChange();
    if (mode === "sankey") chartPaused = !chartPaused;
    else paused = !paused;
    lastFrame = null;
    renderPause();
  });
  minimize.addEventListener("click", () => {
    minimized = !minimized;
    renderMinimize();
  });
  renderMinimize();
  renderPause();
  timeline.hidden = false;
  document.addEventListener("visibilitychange", () => { lastFrame = null; });
  pause.disabled = false;

  return {
    refreshLanguage() {
      renderedCounts = null;
      renderCounts();
      renderMinimize();
      mapAllTimeButton.textContent = ui("全時間", "All times");
      renderPlaceControls();
      renderPause();
      if (mode === "3d") void impressionCloud.update(filterTerraceObservations(records, String(selectedPeriod)));
      else cloudLanguageDirty = true;
      getOverhead()?.refreshLanguage();
      chartPeriod = null;
      if (mode === "sankey") return renderMode();
    },
    animate(now) {
      if (guided || isPaused() || getOverhead()?.inspection.isPinned() || getOverhead()?.comparison.isOpen()
          || getOverhead()?.deckOverview.isOpen()
          || (mode === "sankey" && sankey.hasSelection()) || document.hidden) {
        lastFrame = null;
        return false;
      }
      const next = advancePeriodPlayback(selectedPeriod, elapsed, lastFrame === null ? 0 : now - lastFrame, PERIODS.length);
      lastFrame = now;
      elapsed = next.elapsed;
      if (next.period !== selectedPeriod) {
        selectedPeriod = next.period;
        renderPeriod();
      } else renderProgress();
      return false;
    },
    setMode(next, initial = false) {
      mode = next;
      getOverhead()?.comparison.show(mode === "2d");
      if (mode !== "2d") getOverhead()?.deckOverview.close();
      if (mode !== "sankey") allTime = allData = false;
      lastFrame = null;
      sankey.show(mode === "sankey");
      renderPause();
      people?.setVisible(mode === "3d");
      placePins?.setVisible(mode === "3d");
      return renderPeriod(true, initial);
    },
    setPeriod,
    setSankeyScope,
    setGuided(value) {
      guided = value;
      placePins.setGuided(value);
      lastFrame = null;
      if (value && allData) {
        allData = false;
        renderPeriod(false);
      }
    },
    setMapAllTime,
    getSelectedPeriod() { return isAllTime() ? "全時間" : PERIODS[selectedPeriod]; },
    getDeckScope() { return { period: selectedPeriod, allTime: isAllTime(), allData }; },
    resetPlaybackClock() { lastFrame = null; },
  };
}
