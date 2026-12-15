// Spielkern: reiner Zustand + Regeln, ohne Bildschirm-Code.
// So kann derselbe Kern später auch beim Online-Modus (Gastgeber als Schiedsrichter) laufen.
import { drawWord, decoy, shuffle, CATEGORIES, ALL } from './words.js';
import { randomFace } from './faces.js';

export const MIN_PLAYERS = 3, MAX_PLAYERS = 8, GUESS_COUNT = 8;
export const STROKE_OPTIONS = [1, 2, 3, 4, 5, 0];           // 0 = beliebig viele
export const TIME_OPTIONS = [0, 5, 10, 15, 20, 30, 45, 60];  // Sekunden, 0 = aus
export const GOAL_OPTIONS = [0, 5, 10, 15, 20, 30];          // 0 = endlos
export const START_FACTORS = [0, 0.25, 0.5, 1];              // Anteil an einer fairen Chance
export const START_NAMES = ['Nie', 'Selten', 'Manchmal', 'Fair'];
export const START_HINTS = ['Ein Imposter zeichnet nie als Erster.', 'Ein Viertel so oft wie die anderen.',
  'Halb so oft wie die anderen.', 'Genauso oft wie jeder andere.'];
export const CLASSIC = 0, CHAOS = 1, RANDOM = 2;
export const MODE_NAMES = ['Klassisch', 'Chaos', 'Zufall'];

const KEY = 'kritzel.state';

export const G = {
  players: [],          // { name, face }
  settings: null,
  scores: [],
  scoreSig: '',
  gameOver: false,
  r: null,              // aktuelle Runde
};

export const defaultName = i => 'Spieler ' + (i + 1);

function defaults() {
  return {
    goalIdx: 2, strokesIdx: 0, timeIdx: 0, difficulty: ALL, cats: CATEGORIES.map((_, i) => i),
    mode: CLASSIC, secret: true, startIdx: 1, newFaces: false,
  };
}

export function load() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { saved = null; }
  G.settings = { ...defaults(), ...(saved?.settings || {}) };
  G.settings.cats = (G.settings.cats || []).filter(c => c >= 0 && c < CATEGORIES.length);
  if (G.settings.cats.length === 0) G.settings.cats = CATEGORIES.map((_, i) => i);
  G.players = (saved?.players || []).slice(0, MAX_PLAYERS).map(p => ({ name: String(p.name || ''), face: p.face | 0 }));
  while (G.players.length < MIN_PLAYERS) addPlayer();
}

export function save() {
  localStorage.setItem(KEY, JSON.stringify({ settings: G.settings, players: G.players }));
}

export function addPlayer() {
  G.players.push({ name: defaultName(G.players.length), face: randomFace(G.players.map(p => p.face)) });
}

export function rerollFace(i) {
  G.players[i].face = randomFace(G.players.filter((_, k) => k !== i).map(p => p.face));
}

export function cleanNames() {
  G.players.forEach((p, i) => { p.name = (p.name || '').trim().slice(0, 14) || defaultName(i); });
}

// ------------------------------------------------------------------ Einstellungen (abgeleitet)

export const S = () => G.settings;
export const strokesPerTurn = () => STROKE_OPTIONS[S().strokesIdx];
export const timeLimit = () => TIME_OPTIONS[S().timeIdx];
export const goal = () => GOAL_OPTIONS[S().goalIdx];
export const isChaos = () => S().mode === CHAOS;
export const isRandom = () => S().mode === RANDOM;

// ------------------------------------------------------------------ Spiel & Runde

export function startGame() {
  cleanNames();
  save();
  const sig = G.players.map(p => p.name).join('|');
  if (G.gameOver || sig !== G.scoreSig || G.scores.length !== G.players.length) {
    G.scores = G.players.map(() => 0);
    G.scoreSig = sig;
    G.gameOver = false;
  }
}

export function startRound(aspect) {
  const n = G.players.length;
  if (S().newFaces) {
    const taken = [];
    for (const p of G.players) { p.face = randomFace(taken); taken.push(p.face); }
  }
  const { cat, word } = drawWord(S().cats, S().difficulty);

  // Imposter auslosen (Zufall-Modus: 0 bis alle, 1 und 2 am häufigsten)
  let count = 1;
  if (isRandom()) {
    const w = Array.from({ length: n + 1 }, (_, k) => k === 1 ? 3 : k === 2 && n > 2 ? 2 : 1);
    let r = Math.random() * w.reduce((a, b) => a + b, 0);
    count = 0;
    while (count < n && (r -= w[count]) > 0) count++;
  }
  const order0 = shuffle([...Array(n).keys()]);
  const isImp = Array(n).fill(false);
  for (let k = 0; k < count; k++) isImp[order0[k]] = true;

  // Startspieler: meist ein Künstler, je nach Einstellung manchmal ein Imposter
  const artists = [...Array(n).keys()].filter(i => !isImp[i]);
  const imps = [...Array(n).keys()].filter(i => isImp[i]);
  const chance = START_FACTORS[S().startIdx] * imps.length / n;
  const pool = imps.length > 0 && (artists.length === 0 || Math.random() < chance) ? imps : artists;
  const start = pool[Math.floor(Math.random() * pool.length)];
  const order = [start, ...shuffle([...Array(n).keys()].filter(i => i !== start))];

  G.r = {
    cat, word,
    impWord: isChaos() ? decoy(cat, word) : null,
    isImp,
    imposter: count > 0 ? order0[0] : -1,
    order,
    turn: 0,
    strokes: [],          // { p: Spieler, t: Zug, pts: [[x,y],…] normalisiert }
    aspect,
    voteOf: null,         // klassisch geheim: voteOf[wähler] = verdächtigter
    accusation: null,     // Zufall: wer angeklagt
    ballots: null,        // Zufall geheim: ballots[wähler][verdächtiger]
    notes: null,
  };
}

export const R = () => G.r;
export const isImp = i => !!G.r?.isImp[i];
export const impCount = () => G.r ? G.r.isImp.filter(Boolean).length : 0;
export const currentPlayer = () => G.r.order[G.r.turn % G.players.length];
export const roundNo = () => Math.floor(G.r.turn / G.players.length) + 1;
export const turnStrokes = () => G.r.strokes.filter(s => s.t === G.r.turn);

// ------------------------------------------------------------------ Klassische Wertung

export function classicTally() {
  const votes = G.players.map(() => 0);
  for (const v of G.r.voteOf || []) if (v >= 0) votes[v]++;
  const max = Math.max(...votes);
  return { votes, max, top: votes.map((v, i) => v === max ? i : -1).filter(i => i >= 0) };
}

export function scoreClassic(imposterWon) {
  const r = G.r, imp = r.imposter;
  if (imposterWon) G.scores[imp] += 2;
  else G.scores.forEach((_, i) => { if (i !== imp) G.scores[i] += 1; });
  if (r.voteOf) r.voteOf.forEach((v, i) => { if (i !== imp && v === imp) G.scores[i] += 1; });
}

export const tipped = i => !!G.r.voteOf && i !== G.r.imposter && G.r.voteOf[i] === G.r.imposter;

// ------------------------------------------------------------------ Zufall-Wertung

export function multiTally() {
  const n = G.players.length;
  const votes = Array(n).fill(0);
  for (const b of G.r.ballots) if (b) b.forEach((on, p) => { if (on) votes[p]++; });
  const need = Math.floor((n - 1) / 2) + 1;
  G.r.accusation = votes.map(v => v >= need);
  return { votes, need };
}

export const exactHit = () => !!G.r.accusation && G.players.every((_, p) => isImp(p) === G.r.accusation[p]);

export function scoreMulti() {
  const n = G.players.length, exact = exactHit(), r = G.r;
  r.notes = Array(n).fill('');
  for (let p = 0; p < n; p++) {
    let gain = 0; const why = [];
    if (isImp(p)) { if (!r.accusation[p]) { gain += 2; why.push('entkommen'); } }
    else if (exact) gain += 1;
    if (r.ballots && r.ballots[p] && G.players.every((_, q) => q === p || r.ballots[p][q] === isImp(q))) { gain += 1; why.push('Tipp'); }
    G.scores[p] += gain;
    r.notes[p] = gain ? '+' + gain + (why.length ? ' (' + why.join(', ') + ')' : '') : '';
  }
  return exact;
}

// ------------------------------------------------------------------ Punkteziel

export const goalReached = () => goal() > 0 && G.scores.length > 0 && Math.max(...G.scores) >= goal();

/** Rangliste mit geteilten Plätzen. */
export function ranking() {
  const order = [...G.players.keys()].sort((a, b) => G.scores[b] - G.scores[a]);
  const rank = [];
  let last = null, r = 0;
  order.forEach((p, k) => { if (G.scores[p] !== last) { r = k + 1; last = G.scores[p]; } rank[p] = r; });
  return { order, rank };
}
