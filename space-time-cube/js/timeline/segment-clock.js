const digits = ["abcdef", "bc", "abdeg", "abcdg", "bcfg", "acdfg", "acdefg", "abc", "abcdefg", "abcdfg"];
const segments = [
  "3,1 13,1 15,3 13,5 3,5 1,3",
  "14,6 16,4 18,6 18,14 16,16 14,14",
  "14,20 16,18 18,20 18,28 16,30 14,28",
  "3,29 13,29 15,31 13,33 3,33 1,31",
  "0,20 2,18 4,20 4,28 2,30 0,28",
  "0,6 2,4 4,6 4,14 2,16 0,14",
  "5,15 13,15 15,17 13,19 5,19 3,17",
];

export function renderSegmentClock(target, value) {
  if (!target || target.dataset.time === value) return;
  target.dataset.time = value;
  const doc = target.ownerDocument;
  const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 94 34");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", value);
  svg.classList.add("segment-clock");
  for (const [index, char] of [...value.replace(":", "")].entries()) {
    for (const [segment, points] of segments.entries()) {
      const mark = doc.createElementNS(svg.namespaceURI, "polygon");
      mark.setAttribute("points", points);
      mark.setAttribute("transform", "translate(" + ([0, 22, 53, 75][index]) + " 0)");
      if ((digits[char] ?? (char === "-" ? "g" : "")).includes("abcdefg"[segment])) mark.classList.add("is-lit");
      svg.append(mark);
    }
  }
  for (const y of [11, 23]) {
    const dot = doc.createElementNS(svg.namespaceURI, "circle");
    dot.setAttribute("cx", "46");
    dot.setAttribute("cy", String(y));
    dot.setAttribute("r", "2");
    dot.classList.add("is-lit");
    svg.append(dot);
  }
  target.replaceChildren(svg);
}
