/**
 * ファイル概要: 提供イラストの連番・静止画と予備の人影を、カメラ追従の平面として描く。
 */
import * as THREE from "three";
import { PEOPLE_ILLUSTRATIONS } from "./peopleIllustrations.js?v=20261128-webp1";

function silhouetteTexture(motion, frame) {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const sway = [0, -5, 5][frame];
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#ffffff";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  function line(points, width) {
    ctx.lineWidth = width;
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.stroke();
  }
  const lean = motion === "skate" ? -10 : sway * 0.3;
  ctx.beginPath();
  ctx.ellipse(64 + lean, 30, 15, 18, 0, 0, Math.PI * 2);
  ctx.fill();
  line([[64 + lean, 62], [64, 128]], 32);
  const step = motion === "walk" ? sway * 3 : motion === "skate" ? 12 : 3;
  line([[55, 132], [49 - step, 179], [43 - step, 229]], 14);
  line([[73, 132], [79 + step, 179], [85 + step, 229]], 14);
  if (motion === "skate") {
    line([[49, 71], [28, 98 + sway], [9, 111 + sway]], 11);
    line([[78, 71], [99, 88 - sway], [118, 78 - sway]], 11);
    line([[15, 239], [113, 239]], 8);
    for (const x of [30, 98]) { ctx.beginPath(); ctx.arc(x, 249, 6, 0, Math.PI * 2); ctx.fill(); }
  } else if (motion === "phone") {
    line([[48, 72], [37, 111], [64, 99]], 11);
    line([[80, 72], [92, 105], [73, 85]], 11);
    ctx.fillRect(65, 68, 12, 25);
  } else {
    line([[48, 72], [32, 112 + sway], [motion === "chat" ? 17 : 28, motion === "chat" ? 100 + sway : 150]], 11);
    line([[80, 72], [95, 111 - sway], [99, 150 - sway]], 11);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createFigureFactory(onTextureReady = () => {}) {
  const materials = new Map();
  const loader = new THREE.TextureLoader();
  const textureLoads = new Map();
  const usedTextures = new Set();
  const loadingMaterial = new THREE.SpriteMaterial({ transparent: true, opacity: 0, depthWrite: false });
  const spriteMaterial = (map) => new THREE.SpriteMaterial({ map, color: 0xffffff, transparent: true, alphaTest: 0.12, depthWrite: false, toneMapped: false });
  function loadTexture(path, onLoad) {
    let texture;
    const ready = new Promise((resolve) => {
      texture = loader.load(new URL(path, import.meta.url).href, () => {
        onLoad();
        onTextureReady();
        resolve(true);
      }, undefined, (error) => {
        console.warn("人物イラストを読み込めませんでした", path, error);
        resolve(false);
      });
    });
    textureLoads.set(path, ready);
    return texture;
  }
  function atlasFrames(asset) {
    const { columns, rows, tiles, gutter = 0, mirrored } = asset.atlas;
    let ready = false;
    const atlas = loadTexture(asset.frames[0], () => {
      ready = true;
      for (const texture of textures) texture.needsUpdate = true;
    });
    atlas.colorSpace = THREE.SRGBColorSpace;
    const materials = new Map();
    const textures = [];
    function tileMaterial(x, y, flip) {
      const tile = atlas.clone();
      const width = (1 - 2 * gutter) / columns;
      tile.repeat.set(flip ? -width : width, (1 - 2 * gutter) / rows);
      tile.offset.set((x + (flip ? 1 - gutter : gutter)) / columns, (y + gutter) / rows);
      textures.push(tile);
      return spriteMaterial(tile);
    }
    return tiles.map(([x, y]) => {
      const key = x + y * columns;
      if (!materials.has(key)) {
        const normal = tileMaterial(x, y, false);
        materials.set(key, { normal, mirrored: mirrored ? tileMaterial(x, y, true) : normal, get ready() { return ready; } });
      }
      return materials.get(key);
    });
  }
  function imageFrames(asset) {
    if (asset.atlas) return atlasFrames(asset);
    return asset.frames.map((path) => {
      let mirrored;
      let ready = false;
      const texture = loadTexture(path, () => {
        if (mirrored) mirrored.needsUpdate = true;
        ready = true;
      });
      texture.colorSpace = THREE.SRGBColorSpace;
      mirrored = texture.clone();
      mirrored.repeat.x = -1;
      mirrored.offset.x = 1;
      return { normal: spriteMaterial(texture), mirrored: spriteMaterial(mirrored), get ready() { return ready; } };
    });
  }
  function create(color, height, motion, illustration = null) {
    // Flat sprites follow the active camera without changing their ground positions.
    const asset = PEOPLE_ILLUSTRATIONS[illustration];
    if (asset) for (const path of asset.frames) usedTextures.add(path);
    const key = asset ? illustration : `fallback:${motion}`;
    if (!materials.has(key)) materials.set(key, asset ? imageFrames(asset) : [0, 1, 2].map((frame) => {
      const material = new THREE.SpriteMaterial({ map: silhouetteTexture(motion, frame), color: 0x152027, transparent: true, alphaTest: 0.25, depthWrite: false, toneMapped: false });
      return { normal: material, mirrored: material, ready: true };
    }));
    const frames = materials.get(key);
    const root = new THREE.Group();
    const sprite = new THREE.Sprite(frames[0].ready ? frames[0].normal : loadingMaterial);
    sprite.center.set(0.5, 0);
    sprite.scale.set(height * (asset?.aspect || 0.5), height, 1);
    root.add(sprite);
    let fadeMaterial = null;
    return {
      root, animated: frames.length > 1,
      release() { fadeMaterial?.dispose(); fadeMaterial = null; },
      update(time, facingLeft = false, opacity = 1) {
        const frame = Math.floor(time * (asset?.fps ?? (motion === "walk" ? 6 : 3))) % frames.length;
        const base = !frames[frame].ready ? loadingMaterial : facingLeft ? frames[frame].mirrored : frames[frame].normal;
        sprite.visible = opacity > 0;
        if (opacity >= 1 || opacity <= 0 || base === loadingMaterial) {
          sprite.material = base;
          return;
        }
        fadeMaterial ??= base.clone();
        fadeMaterial.map = base.map;
        fadeMaterial.color.copy(base.color);
        fadeMaterial.alphaTest = base.alphaTest * opacity;
        fadeMaterial.opacity = base.opacity * opacity;
        sprite.material = fadeMaterial;
      },
    };
  }
  return {
    create,
    preload() {
      for (const [key, asset] of Object.entries(PEOPLE_ILLUSTRATIONS)) {
        if (!materials.has(key)) materials.set(key, imageFrames(asset));
      }
    },
    async waitForTextures(onProgress = () => {}) {
      const pending = [...usedTextures].map((path) => textureLoads.get(path));
      let finished = 0;
      onProgress(0, pending.length);
      await Promise.all(pending.map(async (ready) => {
        if (!await ready) throw new Error("Could not load initial people illustrations");
        onProgress(++finished, pending.length);
      }));
    },
  };
}
