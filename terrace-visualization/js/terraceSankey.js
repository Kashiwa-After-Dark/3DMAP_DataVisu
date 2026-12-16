/** ファイル概要: 保存済みタグでサンキー図を描き、選択時に構成比を表示する。 */
import { buildTerraceSankey, observationFields, sankeyTrackObservations, summarizeSankeySelection,
  SANKEY_STAGES } from "./terraceSankeyModel.js?v=sankey-column-swap1";
import { activityText, isEnglish, sankeyNodeText, ui } from "./terraceLanguage.js?v=20261215-wd-place-codes";
import { comparisonTrackMatches, impressionPerspective } from "./terraceComparisonModel.js?v=20261202-compare1";

const ALL_TIME_HOVER_MS = 1000;
const BASE_CHART_WIDTH = 1000;
const CHART_HEIGHT = 640;
const stageTitles = [["人", "Who"], ["行動", "Action"], ["場所", "Where"], ["感情", "Feeling"]];

export function sankeyLinkForm(count) {
  if (count >= 10) return "band";
  if (count >= 5) return "taper";
  return "line";
}

export function sankeyRecordLineOffsets(count, width) {
  const spacing = Math.max(0.9, 0.68 * width / count);
  return Array.from({ length: count }, (_, i) => (i - (count - 1) / 2) * spacing);
}

export function sankeyBundleGaps(x0, y0, x1, y1, start, end, count, joinAt) {
  if (count < 2 || start <= 0) return "";
  const mid = (x0 + x1) / 2;
  const mix = (a, b) => a + (b - a) * joinAt;
  const firstX = mix(x0, mid);
  const secondX = mix(firstX, mid);
  const joinX = mix(secondX, mix(mid, mix(mid, x1)));
  const pitch = 2 * start / count, gap = pitch * 0.48;
  // Cut narrow openings from the source edge that close along the same curve as the ribbon.
  return Array.from({ length: count - 1 }, (_, i) => {
    const position = 2 * (i + 1) / count - 1;
    const originY = y0 + start * position;
    const targetY = y1 + end * position;
    const secondY = mix(originY, mix(originY, targetY));
    const joinY = mix(secondY, mix(mix(originY, targetY), targetY));
    const upper = originY - gap / 2, lower = originY + gap / 2;
    return `M${x0},${upper}C${firstX},${upper} ${secondX},${secondY} ${joinX},${joinY}` +
      `C${secondX},${secondY} ${firstX},${lower} ${x0},${lower}Z`;
  }).join("");
}

function packSankeyGroups(nodes, padding, groupGap, getGroup) {
  const height = (node) => node.y1 - node.y0;
  const gapAfter = (index) => index + 1 === nodes.length ? 0
    : padding + (getGroup(nodes[index]) !== getGroup(nodes[index + 1]) ? groupGap : 0);
  const total = nodes.reduce((sum, node, i) => sum + height(node) + gapAfter(i), 0);
  let cursor = 331 - total / 2;
  return new Map(nodes.map((node, i) => {
    const offset = cursor - node.y0;
    cursor += height(node) + gapAfter(i);
    return [node.id, offset];
  }));
}

export function packSankeyActions(nodes, padding, laneGap = 8) {
  return packSankeyGroups(nodes, padding, laneGap, (node) => node.lane);
}

export function packSankeyFeelings(nodes, padding, groupGap) {
  return packSankeyGroups(nodes, padding, groupGap, ({ displayGroup }) =>
    displayGroup === "positive" || displayGroup === "negative" ? displayGroup : "middle");
}

export function groupSankeyCallouts(labels) {
  const groups = [];
  for (const [sign, side] of [[-1, "left"], [1, "right"]]) {
    const ordered = labels.filter((label) => label.side === sign).sort((a, b) => a.y - b.y);
    const upper = ordered.filter(({ y }) => y < 50);
    const lower = ordered.filter(({ y }) => y >= 50);
    const extra = upper.length - lower.length;
    // Move the slices closest to the side of the ring, where the line can lead down.
    const moved = extra < 2 ? 0 : Math.min(upper.length - 1, Math.ceil(extra / 2));
    const split = upper.length - moved;
    groups.push({ half: "upper", side, entries: upper.slice(0, split) });
    groups.push({ half: "lower", side, entries: [...upper.slice(split), ...lower] });
  }
  return groups;
}

function svgNode(name, attrs = {}, label) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (label) node.textContent = label;
  return node;
}

export function groupSankeyTransitions(tracks, firstStage = 0, useLabels = false) {
  const edges = new Map();
  for (const track of tracks) {
    for (let stage = firstStage; stage < track.nodes.length - 1; stage++) {
      const route = useLabels ? track.labels : track.nodes;
      const source = route[stage], target = route[stage + 1];
      const key = JSON.stringify([source, target]);
      if (!edges.has(key)) edges.set(key, { source, target, records: new Set() });
      const { records } = edges.get(key);
      for (const record of track.observations ?? [track.record]) records.add(record);
    }
  }
  return edges;
}

export function groupSankeyActionPhrases(tracks, labels) {
  const groups = new Map();
  for (const track of tracks) {
    const [source, target] = track.nodes;
    for (const record of track.observations ?? [track.record]) {
      const parts = track.observations
        ? String(observationFields(record)[1] ?? "").split(/[、,，]/u).map((text) => text.trim()).filter(Boolean)
        : [labels.get(track.labels[1])?.text ?? ""];
      for (const phrase of parts.length ? parts : [""]) {
        const id = JSON.stringify([target, phrase]);
        if (!groups.has(id)) groups.set(id, { target, phrase, records: new Set(), sources: new Map() });
        const group = groups.get(id);
        group.records.add(record);
        if (!group.sources.has(source)) group.sources.set(source, new Set());
        group.sources.get(source).add(record);
      }
    }
  }
  return groups;
}

export function sankeyRecordMark(x0, x1, y0, y1, count, widthPerRecord) {
  const mid = (y0 + y1) / 2;
  const width = count * widthPerRecord;
  if (count === 1) return { line: true, width, d: `M${x0},${y0}C${x0},${mid} ${x1},${mid} ${x1},${y1}` };
  const half = width / 2;
  return { line: false, width, d: `M${x0-half},${y0}C${x0-half},${mid} ${x1-half},${mid} ${x1-half},${y1}` +
    `L${x1+half},${y1}C${x1+half},${mid} ${x0+half},${mid} ${x0+half},${y0}Z` };
}

function renderChart(layout, graph, mount, tooltip, details, { allTime, overview, width: viewWidth, columnOrder, onSwap }) {
  const rows = svgNode("g"), defs = svgNode("defs"), base = svgNode("g", { class: "sankey-tag-base" });
  const accents = svgNode("g", { class: "sankey-tag-accents" });
  const chart = svgNode("svg", { class: "sankey-chart sankey-tag-chart" + (overview ? " is-overview" : ""), viewBox: `0 0 ${viewWidth} ${CHART_HEIGHT}`,
    "aria-label": ui("人物タグ・行動タグ・場所・感情分類", "Person tags, activity tags, places and feeling tags") });
  chart.append(defs, base, accents, rows);
  const firstColumn = 184, lastColumn = 831;
  const columns = [firstColumn, 438, 638, lastColumn].map((x) =>
    x + (x - firstColumn) / (lastColumn - firstColumn) * (viewWidth - BASE_CHART_WIDTH));
  const columnIndex = (stage) => columnOrder.indexOf(stage);
  const columnX = (stage) => columns[columnIndex(stage)];
  const personShift = [0, 14, 20];
  const nodeOrder = (a, b) => (a.personStep ?? 0) - (b.personStep ?? 0) ||
    a.order - b.order || a.label.localeCompare(b.label, "ja");
  const maxTier = Math.max(1, ...SANKEY_STAGES.map((_, stage) => graph.nodes.filter((node) => node.stage === stage).length));
  const padding = Math.min(12, 260 / maxTier);
  const { nodes, links } = graph.links.length ? layout()
    .nodeId((node) => node.id).nodeAlign((node) => columnIndex(node.stage)).nodeWidth(4).nodePadding(padding)
    .nodeSort(nodeOrder)
    .extent([[columns[0], 55], [columns[3] + 4, 607]])(graph) : graph;
  // Center the group/missing bands without stretching their node or link widths.
  const tierOffset = new Map();
  const centerTier = (key, tier, middle) => {
    if (!middle.length) return;
    const delta = 331 - (Math.min(...middle.map((node) => node.y0)) + Math.max(...middle.map((node) => node.y1))) / 2;
    const min = 46 - Math.min(...tier.map((node) => node.y0));
    const max = 619 - Math.max(...tier.map((node) => node.y1));
    tierOffset.set(key, Math.min(max, Math.max(min, delta)));
  };
  const feelingTier = nodes.filter((node) => node.stage === 3 && Number.isFinite(node.y0)).sort(nodeOrder);
  const actionTier = nodes.filter((node) => node.stage === 1 && Number.isFinite(node.y0)).sort(nodeOrder);
  const innerGap = padding * 0.55, extraGap = padding - innerGap + 16;
  const actionOffsets = packSankeyActions(actionTier, innerGap, extraGap);
  const feelingOffsets = packSankeyFeelings(feelingTier, innerGap, extraGap);
  const centralFeelings = feelingTier.filter((node) => node.displayGroup === "ambivalent");
  const middle = centralFeelings.length ? centralFeelings
    : feelingTier.filter((node) => ["neutral", "unknown"].includes(node.displayGroup));
  const extents = (tier, offsets) => [
    Math.min(...tier.map((node) => node.y0 + offsets.get(node.id))),
    Math.max(...tier.map((node) => node.y1 + offsets.get(node.id))),
  ];
  const center = middle.length ? extents(middle, feelingOffsets).reduce((a, b) => a + b) / 2 : 331;
  const [feelingTop, feelingBottom] = extents(feelingTier, feelingOffsets);
  const [actionTop, actionBottom] = extents(actionTier, actionOffsets);
  const yScale = Math.min(1, 270 / Math.max(1, center - feelingTop, feelingBottom - center, 331 - actionTop, actionBottom - 331));
  const peopleTier = nodes.filter((node) => node.stage === 0 && Number.isFinite(node.y0));
  centerTier("who", peopleTier, peopleTier.filter((node) => node.group));
  const steps = [...new Set(peopleTier.map((node) => node.personStep))].sort((a, b) => a - b);
  const stepCenter = steps.includes(2) ? steps.indexOf(2) : (steps.length - 1) / 2;
  const atY = (node, y) => {
    if (node.stage === 3) {
      return 331 + (y + (feelingOffsets.get(node.id) ?? 0) - center) * yScale;
    }
    const shift = node.stage === 0 ? (tierOffset.get("who") ?? 0) + (steps.indexOf(node.personStep) - stepCenter) * 7
      : node.stage === 1 ? actionOffsets.get(node.id) ?? 0 : 0;
    return 331 + (y + shift - 331) * yScale;
  };
  const left = (node, y = atY(node, (node.y0 + node.y1) / 2)) => {
    if (node.stage === 0) return columnX(0) + (personShift[node.personLane] ?? 0);
    if (node.stage !== 3) return columnX(node.stage);
    return columns[3] + 33 - 67 * ((y - 331) / 290) ** 2;
  };
  const edgeAlong = (node, from, to, inset = 0) => {
    const mid = (from + to) / 2;
    const controlX = 2 * left(node, mid) - (left(node, from) + left(node, to)) / 2;
    return `Q${controlX + inset},${mid} ${left(node, to) + inset},${to}`;
  };
  const labels = new Map(nodes.map((node) => [node.id, node.stage === 1 ? activityText(node.activityTag, node.label) : sankeyNodeText(node)]));
  const summaries = new Map(nodes.map((node) => [node.id, {
    color: node.color, label: labels.get(node.id) + (node.observed ? ui("（観察対象）", " (observed person)") : ""),
  }]));
  const items = new Map(nodes.map((node) => [node.id, { node, tracks: [] }]));
  const pathCounts = new Map(), tracks = [];
  for (const path of graph.paths) for (const record of path.observations) {
    pathCounts.set(record, (pathCounts.get(record) ?? 0) + 1);
    const track = { nodes: path.nodes, links: path.links, record };
    tracks.push(track);
    for (const id of path.nodes) items.get(id).tracks.push(track);
  }
  const paints = new Map(), meshMasks = new Map();
  if (!overview) {
    const mesh = svgNode("pattern", { id: "terrace-sankey-mesh", patternUnits: "userSpaceOnUse", width: 4, height: 4 });
    mesh.append(svgNode("path", { d: "M4 0H0V4", fill: "none", stroke: "#d6f4f0", "stroke-width": 0.55 }));
    defs.append(mesh);
  }
  const countFlows = (included) => {
    const edges = new Map();
    for (const track of included) {
      for (const id of track.links) {
        if (!edges.has(id)) edges.set(id, { weight: 0, records: new Set() });
        const edge = edges.get(id);
        edge.weight += 1 / pathCounts.get(track.record);
        edge.records.add(track.record);
      }
    }
    return edges;
  };
  const baseFlows = countFlows(tracks);
  function renderLinkGeometry(link, weight, form, count, offsets = []) {
    const { source, target } = link;
    const y0 = atY(source, link.y0), y1 = atY(target, link.y1);
    const x0 = left(source) + 4, x1 = left(target, y1);
    const mid = (x0 + x1) / 2, half = link.width * yScale * Math.min(1, weight / link.value) / 2;
    const gradientStart = overview ? columnX(source.stage) : x0;
    const gradientEnd = overview ? columnX(target.stage) : x1;
    const key = JSON.stringify([gradientStart, gradientEnd, source.color, target.color]);
    if (!paints.has(key)) {
      const id = "terrace-tag-flow-" + paints.size;
      const paint = svgNode("linearGradient", { id, gradientUnits: "userSpaceOnUse", x1: gradientStart, x2: gradientEnd, y1: 0, y2: 0 });
      paint.append(svgNode("stop", { offset: 0, "stop-color": source.color }), svgNode("stop", { offset: 1, "stop-color": target.color }));
      defs.append(paint);
      paints.set(key, "url(#" + id + ")");
    }
    const start = form === "taper" ? half * 0.64 : half * 0.83;
    const strands = Math.min(count, 14, Math.max(2, Math.floor(2 * start / 1.15)));
    const upper = y1 - half, lower = y1 + half;
    const d = form === "line" ? offsets.map((offset) => {
      const from = y0 + offset, to = y1 + offset;
      return `M${x0},${from}C${mid},${from} ${mid},${to} ${left(target, to)},${to}`;
    }).join(" ")
      : `M${x0},${y0-start}C${mid},${y0-start} ${mid},${upper} ${left(target, upper)},${upper}` +
        edgeAlong(target, upper, lower) + `C${mid},${lower} ${mid},${y0+start} ${x0},${y0+start}Z` +
        sankeyBundleGaps(x0, y0, x1, y1, start, half, strands, form === "taper" ? 0.56 : 0.36);
    return { d, width: half * 2, paint: paints.get(key), stage: columnIndex(source.stage) };
  }
  const byLink = new Map(links.map((link) => [link.id, link]));
  function meshFade(stage) {
    if (meshMasks.has(stage)) return meshMasks.get(stage);
    const id = "terrace-tag-weave-" + stage;
    const gradient = svgNode("linearGradient", { id: id + "-fade", gradientUnits: "userSpaceOnUse",
      x1: columns[stage], x2: columns[stage + 1], y1: 0, y2: 0 });
    for (const [offset, opacity] of [[0, 0], [0.24, 0], [0.72, 0.8], [1, 1]]) {
      gradient.append(svgNode("stop", { offset, "stop-color": "#fff", "stop-opacity": opacity }));
    }
    const mask = svgNode("mask", { id, maskUnits: "userSpaceOnUse", x: 0, y: 0, width: viewWidth, height: CHART_HEIGHT });
    mask.append(svgNode("rect", { width: viewWidth, height: CHART_HEIGHT, fill: `url(#${id}-fade)` }));
    defs.append(gradient, mask);
    meshMasks.set(stage, `url(#${id})`);
    return meshMasks.get(stage);
  }
  function drawFlows(layer, included, prefix) {
    const edges = included === tracks ? baseFlows : countFlows(included);
    const geometry = overview ? null : svgNode("defs");
    const shared = new Map(), output = geometry ? [geometry] : [];
    const sorted = [...edges].sort(([a], [b]) => byLink.get(b).width - byLink.get(a).width);
    for (const [index, [id, { weight, records }]] of sorted.entries()) {
      const link = byLink.get(id);
      const form = sankeyLinkForm(records.size);
      let offsets;
      if (form === "line") {
        const original = [...baseFlows.get(id).records];
        offsets = original.length < 5
          ? sankeyRecordLineOffsets(original.length, link.width * yScale).filter((_, i) => records.has(original[i]))
          : sankeyRecordLineOffsets(records.size, link.width * yScale * Math.min(1, weight / link.value));
      }
      const { d, width, paint, stage } = renderLinkGeometry(link, weight, form, records.size, offsets);
      const shapeId = `sankey-${prefix}-shape-${index}`;
      const strokeWidth = Math.max(0.45, Math.min(0.75, width / records.size));
      const ink = (color) => form === "line" ? { fill: "none", stroke: color, "stroke-width": strokeWidth } : { fill: color };
      const attributes = { class: "sankey-tag-flow", "data-flow-form": form,
        "data-flow-count": records.size, "data-flow-weight": weight, "data-flow-width": width,
        "data-line-count": offsets?.length ?? 0 };
      if (overview) {
        // Draw each link once; the layer supplies a single opacity for all intersections.
        output.push(svgNode("path", { ...attributes, d, "fill-rule": "evenodd", ...ink(paint) }));
        continue;
      }
      geometry.append(svgNode("path", { id: shapeId, d, "fill-rule": "evenodd" }));
      const group = svgNode("g", attributes);
      const endpointIds = [`source/${link.source.id}`, `target/${link.target.id}`];
      const previous = new Set(endpointIds.flatMap((key) => shared.get(key) ?? []));
      if (previous.size) {
        const maskId = `sankey-${prefix}-overlap-${index}`;
        const mask = svgNode("mask", { id: maskId, maskUnits: "userSpaceOnUse", x: 0, y: 0, width: viewWidth, height: CHART_HEIGHT });
        mask.append(svgNode("rect", { width: viewWidth, height: CHART_HEIGHT, fill: "white" }));
        for (const marked of previous) mask.append(svgNode("use", { href: marked.href, ...marked.ink }));
        geometry.append(mask);
        group.setAttribute("mask", `url(#${maskId})`);
      }
      const href = "#" + shapeId;
      group.append(svgNode("use", { href, ...ink(paint), class: form === "line" ? "sankey-flow-line" : "sankey-flow-band" }));
      if (form !== "line") group.append(svgNode("use", { href, fill: "url(#terrace-sankey-mesh)", mask: meshFade(stage), class: "sankey-flow-weave" }));
      const marked = { href, ink: ink("black") };
      for (const key of endpointIds) {
        if (!shared.has(key)) shared.set(key, []);
        shared.get(key).push(marked);
      }
      output.push(group);
    }
    layer.replaceChildren(...output);
  }
  drawFlows(base, tracks, "base");
  let pinned = null, pinnedOptions, shown = null, hoverTimer, related = [];
  function show(item) {
    if (shown === item) return;
    shown = item;
    chart.classList.toggle("is-filtered", Boolean(item));
    for (const element of related) element.classList.remove("is-related");
    const next = new Set();
    for (const track of item?.tracks ?? []) {
      for (const id of track.nodes) next.add(items.get(id).element);
    }
    related = [...next];
    for (const element of related) element.classList.add("is-related");
    drawFlows(accents, item?.tracks ?? [], "accent");
  }
  function clear(dismiss = false) {
    clearTimeout(hoverTimer);
    if (dismiss) pinned?.onClose?.();
    pinned?.element?.setAttribute("aria-pressed", "false");
    pinned = null;
    chart.classList.remove("has-pinned-selection");
    tooltip.hidden = true;
    show(null);
    details.hide();
  }
  function select(item, options = {}) {
    clear(true);
    pinned = item;
    pinnedOptions = options;
    chart.classList.add("has-pinned-selection");
    item.element?.setAttribute("aria-pressed", "true");
    show(item);
    if (!options.guide) details.show(item.label, item.tracks, summaries, () => {
      clear(true);
      item.element?.focus({ preventScroll: true });
    }, { stage: item.node?.stage, showPerspectives: options.comparison });
  }
  const lanes = [[ "移動", "Movement" ], [ "行動", "Activity" ], [ "滞在", "Staying" ]];
  for (const stage of columnOrder) {
    const heading = SANKEY_STAGES[stage];
    rows.append(svgNode("text", { x: columnX(stage), y: 30, class: "sankey-stage-label" }, heading));
    const tier = nodes.filter((node) => node.stage === stage).sort(nodeOrder);
    const labelY = (node) => atY(node, (node.y0 + node.y1) / 2);
    const labelSize = stage === 0 ? 15 : stage === 2 && tier.length > 35 ? 14 : 17;
    const visibleLabels = [];
    for (const node of [...tier].sort((a, b) => (b.value ?? 0) - (a.value ?? 0))) {
      if (Number.isFinite(node.y0) && visibleLabels.every((other) => Math.abs(labelY(other) - labelY(node)) >= labelSize + 1)) {
        visibleLabels.push(node);
      }
    }
    for (const node of tier) {
      if (!Number.isFinite(node.y0)) continue;
      const item = items.get(node.id);
      const x = left(node), y = atY(node, node.y0), height = (node.y1 - node.y0) * yScale;
      const middle = y + height / 2;
      const name = labels.get(node.id);
      const lane = stage === 1 && node.lane != null ? ui(...lanes[node.lane]) : "";
      const label = lane ? ui(lane + "：", lane + ": ") + name : summaries.get(node.id).label;
      const category = svgNode("g", { class: "sankey-node", "data-stage": stage, "data-person-lane": node.personLane ?? "",
        "data-person-step": node.personStep ?? "",
        "data-feeling-group": node.displayGroup ?? "", tabindex: 0, role: "button",
        "aria-pressed": "false", "aria-label": heading + "：" + label });
      const attrs = { fill: node.color, class: "sankey-node-bar" };
      const bar = stage === 3
        ? svgNode("path", { ...attrs, d: `M${left(node, y)},${y}` + edgeAlong(node, y, y + (height || 1)) +
          `h4` + edgeAlong(node, y + (height || 1), y, 4) + "Z" })
        : svgNode("rect", { ...attrs, x, y: y - (height ? 0 : 0.5), width: 4, height: height || 1 });
      category.append(svgNode("rect", { x: x - 6, y: middle - Math.max(5, height / 2), width: 16, height: Math.max(10, height), fill: "transparent" }), bar);
      const onRight = stage === 3;
      const labelRoom = onRight ? viewWidth - x - 12 : x - 11;
      const maxGlyphs = Math.min(stage === 0 ? 16 : 17, Math.floor(labelRoom / labelSize));
      const glyphs = [...name], visibleName = glyphs.length > maxGlyphs ? glyphs.slice(0, maxGlyphs - 1).join("") + "…" : name;
      const text = svgNode("text", { x: onRight ? x + 9 : x - 8, y: middle, "font-size": labelSize,
        class: "sankey-category-label" + (onRight ? " is-after" : "") + (visibleLabels.includes(node) ? "" : " is-crowded") }, visibleName);
      category.append(text);
      Object.assign(item, { label, element: category });
      category.append(svgNode("title", {}, label));
      const preview = () => { if (!pinned) show(item); };
      const unpreview = () => { clearTimeout(hoverTimer); if (!pinned && shown === item) show(null); };
      category.addEventListener("pointerenter", (event) => {
        if (event.pointerType === "touch" || pinned) return;
        clearTimeout(hoverTimer);
        if (allTime) hoverTimer = setTimeout(preview, ALL_TIME_HOVER_MS);
        else preview();
      });
      category.addEventListener("pointerleave", unpreview);
      category.addEventListener("focus", preview);
      category.addEventListener("blur", unpreview);
      category.addEventListener("click", () => select(item));
      category.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(item); }
      });
      rows.append(category);
    }
  }
  for (const index of [0, 1]) {
    const [first, second] = columnOrder.slice(index, index + 2).map((stage) => stageTitles[stage]);
    const label = ui(`${first[0]}と${second[0]}を入れ替える`, `Swap ${first[1]} and ${second[1]}`);
    const x = (columns[index] + columns[index + 1]) / 2;
    const button = svgNode("g", {
      class: "sankey-column-swap", "data-swap-column": index, role: "button", tabindex: 0, "aria-label": label,
    });
    button.append(svgNode("title", {}, label),
      svgNode("rect", { x: x - 32, y: 8, width: 64, height: 44, fill: "transparent" }),
      svgNode("text", { x, y: 30, "aria-hidden": "true" }, "⇄"));
    button.addEventListener("click", () => onSwap(index));
    button.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      onSwap(index);
    });
    rows.append(button);
  }
  chart.addEventListener("click", (event) => { if (!event.target.closest(".sankey-node, .sankey-column-swap")) clear(true); });
  chart.addEventListener("keydown", (event) => { if (event.key === "Escape") clear(true); });
  mount.replaceChildren(chart);
  return {
    element: chart, width: viewWidth, clear, hasSelection: () => pinned !== null,
    getSelection: () => pinned && { item: pinned, options: pinnedOptions },
    restoreSelection({ item, options }) {
      select({ ...item, element: items.get(item.node?.id)?.element }, options);
    },
    highlightComparison(selection) {
      const matching = tracks.filter((track) => comparisonTrackMatches({
        ...track, nodes: track.nodes.map((id, stage) => stage === 1 ? "1:" + items.get(id).node.activityTag : id),
      }, selection));
      if (!matching.length) return false;
      const origin = items.get(matching[0].nodes[1]);
      select({ ...origin, label: selection.label(), tracks: matching, onClose: selection.onClose }, { comparison: true });
      return true;
    },
    highlightPlace(code, activity) {
      const item = items.get("2:" + code);
      const matching = item?.tracks.filter((track) => !activity || items.get(track.nodes[1]).node.activityTag === activity);
      if (matching?.length) select({ ...item, tracks: matching, guide: true }, { guide: true });
    },
    clearGuide() { if (pinned?.guide) clear(); },
  };
}

function createSankeyDetails(root) {
  const panel = root.querySelector(".sankey-details");
  const title = panel.querySelector("h2");
  const content = panel.querySelector(".sankey-share-groups");
  const perspectiveLabel = document.createElement("label");
  perspectiveLabel.className = "sankey-perspective";
  perspectiveLabel.hidden = true;
  const perspectiveName = document.createElement("span");
  const perspective = document.createElement("select");
  perspectiveLabel.append(perspectiveName, perspective);
  content.before(perspectiveLabel);
  const percent = new Intl.NumberFormat("ja-JP", { style: "percent", maximumFractionDigits: 1 });
  let render = () => {}, board, dismiss;
  const perspectives = () => ({
    all: ui("すべて", "All perspectives"),
    observer: ui("観察者自身の感想", "Observer's own impression"),
    observed: ui("観察対象についての記述", "About the observed person"),
    unknown: ui("視点未判定", "Perspective unclassified"),
  });
  const callouts = [];
  function fit() {
    if (!board || !content.clientHeight) return;
    const boardHeight = board.offsetHeight;
    // Use free height first; only scale when the whole breakdown cannot fit at full size.
    const detailHeight = boardHeight + panel.clientHeight - content.clientHeight;
    panel.style.setProperty("--sankey-detail-fit-height", `${detailHeight}px`);
    board.style.setProperty("--sankey-share-scale", Math.min(1, content.clientHeight / Math.max(1, boardHeight)));
    callouts.forEach((draw) => draw());
  }
  const resize = new ResizeObserver(fit);
  function resetCallouts() {
    resize.disconnect();
    callouts.length = 0;
    board = null;
    panel.style.removeProperty("--sankey-detail-fit-height");
  }

  function makeGroup(stage, shares, categories) {
    const group = document.createElement("section");
    group.className = "sankey-share-group";
    const heading = document.createElement("h3");
    heading.textContent = ui(...stageTitles[stage]);
    const figure = document.createElement("div");
    figure.className = "sankey-share-figure";
    const pie = svgNode("svg", { class: "sankey-share-pie", viewBox: "0 0 100 100", "aria-hidden": "true" });
    const leaders = svgNode("svg", { class: "sankey-share-leaders", "aria-hidden": "true" });

    const turn = Math.PI * 2;
    const point = (fraction, radius) => {
      const angle = fraction * turn - Math.PI / 2;
      return [50 + radius * Math.cos(angle), 50 + radius * Math.sin(angle)];
    };
    const pitch = 4.4, size = 2.7, clearance = size / Math.SQRT2;
    const square = (x, y, s) => `M${(x - s / 2).toFixed(3)} ${(y - s / 2).toFixed(3)}h${s}v${s}h-${s}Z`;
    const dots = [];
    // Keep the entire square inside the ring so no edge pixels are clipped.
    for (let row = -11; row <= 11; row++) {
      for (let col = -11; col <= 11; col++) {
        const x = col * pitch, y = row * pitch;
        const radius = Math.hypot(x, y);
        if (radius - clearance < 26 || radius + clearance > 49) continue;
        const angle = (Math.atan2(y, x) / turn + 1.25) % 1;
        dots.push({ angle, margin: Math.asin(clearance / radius) / turn, path: square(50 + x, 50 + y, size) });
      }
    }
    let start = 0;
    const dense = shares.length > 6;
    const calloutIds = dense
      ? new Set([...shares].sort((a, b) => b.share - a.share).slice(0, 4).map(({ id }) => id))
      : null;
    const labels = shares.flatMap(({ id, share }, index) => {
      const { color, label } = categories.get(id);
      const end = index === shares.length - 1 ? 1 : start + share;
      const middle = (start + end) / 2;
      const percentage = share > 0 && share < 0.001 ? "<0.1%" : percent.format(share);
      const gap = Math.min(0.007, (end - start) * 0.12);
      const a = start + gap, b = end - gap;
      let path = dots.filter(({ angle, margin }) => shares.length === 1 || (angle - margin >= a && angle + margin <= b))
        .map((dot) => dot.path).join("");
      if (!path) path = square(...point(middle, 37.5), Math.min(size, 37.5 * Math.sin(Math.PI * (b - a))));
      const slice = svgNode("path", { d: path, fill: color });
      slice.append(svgNode("title", {}, `${label} · ${percentage}`));
      pie.append(slice);
      start = end;
      if (calloutIds && !calloutIds.has(id)) return [];
      const row = document.createElement("li");
      const name = document.createElement("span");
      const glyphs = [...label];
      name.textContent = dense && glyphs.length > 12 ? glyphs.slice(0, 11).join("") + "\u2026" : label;
      if (name.textContent !== label) row.title = label;
      const value = document.createElement("strong");
      value.textContent = percentage;
      row.append(name, value);
      const [x, y] = point(middle, 43);
      return [{ row, x, y, side: x < 50 ? -1 : 1 }];
    });
    group.append(figure);
    const redirected = new Set();
    for (const { half, side, entries } of groupSankeyCallouts(labels)) {
      if (!entries.length) continue;
      const list = document.createElement("ul");
      list.className = `sankey-share-${half} sankey-share-${side}`;
      const upper = half === "upper";
      const outward = upper ? [...entries].reverse() : entries;
      const inset = outward.map(({ row, y }, i) => {
        if (!upper && y < 50) redirected.add(row);
        return `calc(var(--sankey-pie-size) * ${Math.max(0, (upper ? 50 - y : y - 50)) / 100} - var(--sankey-label-step) * ${i})`;
      });
      list.style.setProperty("--callout-inset", `max(3px, ${inset.join(", ")})`);
      list.append(...entries.map(({ row }) => row));
      figure.append(list);
    }
    figure.append(heading, pie, leaders);

    callouts.push(() => {
      const box = figure.getBoundingClientRect(), disc = pie.getBoundingClientRect();
      if (!box.width || !box.height) return;
      leaders.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
      const scale = box.width / figure.offsetWidth;
      leaders.replaceChildren(...labels.map(({ row, x, y, side }) => {
        const rect = row.getBoundingClientRect();
        const x0 = disc.left - box.left + x / 100 * disc.width;
        const y0 = disc.top - box.top + y / 100 * disc.height;
        const x1 = (side < 0 ? rect.right : rect.left) - box.left - side * 4 * scale;
        const y1 = rect.top - box.top + rect.height / 2;
        const edge = (side < 0 ? disc.left : disc.right) - box.left;
        const bend = redirected.has(row) ? edge + side * 2 * scale : (x0 + x1) / 2;
        return svgNode("path", {
          d: `M${x0} ${y0} L${bend} ${y1} H${x1}`,
        });
      }));
    });
    resize.observe(figure);
    return group;
  }

  panel.addEventListener("keydown", (event) => { if (event.key === "Escape") dismiss?.(); });
  perspective.addEventListener("change", () => render());
  return {
    show(label, tracks, categories, onDismiss, { stage, showPerspectives = false } = {}) {
      dismiss = onDismiss;
      perspectiveLabel.hidden = !showPerspectives;
      if (showPerspectives) {
        const all = sankeyTrackObservations(tracks);
        perspectiveName.textContent = ui("印象の視点", "Impression perspective");
        perspective.replaceChildren(...Object.entries(perspectives()).map(([value, name]) => {
          const count = value === "all" ? all.length : all.filter((record) => impressionPerspective(record) === value).length;
          const option = new Option(`${name} (${count})`, value);
          option.disabled = !count;
          return option;
        }));
      }
      render = () => {
        resetCallouts();
        const filter = showPerspectives && perspective.value !== "all" ? perspective.value : null;
        const { total, groups } = summarizeSankeySelection(tracks, stage,
          (record) => !filter || impressionPerspective(record) === filter);
        const name = label || ui("構成比", "Breakdown");
        title.textContent = `${name} · ${ui(`${total}件`, `${total} records`)}`;
        if (!total) {
          const empty = document.createElement("p");
          empty.textContent = ui("該当する観察記録はありません", "No matching observations");
          content.replaceChildren(empty);
          return;
        }
        board = document.createElement("div");
        board.className = "sankey-share-board";
        board.append(...groups.map(({ stage: id, shares }) => makeGroup(id, shares, categories)));
        content.replaceChildren(board);
        resize.observe(content);
        resize.observe(board);
        fit();
      };
      panel.hidden = false;
      render();
      panel.focus({ preventScroll: true });
    },
    hide() {
      panel.hidden = true;
      resetCallouts();
      content.replaceChildren();
      render = () => {};
      dismiss = null;
    },
  };
}

export function createTerraceSankey(root) {
  const mount = root.querySelector(".sankey-mount");
  const tooltip = root.querySelector(".sankey-tooltip");
  const details = createSankeyDetails(root);
  let library, chart, revision = 0;
  const allTimeCharts = new Map();
  const columnOrder = [0, 1, 2, 3];
  let currentView;
  const chartWidth = () => {
    const { width, height } = mount.getBoundingClientRect();
    return height > 0 ? Math.max(BASE_CHART_WIDTH, Math.floor(width / height * CHART_HEIGHT)) : BASE_CHART_WIDTH;
  };
  function draw(view, width) {
    const { sankey, records, catalog, includeAllPlaces, allTime, groupPlaces, cacheKey } = view;
    const graph = buildTerraceSankey(records, catalog, { includeAllPlaces, tagLayout: true, groupPlaces, columnOrder });
    chart = renderChart(sankey, graph, mount, tooltip, details, {
      allTime, overview: allTime && includeAllPlaces, width, columnOrder, onSwap,
    });
    if (allTime) allTimeCharts.set(cacheKey, { ...view, chart });
  }
  function onSwap(index) {
    const control = chart.element.querySelector(`[data-swap-column="${index}"]`);
    const focused = document.activeElement === control;
    [columnOrder[index], columnOrder[index + 1]] = [columnOrder[index + 1], columnOrder[index]];
    chart.clear(true);
    allTimeCharts.clear();
    draw(currentView, chartWidth());
    if (focused) chart.element.querySelector(`[data-swap-column="${index}"]`).focus();
  }
  new ResizeObserver(() => {
    if (!chart || !currentView || root.hidden) return;
    const width = chartWidth();
    if (chart.width === width) return;
    const selection = chart.getSelection();
    chart.clear();
    draw(currentView, width);
    if (selection) chart.restoreSelection(selection);
  }).observe(mount);
  function status(text) {
    const label = document.createElement("p");
    label.className = "sankey-status";
    label.textContent = text;
    mount.replaceChildren(label);
  }
  return {
    async update(records, catalog, { includeAllPlaces = false, allTime = false, groupPlaces = false } = {}) {
      const current = ++revision;
      chart?.clear();
      chart = null;
      currentView = null;
      tooltip.hidden = true;
      const english = isEnglish();
      const cacheKey = `${includeAllPlaces}:${groupPlaces}`;
      const cached = allTime ? allTimeCharts.get(cacheKey) : null;
      if (cached && cached.records === records && cached.catalog === catalog && cached.english === english && cached.chart.width === chartWidth()) {
        chart = cached.chart;
        currentView = cached;
        mount.replaceChildren(chart.element);
        return;
      }
      if (allTime || !library) status(ui("サンキー図を読み込み中", "Loading the Sankey diagram"));
      library ??= import("https://cdn.jsdelivr.net/npm/d3-sankey@0.12.3/+esm");
      try {
        const { sankey } = await library;
        if (allTime) await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        if (current !== revision) return;
        currentView = { sankey, records, catalog, includeAllPlaces, allTime, groupPlaces, cacheKey, english };
        draw(currentView, chartWidth());
      } catch (error) {
        library = null;
        if (current === revision) status(ui("サンキー図を表示できませんでした", "Could not display the Sankey diagram"));
        console.warn("Terrace Sankey unavailable", error);
      }
    },
    hasSelection() { return chart?.hasSelection() ?? false; },
    highlightComparison(selection) { return chart?.highlightComparison(selection) ?? false; },
    highlightPlace(code, activity) { chart?.highlightPlace(code, activity); },
    clearGuide() { chart?.clearGuide(); },
    show(visible) { root.hidden = !visible; if (!visible) chart?.clear(); },
    unavailable() { status(ui("観察データを読み込めませんでした", "Could not load observations")); },
  };
}
