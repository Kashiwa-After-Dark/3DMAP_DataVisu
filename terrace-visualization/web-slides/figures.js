/** Small schematic figures for the slide deck; no chart here encodes measured values. */
const deck = "M82 139H185L216 173H444L491 127H553V225L505 268H274L226 311H157L184 256H114L82 225Z";
const deckMap = `
  <path d="M146 37H490V126L450 166H218L184 134H146Z" class="building"/>
  <path d="${deck}" class="platform"/>
  <path d="M222 214h60l14 14-17 28h-57l-16-19Z M357 211h68l12 16-14 24h-66l-13-20Z" class="opening"/>
  <path d="M91 190h43l28 16h307l34-28h47M156 208l39 34-25 54" class="route"/>
  <path d="M505 145h38m-38 6h38m-38 6h38m-38 6h38m-38 6h38" class="rails"/>
  <path d="M145 230h14m8 0h16m298 4h20m-28 9h20" class="benches"/>`;
const dots = `<pattern id="dots" width="8" height="8" patternUnits="userSpaceOnUse"><rect x="1" y="1" width="4" height="4" rx="1" fill="#a6d4a2"/></pattern>`;
const grid = `<pattern id="grid" width="15" height="15" patternUnits="userSpaceOnUse"><path d="M15 0H0v15" fill="none" stroke="#6f8d7e" stroke-width="1"/></pattern>`;
const pin = (x, y) => `<path d="M${x - 9} ${y}h18l-9 18Z" class="pin"/>`;
const text = (x, y, copy, cls = "") => `<text x="${x}" y="${y}" class="${cls}">${copy}</text>`;
const label = (en, ja, english) => en ? english : ja;
const svg = (body, defs = "") => `<svg class="diagram" viewBox="0 0 640 360" aria-hidden="true"><defs>${defs}</defs>${body}</svg>`;

export function terminalCover(en) {
  return svg(`
    <path d="M146 37H490V126L450 166H218L184 134H146Z" class="terminal-building"/>
    <path d="${deck}" class="terminal-deck" fill="url(#terminal-dots)"/>
    <path d="M222 214h60l14 14-17 28h-57l-16-19Z M357 211h68l12 16-14 24h-66l-13-20Z" class="terminal-opening"/>
    <path d="M91 190h43l28 16h307l34-28h47M156 208l39 34-25 54" class="terminal-route"/>
    ${text(318, 96, label(en, "柏駅", "KASHIWA STATION"), "terminal-label")}
    ${text(332, 190, label(en, "駅前デッキ", "STATION DECK"), "terminal-label")}
    <path d="M91 330H550M91 324v12m459-12v12" class="terminal-axis"/>`,
    `<pattern id="terminal-dots" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M1 1h2v2H1Z" fill="#cdbb92"/></pattern>`);
}

export function slideFigure(kind, en) {
  if (kind === "scope" || kind === "zones" || kind === "pins") {
    const activeZones = kind === "scope" ? "" : `
      <path d="M109 216h75v31h-75Z M285 184h62v29h-62Z M455 217h65v32h-65Z M170 264h54l-23 38h-49Z" fill="url(#dots)"/>
      ${pin(154, 194)}${pin(321, 159)}${pin(486, 192)}${pin(198, 244)}`;
    const names = kind === "scope"
      ? `${text(313, 101, label(en, "柏駅", "Kashiwa Station"))}
         ${text(332, 195, label(en, "駅前デッキ", "Station deck"), "accent")}
         <path d="${deck}" fill="none" stroke="#a6d4a2" stroke-width="2.4"/>`
      : `${text(151, 185, label(en, "ベンチ", "Bench"), "small")}
         ${text(320, 150, label(en, "モニター前", "Screen"), "small")}
         ${text(488, 183, label(en, "ベンチ", "Bench"), "small")}
         ${text(204, 232, label(en, "V字", "V-shaped"), "small")}`;
    return svg(deckMap + activeZones + names, dots);
  }
  if (kind === "levels") return svg(`
    <path d="M46 283H596" class="terminal-axis"/>
    <path d="M133 210v72m374-72v72" class="rails"/>
    <path d="M62 192h517v17H62Z" class="platform"/>
    <g fill="none" stroke="#acdfcb" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="142" cy="120" r="8"/>
      <path d="m140 131-10 24 13 13-10 21m-3-34-15 16-13 18m38-53 8 12 16 3m-26-15-17 11m45 23h55m-11-9 11 9-11 9"/>
      <path d="M316 148v31m0-12h69m-64 0v24m60-24v24"/>
      <circle cx="345" cy="131" r="7"/>
      <path d="m343 140 2 23h14l4 25m-19-42 13 10 9-3"/>
      <circle cx="470" cy="126" r="7"/>
      <path d="m470 135 3 29-8 24m8-24 10 24m-12-47 16 11 11-4m-28-6-5 18"/>
      <circle cx="488" cy="155" r="8"/><path d="M491 149l15-16m7-15v-17l15-5v18"/>
    </g>
    ${text(154, 92, label(en, "通過", "Passing through"), "accent")}
    ${text(430, 92, label(en, "休憩・演奏", "Rest and performance"), "accent")}
    ${text(320, 245, label(en, "駅前デッキ", "Elevated deck"))}
    ${text(320, 311, label(en, "地上", "Street level"), "small")}`);
  if (kind === "record") return svg(`
    <path d="M86 145H551M100 260H540" class="rails"/>
    ${[["誰", "Who"], ["場所", "Where"], ["行動", "Action"], ["印象", "Impression"]].map(([ja, english], i) => {
      const x = 112 + i * 138;
      return `<circle cx="${x}" cy="145" r="12" class="pin"/>${text(x, 113, label(en, ja, english))}`;
    }).join("")}
    ${["18–20", "20–22", "22–24"].map((value, i) => text(154 + i * 166, 239, value, "accent")).join("")}`);
  if (kind === "grid") return svg(`
    <g transform="translate(-35 32) scale(.64)">${deckMap}<path d="${deck}" fill="url(#grid)"/><rect x="109" y="216" width="75" height="31" fill="#a6d4a2" fill-opacity=".53" stroke="#b1deb0"/></g>
    <path d="M168 176 361 141" class="route"/>
    ${text(478, 92, label(en, "時間帯別の比較", "Compare time bands"), "accent")}
    ${["18–20", "20–22", "22–24"].map((time, i) => `<path d="M379 ${142+i*61}h197" class="rails"/>${text(419, 131+i*61, time)}`).join("")}`, grid);
  if (kind === "flow") return svg(`
    <path d="M112 126C175 126 193 184 253 184S337 111 395 111 476 172 537 172" class="flow accent-flow"/>
    <path d="M113 260C180 260 200 184 253 184S339 239 395 239 478 276 537 276 M395 111C475 111 473 76 537 76" class="flow"/>
    ${[["誰", "Who"], ["行動", "Action"], ["場所", "Where"], ["感情", "Feeling"]].map(([ja, english], i) => text(112 + i * 142, 329, label(en, ja, english))).join("")}
    <path d="M112 109v32m0 101v34M253 163v42M395 90v42m0 89v36M537 60v32m0 64v32m0 72v32" class="terminals"/>`);
  return svg(`
    <circle cx="150" cy="180" r="70" class="building"/><circle cx="490" cy="180" r="70" class="platform"/>
    <path d="M204 134C265 57 380 57 435 134m-25-5 25 5-4-25M435 226C369 303 264 303 204 226m24 5-24-5 5 25" class="terminals"/>
    ${text(150, 187, label(en, "人", "People"), "accent")}${text(490, 187, label(en, "場所", "Place"), "accent")}`);
}
