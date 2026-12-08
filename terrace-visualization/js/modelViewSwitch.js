/** ファイル概要: ガラス風の縦型スイッチで3Dと真上2Dを切り替える。 */
import { createIcons, Box, Map, GitFork, ChartNoAxesCombined, BookOpen } from "https://cdn.jsdelivr.net/npm/lucide@0.468.0/+esm";

export function bindModelViewSwitch(setMode, onManualChange = () => {}) {
  createIcons({ icons: { Box, Map, GitFork, ChartNoAxesCombined, BookOpen }, nameAttr: "data-view-icon", attrs: { "stroke-width": 1.5 } });
  const root = document.querySelector(".model-view-switch");
  const buttons = [...root.querySelectorAll("[data-map-view]")];
  function select(mode) {
    const index = buttons.findIndex((button) => button.dataset.mapView === mode);
    if (index < 0) return;
    for (const [i, item] of buttons.entries()) item.setAttribute("aria-pressed", String(i === index));
    root.style.setProperty("--selected-row", index);
    return setMode(mode);
  }
  for (const [index, button] of buttons.entries()) {
    button.addEventListener("click", () => {
      onManualChange();
      select(button.dataset.mapView);
    });
    button.addEventListener("keydown", (event) => {
      if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const step = event.key === "ArrowUp" ? -1 : 1;
      const next = event.key === "Home" ? buttons[0] : event.key === "End" ? buttons.at(-1) :
        buttons[(index + step + buttons.length) % buttons.length];
      next.click();
      next.focus();
    });
  }
  return select;
}
