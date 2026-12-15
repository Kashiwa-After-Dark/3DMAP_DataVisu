/** Renders the activity and emotion filters used by the observation markers. */
const movementTags = new Set(["movement", "passing"]);
const restTags = new Set(["rest_phone_wait", "conversation", "call", "food", "eating", "food_shopping", "rest", "waiting", "phone"]);

function activityGroup(id) {
  if (movementTags.has(id)) return 0;
  if (restTags.has(id)) return 2;
  if (id === "untagged") return 3;
  return 1;
}

export function createMarkerDisplayMode({ root, tabs, activityEntries, emotionGroups, onChange, onFilterChange }) {
  let activeMode = "attribute";
  const selections = new Map([["activity", new Set()], ["impression", new Set()]]);
  const activityRows = ["移動", "行動", "休憩", "タグなし"].map((label, index) => ({
    label, entries: activityEntries.filter(({ id }) => activityGroup(id) === index),
  }));

  function renderFilters() {
    root.replaceChildren();
    root.classList.toggle("has-tag-selection", Boolean(selections.get(activeMode)?.size));
    if (activeMode === "activity") {
      for (const { label, entries } of activityRows) {
        if (!entries.length) continue;
        const section = makeList(entries);
        section.classList.add("marker-activity-group");
        section.setAttribute("role", "group");
        section.setAttribute("aria-label", label);
        root.append(section);
      }
    } else if (activeMode === "impression") {
      const matrix = document.createElement("div");
      matrix.className = "marker-emotion-matrix";
      for (const group of emotionGroups) {
        const section = document.createElement("div");
        section.className = "marker-emotion-group";
        const heading = makeButton(group);
        heading.classList.add("marker-emotion-heading");
        section.append(heading, makeList(group.children));
        matrix.append(section);
      }
      root.append(matrix);
    }
  }

  function makeList(entries) {
    const list = document.createElement("div");
    list.className = "marker-color-legend";
    list.append(...entries.map(makeButton));
    return list;
  }

  function makeButton({ id, label, color }) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "marker-color-legend__filter";
    button.dataset.legendId = id;
    button.setAttribute("aria-pressed", String(selections.get(activeMode).has(id)));
    const swatch = document.createElement("i");
    swatch.style.setProperty("--legend-swatch", color);
    const text = document.createElement("em");
    text.textContent = label;
    button.append(swatch, text);
    button.addEventListener("click", () => {
      const selection = selections.get(activeMode);
      if (!selection.delete(id)) selection.add(id);
      root.classList.toggle("has-tag-selection", selection.size > 0);
      button.setAttribute("aria-pressed", String(selection.has(id)));
      tabs.find((tab) => tab.dataset.markerMode === activeMode)?.classList.toggle("has-filter", selection.size > 0);
      onFilterChange(activeMode, new Set(selection));
    });
    return button;
  }

  for (const button of tabs) {
    button.setAttribute("aria-pressed", String(button.dataset.markerMode === activeMode));
    button.addEventListener("click", () => {
      if (button.dataset.markerMode === activeMode) return;
      activeMode = button.dataset.markerMode;
      for (const peer of tabs) peer.setAttribute("aria-pressed", String(peer === button));
      renderFilters();
      onChange(activeMode);
    });
  }

  return {
    resetFilters({ notify = true } = {}) {
      for (const [mode, selected] of selections) {
        selected.clear();
        if (notify) onFilterChange(mode, new Set());
      }
      for (const tab of tabs) tab.classList.remove("has-filter");
      renderFilters();
    },
  };
}
