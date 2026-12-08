/**
 * ファイル概要: 時計、カメラ方角、再生速度の表示を更新する。
 */
import * as THREE from "three";
import { renderSegmentClock } from "./segment-clock.js";

export function createTimelineInstruments({ clock, compassCard }) {
  renderSegmentClock(clock, "--:--");
  addFineTicks(compassCard, { count: 24 });
  const forward = new THREE.Vector3();
  let lastHeading = 0;
  let lastCompassTransform = "";
  let lastCompassLabel = "";
  const timeFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tokyo",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

  function updateTime(timestamp) {
    const values = Object.fromEntries(
      timeFormatter.formatToParts(timestamp).map(({ type, value }) => [type, value]),
    );
    renderSegmentClock(clock, values.hour + ":" + values.minute);
  }

  function updateCompass(camera) {
    camera.getWorldDirection(forward);
    forward.normalize();
    const horizontalLength = Math.hypot(forward.x, forward.z);
    if (horizontalLength > 0.0001) {
      lastHeading = THREE.MathUtils.radToDeg(Math.atan2(forward.x, -forward.z));
    }
    const pitch = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(forward.y, -1, 1)));
    const displayPitch = THREE.MathUtils.clamp(pitch * 0.78, -62, 62);
    const transform = `rotateX(${displayPitch.toFixed(2)}deg) rotateZ(${(-lastHeading).toFixed(2)}deg)`;
    if (transform !== lastCompassTransform) {
      compassCard.style.transform = transform;
      lastCompassTransform = transform;
    }
    const label = `カメラ方角 ${Math.round((lastHeading + 360) % 360)}度、仰角 ${Math.round(pitch)}度`;
    if (label !== lastCompassLabel) {
      compassCard.parentElement.setAttribute("aria-label", label);
      lastCompassLabel = label;
    }
  }

  return { updateTime, updateCompass };
}

export function createSpeedDial(input, onChange) {
  const dial = input.closest(".speed-dial");
  const svg = dial.querySelector("svg");
  const ticks = dial.querySelector(".speed-dial__ticks");
  const needle = dial.querySelector(".speed-dial__needle");
  const progress = dial.querySelector(".speed-dial__progress");
  const readout = dial.querySelector("output");
  const [min, max, step] = [input.min, input.max, input.step].map(Number);
  const steps = Math.round((max - min) / step);
  let pointer = null;
  let lastAngle;
  let angle;

  for (let i = 0; i <= steps; i++) {
    const tick = document.createElementNS("http://www.w3.org/2000/svg", "path");
    tick.setAttribute("d", "M32 5v3");
    tick.setAttribute("transform", `rotate(${-120 + 240 * i / steps} 32 30)`);
    ticks.append(tick);
  }

  function pointerAngle(event) {
    const rect = svg.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 64 - 32;
    const y = ((event.clientY - rect.top) / rect.height) * 56 - 30;
    return Math.hypot(x, y) < 4 ? null : Math.atan2(x, -y) * 180 / Math.PI;
  }

  function applyAngle() {
    onChange(min + Math.round((angle + 120) / 240 * steps) * step);
  }

  dial.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || pointer !== null) return;
    event.preventDefault();
    input.focus({ preventScroll: true });
    lastAngle = pointerAngle(event);
    angle = THREE.MathUtils.clamp(lastAngle ?? (-120 + 240 * (Number(input.value) - min) / (max - min)), -120, 120);
    pointer = event.pointerId;
    dial.setPointerCapture(pointer);
    if (lastAngle !== null) applyAngle();
  });
  dial.addEventListener("pointermove", (event) => {
    if (event.pointerId !== pointer) return;
    const next = pointerAngle(event);
    if (next === null) return;
    if (lastAngle !== null) {
      angle = THREE.MathUtils.clamp(angle + (next - lastAngle + 540) % 360 - 180, -120, 120);
      applyAngle();
    }
    lastAngle = next;
  });
  dial.addEventListener("lostpointercapture", (event) => {
    if (event.pointerId === pointer) pointer = null;
  });
  input.addEventListener("input", () => onChange(Number(input.value)));

  return {
    update(rate) {
      const ratio = (rate - min) / (max - min);
      const label = `${rate}×`;
      input.value = String(rate);
      input.setAttribute("aria-valuetext", label);
      needle.setAttribute("transform", `rotate(${-120 + ratio * 240} 32 30)`);
      progress.setAttribute("stroke-dasharray", `${ratio * 100} 100`);
      readout.textContent = label;
    },
  };
}

function addFineTicks(dial, {
  count = 24,
  startAngle = 0,
  endAngle = 360,
  includeEnd = false,
  majorEvery = 3,
  majorIndexes = new Set(),
  hiddenIndexes = new Set(),
} = {}) {
  const ring = document.createElement("div");
  ring.className = "instrument-fine-ticks";
  ring.setAttribute("aria-hidden", "true");

  const angleDivisor = includeEnd ? Math.max(count - 1, 1) : count;
  const ticks = Array.from({ length: count }, (_, index) => {
    if (hiddenIndexes.has(index)) return null;
    const tick = document.createElement("i");
    const angle = startAngle + ((endAngle - startAngle) * index) / angleDivisor;
    tick.style.setProperty("--tick-angle", `${angle}deg`);
    if (majorIndexes.has(index) || (majorEvery && index % majorEvery === 0)) {
      tick.className = "is-major";
    }
    return tick;
  }).filter(Boolean);
  ring.append(...ticks);
  dial.prepend(ring);
}
