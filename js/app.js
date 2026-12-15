// Kritzel-Imposter – Web-Version (ein Handy, Pass & Play). Alle Bildschirme.
import { T, playerColor, light } from './theme.js';
import { h, u, btn, setBtn, title, body, card, row, spacer, chip, info, face, pname, stepper, choice, toast } from './ui.js';
import { Board } from './board.js';
import { sfx, haptic, sound, vibration, LEVEL_NAMES as SOUND_NAMES, unlockAudio } from './sfx.js';
import { CATEGORIES, LEVEL_NAMES, wordCount, wordsOf, guessOptions, ALL } from './words.js';
import * as K from './game.js';
import { G } from './game.js';
import * as Online from './online.js';

// ----------------------------------------------------------------------- Vollbild
// Fullscreen-API (Android, PC, iPad). iPhone-Safari kann das nicht – dort hilft nur
// „Zum Home-Bildschirm“, dann startet die App ohne Browserleiste.
const FS = (() => {
  const el = document.documentElement, KEY = 'kritzel.fullscreen';
  const supported = !!(el.requestFullscreen || el.webkitRequestFullscreen);
  const active = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  const quiet = p => { if (p && p.catch) p.catch(() => {}); };
  const enter = () => { if (supported && !active()) quiet((el.requestFullscreen || el.webkitRequestFullscreen).call(el, { navigationUI: 'hide' })); };
  const exit = () => { if (active()) quiet((document.exitFullscreen || document.webkitExitFullscreen).call(document)); };
  return {
    supported, active, enter, exit,
    installed: matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone === true,
    isIOS: /iPhone|iPod/.test(navigator.userAgent),
    auto: {
      get enabled() { return localStorage.getItem(KEY) === '1'; },
      set enabled(v) { localStorage.setItem(KEY, v ? '1' : '0'); if (v) enter(); else exit(); },
    },
    /** „Immer Vollbild“: beim nächsten Tippen wieder Vollbild (Browser erlauben es nur nach einer Berührung). */
    init(onChange) {
      if (!supported || this.installed) return;
      document.addEventListener('pointerup', () => { if (this.auto.enabled && !active()) enter(); }, true);
      document.addEventListener('fullscreenchange', onChange);
      document.addEventListener('webkitfullscreenchange', onChange);
    },
  };
})();

const VERSION = '1.0 (Web)';
const app = document.getElementById('app');
let cur = null;           // { render, pause }
let token = 0;            // wechselt mit jedem Bildschirm (beendet Timer/Animationen)
let boards = [];
let optionsCtx = null;   // Online: { back, go, goLabel } für den Optionen-Bildschirm

const P = i => G.players[i];
const NAME = i => P(i).name;
const R = () => G.r;

// ======================================================================= Grundgerüst

function screen(render, o = {}) {
  boards.forEach(b => b.destroy());
  boards = [];
  token++;
  app.innerHTML = '';
  const s = h('div', { class: 'screen ' + (o.cls || '') });
  app.append(s);
  cur = { render, pause: o.pause ? () => showPause(render) : null, back: o.back || null };
  if (o.pause && !o.noPauseBtn) {
    s.style.paddingTop = `max(${u(130)}, env(safe-area-inset-top))`;
    app.append(h('button', { class: 'pause-btn', onclick: () => { sfx.click(); cur.pause(); } }, 'II'));
  }
  return s;
}

/** Zeichnung als Bereich im Bildschirm. */
function boardSlot(parent, flex = 1, minH = 200) {
  const el = h('div', { class: 'board', style: { flex: String(flex), minHeight: u(minH) } });
  parent.append(el);
  const b = new Board(el, { strokes: R().strokes, aspect: R().aspect });
  boards.push(b);
  return b;
}

function playerGrid(parent, list, make) {
  const g = h('div', { class: 'grid one' });
  list.forEach((p, k) => g.append(make(p, k)));
  parent.append(g);
  return g;
}

const playerBtn = (i, onClick) => btn(NAME(i), playerColor(i), onClick, { font: 44 });

/** "Gib das Handy an …" */
function passScreen(i, heading, hint, self, next) {
  const s = screen(self, { pause: true });
  s.append(
    title(heading, T.muted, 34),
    spacer(),
    body('Gib das Handy an', T.text, 56),
    face(P(i).face, i, 260, 'center'),
    chip(playerColor(i), NAME(i), 52),
    spacer(0.3),
    body(hint, T.muted, 46),
    spacer(),
    btn('Ich bin ' + NAME(i) + '!', playerColor(i), next, { size: 'big', font: 48 }),
  );
}

// Zurück-Taste (Android) & Escape öffnen die Pause statt die Seite zu verlassen
history.pushState({ kritzel: 1 }, '');
window.addEventListener('popstate', () => {
  history.pushState({ kritzel: 1 }, '');
  if (cur?.pause) cur.pause(); else if (cur?.back) cur.back();
});
window.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (cur?.pause) cur.pause(); else if (cur?.back) cur.back(); }
});
document.addEventListener('pointerdown', unlockAudio, { capture: true });

// ======================================================================= Menü

function doodle(color, y, amp, waves, phase) {
  let d = '';
  for (let n = 0; n <= 60; n++) {
    const x = n / 60;
    d += (n ? 'L' : 'M') + (2 + x * 96).toFixed(2) + ' ' + ((y + Math.sin(phase + x * waves * Math.PI * 2) * amp) * 100).toFixed(2);
  }
  return `<path d="${d}" stroke="${color}" stroke-opacity=".85" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
}

function showMenu() {
  const s = screen(showMenu);
  const logo = h('div', { class: 'logo' });
  logo.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none">${doodle(playerColor(1), 0.20, 0.06, 2.3, 0)}${doodle(playerColor(2), 0.84, 0.05, 3.1, 1.7)}</svg>`;
  logo.append(h('div', { class: 'k' }, 'KRITZEL'), h('div', { class: 'i' }, 'IMPOSTER'));
  s.append(
    spacer(1), logo,
    body('Alle kennen das Wort.\nNur einer nicht.', T.text, 56),
    spacer(1.2),
    body('- DRÜCK START -', T.yellow, 50, 'blink'),
    row(btn('1 Handy', T.green, () => { optionsCtx = null; showSetup(); }, { size: 'big', font: 50 }),
      btn('Online', T.blue, () => Online.start(ctx), { size: 'big', font: 50 })),
    row(btn('Spielregeln', T.blue, showRules, { font: 32 }),
      btn('Einstellungen', T.purple, () => showSettings(showMenu), { font: 32 })),
    body('3–8 SPIELER · REIHUM ODER ONLINE', T.muted, 36),
  );
  // Vollbild-Knopf oben rechts (nur wo der Browser das kann)
  if (FS.supported && !FS.installed) {
    const fb = h('button', { class: 'pause-btn fs-btn', title: 'Vollbild', 'aria-label': 'Vollbild',
      onclick: () => { sfx.click(); FS.active() ? FS.exit() : FS.enter(); } });
    fb.innerHTML = FS.active()
      ? '<svg viewBox="0 0 10 10"><path d="M3 0v3H0M7 0v3h3M3 10V7H0M7 10V7h3" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>'
      : '<svg viewBox="0 0 10 10"><path d="M0 3V0h3M10 3V0H7M0 7v3h3M10 7v3H7" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
    app.append(fb);
  }
}

// Vollbild an/aus → Menü/Einstellungen neu zeichnen, damit Knöpfe stimmen
FS.init(() => { if (cur?.render === showMenu || cur?.fs) cur.render(); });

function showRules() {
  const s = screen(showRules, { back: showMenu });
  const n = (k, t) => `<b>${k}</b> ${t}<br><br>`;
  s.append(
    title('Regeln', T.yellow, 64),
    h('div', { class: 'card rules', html:
      n('1', 'Alle sehen heimlich das geheime Wort. Nur der <span class="red">IMPOSTER</span> sieht bloß die Kategorie.') +
      n('2', 'Reihum zeichnet jeder auf dasselbe Bild – je nach Einstellung einen oder mehrere Striche, auf Wunsch mit Zeitlimit.') +
      n('3', 'Nach jeder Runde entscheidet ihr: noch eine Runde zeichnen oder abstimmen.') +
      n('4', 'Zeig, dass du das Wort kennst – aber verrate es nicht!') +
      n('5', 'Abstimmen – geheim (Handy geht reihum) oder gemeinsam per Fingerzeig. Ist es der Imposter, darf er noch das Wort raten.') +
      n('CHAOS', 'Der Imposter bekommt ein ähnliches, falsches Wort – und weiß selbst nicht, dass er der Imposter ist!') +
      n('ZUFALL', 'Es kann keinen, einen, mehrere oder sogar nur Imposter geben. Ihr klagt alle Verdächtigen an – nur die exakt richtige Gruppe zählt als Volltreffer. Unentdeckte Imposter: +2. Erwischte Imposter dürfen das Wort hier NICHT raten.') +
      n('ZEITRAFFER', 'Nach der Auflösung lässt sich die Zeichnung Strich für Strich nachspielen.') +
      n('PUNKTE', 'Imposter gewinnt: +2 für ihn. Sonst +1 für jeden Künstler und +1 Bonus für jeden, der richtig getippt hat. Wer zuerst das Punkteziel erreicht, gewinnt das Spiel.'),
    }),
    btn('Zurück', T.gray, showMenu),
  );
}

// ======================================================================= Einstellungen & Pause

function toggleBtn(label, on, set, font = 38) {
  return btn((on ? '[X] ' : '[ ] ') + label, on ? T.green : T.card, () => set(!on), { font });
}

/** Karte „Imposter beginnt“ + „Neue Gesichter“ (n = Spielerzahl für den Prozent-Hinweis). */
function extrasCard(n, rerender) {
  const st = G.settings, si = st.startIdx;
  const pct = Math.round(K.START_FACTORS[si] / Math.max(1, n) * 100);
  return card(h('div', { class: 'card-title' }, 'Extras'),
    body('Imposter beginnt', T.muted, 40),
    stepper(K.START_NAMES[si], () => { st.startIdx--; K.save(); rerender(); }, () => { st.startIdx++; K.save(); rerender(); }, si > 0, si < K.START_NAMES.length - 1),
    body(K.START_HINTS[si] + '\nBei ' + n + ' Spielern: ' + pct + ' % pro Runde', T.muted, 38),
    toggleBtn('Neue Gesichter jede Runde', st.newFaces, v => { st.newFaces = v; K.save(); rerender(); }, 26));
}

function showSettings(back, o = {}) {
  const self = () => showSettings(back, o);
  const s = screen(self, { back });
  const st = G.settings;
  const lvl = sound.level;
  const sc = card(h('div', { class: 'card-title' }, 'Ton & Vibration'),
    stepper('Sound: ' + SOUND_NAMES[lvl], () => { sound.level = lvl - 1; self(); }, () => { sound.level = lvl + 1; sfx.click(); self(); }, lvl > 0, lvl < 3),
    toggleBtn('Vibration', vibration.enabled, v => { vibration.enabled = v; if (v) haptic.short(); self(); }));
  if (!navigator.vibrate) sc.append(body('Dein Browser kann nicht vibrieren (z. B. iPhone).', T.muted, 36));

  cur.fs = true;
  const fc = card(h('div', { class: 'card-title' }, 'Anzeige'));
  if (FS.installed) fc.append(body('Läuft als App vom Homescreen – schon im Vollbild.', T.muted, 38));
  else if (FS.supported) fc.append(
    toggleBtn('Immer Vollbild', FS.auto.enabled, v => { FS.auto.enabled = v; self(); }),
    body('Blendet die Browserleiste aus. Nach dem Verlassen geht es beim nächsten Tippen wieder in Vollbild.', T.muted, 36));
  else fc.append(body(FS.isIOS
    ? 'Auf dem iPhone geht Vollbild nur als App: In Safari auf Teilen → „Zum Home-Bildschirm“ tippen und das Spiel über das neue Symbol starten.'
    : 'Dein Browser kann kein Vollbild. Tipp: Im Browser-Menü „Zum Startbildschirm hinzufügen“.', T.muted, 38));

  // Online gelten die Spiel-Einstellungen des Gastgebers – sie stehen in seinen Lobby-Optionen.
  const gc = o.online
    ? card(h('div', { class: 'card-title' }, 'Spiel'),
        body(o.host
          ? '„Imposter beginnt“ und „Neue Gesichter“ stellst du als Gastgeber in der Lobby unter OPTIONEN ein.'
          : '„Imposter beginnt“ und „Neue Gesichter“ legt der Gastgeber fest.', T.muted, 40))
    : extrasCard(G.players.length, self);

  s.append(title('Einstellungen', T.yellow, 58), sc, fc, gc, spacer(), body('Version ' + VERSION, T.muted, 34), btn('Zurück', T.gray, back));
}

function showPause(resume) {
  const s = screen(() => showPause(resume), { back: resume });
  s.append(
    spacer(), title('Pause', T.yellow, 72, 'blink'), spacer(0.5),
    btn('Weiter', T.green, resume, { size: 'big' }),
    btn('Einstellungen', T.purple, () => showSettings(() => showPause(resume))),
    btn('Spielregeln', T.blue, () => { const r = showRulesFrom(() => showPause(resume)); return r; }),
    spacer(0.5),
    btn('Zum Hauptmenü', T.red, showMenu),
    body('Der Punktestand bleibt erhalten.', T.muted, 36),
    spacer(),
  );
}

function showRulesFrom(back) {
  showRules();
  const s = app.querySelector('.screen');
  cur.back = back;
  const b = s.querySelector('.btn:last-child');
  b.replaceWith(btn('Zurück', T.gray, back));
}

// ======================================================================= Spieler

function showSetup() {
  const s = screen(showSetup, { back: showMenu });
  s.append(title('Spieler', T.yellow, 64), body('Namen eintragen. Tippe auf ein Gesicht für ein neues.', T.muted, 42));
  const list = card();
  G.players.forEach((p, i) => {
    const f = face(p.face, i, 104);
    f.title = 'Neues Gesicht';
    f.addEventListener('click', () => { sfx.click(); K.rerollFace(i); K.save(); showSetup(); });
    const inp = h('input', { type: 'text', maxlength: '14', value: p.name, placeholder: K.defaultName(i),
      style: { '--pc': playerColor(i) }, enterkeyhint: 'next', autocomplete: 'off', spellcheck: 'false' });
    inp.addEventListener('input', () => { p.name = inp.value; K.save(); });
    inp.addEventListener('focus', () => inp.select());
    const r = h('div', { class: 'player-row' }, f, inp);
    if (G.players.length > K.MIN_PLAYERS)
      r.append(btn('X', T.red, () => { G.players.splice(i, 1); K.save(); showSetup(); }, { size: 'small', font: 40 }));
    list.append(r);
  });
  s.append(list);
  if (G.players.length < K.MAX_PLAYERS)
    s.append(btn('+ Spieler', T.blue, () => { K.addPlayer(); K.save(); showSetup(); }));
  s.append(spacer(), row(btn('Zurück', T.gray, showMenu, { flex: 0.8 }), btn('Weiter', T.green, () => { K.cleanNames(); K.save(); showOptions(); }, { size: 'big', flex: 1.2 })));
}

// ======================================================================= Optionen

function showOptions() {
  const oc = optionsCtx || { back: showSetup, go: () => { K.startGame(); startRound(); }, goLabel: 'Los!' };
  const s = screen(showOptions, { back: oc.back });
  const st = G.settings;
  const goal = K.goal(), max = K.strokesPerTurn(), tl = K.timeLimit();

  const game = card(h('div', { class: 'card-title' }, 'Spiel'),
    stepper(goal === 0 ? 'Endlos spielen' : 'Ziel: ' + goal + ' Punkte',
      () => { st.goalIdx--; K.save(); showOptions(); }, () => { st.goalIdx++; K.save(); showOptions(); },
      st.goalIdx > 0, st.goalIdx < K.GOAL_OPTIONS.length - 1),
    stepper(max === 0 ? 'Striche: frei' : max + (max === 1 ? ' Strich' : ' Striche') + ' pro Zug',
      () => { st.strokesIdx--; K.save(); showOptions(); }, () => { st.strokesIdx++; K.save(); showOptions(); },
      st.strokesIdx > 0, st.strokesIdx < K.STROKE_OPTIONS.length - 1),
    stepper(tl === 0 ? 'Ohne Zeitlimit' : tl + ' Sek. pro Zug',
      () => { st.timeIdx--; K.save(); showOptions(); }, () => { st.timeIdx++; K.save(); showOptions(); },
      st.timeIdx > 0, st.timeIdx < K.TIME_OPTIONS.length - 1));

  const levelOrder = [1, 2, 3, 0];
  const levelColors = [T.green, T.yellow, T.red, T.blue];
  const words = card(h('div', { class: 'card-title' }, 'Wörter'),
    h('div', { class: 'row' }, levelOrder.map((l, k) =>
      btn(LEVEL_NAMES[l], st.difficulty === l ? levelColors[k] : T.card, () => { st.difficulty = l; K.save(); showOptions(); }, { size: 'small', flex: 1, font: 26 }))),
    btn((st.cats.length === CATEGORIES.length ? 'Alle ' : st.cats.length + ' ') + (st.cats.length === 1 ? 'Kategorie' : 'Kategorien') + '  >', T.blue, showCategories, { font: 40 }));

  const mode = card(h('div', { class: 'card-title' }, 'Modus & Abstimmung'),
    choice(K.MODE_NAMES, st.mode, i => { st.mode = i; K.save(); showOptions(); }, T.green, 30),
    h('div', { class: 'row' },
      btn((st.secret ? '[X]' : '[ ]') + ' Geheim', st.secret ? T.green : T.card, () => { st.secret = true; K.save(); showOptions(); }, { size: 'small', flex: 1, font: 28 }),
      btn((!st.secret ? '[X]' : '[ ]') + ' Gemeinsam', !st.secret ? T.green : T.card, () => { st.secret = false; K.save(); showOptions(); }, { size: 'small', flex: 1, font: 28 })),
    body([
      'Ein Imposter kennt nur die Kategorie.',
      'Der Imposter hat ein ähnliches Wort – und weiß es nicht!',
      'Keiner, einer, mehrere oder alle können Imposter sein.'][st.mode], T.muted, 38));

  s.style.paddingTop = u(48);
  s.append(title('Optionen', T.yellow, 64), game, words, mode);
  if (oc.online) s.append(extrasCard(oc.players, showOptions));
  s.append(spacer(),
    body(wordCount(st.cats, st.difficulty) + ' mögliche Wörter', T.muted, 36),
    row(btn('Zurück', T.gray, oc.back, { flex: 0.8 }), btn(oc.goLabel, T.green, oc.go, { size: 'big', flex: 1.2 })));
}

function showCategories() {
  const s = screen(showCategories, { back: showOptions });
  const st = G.settings;
  const set = new Set(st.cats);
  const apply = () => { st.cats = [...set].sort((a, b) => a - b); K.save(); showCategories(); };
  const list = h('div', { class: 'cat-list' });
  CATEGORIES.forEach((c, i) => {
    const on = set.has(i);
    list.append(btn((on ? '[X] ' : '[ ] ') + c.name + '  (' + wordsOf(i, st.difficulty).length + ')', on ? T.green : T.card, () => {
      if (on) { if (set.size > 1) set.delete(i); else return toast('Mind. 1!', T.yellow); } else set.add(i);
      apply();
    }, { size: 96 }));
  });
  const scroll = h('div', { class: 'card', style: { flex: '1', overflowY: 'auto', minHeight: '0' } }, list);
  s.style.overflow = 'hidden';
  s.append(title('Kategorien', T.yellow, 60),
    row(btn('Alle', T.blue, () => { CATEGORIES.forEach((_, i) => set.add(i)); apply(); }, { size: 'small' }),
      btn('Nur eine', T.purple, () => { const f = [...set][0] ?? 0; set.clear(); set.add(f); apply(); }, { size: 'small' })),
    scroll,
    body(wordCount(st.cats, st.difficulty) + ' Wörter · Stufe: ' + LEVEL_NAMES[st.difficulty], T.muted, 38),
    btn('Fertig', T.green, showOptions, { size: 'big' }));
}

// ======================================================================= Runde: Rollen

function startRound() {
  const r = app.getBoundingClientRect();
  K.startRound(r.width / r.height);
  timer = null;
  sfx.start();
  showPass(0);
}

const showPass = i => passScreen(i, 'Rollen ' + (i + 1) + '/' + G.players.length, 'Tippen zeigt deine geheime Rolle.',
  () => showPass(i), () => showRole(i));

function catLine() {
  const lv = R().cat >= 0 ? (() => { const w = R().word; const c = CATEGORIES[R().cat]; const i = c.levels.findIndex(l => l.includes(w)); return LEVEL_NAMES[i + 1]; })() : '';
  return lv;
}

function showRole(i) {
  const s = screen(() => showRole(i), { pause: true });
  haptic.short(); // gleich für alle Rollen – sonst verrät die Vibration den Imposter
  const r = R(), cat = CATEGORIES[r.cat].name;
  s.append(chip(playerColor(i), NAME(i), 40), face(P(i).face, i, 170, 'center'), spacer());

  if (K.isImp(i) && !K.isChaos()) {
    s.append(body('DU BIST DER', T.text, 56), title('Imposter', T.red, 96), spacer(0.3),
      card(info('Kategorie · ' + catLine(), cat, T.yellow, 80), body('Das Wort kennst du nicht.', T.muted, 46)),
      body(K.isRandom() ? 'ZUFALL: Wie viele Imposter es gibt, weiß niemand – vielleicht bist du nicht allein!'
        : 'Zeichne unauffällig mit und finde heraus, worum es geht!', K.isRandom() ? T.yellow : T.text, 48));
  } else {
    const w = K.isImp(i) && K.isChaos() ? r.impWord : r.word;
    s.append(title('Du bist', T.text, 34), title('Künstler', T.green, 72), spacer(0.3),
      card(body('DAS GEHEIME WORT', T.muted, 40), title(w, T.yellow, w.length > 12 ? 54 : 70),
        body('Kategorie: ' + cat + (K.isChaos() ? '' : ' · ' + catLine()), T.muted, 46)),
      body(K.isChaos() ? 'CHAOS: Einer von euch hat ein anderes Wort – vielleicht sogar du!'
        : K.isRandom() ? 'ZUFALL: Es kann keinen, einen, mehrere oder sogar nur Imposter geben!'
        : 'Zeig, dass du es kennst – aber verrate es nicht dem Imposter!', K.isChaos() ? light(T.purple) : K.isRandom() ? T.yellow : T.text, 48));
  }
  s.append(spacer(), btn('Verstecken & weiter', T.gray, () => i + 1 < G.players.length ? showPass(i + 1) : showDrawIntro(), { size: 'big', font: 48 }));
}

function showDrawIntro() {
  const s = screen(showDrawIntro, { pause: true });
  const r = R(), max = K.strokesPerTurn(), tl = K.timeLimit(), goal = K.goal();
  const order = h('div', { class: 'body', style: { fontSize: u(50) } });
  r.order.forEach((p, k) => { if (k) order.append(' » '); order.append(pname(NAME(p), p)); });
  s.append(title('Bereit?', T.yellow, 72),
    body('Alle kennen ihre Rolle.\nLegt das Handy in die Mitte!', T.text, 48), spacer(),
    card(
      info('Kategorie' + (K.isChaos() ? '' : ' · ' + catLine()), CATEGORIES[r.cat].name, T.yellow, 72),
      info('Punkteziel', goal === 0 ? 'Endlos' : goal + ' Punkte', T.text, 64),
      info('Pro Zug', (max === 0 ? 'Beliebig viele Striche' : max + (max === 1 ? ' Strich' : ' Striche')) + (tl ? ' · ' + tl + ' Sek.' : ''), T.text, 60),
      h('div', { class: 'info-label', style: { textAlign: 'center' } }, 'Reihenfolge'), order),
    spacer(),
    btn('Zeichnen!', T.green, showDrawTurn, { size: 'big', font: 64 }));
}

// ======================================================================= Zeichnen

let timer = null;   // { turn, left, started }

function showDrawTurn() {
  const r = R(), n = G.players.length;
  const p = K.currentPlayer(), round = K.roundNo();
  const limit = K.timeLimit();
  if (limit > 0 && (!timer || timer.turn !== r.turn)) timer = { turn: r.turn, left: limit, started: false, lastSec: -1 };

  const s = screen(showDrawTurn, { pause: true, noPauseBtn: true, cls: 'draw-screen' });
  const my = token;
  const boardEl = h('div', { class: 'board' });
  s.append(boardEl);
  const b = new Board(boardEl, { strokes: r.strokes, aspect: r.aspect, fill: true });
  boards.push(b);
  const max = K.strokesPerTurn();

  // Obere Leiste
  const top = h('div', { class: 'overlay-bar top' });
  let timeChip = null;
  const r1 = row(face(P(p).face, p, 76), h('div', { class: 'body', style: { fontSize: u(62), textAlign: 'left', flex: '1', color: light(playerColor(p)), fontWeight: 'bold' } }, NAME(p) + ' ist dran'));
  if (limit > 0) { timeChip = chip(T.yellow, '', 34); timeChip.style.minWidth = u(150); timeChip.style.textAlign = 'center'; r1.append(timeChip); }
  const counter = h('div', { class: 'body', style: { fontSize: u(40), textAlign: 'right', flex: 'none' } });
  const r2 = row(h('div', { class: 'body', style: { fontSize: u(40), color: T.yellow, textAlign: 'left', flex: '1' } }, 'KATEGORIE: ' + CATEGORIES[r.cat].name.toUpperCase()), counter);
  const legend = h('div', { class: 'legend' });
  r.order.forEach(q => {
    const curP = q === p;
    legend.append(h('div', { class: 'legend-item' + (curP ? ' cur' : ' dim') }, face(P(q).face, q, curP ? 52 : 40), pname(NAME(q), q)));
  });
  const hint = h('div', { class: 'body', style: { fontSize: u(36), color: T.muted, textAlign: 'left' } });
  top.append(r1, r2, legend, hint);
  let fill = null;
  if (limit > 0) { fill = h('div', { class: 'timer-fill' }); top.append(h('div', { class: 'timer-track' }, fill)); }

  // Untere Leiste
  const bottom = h('div', { class: 'overlay-bar bottom' });
  const undo = btn('Löschen', T.gray, () => { b.undoTurnStroke(); refresh(); }, { size: 120, flex: 1, font: 40 });
  const done = btn('Fertig', T.green, () => { if (b.turnCount > 0) finishTurn(b); }, { size: 120, flex: 1.4, font: 50 });
  const pauseB = btn('II', T.card, () => cur.pause(), { size: 120, font: 34 });
  pauseB.style.flex = 'none'; pauseB.style.width = u(120);
  bottom.append(row(undo, done, pauseB));
  s.append(top, bottom);

  function refresh() {
    const count = b.turnCount;
    undo.disabled = done.disabled = count === 0;
    counter.textContent = 'RUNDE ' + round + (max === 1 ? '' : max === 0 ? ' · STRICHE ' + count : ' · STRICH ' + count + '/' + max);
    hint.textContent = count === 0
      ? (max === 1 ? 'Ein Strich, irgendwo – Finger nicht absetzen!' : max === 0 ? 'Zeichne so viele Striche du willst!' : 'Zeichne bis zu ' + max + ' Striche!')
      : b.canDrawMore ? 'Noch ein Strich? Oder FERTIG.' : 'Zufrieden? Dann FERTIG. Sonst LÖSCHEN.';
    const faded = b.isDrawing;
    top.classList.toggle('faded', faded);
    bottom.classList.toggle('faded', faded);
  }
  b.enableDrawing(p, r.turn, max, ev => { if (ev === 'start') sfx.stroke(); refresh(); });
  refresh();

  function updateTimer() {
    const k = Math.max(0, Math.min(1, timer.left / limit));
    const hurry = timer.left <= 3.01;
    fill.style.transform = `scaleX(${k})`;
    fill.style.background = hurry ? T.red : T.yellow;
    timeChip.textContent = Math.max(0, Math.ceil(timer.left)) + 's';
    timeChip.style.background = hurry ? T.red : T.yellow;
    timeChip.style.color = hurry ? T.text : T.ink;
  }
  function runTimer() {
    let last = performance.now();
    const step = now => {
      if (my !== token) return;
      timer.left -= (now - last) / 1000;
      last = now;
      const sec = Math.ceil(timer.left);
      if (sec !== timer.lastSec) { timer.lastSec = sec; if (sec > 0 && sec <= 3) { sfx.tick(); haptic.tap(); } }
      updateTimer();
      if (timer.left <= 0) {
        sfx.timeUp(); haptic.strong(); toast('ZEIT UM!');
        finishTurn(b);
        return;
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  if (limit > 0) {
    updateTimer();
    if (timer.started) runTimer();
    else {
      const ov = h('div', { class: 'ready-overlay' },
        face(P(p).face, p, 240), chip(playerColor(p), NAME(p), 44), spacer(0.1),
        title('Bereit?', T.yellow, 90, 'blink'),
        body('Du hast ' + limit + ' Sekunden.\nTippe irgendwo, dann läuft die Zeit!', T.text, 52));
      ov.addEventListener('click', () => { unlockAudio(); sfx.start(); timer.started = true; ov.remove(); runTimer(); });
      s.append(ov);
    }
  }
}

function finishTurn(b) {
  b.lock();
  const r = R();
  r.turn++;
  if (r.turn % G.players.length === 0) showRoundEnd(); else showDrawTurn();
}

function showRoundEnd() {
  const finished = R().turn / G.players.length;
  const s = screen(showRoundEnd, { pause: true });
  s.append(title('Runde ' + finished + ' geschafft!', T.yellow, 46),
    body('Habt ihr genug gesehen? Dann abstimmen – sonst noch eine Runde zeichnen.', T.muted, 44));
  boardSlot(s);
  s.append(row(btn('Runde ' + (finished + 1), T.green, showDrawTurn, { flex: 0.8, font: 40 }), btn('Abstimmen', T.red, startVote, { size: 'big', flex: 1.2, font: 50 })));
}

function startVote() {
  if (K.isRandom()) { R().accusation = null; R().ballots = null; G.settings.secret ? showMultiVoteIntro() : showMultiGroupVote(); }
  else { R().voteOf = null; G.settings.secret ? showVoteIntro() : showGroupVote(); }
}

// ======================================================================= Abstimmung (klassisch)

function showGroupVote() {
  const s = screen(showGroupVote, { pause: true });
  s.append(title("Wer ist's?", T.red, 64), body('Diskutiert! Auf 3 zeigen alle gleichzeitig auf den Verdächtigen – dann antippen.', T.muted, 44));
  boardSlot(s);
  playerGrid(s, G.players.map((_, i) => i), i => playerBtn(i, () => showAccuseConfirm(i)));
}

function showAccuseConfirm(a) {
  const s = screen(() => showAccuseConfirm(a), { pause: true, back: showGroupVote });
  s.append(spacer(), card(body('EUER VERDACHT', T.muted, 50), face(P(a).face, a, 160, 'center'),
    title(NAME(a), light(playerColor(a)), 72), body('Seid ihr euch sicher?', T.text, 54)), spacer(),
    btn('Aufdecken!', T.red, () => showSuspense(a), { size: 'big', font: 66 }),
    btn('Nochmal überlegen', T.gray, showGroupVote, { font: 40 }));
}

function showVoteIntro() {
  const s = screen(showVoteIntro, { pause: true });
  s.append(title('Abstimmung', T.red, 60), body('Diskutiert: Wer hat komisch gezeichnet?\nDann stimmt jeder GEHEIM ab.', T.muted, 46));
  boardSlot(s);
  s.append(btn('Geheim abstimmen', T.red, () => { R().voteOf = G.players.map(() => -1); showVotePass(0); }, { size: 'big', font: 52 }));
}

const showVotePass = i => passScreen(i, 'Abstimmung ' + (i + 1) + '/' + G.players.length, 'Tippen zeigt den Stimmzettel.',
  () => showVotePass(i), () => showVoteCast(i));

function showVoteCast(v) {
  const s = screen(() => showVoteCast(v), { pause: true });
  s.append(title('Dein Verdacht', T.red, 52), body(NAME(v) + ', wer ist der Imposter?', light(playerColor(v)), 48));
  boardSlot(s);
  playerGrid(s, G.players.map((_, i) => i).filter(c => c !== v), c => playerBtn(c, () => {
    R().voteOf[v] = c;
    v + 1 < G.players.length ? showVotePass(v + 1) : showVoteTally();
  }));
}

function barRow(i, value, max, fillColor, highlight) {
  return h('div', { class: 'list-row' },
    face(P(i).face, i, 62), h('div', { style: { width: u(230), flex: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, pname(NAME(i), i)),
    h('div', { class: 'bar-track' }, value > 0 ? h('div', { class: 'bar-fill', style: { width: (value / Math.max(1, max) * 100) + '%', background: fillColor } }) : null),
    h('div', { class: 'pts', style: { color: highlight ? T.yellow : T.muted, width: u(60), textAlign: 'right' } }, value));
}

function showVoteTally() {
  const s = screen(showVoteTally, { pause: true });
  const { votes, max, top } = K.classicTally();
  const tie = top.length > 1;
  s.append(title('Auszählung', T.yellow, 60));
  if (!tie) s.append(spacer());
  const c = card();
  [...G.players.keys()].sort((a, b) => votes[b] - votes[a]).forEach(i => c.append(barRow(i, votes[i], max, playerColor(i), votes[i] === max)));
  s.append(c);
  if (tie) {
    boardSlot(s, 1, 300); // bei Gleichstand: Zeichnung nochmal ansehen
    s.append(title('Gleichstand!', T.red, 48, 'blink'), body('Entscheidet gemeinsam, wer aufgedeckt wird:', T.muted, 44));
    playerGrid(s, top, i => playerBtn(i, () => showSuspense(i)));
  } else {
    s.append(spacer(), body('Die meisten Stimmen hat …', T.text, 50), btn(NAME(top[0]) + ' aufdecken!', T.red, () => showSuspense(top[0]), { size: 'big', font: 50 }));
  }
}

// ======================================================================= Urteil & Auflösung (klassisch / Chaos)

function showSuspense(a) {
  const r = R(), caught = a === r.imposter;
  const s = screen(() => showSuspense(a));
  s.append(spacer(), face(P(a).face, a, 260, 'center'), chip(playerColor(a), NAME(a), 52), spacer(0.2),
    title(caught ? 'ist der' : 'ist', T.text, 44),
    title(caught ? 'Imposter!' : 'unschuldig!', caught ? T.green : T.red, 80),
    body(caught ? 'Richtig getippt – erwischt!' : 'Falsch getippt – der Imposter ist entkommen!', T.text, 50));
  if (!caught) {
    const imp = r.imposter;
    s.append(spacer(0.3), card(body('DER ECHTE IMPOSTER WAR', T.muted, 42), face(P(imp).face, imp, 110, 'center'), title(NAME(imp), light(playerColor(imp)), 70)));
  }
  s.append(spacer(), btn(caught ? (K.isChaos() ? 'Weiter' : 'Wort raten lassen') : 'Zum Ergebnis', caught ? T.green : T.red,
    () => reveal(a), { size: 'big', font: 54 }));
  if (caught) { sfx.win(); haptic.short(); } else { sfx.lose(); haptic.strong(); }
}

function reveal(a) {
  const r = R();
  if (a !== r.imposter) return showResult(true, NAME(a) + ' war unschuldig!');
  sfx.start();
  if (K.isChaos()) showChaosReveal();
  else { const o = guessOptions(r.cat, r.word, K.GUESS_COUNT); showImposterGuess(o); }
}

function showChaosReveal() {
  const r = R(), imp = r.imposter;
  const s = screen(showChaosReveal);
  s.append(title('Erwischt!', T.green, 72, 'blink'),
    h('div', { class: 'body', style: { fontSize: u(56) } }, pname(NAME(imp), imp), ' ist der Imposter –'),
    body('und wusste es nicht mal!', T.text, 52), spacer(0.5),
    card(info(NAME(imp) + 's Wort', r.impWord.toUpperCase(), light(T.purple), 70), info('Alle anderen hatten', '???', T.yellow, 70),
      body('Kategorie: ' + CATEGORIES[r.cat].name, T.muted, 42)),
    spacer(), body(NAME(imp) + ', rate jetzt das echte Wort!', T.muted, 46),
    btn('Raten!', T.red, () => showImposterGuess(guessOptions(r.cat, r.word, K.GUESS_COUNT, r.impWord)), { size: 'big', font: 72 }));
}

function showImposterGuess(options) {
  const r = R(), imp = r.imposter;
  const s = screen(() => showImposterGuess(options));
  s.append(title('Erwischt!', T.green, 72, 'blink'),
    h('div', { class: 'body', style: { fontSize: u(56) } }, pname(NAME(imp), imp), ' ist der Imposter.'), spacer(),
    card(body('LETZTE CHANCE, ' + NAME(imp).toUpperCase() + '!', T.yellow, 46), body('Welches Wort war gemeint?', T.text, 52),
      body(K.isChaos() ? 'Dein Wort war: ' + r.impWord : 'Kategorie: ' + CATEGORIES[r.cat].name, T.muted, 42)),
    spacer(0.6));
  const g = h('div', { class: 'grid' });
  options.forEach(o => g.append(btn(o, T.blue, () => o === r.word
    ? showResult(true, NAME(imp) + ' hat das Wort erraten!')
    : showResult(false, 'Falsch geraten: ' + o), { font: o.length > 12 ? 30 : 38 })));
  s.append(g, spacer());
}

function showResult(imposterWon, reason) {
  const before = [...G.scores];
  K.scoreClassic(imposterWon);
  const notes = G.scores.map((v, i) => {
    const d = v - before[i];
    return d ? '+' + d + (K.tipped(i) ? ' (Tipp)' : '') : '';
  });
  imposterWon ? sfx.lose() : sfx.win();
  showResultScreen(imposterWon, reason, notes);
}

function goalLine(s) {
  const goal = K.goal();
  if (goal === 0) return;
  const best = Math.max(...G.scores);
  s.append(K.goalReached() ? body('ZIEL ERREICHT!', T.yellow, 40, 'blink')
    : body('Erster mit ' + goal + ' Punkten gewinnt · noch ' + (goal - best) + ' bis zum Sieg', T.muted, 36));
}

function scoreList(s, notes) {
  const { order, rank } = K.ranking();
  const c = card();
  c.style.gap = u(8);
  for (const i of order) {
    c.append(h('div', { class: 'list-row' },
      h('div', { class: 'rank', style: { color: rank[i] === 1 ? T.yellow : T.muted } }, rank[i] + '.'),
      face(P(i).face, i, 54),
      h('div', { class: 'grow' }, pname(NAME(i), i), notes?.[i] ? h('span', { class: 'note' }, '  ' + notes[i]) : null),
      h('div', { class: 'pts' }, G.scores[i] + ' PKT')));
  }
  s.append(c);
}

function resultButtons(s, again) {
  const reached = K.goalReached();
  s.append(row(
    btn('Menü', T.gray, showMenu, { flex: 0.8, font: 40 }),
    btn('Zeitraffer', T.purple, () => showReplay(again), { flex: 1.15, font: 30 }),
    btn(reached ? 'Sieger!' : 'Weiter', reached ? T.yellow : T.green, afterResult, { size: 'big', flex: 1, font: 44 })));
}

function showResultScreen(imposterWon, reason, notes) {
  const again = () => showResultScreen(imposterWon, reason, notes);
  const s = screen(again, { back: showMenu });
  s.style.gap = u(18);
  const r = R(), imp = r.imposter;
  s.append(title(imposterWon ? 'Imposter gewinnt!' : 'Künstler gewinnen!', imposterWon ? T.red : T.green, 50),
    body(reason, T.text, 48),
    h('div', { class: 'body', style: { fontSize: u(42), color: T.muted } },
      'WORT: ', h('span', { style: { color: T.yellow } }, r.word.toUpperCase()), '   IMPOSTER: ', pname(NAME(imp).toUpperCase(), imp)));
  if (K.isChaos()) s.append(body('Sein Wort: ' + r.impWord, light(T.purple), 40));
  boardSlot(s, 1, 260);
  goalLine(s);
  scoreList(s, notes);
  resultButtons(s, again);
}

// ======================================================================= Zufall-Modus

function suspectGrid(parent, list, marks, onChange) {
  const g = h('div', { class: 'grid one' });
  list.forEach(i => {
    const b = btn('', T.card, () => { marks[i] = !marks[i]; paint(); onChange(); }, { font: 40 });
    const paint = () => setBtn(b, (marks[i] ? '[X] ' : '[ ] ') + NAME(i), marks[i] ? playerColor(i) : T.card);
    paint();
    g.append(b);
  });
  parent.append(g);
}

function showMultiGroupVote() {
  const r = R();
  if (!r.accusation) r.accusation = G.players.map(() => false);
  const s = screen(showMultiGroupVote, { pause: true });
  s.append(title("Wer ist's?", T.red, 64), body('Markiert ALLE Verdächtigen – es können keiner, einer, mehrere oder alle sein!', T.muted, 42));
  boardSlot(s);
  let go;
  const refresh = () => { const k = r.accusation.filter(Boolean).length; setBtn(go, k === 0 ? 'Keine Imposter!' : k + ' anklagen!', k === 0 ? T.blue : T.red); };
  suspectGrid(s, G.players.map((_, i) => i), r.accusation, refresh);
  go = btn('', T.red, showMultiReveal, { size: 'big', font: 54 });
  s.append(go);
  refresh();
}

function showMultiVoteIntro() {
  const s = screen(showMultiVoteIntro, { pause: true });
  s.append(title('Abstimmung', T.red, 60), body('Diskutiert! Dann markiert jeder GEHEIM alle, die er für Imposter hält – auch keinen oder alle.', T.muted, 42));
  boardSlot(s);
  s.append(btn('Geheim abstimmen', T.red, () => { R().ballots = G.players.map(() => null); showMultiVotePass(0); }, { size: 'big', font: 52 }));
}

const showMultiVotePass = i => passScreen(i, 'Abstimmung ' + (i + 1) + '/' + G.players.length, 'Tippen zeigt den Stimmzettel.',
  () => showMultiVotePass(i), () => showMultiVoteCast(i));

function showMultiVoteCast(v) {
  const r = R();
  if (!r.ballots[v]) r.ballots[v] = G.players.map(() => false);
  const marks = r.ballots[v];
  const cands = G.players.map((_, i) => i).filter(c => c !== v);
  const s = screen(() => showMultiVoteCast(v), { pause: true });
  s.append(title('Dein Verdacht', T.red, 52), body(NAME(v) + ', wer ist Imposter? Mehrere möglich.', light(playerColor(v)), 46));
  boardSlot(s);
  let go;
  const refresh = () => { const k = cands.filter(c => marks[c]).length; setBtn(go, k === 0 ? "Keiner ist's!" : k + ' verdächtigen', k === 0 ? T.blue : T.red); };
  suspectGrid(s, cands, marks, refresh);
  go = btn('', T.red, () => v + 1 < G.players.length ? showMultiVotePass(v + 1) : showMultiTally(), { size: 'big', font: 50 });
  s.append(go);
  refresh();
}

function showMultiTally() {
  const s = screen(showMultiTally, { pause: true });
  const n = G.players.length;
  const { votes, need } = K.multiTally();
  const acc = R().accusation;
  s.append(title('Auszählung', T.yellow, 60), body('Angeklagt ist, wer mindestens ' + need + ' von ' + (n - 1) + ' Stimmen hat.', T.muted, 42), spacer());
  const c = card();
  [...G.players.keys()].sort((a, b) => votes[b] - votes[a]).forEach(i => c.append(barRow(i, votes[i], n - 1, acc[i] ? playerColor(i) : T.gray, acc[i])));
  const accused = G.players.map((_, p) => p).filter(p => acc[p]).map(NAME);
  s.append(c, spacer(), body(accused.length === 0 ? 'Niemand wird angeklagt.' : 'Angeklagt: ' + accused.join(', '), T.text, 48),
    btn('Aufdecken!', T.red, showMultiReveal, { size: 'big', font: 60 }));
}

function showMultiReveal() {
  const s = screen(showMultiReveal);
  const my = token, n = G.players.length, acc = R().accusation;
  s.append(title('Aufdeckung', T.yellow, 60), spacer());
  const c = card();
  const roles = [];
  for (let p = 0; p < n; p++) {
    const role = h('div', { class: 'pts', style: { color: T.muted, width: u(250), textAlign: 'right' } }, '???');
    roles.push(role);
    c.append(h('div', { class: 'list-row' }, face(P(p).face, p, 72), h('div', { class: 'grow' }, pname(NAME(p), p)),
      h('div', { style: { color: T.yellow, fontSize: u(34), width: u(220), textAlign: 'center' } }, acc[p] ? 'ANGEKLAGT' : ''), role));
  }
  const summary = title(' ', T.text, 44);
  const next = btn('Weiter', T.green, showMultiResult, { size: 'big', disabled: true });
  s.append(c, spacer(), summary, next);

  let p = 0;
  const step = () => {
    if (my !== token) return;
    if (p < n) {
      const imp = K.isImp(p);
      roles[p].textContent = imp ? 'IMPOSTER' : 'KÜNSTLER';
      roles[p].style.color = imp ? T.red : T.green;
      if (imp) { sfx.timeUp(); haptic.short(); } else sfx.tick();
      p++;
      setTimeout(step, 900);
      return;
    }
    const k = K.impCount();
    summary.textContent = (k === 0 ? 'Kein Imposter!' : k === n ? 'Alle Imposter!' : k === 1 ? '1 Imposter' : k + ' Imposter').toUpperCase();
    summary.style.color = K.exactHit() ? T.green : T.red;
    summary.classList.add('blink');
    sfx.reveal();
    next.disabled = false;
  };
  setTimeout(step, 800);
}

function showMultiResult() {
  // Im Zufall-Modus darf ein erwischter Imposter das Wort NICHT raten.
  const exact = K.scoreMulti();
  exact ? sfx.win() : sfx.lose();
  showMultiResultScreen();
}

function showMultiResultScreen() {
  const s = screen(showMultiResultScreen, { back: showMenu });
  s.style.gap = u(18);
  const n = G.players.length, k = K.impCount(), exact = K.exactHit();
  const imps = G.players.map((_, p) => p).filter(K.isImp);
  const line = h('div', { class: 'body', style: { fontSize: u(48) } });
  if (k === 0) line.append('Es gab keinen Imposter!');
  else if (k === n) line.append('Alle waren Imposter!');
  else { line.append(k === 1 ? 'Imposter: ' : k + ' Imposter: '); imps.forEach((p, j) => { if (j) line.append(', '); line.append(pname(NAME(p), p)); }); }
  s.append(title(exact ? 'Volltreffer!' : 'Daneben!', exact ? T.green : T.red, 52), line,
    h('div', { class: 'body', style: { fontSize: u(46), color: T.muted } }, 'WORT: ', h('span', { style: { color: T.yellow } }, R().word.toUpperCase())));
  boardSlot(s, 1, 260);
  goalLine(s);
  scoreList(s, R().notes);
  resultButtons(s, showMultiResultScreen);
}

// ======================================================================= Zeitraffer

function showReplay(back) {
  const s = screen(() => showReplay(back), { back });
  const my = token, r = R();
  s.style.gap = u(18);
  const who = h('div', { class: 'body', style: { fontSize: u(56), textAlign: 'left', flex: '1' } });
  const step = h('div', { class: 'pts', style: { color: T.muted } });
  const faceBox = h('div', { style: { width: u(90), height: u(90), flex: 'none' } });
  s.append(title('Zeitraffer', T.purple, 56), row(faceBox, who, step));
  const b = boardSlot(s);
  const legend = h('div', { class: 'legend', style: { justifyContent: 'center' } });
  const items = r.order.map(q => { const it = h('div', { class: 'legend-item' }, face(P(q).face, q, 44), pname(NAME(q), q)); legend.append(it); return it; });
  s.append(legend);
  const again = btn('Nochmal', T.purple, () => showReplay(back), { flex: 1, font: 40 });
  s.append(row(btn('Zurück', T.gray, back, { flex: 1, font: 40 }), again));

  const strokes = r.strokes;
  b.limit = new Map();
  b.render();
  let i = 0, startT = 0;
  const showWho = p => {
    faceBox.innerHTML = '';
    faceBox.append(face(P(p).face, p, 90));
    who.innerHTML = '';
    who.append(pname(NAME(p), p), ' malt …');
  };
  const frame = now => {
    if (my !== token) return;
    if (i >= strokes.length) {
      b.limit = null; b.render();
      who.innerHTML = ''; faceBox.innerHTML = '';
      who.append(K.impCount() === 0 ? 'Kein Imposter dabei!' : 'Imposter markiert:');
      who.style.color = T.yellow;
      r.order.forEach((q, k) => { if (K.isImp(q)) { items[k].style.outline = `${u(6)} solid ${T.red}`; items[k].append(h('span', { style: { color: T.red, fontFamily: 'Press', fontSize: u(22) } }, ' IMP')); } });
      step.textContent = strokes.length + '/' + strokes.length;
      return;
    }
    const st = strokes[i];
    if (!startT) { startT = now; showWho(st.p); step.textContent = (i + 1) + '/' + strokes.length; sfx.stroke(); }
    const dur = Math.min(1100, 350 + st.pts.length * 10);
    const k = Math.min(1, (now - startT) / dur);
    b.limit.set(i, 1 + (st.pts.length - 1) * k);
    b.render();
    if (k >= 1) { i++; startT = 0; setTimeout(() => requestAnimationFrame(frame), 220); return; }
    requestAnimationFrame(frame);
  };
  setTimeout(() => requestAnimationFrame(frame), 400);
}

// ======================================================================= Punkteziel & Siegerehrung

function afterResult() {
  if (K.goalReached()) showVictory(); else startRound();
}

function showVictory() {
  G.gameOver = true;
  const s = screen(showVictory, { back: showMenu });
  const { order, rank } = K.ranking();
  const winners = order.filter(p => rank[p] === 1);
  s.append(title(winners.length > 1 ? 'Unentschieden!' : 'Sieger!', T.yellow, 72));
  const wl = h('div', { class: 'body', style: { fontSize: u(46) } });
  winners.forEach((p, j) => { if (j) wl.append(j === winners.length - 1 ? ' & ' : ', '); wl.append(pname(NAME(p), p)); });
  wl.append((winners.length === 1 ? ' gewinnt' : ' gewinnen') + ' mit ' + G.scores[winners[0]] + ' Punkten!');
  s.append(wl, spacer());

  const podium = h('div', { class: 'podium' });
  const heights = [330, 230, 160], colors = [T.yellow, T.muted, playerColor(3)];
  for (const slot of [1, 0, 2]) {
    const p = order[slot];
    const col = h('div', { class: 'podium-slot' });
    if (p != null) {
      const rk = rank[p];
      if (rk === 1) col.append(h('div', { class: 'title blink', style: { color: T.yellow, fontSize: u(40) } }, '*'));
      const f = face(P(p).face, p, slot === 0 ? 180 : 130, 'bounce');
      f.style.animationDelay = (slot * 0.2) + 's';
      col.append(f, h('div', { class: 'body', style: { fontSize: u(50) } }, pname(NAME(p), p)),
        h('div', { class: 'pts' }, G.scores[p] + ' PKT'),
        h('div', { class: 'podium-block', style: { height: u(heights[Math.min(2, rk - 1)]), background: colors[Math.min(2, rk - 1)], color: rk === 1 ? T.ink : T.text } }, rk + '.'));
    }
    podium.append(col);
  }
  s.append(podium);
  if (order.length > 3) {
    const c = card();
    c.style.gap = u(6);
    order.slice(3).forEach(p => c.append(h('div', { class: 'list-row', style: { fontSize: u(44) } },
      h('div', { class: 'rank', style: { color: T.muted } }, rank[p] + '.'), face(P(p).face, p, 46),
      h('div', { class: 'grow' }, pname(NAME(p), p)), h('div', { class: 'pts' }, G.scores[p] + ' PKT'))));
    s.append(c);
  }
  s.append(row(btn('Menü', T.gray, showMenu, { flex: 0.8, font: 44 }),
    btn('Neues Spiel', T.green, () => { G.scores = G.players.map(() => 0); G.gameOver = false; startRound(); }, { size: 'big', flex: 1.2, font: 46 })));

  // Konfetti
  const conf = h('div', { class: 'confetti' });
  const cols = [T.yellow, T.red, T.green, T.blue, T.purple, '#E0479E'];
  for (let k = 0; k < 70; k++) {
    const size = 8 + Math.random() * 10;
    conf.append(h('i', { style: {
      left: (Math.random() * 100) + '%', width: u(size * 1.6), height: u(size * 1.6), background: cols[k % cols.length],
      animationDuration: (3 + Math.random() * 4) + 's', animationDelay: (-Math.random() * 7) + 's',
      '--sway': (Math.random() * 80 - 40) + 'px', '--spin': (Math.random() * 720 - 360) + 'deg',
    } }));
  }
  app.append(conf);
  sfx.win(); haptic.strong();
}

// ======================================================================= Start

K.load();
const ctx = {
  app, screen, showMenu, showSettings, showRules: back => showRulesFrom(back),
  showOptions(o) { optionsCtx = o; showOptions(); },
  get token() { return token; },
  addBoard: b => boards.push(b),
};
window.kritzel = { G, K, screens: { showMenu, showSetup, showOptions, showCategories, showSettings, showVictory, showReplay, showResultScreen, showDrawTurn, showRoundEnd } };
document.fonts?.ready.then(() => boards.forEach(b => b.layout()));
if (new URLSearchParams(location.search).get('raum')) Online.start(ctx); else showMenu();
