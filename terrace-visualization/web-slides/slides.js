/** Renders an addressable, manually paced deck without loading the map or survey API. */
import { deckViewParams, readDeckView } from "../js/deckViewState.js";
import { slides } from "./content.js?v=20261206-terminal";
import { slideFigure, terminalCover } from "./figures.js?v=20261206-terminal";

const state = readDeckView(location.search);
const embedded = window.parent !== window && new URLSearchParams(location.search).get("embedded") === "1";
const english = state.lang === "en";
const ui = (ja, en) => english ? en : ja;
const format = (number) => String(number).padStart(2, "0");
const deck = document.querySelector("#deck");
const previous = document.querySelector("#previous");
const next = document.querySelector("#next");
const pageNumber = document.querySelector("#page-number");
const pages = document.querySelector("#pages");
const returnLink = document.querySelector("#return-link");
const language = document.querySelector("#language-link");
let index;

function fromHash() {
  const match = /^#slide-(\d{1,2})$/u.exec(location.hash);
  const number = match ? Number(match[1]) : 1;
  return Math.max(0, Math.min(slides.length - 1, number - 1));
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

function show(nextIndex, updateHash = true) {
  if (nextIndex < 0 || nextIndex >= slides.length || nextIndex === index) return;
  index = nextIndex;
  const { figure, view, steps, [state.lang]: [chapter, title, lead, note] } = slides[index];
  const terminal = figure === "scope" || Boolean(steps);
  const slide = node("article", `slide slide-${figure}`);
  slide.classList.toggle("slide-terminal", terminal);
  slide.setAttribute("aria-labelledby", "slide-title");
  const copy = node("div", "slide-copy");
  const heading = node("h1", "", title);
  heading.id = "slide-title";
  if (terminal) {
    copy.append(node("p", "terminal-prompt", figure === "scope" ? "$ ./observe --area deck" : "$ ./observe --place bench"));
  }
  copy.append(node("p", "chapter", `${format(index + 1)} / ${chapter}`), heading, node("p", "lead", lead));
  slide.append(copy);
  if (steps) {
    const list = node("ol", "terminal-steps");
    for (const [i, { view: target, [state.lang]: [label, description] }] of steps.entries()) {
      const item = node("li", "terminal-step");
      const number = node("span", "terminal-step-number", format(i + 1));
      number.setAttribute("aria-hidden", "true");
      item.append(number, viewLink(label, target), node("p", "", description));
      list.append(item);
    }
    slide.append(list, node("p", "note terminal-note", note));
  } else {
    copy.append(node("p", "note", note));
    if (view) copy.append(viewLink(ui(`${chapter}を開く`, `Open the ${chapter}`), view));
    const visual = node("figure", "slide-figure");
    visual.innerHTML = terminal ? terminalCover(english) : slideFigure(figure, english);
    visual.append(node("figcaption", "", ui("模式図", "Schematic")));
    slide.append(visual);
  }
  deck.querySelector(".slide").replaceWith(slide);
  previous.disabled = index === 0;
  next.disabled = index === slides.length - 1;
  pageNumber.textContent = `${format(index + 1)} / ${format(slides.length)}`;
  for (const [i, button] of [...pages.children].entries()) {
    if (i === index) button.setAttribute("aria-current", "step");
    else button.removeAttribute("aria-current");
  }
  if (updateHash) {
    history.replaceState(history.state, "", `#slide-${format(index + 1)}`);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  language.href = `?${deckViewParams({ ...state, lang: ui("en", "ja") })}#slide-${format(index + 1)}`;
}

document.documentElement.lang = state.lang;
document.documentElement.classList.toggle("is-embedded", embedded);
document.title = ui("テラスの解説 | Kashiwa After Dark", "Terrace slides | Kashiwa After Dark");
returnLink.href = terraceLink();
returnLink.querySelector("span").textContent = ui("テラスに戻る", "Back to terrace");
language.textContent = ui("EN", "JA");
language.lang = ui("en", "ja");
language.setAttribute("aria-label", ui("英語に切り替える", "Switch to Japanese"));
pages.setAttribute("aria-label", ui("スライド番号", "Choose a slide"));
previous.setAttribute("aria-label", previous.title = ui("前のスライド", "Previous slide"));
next.setAttribute("aria-label", next.title = ui("次のスライド", "Next slide"));
for (const [i, slide] of slides.entries()) {
  const button = node("button", "page-dot", String(i + 1));
  button.type = "button";
  button.setAttribute("aria-label", `${i + 1}: ${slide[state.lang][0]}`);
  button.addEventListener("click", () => show(i));
  pages.append(button);
}
previous.addEventListener("click", () => show(index - 1));
next.addEventListener("click", () => show(index + 1));
window.addEventListener("hashchange", () => show(fromHash(), false));
function keyTarget(key) {
  return new Map([["ArrowLeft", index - 1], ["ArrowRight", index + 1], ["Home", 0], ["End", slides.length - 1]]).get(key);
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
show(fromHash(), false);
