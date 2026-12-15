/** Renders an addressable, manually paced deck without loading the map or survey API. */
import { deckViewParams, readDeckView } from "../js/deckViewState.js?v=20261207-2d-period";
import { deckSources, slides as allSlides, views } from "./content.js?v=20261207-guide-2d-layout";
import { typeSlideLines } from "./typewriter.js?v=20261207-visible-dots";

const state = readDeckView(location.search);
const embedded = window.parent !== window && new URLSearchParams(location.search).get("embedded") === "1";
const english = state.lang === "en";
const ui = (ja, en) => english ? en : ja;
const openViewLabel = ui("画面を開く", "Open view");
const format = (number) => String(number).padStart(2, "0");
const deck = document.querySelector("#deck");
const pageNumber = document.querySelector("#page-number");
const pageMarks = document.querySelector("#page-marks");
const returnLink = document.querySelector("#return-link");
const language = document.querySelector("#language-link");
const showCover = false;
const showAnalysis = false;
const slides = allSlides.filter(({ figure }) =>
  (showCover || figure !== "scope") && (showAnalysis || figure !== "analysis"));
let index;

const sectionHashes = {
  scope: "#slide-01", location: "#slide-02", levels: "#slide-04", overview: "#slide-05",
  "tutorial-details": "#use-2d-details",
};
const analysisHashes = { "3d": "#slide-06", "2d": "#slide-07", sankey: "#slide-08" };
const slideHash = (i) => {
  const { figure, view } = slides[i];
  if (figure === "tutorial") return `#use-${view}`;
  if (figure === "analysis") return analysisHashes[view];
  return sectionHashes[figure];
};
function fromHash() {
  const hash = location.hash === "#slide-03" ? sectionHashes.location : location.hash;
  if (!showAnalysis) {
    const view = Object.keys(analysisHashes).find((key) => analysisHashes[key] === hash);
    if (view) return slides.findIndex((slide) => slide.figure === "tutorial" && slide.view === view);
  }
  return Math.max(0, slides.findIndex((_, i) => slideHash(i) === hash));
}
function terraceLink(view = state.view) {
  return `../?${deckViewParams({ ...state, view })}`;
}
function closeOverlay(view = null) {
  window.parent.postMessage({ type: "terrace-slides", view }, location.origin);
}

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function emphasizeParagraph(className, text, phrase) {
  const paragraph = node("p", className, text);
  const start = text.indexOf(phrase);
  if (start < 0) return paragraph;
  const emphasis = node("strong", "text-emphasis", phrase);
  paragraph.replaceChildren(text.slice(0, start), emphasis, text.slice(start + phrase.length));
  return paragraph;
}

function viewLink(text, view) {
  const link = node("a", "view-link", text);
  link.href = terraceLink(view);
  if (embedded) link.addEventListener("click", (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    closeOverlay(view ?? null);
  });
  return link;
}

function photo(file, alt, className = "") {
  const image = node("img", className);
  image.src = `./assets/${file}`;
  image.alt = alt;
  image.decoding = "async";
  image.draggable = false;
  return image;
}

function coverPhoto() {
  const figure = node("figure", "slide-figure cover-photo");
  const pointer = node("span", "dot-pointer cover-pointer");
  pointer.setAttribute("aria-hidden", "true");
  const lens = node("div", "cover-lens");
  const place = ui("柏駅 千葉県", "Kashiwa Station, Chiba");
  const frame = node("iframe", "cover-map");
  frame.title = ui("柏駅周辺の Google マップ", "Google Maps around Kashiwa Station");
  frame.tabIndex = -1;
  frame.setAttribute("aria-hidden", "true");
  frame.addEventListener("load", () => frame.classList.add("is-map-ready"), { once: true });
  frame.src = `https://maps.google.com/maps?${new URLSearchParams({ q: place, z: 16, hl: state.lang, output: "embed" })}`;
  lens.append(
    photo("world-dots.png", "", "cover-japan"),
    photo("kashiwa-map.png", ui("柏駅周辺の地図", "Map of the Kashiwa Station area"), "cover-region"),
    frame,
  );
  const openMap = node("a", "cover-google-link", ui("Google マップで柏駅を開く", "Open Kashiwa Station in Google Maps"));
  openMap.href = `https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: place })}`;
  openMap.target = "_blank";
  openMap.rel = "noopener noreferrer";
  figure.append(photo("world-dots.png", "", "cover-world"), lens, pointer, openMap);
  return figure;
}

function stationPhoto() {
  const figure = node("figure", "slide-figure station-photo");
  const appendOutput = (log, text) => {
    text.split("\n").forEach((line, index) => {
      if (index) log.append("\n");
      if (line) log.append(node("span", "station-output", line));
    });
    typeSlideLines(log.querySelectorAll(".station-output"), { maxDuration: 180, lineGap: 40 });
  };
  const analysis = node("pre", "station-analysis");
  appendOutput(analysis, "[ANALYSIS]\n> People density   : OK\n> Congestion data  : OK\n> Place usage      : FAILED");
  const action = node("pre", "station-action");
  const command = node("span", "station-command", "$ Action instal");
  typeSlideLines([command], { maxDuration: 570 });
  const enter = node("span", "station-enter", "Enter ↵");
  enter.setAttribute("aria-hidden", "true");
  action.append(command, enter, "\n\n");
  appendOutput(action, "Talking…\ntaking a break…\nProtest activities…\nperforming on the street…\n\n✓ completed");
  figure.append(
    photo("station-terminal.png", ui("ドット風に加工した柏駅の写真", "Dotted rendering of the Kashiwa Station facade")),
    analysis, action,
  );
  return figure;
}

function stationLoader() {
  const loader = node("div", "station-loader");
  loader.setAttribute("aria-hidden", "true");
  const track = node("span", "station-load-track");
  track.append(node("span", "station-load-fill"));
  loader.append(node("span", "station-building"), track);
  return loader;
}

function scopeButton(text) {
  const button = node("button", "slide-jump", text);
  button.type = "button";
  return button;
}

function buildScopePanel() {
  const region = node("div", "scope-region");
  const panel = node("div", "scope-panel scope-description");
  const details = node("div", "scope-panel scope-details");
  details.id = "scope-details";
  details.hidden = true;
  const open = scopeButton(ui("→ 分類を見る", "→ View classifications"));
  const close = scopeButton(ui("→ 閉じる", "→ Close"));
  const classification = node("div", "scope-classification");
  let mapReady;
  open.setAttribute("aria-controls", details.id);
  open.setAttribute("aria-expanded", "false");
  function setExpanded(expanded) {
    panel.hidden = expanded;
    details.hidden = !expanded;
    open.setAttribute("aria-expanded", String(expanded));
    (expanded ? close : open).focus({ preventScroll: true });
    if (expanded && !mapReady) {
      classification.textContent = ui("場所の地図を読み込み中…", "Loading the place map…");
      mapReady = import("./scopeMap.js?v=20261215-wd-place-codes").then(({ buildScopeMap }) => buildScopeMap(classification, ui))
        .catch(() => {
          classification.textContent = ui("地図を読み込めませんでした。閉じて、分類を開き直してください。", "Could not load the map. Close and reopen classifications to try again.");
          mapReady = undefined;
        });
    }
  }
  open.addEventListener("click", () => setExpanded(true));
  close.addEventListener("click", () => setExpanded(false));
  region.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || details.hidden) return;
    event.preventDefault();
    event.stopPropagation();
    setExpanded(false);
  });
  details.append(node("h2", "", ui("場所の分類", "Place classification")), classification, close);
  const coordinates = node("p");
  coordinates.append(
    node("strong", "", ui("座標", "Coordinates")),
    ui("は観察対象の位置ではなく、\n観察者が", " identify where the observer "),
    node("strong", "", ui("記録した場所", "recorded the entry")),
    ui("である。", ", rather than the position of the person observed."),
  );
  const grouping = node("p");
  grouping.append(node("strong", "", ui("観察された場所は、場所の記録を基に分類。", "Observations are grouped by their recorded place.")));
  panel.append(
      node("h2", "", ui("［記録の座標］", "[ Record coordinates ]")),
      coordinates,
      node("h2", "", ui("［場所の分類］", "[ Place classification ]")),
      grouping,
      open,
    );
  region.append(panel, details);
  return region;
}

function buildOverview() {
  const group = node("div", "overview-views");
  for (const { view, overviewImage, [state.lang]: [title, summary] } of views) {
    const section = node("section", "");
    const link = viewLink(openViewLabel, view);
    link.setAttribute("aria-label", ui(`${title}を開く`, `Open the ${title}`));
    const figure = node("figure", "slide-figure overview-photo");
    figure.append(photo(overviewImage, ui(`${title}の画面`, `${title} screenshot`)));
    section.append(figure, node("h2", "", title), node("p", "", summary), link);
    group.append(section);
  }
  return group;
}

function buildSources() {
  const sources = node("ul", "deck-sources");
  for (const [i, source] of deckSources.entries()) {
    const link = node("a", "", `[${i + 1}] ${source[state.lang]}`);
    link.href = source.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    const item = node("li");
    item.append(link);
    sources.append(item);
  }
  return sources;
}

function buildEvidence(chart) {
  const [title, ...labels] = chart[state.lang];
  const evidence = node("figure", "evidence");
  evidence.append(node("figcaption", "", title));
  const list = node("ul");
  const max = Math.max(...chart.counts);
  for (const [i, count] of chart.counts.entries()) {
    const row = node("li");
    const bar = node("span", "evidence-track");
    const fill = node("span");
    fill.style.width = `${count / max * 100}%`;
    bar.setAttribute("aria-hidden", "true");
    bar.append(fill);
    row.append(node("span", "", labels[i]), bar, node("b", "", ui(`${count}件`, String(count))));
    list.append(row);
  }
  evidence.append(list, node("p", "analysis-source", ui("出典：2026年10月23日 夜間観察記録を集計", "Source: Aggregated nighttime observations, 23 October 2026")));
  return evidence;
}

function buildAnalysis(chart, result, discussion) {
  const analysis = node("div", "analysis-copy");
  for (const [label, body] of [[ui("結果", "Results"), result], [ui("考察", "Discussion"), discussion]]) {
    const section = node("section");
    section.append(node("h2", "", label), node("p", "", body));
    analysis.append(section);
  }
  analysis.append(node("p", "analysis-source", ui("件数は人物観察の記録数であり、人数ではない。",
    "2026-10-23 nighttime survey · Person observations, not headcounts")));
  return [analysis, buildEvidence(chart)];
}

const demoPoints = { "3d": [82, 833], "2d": [743, 346], sankey: [711, 455] };
function buildTutorial(view, guideSections) {
  const copy = node("div", "analysis-copy tutorial-copy");
  const labels = ui(["可視化方法", "機能", "見方"], ["Visualization", "Controls", "How to read"]);
  guideSections.forEach((text, index) => {
    const section = node("section");
    const paragraph = view === "2d" && index === 1 ? emphasizeParagraph("", text, ui("場所を選択", "Select a place")) : node("p", "", text);
    section.append(node("h2", "", `[${labels[index]}]`), paragraph);
    copy.append(section);
  });
  const demo = node("figure", "tutorial-figure");
  demo.classList.add(`tutorial-${view}`);
  const preview = node("div", "tutorial-preview");
  const screen = node("div", "tutorial-screen");
  const [x, y] = demoPoints[view];
  const [width, height] = view === "2d" ? [1440, 810] : [1128, 852];
  demo.style.setProperty("--click-x", `${x / width * 100}%`);
  demo.style.setProperty("--click-y", `${y / height * 100}%`);
  const cursor = node("span", "tutorial-cursor");
  cursor.setAttribute("aria-hidden", "true");
  cursor.append(node("span", "dot-pointer tutorial-pointer"));
  const before = view === "3d" ? ui("「場所」を表示した3D画面", "3D view showing Places") : ui("操作前の画面", "Before the click");
  const after = view === "3d" ? ui("「感情」を表示した3D画面", "3D view showing Feelings") : ui("クリック後の画面", "After the click");
  const versions = { "3d": "?v=20261207-places", "2d": "?v=20261207-wide-detail" };
  const beforeImage = `deck-tutorial-${view}-before.png${versions[view] ?? ""}`;
  screen.append(photo(beforeImage, before),
    photo(`deck-tutorial-${view}-after.png${view === "2d" ? versions["2d"] : ""}`, after, "tutorial-after"));
  preview.append(screen, cursor);
  const caption = node("figcaption");
  caption.append(viewLink(openViewLabel, view));
  demo.append(preview, caption);
  return [copy, demo];
}

function buildPlaceTutorial(panels, view) {
  const figure = node("figure", "place-tutorial");
  const preview = node("div", "place-tutorial-preview");
  preview.append(photo("deck-tutorial-2d-after.png?v=20261207-wide-detail",
    ui("場所を選択した2D画面", "2D map with a place selected")));
  for (const { id, [state.lang]: [title, description] } of panels) {
    const callout = node("section", `place-tutorial-callout place-tutorial-${id}`);
    callout.append(node("h2", "", `[${title}]`), node("p", "", description));
    preview.append(callout);
  }
  const caption = node("figcaption");
  caption.append(viewLink(openViewLabel, view));
  figure.append(preview, caption);
  return figure;
}

let clearTransition = () => {};
function switchPage(page, titleDuration) {
  clearTransition();
  const previous = deck.querySelector(".slide-page");
  const focused = previous.contains(document.activeElement);
  page.classList.toggle("is-entering", Boolean(titleDuration));
  if (titleDuration) {
    page.classList.add("is-revealing");
    page.addEventListener("animationend", (event) => {
      if (event.animationName === "assemble-dots") page.classList.remove("is-revealing");
    });
  }
  previous.replaceWith(page);
  if (focused) {
    page.tabIndex = -1;
    page.focus({ preventScroll: true });
  }
  if (!titleDuration) return;
  const finish = () => {
    if (clearTransition !== finish) return;
    clearTransition = () => {};
    clearTimeout(timer);
    page.classList.remove("is-entering");
  };
  clearTransition = finish;
  const timer = setTimeout(finish, titleDuration);
}

let stationExit;
function show(nextIndex, updateHash = true) {
  if (nextIndex < 0 || nextIndex >= slides.length || nextIndex === index) return;
  if (stationExit && updateHash) return;
  if (!updateHash && stationExit) {
    stationExit.animation?.cancel();
    stationExit = undefined;
  }
  const fill = updateHash && nextIndex > index && deck.querySelector(".station-load-fill");
  if (fill && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const exit = { animation: null };
    stationExit = exit;
    const initialFill = fill.getAnimations()[0];
    Promise.resolve(initialFill?.finished).catch(() => {}).then(async () => {
      if (stationExit !== exit) return;
      exit.animation = fill.animate([
        { width: "40%" },
        { width: "69%", offset: .4 },
        { width: "100%", offset: .85 },
        { width: "100%" },
      ], {
        duration: 640, easing: "ease-in-out", fill: "forwards",
      });
      await exit.animation.finished.catch(() => {});
      if (stationExit !== exit) return;
      stationExit = undefined;
      renderSlide(nextIndex, updateHash);
    });
    return;
  }
  renderSlide(nextIndex, updateHash);
}

function renderSlide(nextIndex, updateHash) {
  const initial = index === undefined;
  index = nextIndex;
  const { figure, view, chart, prompt, guideSections, panels, [state.lang]: [chapter, title, lead, note] } = slides[index];
  deck.classList.toggle("has-fixed-rule", figure !== "scope" && figure !== "location");
  const page = node("article", `slide-page page-${figure}`);
  page.classList.toggle("page-green", figure !== "scope" && figure !== "location" && figure !== "levels");
  page.setAttribute("aria-labelledby", "slide-title");
  const slide = node("div", `slide slide-terminal slide-${figure}`);
  page.append(slide);
  const heading = node("h1", "", title || chapter);
  heading.id = "slide-title";
  {
    const copy = node("div", "slide-copy");
    if (figure === "scope") copy.append(node("p", "cover-brand", "KASHIWA AFTER DARK"));
    copy.append(node("p", "terminal-prompt", prompt), heading);
    if (figure === "tutorial" || figure === "tutorial-details") {
      copy.append(figure === "tutorial" && view === "2d"
        ? emphasizeParagraph("tutorial-lead", lead, ui("行動", "activities"))
        : node("p", "tutorial-lead", lead));
    }
    if (figure === "scope") copy.append(node("p", "cover-kicker", "> WHAT WE EXPLORED"));
    if (!["analysis", "tutorial", "tutorial-details", "levels"].includes(figure)) {
      if (lead) copy.append(node("p", "lead", lead));
      if (note) copy.append(node("p", "note", note));
    }
    slide.append(copy);
    if (figure === "scope") slide.append(coverPhoto(), node("p", "cover-caption", "[VIEW]  KASHIWA STATION DECK"));
    if (figure === "location") {
      if (!english) heading.replaceChildren("柏駅東口前の", node("strong", "", "デッキ"), "に絞って観察を見る");
      copy.append(stationLoader());
      slide.append(stationPhoto(), buildScopePanel());
    }
    if (figure === "levels") {
      const summary = node("div", "levels-summary");
      summary.append(
        node("h2", "", ui("［デッキとは］", "[ What is the deck? ]")),
        emphasizeParagraph("lead", lead, lead.split("\n")[1]),
        node("h2", "levels-plaza-heading", ui("［広場であり、通路でもある］", "[ A plaza and a walkway ]")),
        emphasizeParagraph("note", note, ui("柏市の玄関口", "city’s gateway")),
      );
      slide.append(summary, buildSources());
    }
    if (figure === "overview") slide.append(buildOverview());
    if (figure === "analysis") slide.append(...buildAnalysis(chart, lead, note));
    if (figure === "tutorial") slide.append(...buildTutorial(view, guideSections[state.lang]));
    if (figure === "tutorial-details") slide.append(buildPlaceTutorial(panels, view));
  }
  const coverOpening = initial && figure === "scope";
  const titleDuration = coverOpening ? 0 : typeSlideLines([heading], { maxDuration: 600 });
  if (coverOpening) {
    page.classList.add("cover-opening");
    const lines = page.querySelectorAll(".cover-brand, .terminal-prompt, h1, .cover-kicker, .lead, .cover-caption");
    const duration = typeSlideLines(lines, { maxDuration: 390, lineGap: 35 });
    if (duration) page.style.setProperty("--cover-map-delay", `${duration + 80}ms`);
  } else {
    typeSlideLines(page.querySelectorAll(".terminal-prompt"));
  }
  switchPage(page, titleDuration);
  pageNumber.textContent = `${format(index + 1)} / ${format(slides.length)}`;
  for (const [i, mark] of [...pageMarks.children].entries()) mark.classList.toggle("current", index === i);
  if (updateHash) {
    history.replaceState(history.state, "", slideHash(index));
  }
  language.href = `?${deckViewParams({ ...state, lang: ui("en", "ja") })}${slideHash(index)}`;
}

document.documentElement.lang = state.lang;
document.documentElement.classList.toggle("is-embedded", embedded);
document.title = ui("テラスの解説 | Kashiwa After Dark", "Terrace slides | Kashiwa After Dark");
returnLink.href = terraceLink();
returnLink.querySelector("span").textContent = ui("テラスに戻る", "Back to terrace");
language.textContent = ui("EN", "JA");
language.lang = ui("en", "ja");
language.setAttribute("aria-label", ui("英語に切り替える", "Switch to Japanese"));
pageMarks.replaceChildren(...slides.map(() => node("span")));
pageNumber.setAttribute("aria-label", ui("スライド番号", "Slide number"));
window.addEventListener("hashchange", showAddress);

let gesture;
deck.addEventListener("pointerdown", (event) => {
  if (!event.isPrimary || event.button !== 0 || event.target.closest("a, button")) return;
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY };
  deck.setPointerCapture(event.pointerId);
});
deck.addEventListener("pointermove", (event) => {
  if (gesture?.id !== event.pointerId) return;
  const dx = event.clientX - gesture.x;
  const dy = event.clientY - gesture.y;
  if (!gesture.axis && Math.hypot(dx, dy) < 8) return;
  gesture.axis ??= Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
  const distance = gesture.axis === "x" ? dx : dy;
  const atEdge = (distance > 0 && index === 0) || (distance < 0 && index === slides.length - 1);
  deck.style.setProperty(`--drag-${gesture.axis}`, `${Math.max(-75, Math.min(75, distance * (atEdge ? .12 : .42)))}px`);
});
function finishDrag(event) {
  if (gesture?.id !== event.pointerId) return;
  const dx = event.clientX - gesture.x;
  const dy = event.clientY - gesture.y;
  const axis = gesture.axis ?? (Math.abs(dx) >= Math.abs(dy) ? "x" : "y");
  const distance = axis === "x" ? dx : dy;
  gesture = undefined;
  deck.style.removeProperty("--drag-x");
  deck.style.removeProperty("--drag-y");
  if (event.type === "pointerup" && Math.abs(distance) >= 28) {
    show(index - Math.sign(distance));
  }
}
for (const eventName of ["pointerup", "pointercancel", "lostpointercapture"]) {
  deck.addEventListener(eventName, finishDrag);
}

let wheelAt = -Infinity;
let wheelDistance = 0;
let wheelAxis;
deck.addEventListener("wheel", (event) => {
  if (event.ctrlKey || event.metaKey || event.target.closest(".scope-places")) return;
  const axis = event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY) ? "x" : "y";
  const delta = axis === "x" ? event.deltaX || event.deltaY : event.deltaY;
  if (!delta) return;
  event.preventDefault();
  if (axis !== wheelAxis || Math.sign(delta) !== Math.sign(wheelDistance) ||
      event.timeStamp - wheelAt > 160) wheelDistance = 0;
  wheelAxis = axis;
  wheelAt = event.timeStamp;
  wheelDistance += delta * (event.deltaMode === 1 ? 24 : event.deltaMode === 2 ? 72 : 1);
  if (Math.abs(wheelDistance) >= 72) {
    show(index + Math.sign(wheelDistance));
    wheelDistance = 0;
  }
}, { passive: false });

function keyTarget(key) {
  return new Map([["ArrowLeft", index - 1], ["ArrowRight", index + 1],
    ["ArrowUp", index - 1], ["ArrowDown", index + 1], ["Home", 0], ["End", slides.length - 1]]).get(key);
}
window.addEventListener("message", ({ origin, source, data }) => {
  if (!embedded || origin !== location.origin || source !== window.parent || data?.type !== "terrace-slide-key") return;
  const target = keyTarget(data.key);
  if (target !== undefined) show(target);
});
window.addEventListener("keydown", (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  if (embedded && event.key === "Escape") {
    event.preventDefault();
    closeOverlay();
    return;
  }
  const target = keyTarget(event.key);
  if (target === undefined) return;
  event.preventDefault();
  show(target);
});
function showAddress() {
  show(fromHash(), false);
  const open = deck.querySelector('[aria-controls="scope-details"]');
  if (open && location.hash === "#slide-03" && open.getAttribute("aria-expanded") === "false") open.click();
}
const fitSlide = () => {
  const { clientWidth, clientHeight } = deck;
  deck.style.setProperty("--slide-scale", Math.min(clientWidth / 960, clientHeight / 540));
};
new ResizeObserver(fitSlide).observe(deck);
fitSlide();
showAddress();
