/** Opens the standalone guide in a lazy, same-origin dialog over the live deck. */
import { ui } from "./terraceLanguage.js?v=20261215-wd-place-codes";

export function bindSlideOverlay(trigger, { getParams, onVisibility, onSelectView }) {
  const dialog = document.querySelector("#terrace-slides");
  const close = document.querySelector("#terrace-slides-close");
  let frame;
  let requestedView;
  trigger.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey ||
      typeof dialog?.showModal !== "function") return;
    event.preventDefault();
    if (dialog.open) return;
    const params = getParams();
    params.set("embedded", "1");
    const title = ui("テラスの解説", "Terrace slides");
    dialog.setAttribute("aria-label", title);
    close.title = ui("解説を閉じる", "Close slides");
    close.setAttribute("aria-label", close.title);
    if (!frame) {
      frame = document.createElement("iframe");
      dialog.append(frame);
    }
    frame.title = title;
    const src = `./web-slides/?${params}`;
    if (frame.getAttribute("src") !== src) frame.setAttribute("src", src);
    dialog.showModal();
    onVisibility(true);
  });
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("keydown", (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey ||
        !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    frame?.contentWindow?.postMessage({ type: "terrace-slide-key", key: event.key }, location.origin);
  });
  dialog.addEventListener("close", () => {
    onVisibility(false);
    if (requestedView) onSelectView(requestedView);
    requestedView = undefined;
    trigger.focus({ preventScroll: true });
  });
  window.addEventListener("message", ({ data, origin, source }) => {
    if (!dialog.open || origin !== location.origin || source !== frame?.contentWindow || data?.type !== "terrace-slides") return;
    if (["3d", "2d", "sankey"].includes(data.view)) requestedView = data.view;
    else if (data.view !== null) return;
    dialog.close();
  });
}
