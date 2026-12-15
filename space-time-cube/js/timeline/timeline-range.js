/** Keeps the selected time window separate from the moving playback cursor. */
export function createTimelineRange({ endSlider, startSlider, selection, onChange }) {
  const shell = endSlider.closest(".time-track-shell");
  let cursor = 0;

  const start = () => Number(startSlider.value);
  const end = () => Number(endSlider.value);
  const clampCursor = (seconds) => Math.max(start(), Math.min(end(), seconds));
  const isActive = () => start() > Number(startSlider.min) || end() < Number(endSlider.max);

  function sync() {
    const minimum = Number(startSlider.min);
    const span = Math.max(Number(endSlider.max) - minimum, 1);
    const width = endSlider.clientWidth;
    selection.style.left = `${endSlider.offsetLeft + width * (start() - minimum) / span}px`;
    selection.style.width = `${width * (end() - start()) / span}px`;
    shell.classList.add("is-range-active");
    shell.classList.toggle("is-range-origin-start", start() === end());
    startSlider.setAttribute("aria-valuetext", formatOffset(start()));
    endSlider.setAttribute("aria-valuetext", formatOffset(end()));
  }

  function updateWindow(handle) {
    if (start() > end()) handle.value = handle === startSlider ? endSlider.value : startSlider.value;
    cursor = end();
    sync();
    onChange?.({ start: start(), end: end() });
  }

  startSlider.addEventListener("input", () => updateWindow(startSlider));
  endSlider.addEventListener("input", () => updateWindow(endSlider));
  window.addEventListener("resize", sync);

  const setCursor = (seconds) => { cursor = clampCursor(seconds); };
  return {
    configureWindow(first, last) {
      startSlider.value = String(first);
      endSlider.value = String(last);
      cursor = first;
      sync();
    },
    setMax(max) {
      startSlider.max = endSlider.max = String(max);
    },
    getWindowEnd: end,
    getEndSeconds: () => cursor,
    getStartSeconds: start,
    isActive,
    setEnd: setCursor,
    setPlaybackPosition: setCursor,
    beginPlayback() {
      if (cursor >= end()) cursor = start();
      return { offset: cursor, max: end() };
    },
    resetPlayback() {
      cursor = start();
      return cursor;
    },
  };
}

function formatOffset(seconds) {
  const minutes = 18 * 60 + Math.floor(seconds / 60);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}
