export const symbols = `<svg class="picto-defs" aria-hidden="true" focusable="false" width="0" height="0" style="position:absolute">
    <defs>
      <symbol id="cube-pi-m" viewBox="0 0 20 44"><circle cx="10" cy="5" r="4.3" fill="#56b4e9"/><rect x="3.5" y="11" width="13" height="15" rx="3.2" fill="#56b4e9"/><rect x="5" y="24" width="4.3" height="19" rx="1.6" fill="#56b4e9"/><rect x="10.7" y="24" width="4.3" height="19" rx="1.6" fill="#56b4e9"/></symbol>
      <symbol id="cube-pi-f" viewBox="0 0 20 44"><circle cx="10" cy="5" r="4.3" fill="#ff9f1c"/><path d="M6.4 11h7.2c1.2 0 2 .7 2.3 1.8L19.4 31H0.6l3.5-18.2c.3-1.1 1.1-1.8 2.3-1.8z" fill="#ff9f1c"/><rect x="6" y="30" width="3.3" height="13" rx="1.4" fill="#ff9f1c"/><rect x="10.7" y="30" width="3.3" height="13" rx="1.4" fill="#ff9f1c"/></symbol>
      <symbol id="cube-pi-n" viewBox="0 0 20 44"><circle cx="10" cy="5" r="4.3" fill="#b8c4cc"/><rect x="3.5" y="11" width="13" height="15" rx="3.2" fill="#b8c4cc"/><rect x="5" y="24" width="4.3" height="19" rx="1.6" fill="#b8c4cc"/><rect x="10.7" y="24" width="4.3" height="19" rx="1.6" fill="#b8c4cc"/></symbol>
      <symbol id="cube-pi-c" viewBox="0 0 20 44"><circle cx="10" cy="19" r="3.6" fill="#00d084"/><rect x="5" y="24" width="10" height="11" rx="2.6" fill="#00d084"/><rect x="6.2" y="33" width="3.3" height="10" rx="1.3" fill="#00d084"/><rect x="10.5" y="33" width="3.3" height="10" rx="1.3" fill="#00d084"/></symbol>
      <symbol id="cube-pi-mm" viewBox="0 0 44 44"><circle cx="22" cy="22" r="20.5" fill="none" stroke="#56b4e9" stroke-width="2.2"/><use href="#cube-pi-m" x="8" y="7" width="13.6" height="30"/><use href="#cube-pi-m" x="22.4" y="7" width="13.6" height="30"/></symbol>
      <symbol id="cube-pi-ff" viewBox="0 0 44 44"><circle cx="22" cy="22" r="20.5" fill="none" stroke="#ff9f1c" stroke-width="2.2"/><use href="#cube-pi-f" x="8" y="7" width="13.6" height="30"/><use href="#cube-pi-f" x="22.4" y="7" width="13.6" height="30"/></symbol>
      <symbol id="cube-pi-mf" viewBox="0 0 44 44"><circle cx="22" cy="22" r="20.5" fill="none" stroke="#e879f9" stroke-width="2.2"/><use href="#cube-pi-m" x="8" y="7" width="13.6" height="30"/><use href="#cube-pi-f" x="22.4" y="7" width="13.6" height="30"/></symbol>
      <symbol id="cube-pi-nn" viewBox="0 0 44 44"><circle cx="22" cy="22" r="20.5" fill="none" stroke="#b8c4cc" stroke-width="2.2"/><use href="#cube-pi-n" x="8" y="7" width="13.6" height="30"/><use href="#cube-pi-n" x="22.4" y="7" width="13.6" height="30"/></symbol>
      <symbol id="cube-pi-cp" viewBox="0 0 44 44"><use href="#cube-pi-m" x="0" y="2" width="18.2" height="40"/><path d="M22 20.5c-2.6-2.4-5-4.2-5-6.6 0-1.6 1.2-2.8 2.7-2.8 1 0 1.8.5 2.3 1.3.5-.8 1.3-1.3 2.3-1.3 1.5 0 2.7 1.2 2.7 2.8 0 2.4-2.4 4.2-5 6.6z" fill="#ff6b9d"/><use href="#cube-pi-f" x="25.8" y="2" width="18.2" height="40"/></symbol>
      <symbol id="cube-pi-family" viewBox="0 0 44 44"><use href="#cube-pi-m" x="0" width="20" height="44"/><use href="#cube-pi-f" x="13" width="20" height="44"/><use href="#cube-pi-c" x="27" width="17" height="44"/></symbol>
    </defs>
  </svg>`;

export const groupIcons = {
  B: ["男性（1人）", "m"], G: ["女性（1人）", "f"],
  BG: ["男性グループ", "mm"], GG: ["女性グループ", "ff"],
  XG: ["男女混合グループ", "mf"], CP: ["カップル", "cp"],
  FM: ["家族", "family"], MX: ["年齢・属性混合", "nn"], UN: ["不明", "n"],
};

export function pictogram(id, color) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const width = ["m", "f", "n", "c"].includes(id) ? 20 : 44;
  svg.setAttribute("viewBox", "0 0 " + width + " 44");
  svg.setAttribute("width", String(width / 2));
  svg.setAttribute("height", "22");
  svg.setAttribute("aria-hidden", "true");
  if (color) {
    const symbol = document.getElementById("cube-pi-" + id);
    for (const shape of symbol.children) {
      const copy = shape.cloneNode(true);
      copy.setAttribute("fill", color);
      svg.append(copy);
    }
  } else {
    const use = document.createElementNS(svg.namespaceURI, "use");
    use.setAttribute("href", "#cube-pi-" + id);
    svg.append(use);
  }
  return svg;
}
