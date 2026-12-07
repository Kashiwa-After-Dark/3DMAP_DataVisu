/**
 * Adapted from motion-anything fx-typewriter-multi (Copyright 2026 nexu.io).
 * Apache-2.0: see LICENSE.motion-anything.txt. This adaptation keeps the
 * existing slide layout, types Japanese graphemes, and finishes without looping.
 * https://github.com/nexu-io/motion-anything/tree/2b780435564058d5bddf2f06e69122a3ac9c0a4c/recipes/slides/fx-typewriter-multi
 */
const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
const glyphs = (value) => segmenter ? Array.from(segmenter.segment(value), ({ segment }) => segment) : Array.from(value);

export function typeSlideLines(lines, { maxDuration = 1200, lineGap = null } = {}) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !CSS.supports("animation-timing-function", "step-end")) return;
  let duration = 0;
  lines.forEach((line) => {
    const count = glyphs(line.textContent).filter((glyph) => /\S/u.test(glyph)).length;
    const step = Math.min(52, maxDuration / Math.max(count, 1));
    const nodes = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    while (nodes.nextNode()) textNodes.push(nodes.currentNode);
    let offset = lineGap === null || duration === 0 ? 0 : duration + lineGap;
    for (const original of textNodes) {
      const accessible = document.createElement("span");
      accessible.className = "typing-readable";
      accessible.textContent = original.data;
      const visual = document.createElement("span");
      visual.setAttribute("aria-hidden", "true");
      for (const glyph of glyphs(original.data)) {
        if (/^\s+$/u.test(glyph)) {
          visual.append(glyph);
          continue;
        }
        const char = document.createElement("span");
        char.className = "typing-glyph";
        char.textContent = glyph;
        char.style.setProperty("--typing-delay", `${offset}ms`);
        char.style.setProperty("--typing-step", `${step}ms`);
        visual.append(char);
        offset += step;
      }
      original.replaceWith(accessible, visual);
    }
    const last = [...line.querySelectorAll(".typing-glyph")].at(-1);
    last?.classList.add("typing-last");
    duration = Math.max(duration, offset);
  });
  return duration;
}
