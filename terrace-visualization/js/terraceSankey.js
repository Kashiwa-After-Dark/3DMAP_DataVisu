/** ファイル概要: 各分類に観察原文を配置し、選んだ記録の経路だけを強調する。 */
import { buildTerraceSankey, observationFields, sankeyOverviewTracks, sankeyRecordTracks,
  sankeyTrackObservations, SANKEY_STAGES } from "./terraceSankeyModel.js?v=20261201-sankey-overview1";

const W = 590, H = 864, LEFT = 48, RIGHT = 18, TOP = 19, ROW_GAP = 232;
const LABEL_DEPTH = 126, GROUP_GAP = 7;
const tierY = (stage) => TOP + (3 - stage) * ROW_GAP;

function svgNode(name, attrs = {}, label) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (label) node.textContent = label;
  return node;
}

function horizontalText(x, y, attrs, label) {
  return svgNode("text", { x, y, transform: `rotate(-90 ${x} ${y})`, ...attrs }, label);
}

function renderChart(layout, graph, mount, tooltip, details, overview) {
  const { labels, tracks } = overview ? sankeyOverviewTracks(graph) : sankeyRecordTracks(graph);
  const nodes = graph.links.length ? layout()
    .nodeId(({ id }) => id).nodeAlign(({ stage }) => stage).nodeWidth(3).nodePadding(10)
    .nodeSort((a, b) => a.order - b.order || a.label.localeCompare(b.label, "ja"))
    .extent([[H - tierY(0) - 3, LEFT], [H - TOP, W - RIGHT]])(graph).nodes : graph.nodes;
  const nodeLabels = new Map(nodes.map(({ id, label }) => [id, label]));
  const chart = svgNode("svg", { viewBox: `0 0 ${H} ${W}`, class: overview ? "sankey-chart is-overview" : "sankey-chart",
    "aria-label": "観察記録：人・行動・場所・感じたこと" });
  const defs = svgNode("defs"), lines = svgNode("g"), weave = svgNode("g", { "pointer-events": "none" });
  const hits = svgNode("g"), rows = svgNode("g");
  const plot = svgNode("g", { transform: `translate(${H} 0) rotate(90)` });
  plot.append(lines, weave, hits, rows);
  chart.append(defs, plot);
  const ports = new Map(), entries = { node: new Map(), label: new Map(), track: new Map() };
  const inkAreas = [], flowSamples = [];
  const groups = new Map();
  for (const label of labels.values()) {
    if (!groups.has(label.category)) groups.set(label.category, []);
    groups.get(label.category).push(label);
  }
  for (const children of groups.values()) {
    if (children[0]?.stage === 0) children.sort((a, b) => a.age - b.age || a.text.localeCompare(b.text, "ja"));
  }
  for (const track of tracks) for (const id of track.labels) {
    if (!ports.has(id)) ports.set(id, { tracks: new Map() });
    const connections = ports.get(id).tracks;
    connections.set(track.id, connections.size);
  }

  let pinned = null, shown = null, guidedItem = null, highlighted = new Set();
  function labelAt(element, value) {
    tooltip.textContent = value;
    tooltip.hidden = !value;
    if (!value) return;
    const rect = element.getBoundingClientRect(), { width, height } = tooltip.getBoundingClientRect();
    tooltip.style.left = `${Math.max(6, Math.min(innerWidth - width - 6, rect.left + (rect.width - width) / 2))}px`;
    tooltip.style.top = `${rect.top - height - 8 > 6 ? rect.top - height - 8 : rect.bottom + 8}px`;
  }
  function show(item) {
    if (shown === item) return;
    shown = item;
    const next = new Set(item ? [item.element] : []);
    for (const track of item?.tracks ?? []) {
      for (const part of entries.track.get(track.id).parts) next.add(part);
      for (const id of track.labels) {
        const label = entries.label.get(id);
        if (label) next.add(label.element);
      }
      for (const id of track.nodes) {
        const node = entries.node.get(id);
        if (node) next.add(node.element);
      }
    }
    chart.classList.toggle("is-filtered", Boolean(item));
    for (const element of highlighted) if (!next.has(element)) element.classList.remove("is-related");
    for (const element of next) if (!highlighted.has(element)) element.classList.add("is-related");
    highlighted = next;
  }
  function pin(item) {
    if (pinned?.focusable) pinned.element.setAttribute("aria-pressed", "false");
    pinned = item;
    if (pinned?.focusable) pinned.element.setAttribute("aria-pressed", "true");
    show(pinned);
  }
  function wire(element, item, label, focusable = true) {
    Object.assign(item, { element, focusable, tracks: [] });
    entries[item.kind].set(item.id, item);
    const preview = () => {
      if (label) labelAt(element, label);
      if (!pinned) show(item);
    };
    const leave = () => {
      tooltip.hidden = true;
      if (!pinned && shown === item) show(null);
    };
    const select = () => {
      tooltip.hidden = true;
      pin(item);
      details.show(label, sankeyTrackObservations(item.tracks), () => {
        if (focusable) element.focus({ preventScroll: true });
        clear();
      });
    };
    element.addEventListener("pointerenter", (event) => { if (event.pointerType !== "touch") preview(); });
    element.addEventListener("pointerleave", leave);
    element.addEventListener("click", select);
    if (!focusable) return;
    element.addEventListener("focus", preview);
    element.addEventListener("blur", leave);
    element.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(); }
    });
  }
  function clear() { tooltip.hidden = true; pin(null); details.hide(); }
  chart.addEventListener("click", (event) => {
    if (!event.target.closest(".sankey-node, .sankey-phrase, .sankey-track-hit")) clear();
  });
  chart.addEventListener("keydown", (event) => { if (event.key === "Escape") clear(); });

  for (const [stage, heading] of SANKEY_STAGES.entries()) {
    const tier = nodes.filter((node) => node.stage === stage).sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, "ja"));
    const baseRail = tier[0]?.x1 ? H - tier[0].x1 : tierY(stage);
    rows.append(horizontalText(26, baseRail + 1.5, { class: "sankey-stage-label" }, heading));
    const stageGroups = tier.map((node) => ({ node, labels: (groups.get(node.id) ?? []).map((label) => {
      const glyphs = [...label.text], half = Math.ceil(glyphs.length / 2);
      const lines = stage === 0 && label.tagCount > 2 && glyphs.length > 9
        ? [glyphs.slice(0, half).join(""), glyphs.slice(half).join("")] : [label.text];
      return { ...label, lines };
    }) }));
    const groupWidth = (children) => Math.max(1, children.reduce((sum, child) => sum + child.lines.length, 0));
    const gaps = tier.map((node, index) => {
      const next = tier[index + 1];
      if (!next) return 0;
      if (next.id === "0:object") return GROUP_GAP + 22;
      return stage === 3 && node.broad === next.broad ? 3 : GROUP_GAP;
    });
    const totalGap = gaps.reduce((sum, gap) => sum + gap, 0);
    const units = stageGroups.reduce((sum, group) => sum + groupWidth(group.labels), 0);
    const unit = Math.min(overview ? 25 : 17, (W - LEFT - RIGHT - totalGap) / Math.max(1, units));
    const font = Math.min(8.8, unit * 0.82);
    let x = LEFT + (W - LEFT - RIGHT - unit * units - totalGap) / 2;
    for (const [index, { node, labels: children }] of stageGroups.entries()) {
      const width = groupWidth(children) * unit;
      // The plot is rotated 90 degrees, so a smaller rail coordinate moves right.
      const rail = baseRail - (node.observed ? 12 : 0);
      const label = node.broadLabel && node.broadLabel !== node.label ? `${node.broadLabel}：${node.label}` : node.label;
      const category = svgNode("g", { class: "sankey-node", tabindex: 0, role: "button", "aria-pressed": "false",
        "aria-label": `${heading}：${label}` });
      category.append(svgNode("rect", { x, y: rail - 3, width, height: 11, fill: "transparent" }),
        svgNode("rect", { x, y: rail, width: children.length ? width : Math.min(8, width), height: 3,
          fill: node.color, opacity: children.length ? 1 : 0.45, class: "sankey-node-bar", "pointer-events": "none" }));
      if (overview) {
        const glyphs = [...node.label];
        category.append(horizontalText(x + width / 2, rail + 9, {
          class: "sankey-category-label", "font-size": Math.min(11, width * 0.85),
          "pointer-events": "all",
        }, glyphs.length > 14 ? `${glyphs.slice(0, 13).join("")}…` : node.label));
      }
      wire(category, { id: node.id, kind: "node" }, label);
      rows.append(category);
      for (const child of children) {
        const block = unit * child.lines.length, port = ports.get(child.id);
        Object.assign(port, { x: x + block / 2, width: block, rail, color: node.color });
        if (child.text) {
          const raw = svgNode("g", { class: "sankey-phrase", tabindex: 0, role: "button", "aria-pressed": "false",
            "aria-label": `${heading} 原文：${child.text}` });
          const height = Math.min(LABEL_DEPTH, Math.max(...child.lines.map((line) => [...line].length)) * font) + 9;
          raw.append(svgNode("rect", { x, y: rail + 8, width: block, height, fill: "transparent" }));
          if (stage > 0) {
            const left = x + (unit - font) / 2 - 0.8;
            raw.append(svgNode("rect", { x: left, y: rail + 10, width: font + 1.6, height: height - 3,
              class: "sankey-phrase-scrim", rx: 1, "pointer-events": "none" }));
            inkAreas.push({ raw, left, right: left + font + 1.6, top: rail + 10, bottom: rail + 7 + height });
          }
          child.lines.forEach((line, index) => {
            const textAttrs = {
              "font-size": font,
              class: "sankey-phrase-label", "pointer-events": "none",
            };
            if ([...line].length * font > LABEL_DEPTH) Object.assign(textAttrs, { textLength: LABEL_DEPTH, lengthAdjust: "spacingAndGlyphs" });
            raw.append(horizontalText(x + unit * (index + 0.5), rail + 12, textAttrs, line));
          });
          wire(raw, { id: child.id, kind: "label" }, child.text);
          rows.append(raw);
        }
        x += block;
      }
      if (!children.length) x += width;
      x += gaps[index];
    }
  }
  const paints = new Map(), meshMasks = new Map();
  const mesh = svgNode("pattern", { id: "terrace-sankey-mesh", patternUnits: "userSpaceOnUse", width: 4, height: 4 });
  mesh.append(svgNode("path", { d: "M4 0H0V4", fill: "none", stroke: "#d6f4f0", "stroke-width": 0.55 }));
  defs.append(mesh);
  function gradient(id, y0, y1, stops) {
    const paint = svgNode("linearGradient", { id, gradientUnits: "userSpaceOnUse", x1: 0, x2: 0, y1: y0, y2: y1 });
    for (const [offset, color, opacity] of stops) paint.append(svgNode("stop", {
      offset, "stop-color": color, "stop-opacity": opacity,
    }));
    defs.append(paint);
  }
  for (const track of tracks) {
    const group = svgNode("g", { class: "sankey-record-track" });
    const hit = svgNode("g", { class: "sankey-track-hit" });
    const parts = [group];
    for (let stage = 0; stage < track.labels.length - 1; stage++) {
      const a = ports.get(track.labels[stage]), b = ports.get(track.labels[stage + 1]);
      const at = (port) => port.x + port.width * 0.78 * ((port.tracks.get(track.id) + 0.5) / port.tracks.size - 0.5);
      const x0 = at(a), x1 = at(b), y0 = a.rail, y1 = b.rail + 3, mid = (y0 + y1) / 2;
      for (let i = 1; !overview && i < 16; i++) {
        const t = i / 16, s = 1 - t;
        const x = x0 + (x1 - x0) * t * t * (3 - 2 * t);
        const y = s ** 3 * y0 + 3 * s * t * mid + t ** 3 * y1;
        flowSamples.push({ x, y, radius: stage === 0 ? 1 : stage === 1 ? 2 : 4 });
      }
      const key = `${stage}/${y1}/${a.color}/${b.color}`;
      if (!paints.has(key)) {
        const id = `terrace-sankey-flow-${paints.size}`;
        gradient(id, y0, y1, [["0%", a.color, 1], ["100%", b.color, 1]]);
        paints.set(key, `url(#${id})`);
      }
      const paint = paints.get(key);
      const center = `M${x0},${y0}C${x0},${mid} ${x1},${mid} ${x1},${y1}`;
      hit.append(svgNode("path", { d: center, fill: "none", stroke: "transparent", "stroke-width": 4,
        "pointer-events": "stroke" }));
      if (overview || stage === 0) {
        const sizing = overview ? { style: `--track-width:${Math.min(5, 0.55 + Math.sqrt(track.observations.length) * 0.45)}` } : {};
        group.append(svgNode("path", { d: center, stroke: paint, class: "sankey-spine", ...sizing }));
        continue;
      }
      const start = stage === 1 ? 0.25 : 1.05;
      const end = stage === 1 ? 1.25 : Math.min(4.7, Math.max(2, b.width * 0.35 / Math.sqrt(b.tracks.size)));
      const ribbon = `M${x0-start},${y0}C${x0-start},${mid} ${x1-end},${mid} ${x1-end},${y1}L${x1+end},${y1}C${x1+end},${mid} ${x0+start},${mid} ${x0+start},${y0}Z`;
      if (end > 2) hit.append(svgNode("path", { d: ribbon, fill: "transparent", "pointer-events": "fill" }));
      const maskKey = `${stage}/${y1}`;
      if (!meshMasks.has(maskKey)) {
        const id = `terrace-sankey-weave-${meshMasks.size}`;
        gradient(`${id}-fade`, y0, y1, [["0%", "#fff", 0], [stage === 1 ? "60%" : "20%", "#fff", 0],
          ["100%", "#fff", stage === 1 ? 0.32 : 0.94]]);
        const mask = svgNode("mask", { id, maskUnits: "userSpaceOnUse", x: 0, y: y1, width: W, height: y0 - y1 });
        mask.append(svgNode("rect", { x: 0, y: y1, width: W, height: y0 - y1, fill: `url(#${id}-fade)` }));
        defs.append(mask);
        const layer = svgNode("g", { mask: `url(#${id})` });
        weave.append(layer);
        meshMasks.set(maskKey, layer);
      }
      group.append(svgNode("path", { d: ribbon, fill: paint, class: "sankey-ribbon" }));
      const pattern = svgNode("path", { d: ribbon, fill: "url(#terrace-sankey-mesh)", class: "sankey-weave" });
      meshMasks.get(maskKey).append(pattern);
      parts.push(pattern);
    }
    const original = overview ? track.nodes.map((id) => nodeLabels.get(id))
      : track.labels.map((id, stage) => stage === 0 ? track.originalPerson : labels.get(id).text);
    wire(hit, { id: track.id, kind: "track", parts }, original.filter(Boolean).join(overview ? " → " : "、"), false);
    entries.track.get(track.id).tracks.push(track);
    for (const id of track.nodes) entries.node.get(id)?.tracks.push(track);
    for (const id of track.labels) entries.label.get(id)?.tracks.push(track);
    lines.append(group);
    hits.append(hit);
  }
  // Use alternate ink where neighboring curves create a bright background.
  for (const { raw, left, right, top, bottom } of inkAreas) {
    let overlap = 0;
    for (const { x, y, radius } of flowSamples) {
      if (y >= top && y <= bottom && x + radius >= left && x - radius <= right && ++overlap >= 12) {
        raw.classList.add("is-over-flow");
        break;
      }
    }
  }
  mount.replaceChildren(chart);
  return {
    clear,
    hasSelection: () => pinned !== null,
    highlightPlace(code, activity) {
      const item = entries.node.get(`2:${code}`);
      const tracks = item?.tracks.filter((track) => !activity || track.nodes.includes(`1:${activity}`));
      if (tracks?.length) { guidedItem = { ...item, tracks }; pin(guidedItem); }
    },
    clearGuide() {
      if (guidedItem && pinned === guidedItem) clear();
      guidedItem = null;
    },
  };
}

function createSankeyDetails(root) {
  const panel = root.querySelector(".sankey-details");
  const title = panel.querySelector("h2");
  const list = panel.querySelector("ol");
  const close = panel.querySelector(".sankey-details-close");
  const more = panel.querySelector(".sankey-details-more");
  const clock = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit" });
  let records = [], offset = 0, dismiss;
  function appendPage() {
    const batch = records.slice(offset, offset + 12);
    for (const record of batch) {
      const item = document.createElement("li"), fields = document.createElement("dl");
      const text = observationFields(record);
      for (const [i, label] of (record.isObject ? ["物", "状態", "場所", "感想"] : ["人", "行動", "場所", "感想"]).entries()) {
        if (!text[i]?.trim()) continue;
        const key = document.createElement("dt"), value = document.createElement("dd");
        key.textContent = label;
        value.textContent = text[i];
        fields.append(key, value);
      }
      if (Number.isFinite(record.time)) {
        const time = document.createElement("time");
        time.dateTime = new Date(record.time).toISOString();
        time.textContent = clock.format(record.time);
        item.append(time);
      }
      item.append(fields);
      list.append(item);
    }
    offset += batch.length;
    more.hidden = offset >= records.length;
  }
  close.addEventListener("click", () => dismiss?.());
  panel.addEventListener("keydown", (event) => { if (event.key === "Escape") dismiss?.(); });
  more.addEventListener("click", appendPage);
  return {
    show(label, observations, onDismiss) {
      dismiss = onDismiss;
      records = observations;
      offset = 0;
      title.textContent = records.length ? `${label || "観察記録"} · ${records.length}件` : "該当する観察記録はありません";
      list.replaceChildren();
      appendPage();
      panel.hidden = false;
      panel.querySelector(".sankey-details-body").scrollTop = 0;
      close.focus({ preventScroll: true });
    },
    hide() { panel.hidden = true; },
  };
}

export function createTerraceSankey(root) {
  const mount = root.querySelector(".sankey-mount");
  const tooltip = root.querySelector(".sankey-tooltip");
  const details = createSankeyDetails(root);
  let library, chart, revision = 0;
  function status(text) {
    const label = document.createElement("p");
    label.className = "sankey-status";
    label.textContent = text;
    mount.replaceChildren(label);
  }
  return {
    async update(records, catalog, { includeAllPlaces = false } = {}) {
      const current = ++revision;
      const graph = buildTerraceSankey(records, catalog, { includeAllPlaces });
      chart?.clear();
      chart = null;
      tooltip.hidden = true;
      if (!library) status("サンキー図を読み込み中");
      library ??= import("https://cdn.jsdelivr.net/npm/d3-sankey@0.12.3/+esm");
      try {
        const { sankey } = await library;
        if (current === revision) chart = renderChart(sankey, graph, mount, tooltip, details, includeAllPlaces);
      } catch (error) {
        library = null;
        if (current === revision) status("サンキー図を表示できませんでした");
        console.warn("Terrace Sankey unavailable", error);
      }
    },
    hasSelection() { return chart?.hasSelection() ?? false; },
    highlightPlace(code, activity) { chart?.highlightPlace(code, activity); },
    clearGuide() { chart?.clearGuide(); },
    show(visible) { root.hidden = !visible; if (!visible) chart?.clear(); },
    unavailable() { status("観察データを読み込めませんでした"); },
  };
}
