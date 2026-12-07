/** ファイル概要: 解説対象の周囲だけを暗くする、操作を妨げないSVGマスク。 */
export function createGuideSpotlight(layer) {
  const holes = layer.querySelector("[data-light-holes]");
  const edges = layer.querySelector("[data-light-edges]");
  const shapes = [];
  const svg = (name) => document.createElementNS(layer.namespaceURI, name);
  let lastFrame = "";

  function setShape(index, type, attributes, outlined) {
    let shape = shapes[index];
    if (shape?.type !== type) {
      shape?.hole.remove();
      shape?.edge.remove();
      const hole = svg(type), edge = svg(type);
      hole.setAttribute("fill", type === "circle" ? "url(#terrace-guide-light)" : "black");
      holes.append(hole);
      edges.append(edge);
      shape = shapes[index] = { type, hole, edge };
    }
    for (const [key, value] of Object.entries(attributes)) {
      shape.hole.setAttribute(key, value);
      if (outlined) shape.edge.setAttribute(key, value);
    }
    shape.edge.style.display = outlined ? "" : "none";
  }

  return {
    hide() { layer.classList.remove("is-lit"); },
    show(points, panels) {
      const layerBox = layer.getBoundingClientRect();
      const rects = panels.flatMap((element) => {
        const box = element?.getBoundingClientRect();
        if (!box?.width || !box.height) return [];
        const pad = 5;
        const view = element.viewBox?.baseVal;
        const scale = view?.width && view.height ? Math.min(box.width / view.width, box.height / view.height) : null;
        const width = scale === null ? box.width : view.width * scale;
        const height = scale === null ? box.height : view.height * scale;
        return [{ x: box.left - layerBox.left + (box.width - width) / 2 - pad,
          y: box.top - layerBox.top + (box.height - height) / 2 - pad,
          width: width + 2 * pad, height: height + 2 * pad, rx: 9 }];
      });
      const frame = JSON.stringify([points, rects]);
      if (frame !== lastFrame) {
        lastFrame = frame;
        let index = 0;
        for (const point of points) setShape(index++, "circle", point, false);
        for (const rect of rects) setShape(index++, "rect", rect, true);
        while (shapes.length > index) {
          const { hole, edge } = shapes.pop();
          hole.remove();
          edge.remove();
        }
      }
      layer.classList.toggle("is-lit", Boolean(points.length || rects.length));
    },
  };
}
