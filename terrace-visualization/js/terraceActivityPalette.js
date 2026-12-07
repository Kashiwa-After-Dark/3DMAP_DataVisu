/** Display colors shared by the 2D map and Sankey; these do not classify records. */
const colorsById = new Map([
  ["movement", "#52a6ff"],
  ["skateboard", "#eb6ea0"], ["protest", "#f44567"], ["argument", "#dd3157"],
  ["filming", "#ae78ff"], ["performance", "#cb71fa"],
  ["solicitation", "#ffd232"],
  ["security", "#91dc42"], ["shopping", "#7ed438"],
  ["conversation", "#22efcf"], ["call", "#7bfff0"],
  ["rest_phone_wait", "#2bbbae"], ["food_shopping", "#51dac1"],
  ["food", "#51dac1"], ["eating", "#51dac1"],
]);

// Custom tags use their saved Japanese labels so imported IDs can vary by source.
const colorsByLabel = new Map([
  ["移動", "#52a6ff"],
  ["口論", "#dd3157"], ["喧嘩", "#dd3157"],
  ["遊戯", "#9664ff"], ["身だしなみ", "#ff9a48"], ["スキンシップ", "#ff783f"],
  ["ナンパ", "#ffed62"], ["買い物", "#7ed438"], ["学業", "#b9ef50"],
  ["飲食", "#51dac1"], ["飲食/買い物", "#51dac1"],
]);

export function terraceActivityColor(id, label = "") {
  return colorsById.get(id) ?? colorsByLabel.get(label.trim().replaceAll("／", "/")) ?? "#a6a7a8";
}
