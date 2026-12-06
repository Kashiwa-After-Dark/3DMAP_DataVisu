/**
 * ファイル概要: 10月23日の観察記録を3時間帯に分け、人型デモの表示と再生を操作する。
 */
import { createIcons, Play, Pause } from "https://cdn.jsdelivr.net/npm/lucide@0.468.0/+esm";
import { filterTerraceObservations } from "./observationModel.js?v=20261123-ring-categories1";
import { advancePeriodPlayback, PERIOD_DURATION_MS } from "./periodPlayback.js";
import { buildPlaceCatalog } from "./placeSummaryModel.js";
import { ui } from "./terraceLanguage.js?v=20261202-language1";

const PERIODS = ["18–20", "20–22", "22–24"];

export function bindPeoplePeriodControls({ people, impressionCloud, getOverhead, sankey, records, catalog, surveyRecords,
  onDetailsProgress = () => {}, onManualChange = () => {} }) {
  const dial = document.querySelector(".people-period-control");
  const buttons = [...dial.querySelectorAll("[data-people-period]")];
  const arcs = buttons.map((button) => button.querySelector(".period-arc-progress"));
  const current = dial.querySelector("#selected-people-period");
  const pause = dial.querySelector("#people-demo-pause");
  const allTimeButton = document.querySelector("#sankey-all-time");
  const allDataButton = document.querySelector("#sankey-all-data");
  let selectedPeriod = 0;
  let elapsed = 0;
  let lastFrame = null;
  let paused = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let chartPaused = true;
  let allTime = false;
  let allData = false;
  let surveyCatalog;
  let mode = "3d";
  let peoplePeriod = null;
  let cloudLanguageDirty = false;
  let meshPeriod = null;
  let chartPeriod = null;
  let chartReady;
  let guided = false;
  const isPaused = () => mode === "sankey" ? chartPaused || allTime : paused;

  function renderMode(initial = false) {
    const overhead = getOverhead();
    overhead?.mesh.setVisible(mode === "2d");
    const selected = filterTerraceObservations(records, String(selectedPeriod));
    if (mode === "2d" && overhead && meshPeriod !== selectedPeriod) {
      overhead.mesh.update(selected);
      meshPeriod = selectedPeriod;
    }
    overhead?.inspection.setContext({ mode, periodIndex: selectedPeriod, records: selected, catalog });
    if (mode === "sankey") {
      const period = `${allData}:${allTime ? "all" : selectedPeriod}`;
      if (chartPeriod !== period) {
        const scopeRecords = allData ? surveyRecords : records;
        const chartRecords = allTime ? scopeRecords : allData
          ? filterTerraceObservations(scopeRecords, String(selectedPeriod)) : selected;
        const chartCatalog = allData ? (surveyCatalog ??= buildPlaceCatalog(surveyRecords)) : catalog;
        chartReady = sankey.update(chartRecords, chartCatalog, { includeAllPlaces: allData, allTime });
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
    const fill = allTime ? 0 : elapsed / PERIOD_DURATION_MS * 100;
    arcs[selectedPeriod].setAttribute("stroke-dasharray", `${fill.toFixed(2)} 100`);
    arcs[selectedPeriod].setAttribute("opacity", fill > 0 ? "1" : "0");
  }

  function renderPeriod(render = true, initial = false) {
    current.textContent = allTime ? "18–24" : PERIODS[selectedPeriod];
    buttons.forEach((button, index) => button.setAttribute("aria-pressed", String(!allTime && index === selectedPeriod)));
    allTimeButton.setAttribute("aria-pressed", String(allTime));
    allDataButton.setAttribute("aria-pressed", String(allData));
    pause.disabled = allTime;
    renderProgress();
    if (render) return renderMode(initial);
  }

  function renderPause() {
    const label = isPaused() ? ui("時間帯の自動送りを再開", "Resume time playback") : ui("時間帯の自動送りを一時停止", "Pause time playback");
    pause.setAttribute("aria-label", label);
    pause.title = label;
    pause.innerHTML = `<i data-period-icon="${isPaused() ? "play" : "pause"}"></i>`;
    createIcons({ icons: { Play, Pause }, nameAttr: "data-period-icon", attrs: { "stroke-width": 1.7 } });
  }

  function setPeriod(index, render = true) {
    return setSankeyScope({ period: index, allData, allTime: false }, render);
  }
  function setSankeyScope({ period = selectedPeriod, allTime: time = false, allData: data = false }, render = true) {
    arcs[selectedPeriod].setAttribute("opacity", "0");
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
  pause.addEventListener("click", () => {
    onManualChange();
    if (mode === "sankey") chartPaused = !chartPaused;
    else paused = !paused;
    lastFrame = null;
    renderPause();
  });
  renderPause();
  dial.hidden = false;
  document.addEventListener("visibilitychange", () => { lastFrame = null; });
  pause.disabled = false;

  return {
    refreshLanguage() {
      renderPause();
      if (mode === "3d") void impressionCloud.update(filterTerraceObservations(records, String(selectedPeriod)));
      else cloudLanguageDirty = true;
      getOverhead()?.refreshLanguage();
      chartPeriod = null;
      if (mode === "sankey") return renderMode();
    },
    animate(now) {
      if (guided || isPaused() || getOverhead()?.inspection.isPinned() || getOverhead()?.comparison.isOpen()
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
      if (mode !== "sankey") allTime = allData = false;
      lastFrame = null;
      sankey.show(mode === "sankey");
      renderPause();
      people.setVisible(mode === "3d");
      impressionCloud.setVisible(mode === "3d");
      return renderPeriod(true, initial);
    },
    setPeriod,
    setSankeyScope,
    setGuided(value) {
      guided = value;
      lastFrame = null;
      if (value && allData) {
        allData = false;
        renderPeriod(false);
      }
    },
    getSelectedPeriod() { return allTime ? "全時間" : PERIODS[selectedPeriod]; },
  };
}
