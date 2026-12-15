// 8-Bit-Sounds als Rechteckwellen (Web Audio) und Vibration.
const LEVELS = [0, 0.05, 0.1, 0.18];
export const LEVEL_NAMES = ['Aus', 'Leise', 'Mittel', 'Laut'];

let ctx = null;
const ls = window.localStorage;

export const sound = {
  get level() { const v = parseInt(ls.getItem('kritzel.sound') ?? '2', 10); return isNaN(v) ? 2 : Math.max(0, Math.min(3, v)); },
  set level(v) { ls.setItem('kritzel.sound', String(Math.max(0, Math.min(3, v)))); },
};

export const vibration = {
  get enabled() { return ls.getItem('kritzel.vibration') !== '0'; },
  set enabled(v) { ls.setItem('kritzel.vibration', v ? '1' : '0'); },
};

/** Muss nach einer Nutzer-Geste aufgerufen werden (Browser-Regel für Audio). */
export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) ctx = new AC();
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
}

function play(notes, vol = 1) {
  const level = sound.level;
  if (!ctx || level === 0) return;
  let t = ctx.currentTime + 0.01;
  const gain = ctx.createGain();
  gain.gain.value = LEVELS[level] * vol;
  gain.connect(ctx.destination);
  for (const [freq, dur] of notes) {
    if (freq > 0) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'square';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(1, t + 0.005);
      g.gain.setValueAtTime(1, t + Math.max(0.006, dur - 0.02));
      g.gain.linearRampToValueAtTime(0, t + dur);
      o.connect(g).connect(gain);
      o.start(t);
      o.stop(t + dur + 0.01);
    }
    t += dur;
  }
}

export const sfx = {
  click: () => play([[1046, 0.035], [1568, 0.03]], 0.5),
  stroke: () => play([[660, 0.03]], 0.4),
  tick: () => play([[1318, 0.06]], 0.8),
  start: () => play([[523, 0.07], [784, 0.07], [1046, 0.12]], 0.7),
  timeUp: () => play([[440, 0.12], [330, 0.12], [220, 0.35]]),
  reveal: () => play([[196, 0.2], [0, 0.06], [185, 0.2], [0, 0.06], [147, 0.6]]),
  win: () => play([[523, 0.09], [659, 0.09], [784, 0.09], [1046, 0.14], [0, 0.05], [784, 0.08], [1046, 0.35]], 0.8),
  lose: () => play([[392, 0.18], [370, 0.18], [349, 0.18], [330, 0.5]], 0.9),
};

/** Vibration (Android-Browser; iPhones unterstützen das im Browser nicht). */
export function buzz(ms) {
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  if (vibration.enabled && navigator.vibrate) { try { navigator.vibrate(ms); } catch { /* egal */ } }
}
export const haptic = { tap: () => buzz(25), short: () => buzz(60), strong: () => buzz(220) };
