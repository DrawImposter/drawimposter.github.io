// Lustige Pixel-Gesichter (20×20): Augen × Mund × Kopfschmuck = 512 Varianten, Kopf in Spielerfarbe.
import { T, light, dark, rgb } from './theme.js';

export const EYES = 8, MOUTHS = 8, HATS = 8, COUNT = EYES * MOUTHS * HATS;
const S = 20;
const eye = id => id % EYES, mouth = id => Math.floor(id / EYES) % MOUTHS, hat = id => Math.floor(id / (EYES * MOUTHS)) % HATS;

/** Zufällige ID, die sich möglichst von den vergebenen unterscheidet. */
export function randomFace(taken = []) {
  let best = 0, bestScore = -Infinity;
  for (let t = 0; t < 40; t++) {
    const id = Math.floor(Math.random() * COUNT);
    let score = 0;
    for (const u of taken) {
      if (u === id) { score = -100; break; }
      score -= (eye(u) === eye(id)) + (mouth(u) === mouth(id)) + (hat(u) === hat(id));
    }
    if (score > bestScore) { best = id; bestScore = score; }
    if (score === 0) break;
  }
  return best;
}

const cache = new Map();

/** Gesicht als Data-URL (pixelscharf darstellen mit image-rendering: pixelated). */
export function faceUrl(id, color) {
  const key = id + color;
  if (cache.has(key)) return cache.get(key);
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  draw(ctx, id, color);
  const url = cv.toDataURL();
  cache.set(key, url);
  return url;
}

/** <img> mit Gesicht. */
export function faceImg(id, color, cls = '') {
  const img = document.createElement('img');
  img.className = 'face ' + cls;
  img.alt = '';
  img.draggable = false;
  img.src = faceUrl(id, color);
  return img;
}

function draw(ctx, id, skin) {
  const set = (x, y, c) => { if (x < 0 || y < 0 || x >= S || y >= S) return; ctx.fillStyle = c; ctx.fillRect(x, y, 1, 1); };
  const rect = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
  const dots = (c, ...xy) => { for (let i = 0; i + 1 < xy.length; i += 2) set(xy[i], xy[i + 1], c); };
  const ink = T.ink, white = T.text, lt = light(skin), dk = dark(skin);
  const pink = '#FF8C9E', red = T.red, yellow = T.yellow;
  const mul = (hex, f) => dark(hex, f);

  // Kopf
  const cx = 9.5, cy = 11.5, rx = 7.6, ry = 7.1;
  const inside = (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
  for (let x = 0; x < S; x++) for (let y = 0; y < S; y++) {
    if (!inside(x, y)) continue;
    const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
    set(x, y, edge ? ink : (x - cx) + (y - cy) > 7.5 ? dk : skin);
  }
  dots(lt, 5, 7, 6, 6, 5, 8, 7, 6);
  if (id % 3 === 0) dots(pink, 4, 12, 15, 12);

  // Augen
  const normal = () => { for (const ex of [6, 12]) { rect(ex, 9, 2, 2, white); set(ex + 1, 10, ink); } };
  switch (eye(id)) {
    case 0: normal(); break;
    case 1: for (const ex of [6, 12]) { rect(ex, 9, 2, 2, ink); set(ex, 9, white); } break;
    case 2: for (const ex of [6, 12]) dots(ink, ex - 1, 10, ex, 9, ex + 1, 9, ex + 2, 10); break;
    case 3: rect(4, 8, 5, 3, ink); rect(11, 8, 5, 3, ink); rect(9, 9, 2, 1, ink); dots(white, 5, 9, 12, 9); break;
    case 4: rect(6, 9, 2, 2, white); set(7, 10, ink); dots(ink, 11, 10, 12, 10, 13, 10, 14, 9); break;
    case 5: rect(5, 8, 3, 3, white); rect(12, 8, 3, 3, white); set(7, 10, ink); set(12, 8, ink); break;
    case 6: rect(5, 10, 3, 1, ink); rect(12, 10, 3, 1, ink); dots(dk, 5, 9, 6, 9, 7, 9, 12, 9, 13, 9, 14, 9); break;
    default: normal(); dots(ink, 5, 7, 6, 7, 7, 8, 12, 8, 13, 7, 14, 7);
  }

  // Mund
  const smile = () => dots(ink, 7, 13, 8, 14, 9, 14, 10, 14, 11, 14, 12, 13);
  switch (mouth(id)) {
    case 0: smile(); break;
    case 1: rect(7, 13, 6, 3, ink); rect(8, 13, 4, 1, white); break;
    case 2: dots(ink, 9, 13, 10, 13, 8, 14, 11, 14, 9, 15, 10, 15); dots(mul(red, 0.6), 9, 14, 10, 14); break;
    case 3: smile(); rect(10, 15, 2, 2, pink); set(11, 16, mul(pink, 0.8)); break;
    case 4: rect(7, 14, 6, 1, ink); break;
    case 5: dots(ink, 7, 14, 8, 13, 9, 14, 10, 13, 11, 14, 12, 13); break;
    case 6: rect(6, 12, 8, 1, ink); dots(ink, 5, 13, 14, 13); rect(9, 14, 2, 1, ink); break;
    default: rect(7, 13, 6, 1, ink); dots(white, 8, 14, 11, 14);
  }

  // Kopfschmuck
  const hatColor = skin.toUpperCase() === '#1D7FE0' ? red : T.blue;
  switch (hat(id)) {
    case 1: rect(9, 0, 2, 1, white); rect(9, 1, 2, 1, yellow); rect(8, 2, 4, 2, yellow); rect(7, 4, 6, 2, yellow); rect(8, 3, 4, 1, red); break;
    case 2: rect(5, 3, 10, 3, yellow); dots(yellow, 5, 2, 5, 1, 9, 2, 10, 2, 9, 1, 10, 1, 14, 2, 14, 1);
      dots(red, 7, 4, 12, 4); dots(T.blue, 9, 4, 10, 4); rect(5, 6, 10, 1, mul(yellow, 0.7)); break;
    case 3: rect(5, 3, 10, 1, hatColor); rect(4, 4, 12, 2, hatColor); rect(4, 6, 12, 1, mul(hatColor, 0.7)); rect(9, 1, 2, 2, white); break;
    case 4: for (let x = 5; x <= 14; x++) { const top = 2 + (x % 3 === 0 ? 0 : x % 3 === 1 ? 1 : 2); for (let y = top; y <= 5; y++) set(x, y, ink); } break;
    case 5: dots(pink, 11, 2, 11, 3, 11, 4, 12, 3, 14, 3, 15, 2, 15, 3, 15, 4); set(13, 3, mul(pink, 0.7)); break;
    case 6: rect(9, 0, 2, 2, red); set(9, 0, light(red)); rect(9, 2, 1, 3, ink); break;
    case 7: dots(white, 4, 1, 4, 2, 5, 3, 5, 4, 6, 5, 15, 1, 15, 2, 14, 3, 14, 4, 13, 5); dots(T.muted, 5, 5, 14, 5); break;
  }
}
