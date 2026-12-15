// Kleine DOM-Helfer für die Retro-Oberfläche. Größen in "u" = 1/1080 der App-Breite (wie in Unity).
import { T, dark, isLight, light, playerColor } from './theme.js';
import { faceImg } from './faces.js';
import { sfx, unlockAudio } from './sfx.js';

export const u = n => `calc(var(--u) * ${n})`;

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') {
      for (const [sk, sv] of Object.entries(v)) {
        if (sv == null) continue;
        if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv;
      }
    }
    else if (k === 'text') el.textContent = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return el;
}

/** Retro-Knopf. o: { size: 'big'|'small'|number, flex, disabled, font } */
export function btn(label, color, onClick, o = {}) {
  const hgt = o.size === 'big' ? 150 : o.size === 'small' ? 104 : typeof o.size === 'number' ? o.size : 124;
  const b = h('button', {
    class: 'btn', type: 'button',
    style: {
      '--c': color, '--cd': dark(color, 0.62), '--cl': light(color),
      color: isLight(color) ? T.ink : T.text,
      height: u(hgt), fontSize: u(o.font ?? (o.size === 'big' ? 60 : 44)),
      flex: o.flex != null ? String(o.flex) : null,
    },
  }, label);
  b.disabled = !!o.disabled;
  b.addEventListener('click', e => {
    if (b.disabled) return;
    unlockAudio();
    sfx.click();
    onClick?.(e);
  });
  return b;
}

export function setBtn(b, label, color) {
  b.textContent = label;
  b.style.setProperty('--c', color);
  b.style.setProperty('--cd', dark(color, 0.62));
  b.style.setProperty('--cl', light(color));
  b.style.color = isLight(color) ? T.ink : T.text;
}

export const title = (text, color = T.yellow, size = 64, cls = '') =>
  h('div', { class: 'title ' + cls, style: { color, fontSize: u(size) } }, text);

export const body = (text, color = T.text, size = 48, cls = '') =>
  h('div', { class: 'body ' + cls, style: { color, fontSize: u(size) } }, text);

export const card = (...kids) => h('div', { class: 'card' }, ...kids);
export const row = (...kids) => h('div', { class: 'row' }, ...kids);
export const spacer = (flex = 1) => h('div', { class: 'spacer', style: { flex: String(flex) } });

export const chip = (color, text, size = 40) =>
  h('div', { class: 'chip', style: { background: color, color: isLight(color) ? T.ink : T.text, fontSize: u(size) } }, text);

/** Kleine Überschrift + großer Wert, untereinander. */
export const info = (label, value, color = T.text, size = 64) =>
  h('div', { class: 'info' },
    h('div', { class: 'info-label' }, label),
    h('div', { class: 'info-value', style: { color, fontSize: u(size) } }, value));

export function face(id, playerIdx, size, cls = '') {
  const img = faceImg(id, playerColor(playerIdx), cls);
  img.style.width = img.style.height = u(size);
  return img;
}

/** Spielername in heller Spielerfarbe. */
export const pname = (name, i, cls = '') => h('span', { class: 'pname ' + cls, style: { color: light(playerColor(i)) } }, name);

/** +/- Regler. */
export function stepper(label, dec, inc, canDec, canInc) {
  return h('div', { class: 'stepper' },
    btn('-', T.purple, dec, { size: 'small', disabled: !canDec, font: 50 }),
    h('div', { class: 'stepper-label' }, label),
    btn('+', T.purple, inc, { size: 'small', disabled: !canInc, font: 50 }));
}

/** Auswahlknöpfe in einer Reihe. */
export function choice(options, selected, onPick, color = T.green, font = 34) {
  return h('div', { class: 'row' }, options.map((o, i) =>
    btn(o, i === selected ? color : T.card, () => onPick(i), { size: 'small', flex: 1, font })));
}

/** Kurz aufblendende Meldung. */
export function toast(text, color = T.red) {
  const t = h('div', { class: 'toast', style: { color } }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), 1400);
}
