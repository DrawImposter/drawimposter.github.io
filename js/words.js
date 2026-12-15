import { CATEGORIES } from './words-data.js';
export { CATEGORIES };

/** 0 = alle Stufen, 1 = einfach, 2 = mittel, 3 = schwer */
export const ALL = 0, EASY = 1, MEDIUM = 2, HARD = 3;
export const LEVEL_NAMES = ['Alle', 'Einfach', 'Mittel', 'Schwer'];

export const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const pick = a => a[Math.floor(Math.random() * a.length)];

export function wordsOf(ci, level) {
  const c = CATEGORIES[ci];
  return level === ALL ? c.levels.flat() : c.levels[level - 1];
}

export function levelOf(ci, word) {
  const i = CATEGORIES[ci].levels.findIndex(l => l.includes(word));
  return i < 0 ? MEDIUM : i + 1;
}

export const wordCount = (cats, level) => cats.reduce((n, ci) => n + wordsOf(ci, level).length, 0);

const used = new Set();

/** Zufälliges Wort aus den erlaubten Kategorien, ohne Wiederholung innerhalb einer Sitzung. */
export function drawWord(cats, level) {
  let pool = [];
  for (let pass = 0; pass < 2 && pool.length === 0; pass++) {
    for (const ci of cats) for (const w of wordsOf(ci, level)) if (!used.has(w)) pool.push([ci, w]);
    if (pool.length === 0) for (const ci of cats) for (const w of wordsOf(ci, level)) used.delete(w);
  }
  const [cat, word] = pick(pool);
  used.add(word);
  return { cat, word };
}

/** Antwortmöglichkeiten: richtiges Wort + Ablenkungen, bevorzugt aus derselben Stufe. */
export function guessOptions(ci, word, count, exclude = null) {
  const lvl = levelOf(ci, word);
  const same = [], other = [];
  for (const w of wordsOf(ci, ALL)) {
    if (w === word || w === exclude) continue;
    (levelOf(ci, w) === lvl ? same : other).push(w);
  }
  const res = [...shuffle(same), ...shuffle(other)].slice(0, count - 1);
  res.push(word);
  return shuffle(res);
}

/** Chaos-Modus: ein ähnliches, falsches Wort. */
export const decoy = (ci, word) => guessOptions(ci, word, 2).find(w => w !== word) ?? word;
