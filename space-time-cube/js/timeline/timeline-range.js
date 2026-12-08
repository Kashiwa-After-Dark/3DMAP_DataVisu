/**
 * ファイル概要: タイムラインの表示範囲、再生範囲、目盛りを管理する。
 */
import { renderSegmentClock } from "./segment-clock.js";

export function createTimelineRange({
  endSlider,
  startSlider,
  selection,
  onChange,
}) {
  const shell = endSlider.closest(".time-track-shell");
  let active = false;
  let dragState = null;
  let playbackPlan = null;
  let replayPlan = null;
  let limits = null;
  let windowRange = null;
  const clock = document.getElementById("range-clock");
  renderSegmentClock(document.getElementById("clock-start"), "18:00");
  renderSegmentClock(document.getElementById("clock-end"), "24:00");
  function setWindow(start, end) {
    windowRange = { start, end };
    for (const [key, value] of Object.entries(windowRange)) {
      const minutes = 18 * 60 + Math.floor(value / 60);
      renderSegmentClock(document.getElementById("clock-" + key),
        String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0"));
    }
  }
  function adjustClock(button) {
    if (!limits || !button) return;
    const { start, end } = windowRange;
    const delta = Number(button.value);
    if (button.dataset.clock === "reset") setWindow(limits.start, limits.end);
    else if (button.dataset.clock === "start") setWindow(Math.min(end, Math.max(limits.start, start + delta)), end);
    else if (button.dataset.clock === "end") setWindow(start, Math.max(start, Math.min(limits.end, end + delta)));
    else return;
    if (windowRange.start === start && windowRange.end === end) return;
    setEnd(windowRange.end);
    notify();
  }
  let repeatTimer;
  let heldPointer = null;
  let repeated = false;
  function stopClockRepeat() {
    clearTimeout(repeatTimer);
    heldPointer = null;
  }
  clock?.addEventListener("pointerdown", (event) => {
    const button = event.target.closest('button[data-clock="start"], button[data-clock="end"]');
    if (!button || event.button !== 0 || !event.isPrimary) return;
    stopClockRepeat();
    repeated = false;
    heldPointer = event.pointerId;
    button.setPointerCapture(event.pointerId);
    function repeat() {
      repeated = true;
      adjustClock(button);
      repeatTimer = setTimeout(repeat, 60);
    }
    repeatTimer = setTimeout(repeat, 250);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    clock?.addEventListener(type, (event) => {
      if (event.pointerId === heldPointer) stopClockRepeat();
    });
  }
  window.addEventListener("blur", stopClockRepeat);
  clock?.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-clock]");
    if (repeated && event.detail !== 0 && button?.dataset.clock !== "reset") return;
    adjustClock(button);
  });
  const selectedHandles = new Set();

  endSlider.addEventListener("pointerdown", (event) => toggleHandleSelection(event, "end"));
  startSlider.addEventListener("pointerdown", (event) => toggleHandleSelection(event, "start"));
  endSlider.addEventListener("dblclick", toggleRange);
  startSlider.addEventListener("dblclick", toggleRange);
  selection.addEventListener("dblclick", disableRange);
  selection.addEventListener("pointerdown", startSelectionDrag);
  selection.addEventListener("pointermove", moveSelectionDrag);
  selection.addEventListener("pointerup", endSelectionDrag);
  selection.addEventListener("pointercancel", endSelectionDrag);
  window.addEventListener("resize", sync);
  endSlider.addEventListener("input", () => {
    if (windowRange) {
      setEnd(Number(endSlider.value));
      notify();
      return;
    }
    if (active && Number(endSlider.value) < Number(startSlider.value)) {
      startSlider.value = endSlider.value;
    }
    sync();
    notify();
  });
  startSlider.addEventListener("input", () => {
    if (Number(startSlider.value) > Number(endSlider.value)) {
      startSlider.value = endSlider.value;
    }
    sync();
    notify();
  });

  function toggleRange(event) {
    if (windowRange) return;
    event.preventDefault();
    if (active) {
      disableRange(event);
      return;
    }
    active = true;
    startSlider.hidden = false;
    const min = Number(endSlider.min || 0);
    const max = Number(endSlider.max || 0);
    const initialWidth = Math.min(10 * 60, Math.max(max - min, 0));
    const currentEnd = Number(endSlider.value);
    if (currentEnd - min >= initialWidth) {
      startSlider.value = String(currentEnd - initialWidth);
    } else {
      startSlider.value = String(min);
      endSlider.value = String(Math.min(max, min + initialWidth));
    }
    shell.classList.add("is-range-active");
    sync();
    notify();
  }

  function disableRange(event) {
    event?.preventDefault();
    if (!active) return;
    endSelectionDrag();
    active = false;
    selectedHandles.clear();
    startSlider.value = endSlider.value;
    startSlider.hidden = true;
    shell.classList.remove("is-range-active", "is-range-origin-start");
    sync();
    notify();
  }

  function toggleHandleSelection(event, handle) {
    if (!active || !event.shiftKey) return;
    event.preventDefault();
    event.stopPropagation();
    if (selectedHandles.size === 2) {
      selectedHandles.clear();
      selectedHandles.add(handle);
    } else if (selectedHandles.has(handle)) {
      selectedHandles.add(handle === "start" ? "end" : "start");
    } else {
      selectedHandles.add(handle);
    }
    playbackPlan = null;
    replayPlan = null;
    sync();
  }

  function startSelectionDrag(event) {
    if (!active || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const start = Number(startSlider.value);
    const end = Number(endSlider.value);
    dragState = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      start,
      end,
      trackWidth: Math.max(endSlider.clientWidth, 1),
    };
    selection.setPointerCapture(event.pointerId);
    selection.classList.add("is-dragging");
  }

  function moveSelectionDrag(event) {
    if (!dragState || event.pointerId !== dragState.pointerId) return;
    event.preventDefault();
    const min = Number(endSlider.min || 0);
    const max = Number(endSlider.max || 0);
    const step = Math.max(Number(endSlider.step || 1), 1);
    const duration = dragState.end - dragState.start;
    const secondsPerPixel = (max - min) / dragState.trackWidth;
    const rawStart = dragState.start + (event.clientX - dragState.clientX) * secondsPerPixel;
    const clampedStart = Math.min(Math.max(rawStart, min), max - duration);
    const nextStart = Math.min(
      max - duration,
      min + Math.round((clampedStart - min) / step) * step,
    );
    startSlider.value = String(nextStart);
    endSlider.value = String(nextStart + duration);
    sync();
    notify();
  }

  function endSelectionDrag(event) {
    if (!dragState || (event && event.pointerId !== dragState.pointerId)) return;
    if (selection.hasPointerCapture?.(dragState.pointerId)) {
      selection.releasePointerCapture(dragState.pointerId);
    }
    dragState = null;
    selection.classList.remove("is-dragging");
  }

  function setMax(max) {
    startSlider.max = String(max);
    sync();
  }

  function setEnd(seconds) {
    playbackPlan = null;
    replayPlan = null;
    endSlider.value = String(windowRange ? Math.min(windowRange.end, Math.max(windowRange.start, seconds)) : seconds);
    if (active && Number(startSlider.value) > Number(endSlider.value)) {
      startSlider.value = endSlider.value;
    }
    sync();
  }

  function beginPlayback() {
    if (windowRange) {
      const cursor = Number(endSlider.value);
      const offset = cursor >= windowRange.end ? windowRange.start : cursor;
      endSlider.value = String(offset);
      return { offset, max: windowRange.end };
    }
    const start = Number(startSlider.value);
    const end = Number(endSlider.value);
    const max = Number(endSlider.max || 0);
    const moveStart = active && selectedHandles.has("start");
    const moveEnd = selectedHandles.has("end") || (!moveStart && !selectedHandles.has("end"));
    const explicitSelection = moveStart || selectedHandles.has("end");
    const offset = moveStart && !moveEnd ? start : end;
    const maxDelta = moveStart && !moveEnd ? end - start : max - end;
    playbackPlan = {
      start,
      end,
      moveStart,
      moveEnd,
      offset,
      max: offset + Math.max(0, maxDelta),
      explicitSelection,
    };
    replayPlan = { ...playbackPlan };
    return { offset: playbackPlan.offset, max: playbackPlan.max };
  }

  function setPlaybackPosition(position) {
    if (windowRange) {
      endSlider.value = String(Math.min(windowRange.end, Math.max(windowRange.start, position)));
      sync();
      return;
    }
    if (!playbackPlan) beginPlayback();
    const delta = Math.min(
      Math.max(Number(position) - playbackPlan.offset, 0),
      playbackPlan.max - playbackPlan.offset,
    );
    if (playbackPlan.moveStart) startSlider.value = String(playbackPlan.start + delta);
    if (playbackPlan.moveEnd) endSlider.value = String(playbackPlan.end + delta);
    sync();
  }

  function resetPlayback() {
    if (windowRange) {
      setEnd(windowRange.start);
      return windowRange.start;
    }
    const min = Number(endSlider.min || 0);
    if (replayPlan?.explicitSelection) {
      startSlider.value = String(replayPlan.start);
      endSlider.value = String(replayPlan.end);
    } else {
      startSlider.value = String(min);
      endSlider.value = String(min);
    }
    playbackPlan = null;
    replayPlan = null;
    sync();
    return Number(endSlider.value);
  }

  function endPlayback({ preserveReplay = false } = {}) {
    playbackPlan = null;
    if (!preserveReplay) replayPlan = null;
  }

  function getStartSeconds() {
    if (windowRange) return windowRange.start;
    return active ? Number(startSlider.value) : Number(endSlider.min || 0);
  }

  function sync() {
    const min = Number(endSlider.min || 0);
    const max = Number(endSlider.max || 0);
    const span = Math.max(max - min, 1);
    const start = getStartSeconds();
    const end = Number(endSlider.value);
    const startPercent = ((start - min) / span) * 100;
    const endPercent = ((end - min) / span) * 100;
    const trackLeft = endSlider.offsetLeft;
    const trackWidth = endSlider.clientWidth;
    selection.style.left = `${trackLeft + trackWidth * (startPercent / 100)}px`;
    selection.style.width = `${trackWidth * (Math.max(0, endPercent - startPercent) / 100)}px`;
    shell.classList.toggle("is-range-origin-start", active && start === min && start === end);
    selection.title = active ? "ドラッグで選択範囲を移動・ダブルクリックで解除" : "";
    startSlider.title = active ? "SHIFT+クリックで再生対象・ダブルクリックで範囲解除" : "";
    endSlider.title = active
      ? "SHIFT+クリックで再生対象・ダブルクリックで範囲解除"
      : "ダブルクリックで範囲選択";
    syncHandleSelection();
    startSlider.setAttribute("aria-valuetext", `範囲開始 ${formatOffset(start)}`);
    endSlider.setAttribute(
      "aria-valuetext",
      active ? `範囲終了 ${formatOffset(end)}` : `表示時刻 ${formatOffset(end)}`,
    );
  }

  function syncHandleSelection() {
    startSlider.classList.toggle("is-playback-selected", active && selectedHandles.has("start"));
    endSlider.classList.toggle("is-playback-selected", active && selectedHandles.has("end"));
    startSlider.setAttribute("aria-selected", String(active && selectedHandles.has("start")));
    endSlider.setAttribute("aria-selected", String(active && selectedHandles.has("end")));
  }

  function notify() {
    onChange?.({
      active,
      start: getStartSeconds(),
      end: Number(endSlider.value),
    });
  }

  return {
    configureWindow(start, end) {
      limits = { start, end };
      setWindow(start, end);
    },
    getWindowEnd: () => windowRange?.end ?? Number(endSlider.max),
    beginPlayback,
    endPlayback,
    getEndSeconds: () => Number(endSlider.value),
    getStartSeconds,
    isActive: () => active,
    resetPlayback,
    setEnd,
    setMax,
    setPlaybackPosition,
    sync,
  };
}

function formatOffset(seconds) {
  const totalMinutes = Math.round(Number(seconds) / 60);
  const hour = 18 + Math.floor(totalMinutes / 60);
  const minute = totalMinutes % 60;
  return `${String(hour % 24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}
