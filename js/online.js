// Online-Modus: Jeder spielt am eigenen Handy.
// Der Gastgeber ist Schiedsrichter: Nur sein Gerät kennt Wort und Imposter (Knoten "secret"),
// verteilt jedem seine Rolle privat und veröffentlicht nur, was alle sehen dürfen ("state").
import { T, playerColor, light } from './theme.js';
import { h, u, btn, setBtn, title, body, card, row, spacer, chip, info, face, pname, toast } from './ui.js';
import { Board } from './board.js';
import { sfx, haptic, unlockAudio } from './sfx.js';
import { CATEGORIES, LEVEL_NAMES, levelOf, guessOptions } from './words.js';
import { randomFace } from './faces.js';
import * as K from './game.js';
import { G } from './game.js';
import { connect } from './net.js';

const ASPECT = 0.62;                 // feste Bildform, damit die Zeichnung auf jedem Handy gleich ist
const ROOM_MAX_AGE = 24 * 3600e3;    // alte Räume werden beim Erstellen neuer Räume aufgeräumt
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

let C;                 // Kontext aus app.js (screen, showMenu, …)
let net = null;
let code = null;       // aktueller Raum
let subs = [];
let me = null;         // eigene uid
const room = { host: null, players: {}, state: null, priv: null, ready: {}, choice: {}, timer: null };
let store;             // localStorage (online) bzw. sessionStorage (Testmodus)

// Gastgeber
let S = null;          // öffentlicher Zustand (nur beim Gastgeber maßgeblich)
let hostTimer = null;
const hostSeen = { ballots: {}, guess: null, done: null };

// Zeichnung
const strokes = [];    // sichtbare Striche (bestätigte + gerade live gezeichnete)
let strokeRid = null, strokeSub = null, liveSub = null;
let liveBoards = [];

let lastKey = '';
let marks = { rid: null, list: null, pick: -1 };   // eigene Auswahl beim Abstimmen

const P = () => room.state?.players || [];
const myIdx = () => P().findIndex(p => p.uid === me);
const NAME = i => P()[i]?.name ?? '?';
const isHost = () => room.host === me;
const online = uid => room.players?.[uid] && room.players[uid].online !== false;
const path = p => 'rooms/' + code + (p ? '/' + p : '');

// ======================================================================= Einstieg

export async function start(ctx) {
  C = ctx;
  const s = C.screen(() => {}, {});
  s.append(spacer(), title('Verbinde …', T.yellow, 56, 'blink'), spacer());
  try {
    net = await connect();
  } catch (e) {
    console.error(e);
    const s2 = C.screen(() => start(ctx), { back: C.showMenu });
    s2.append(spacer(), title('Keine Verbindung', T.red, 50),
      body(e?.code === 'auth/configuration-not-found' || e?.code === 'auth/admin-restricted-operation'
        ? 'Die anonyme Anmeldung ist in Firebase noch nicht eingeschaltet.'
        : 'Der Online-Dienst ist nicht erreichbar. Prüfe deine Internetverbindung.', T.text, 46),
      body('Fehler: ' + (e?.code || e?.message || e), T.muted, 34), spacer(),
      btn('Nochmal', T.green, () => start(ctx)), btn('Zurück', T.gray, leaveToMenu));
    return;
  }
  me = net.uid;
  store = net.mode === 'local' || net.multi ? sessionStorage : localStorage;
  const fromUrl = (new URLSearchParams(location.search).get('raum') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  if (fromUrl && profile().name && store.getItem('kritzel.room') === fromUrl) return join(fromUrl);
  showHome(fromUrl);
}

function profile() {
  let p = null;
  try { p = JSON.parse(store.getItem('kritzel.online') || 'null'); } catch { p = null; }
  if (!p) { p = { name: '', face: randomFace() }; store.setItem('kritzel.online', JSON.stringify(p)); }
  return p;
}
const saveProfile = p => store.setItem('kritzel.online', JSON.stringify(p));

function showHome(prefill = '') {
  const s = C.screen(() => showHome(prefill), { back: leaveToMenu });
  const p = profile();
  const f = face(p.face, 0, 150, 'center');
  f.style.cursor = 'pointer';
  f.addEventListener('click', () => { sfx.click(); p.face = randomFace([p.face]); saveProfile(p); f.replaceWith((() => { showHome(codeInp.value); return h('i'); })()); });
  const nameInp = h('input', { type: 'text', maxlength: '14', value: p.name, placeholder: 'Dein Name', class: 'big-input', autocomplete: 'off', spellcheck: 'false' });
  nameInp.addEventListener('input', () => { p.name = nameInp.value; saveProfile(p); });
  const codeInp = h('input', { type: 'text', maxlength: '4', value: prefill, placeholder: 'CODE', class: 'big-input code-input', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'characters' });
  codeInp.addEventListener('input', () => { codeInp.value = codeInp.value.toUpperCase().replace(/[^A-Z]/g, ''); });

  const needName = () => {
    const n = nameInp.value.trim();
    if (!n) { toast('Name fehlt!', T.yellow); nameInp.focus(); return null; }
    p.name = n; saveProfile(p); return p;
  };
  s.append(title('Online', T.blue, 64));
  if (net.mode === 'local') s.append(body('TESTMODUS: Nur zwischen Tabs dieses Browsers. Für echte Online-Spiele fehlt noch die Firebase-Konfiguration.', T.yellow, 36));
  s.append(card(h('div', { class: 'card-title' }, 'Du'), f, body('Tippe aufs Gesicht für ein neues', T.muted, 36), nameInp));
  const last = store.getItem('kritzel.room');
  if (last && last !== prefill) s.append(btn('Zurück in Raum ' + last, T.purple, () => needName() && join(last), { font: 40 }));
  s.append(spacer(0.5),
    card(h('div', { class: 'card-title' }, 'Freunde einladen'),
      btn('Raum erstellen', T.green, () => needName() && createRoom(), { size: 'big', font: 48 })),
    card(h('div', { class: 'card-title' }, 'Einem Raum beitreten'),
      row(codeInp, btn('Beitreten', T.blue, () => {
        if (codeInp.value.length !== 4) return toast('Code: 4 Buchstaben', T.yellow);
        if (needName()) join(codeInp.value);
      }, { flex: 1, font: 40 }))),
    spacer(), btn('Zurück', T.gray, leaveToMenu));
  if (prefill && !p.name) setTimeout(() => nameInp.focus(), 50);
}

async function createRoom() {
  // Alte Räume aufräumen (best effort)
  try { for (const c of await net.oldRooms(ROOM_MAX_AGE)) { await net.remove('rooms/' + c); await net.remove('roomIndex/' + c); } } catch (e) { console.warn(e); }
  let c = '';
  for (let tries = 0; tries < 20; tries++) {
    c = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
    if (!(await net.get('rooms/' + c + '/host'))) break;
  }
  const now = net.now();
  await net.set('rooms/' + c, { host: me, created: now });
  await net.set('roomIndex/' + c, now);
  await join(c, true);
}

async function join(c, created = false) {
  const host = await net.get('rooms/' + c + '/host');
  if (!host) { toast('Raum nicht gefunden', T.red); store.removeItem('kritzel.room'); return; }
  const p = profile();
  code = c;
  const prev = await net.get(path('players/' + me));
  await net.set(path('players/' + me), { name: p.name.trim().slice(0, 14), face: p.face, joined: prev?.joined || net.now(), online: true });
  net.onDisconnect(path('players/' + me + '/online'), false);
  store.setItem('kritzel.room', c);
  const q = new URLSearchParams(location.search); q.set('raum', c);
  history.replaceState(history.state, '', location.pathname + '?' + q);
  subscribe();
  if (created) sfx.start();
}

function subscribe() {
  unsubscribe();
  lastKey = '';
  const upd = () => { if (isHost()) hostCheck(); render(); };
  subs.push(net.on(path('host'), v => { room.host = v; if (isHost()) startHosting(); upd(); }));
  subs.push(net.on(path('players'), v => { room.players = v || {}; upd(); }));
  subs.push(net.on(path('state'), v => { room.state = v ? JSON.parse(v) : null; syncStrokes(); upd(); }));
  subs.push(net.on(path('private/' + me), v => { room.priv = v ? JSON.parse(v) : null; upd(); }));
  subs.push(net.on(path('ready'), v => { room.ready = v || {}; upd(); }));
  subs.push(net.on(path('choice'), v => { room.choice = v || {}; upd(); }));
  subs.push(net.on(path('timer'), v => { room.timer = v; upd(); }));
}

function unsubscribe() {
  subs.forEach(f => f());
  subs = [];
  strokeSub?.(); liveSub?.(); strokeSub = liveSub = null; strokeRid = null;
  stopHosting();
}

async function leave() {
  const c = code;
  unsubscribe();
  if (c) {
    if (!room.state || room.state.phase === 'lobby') await net.remove('rooms/' + c + '/players/' + me);
    else await net.set('rooms/' + c + '/players/' + me + '/online', false);
  }
  code = null;
  store?.removeItem('kritzel.room');
  room.state = null;
}

function leaveToMenu() {
  const q = new URLSearchParams(location.search); q.delete('raum');
  history.replaceState(history.state, '', location.pathname + (q.toString() ? '?' + q : ''));
  leave().finally(() => C.showMenu());
}

// ======================================================================= Zeichnung synchronisieren

function syncStrokes() {
  const rid = room.state?.rid ?? null;
  if (rid === strokeRid) return;
  strokeSub?.(); liveSub?.();
  strokes.length = 0;
  strokeRid = rid;
  if (rid == null) return;
  const sorted = () => strokes.sort((a, b) => (a.key < b.key ? -1 : 1));
  strokeSub = net.children(path('strokes/' + rid), {
    added(key, v) {
      const i = strokes.findIndex(s => s.key === key);
      const s = { key, p: v.p, t: v.t, pts: v.pts || [] };
      if (i >= 0) { if (strokes[i].mine) return; strokes[i] = s; } else { strokes.push(s); sorted(); }
      redraw();
    },
    changed(key, v) { const s = strokes.find(x => x.key === key); if (s && !s.mine) { s.pts = v.pts || []; redraw(); } },
    removed(key) { const i = strokes.findIndex(s => s.key === key); if (i >= 0) { strokes.splice(i, 1); redraw(); } },
  });
  liveSub = net.on(path('live'), v => {
    if (!v || v.rid !== rid) {
      // Live-Strich beendet: übrig gebliebene, nie bestätigte Live-Striche entfernen
      for (let i = strokes.length - 1; i >= 0; i--) if (strokes[i].live) strokes.splice(i, 1);
      redraw();
      return;
    }
    let s = strokes.find(x => x.key === v.key);
    if (s?.mine) return;
    if (!s) { s = { key: v.key, p: v.p, t: v.t, pts: v.pts || [], live: true }; strokes.push(s); }
    else if (s.live) s.pts = v.pts || [];
    redraw();
  });
}

function redraw() {
  liveBoards = liveBoards.filter(b => b.canvas.isConnected);
  liveBoards.forEach(b => b.render());
}

function boardSlot(parent, flex = 1, minH = 200) {
  const el = h('div', { class: 'board', style: { flex: String(flex), minHeight: u(minH) } });
  parent.append(el);
  const b = new Board(el, { strokes, aspect: ASPECT });
  C.addBoard(b);
  liveBoards.push(b);
  return b;
}

const round3 = pts => pts.map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);

// ======================================================================= Anzeige

function viewKey() {
  const st = room.state;
  const k = { st, host: room.host, priv: room.priv?.rid, mine: myIdx() };
  const phase = st?.phase || 'lobby';
  if (phase === 'lobby' || !st) k.players = room.players;
  else k.offline = P().map(p => online(p.uid));
  if (phase === 'role') k.ready = room.ready;
  if (phase === 'roundEnd') k.choice = room.choice;
  if (phase === 'draw') { k.timer = room.timer; delete k.offline; }
  return JSON.stringify(k);
}

function render(force = false) {
  if (!code) return;
  const key = viewKey();
  if (!force && key === lastKey) return;
  lastKey = key;
  const st = room.state;
  const phase = st?.phase || 'lobby';
  if (phase === 'lobby') return showLobby();
  if (myIdx() < 0) return showSpectator();
  ({
    role: showRole, draw: showDraw, roundEnd: showRoundEnd, vote: showVote, tie: showTie,
    verdict: showVerdict, guess: showGuess, multiTally: showMultiTally, multiReveal: showMultiReveal,
    result: showResult, victory: showVictory,
  }[phase] || showLobby)();
}

/** Bildschirm mit Menü-Knopf (statt Pause). */
function scr(o = {}) {
  const s = C.screen(() => render(true), { back: () => showRoomMenu(), cls: o.cls });
  if (!o.noMenu) {
    s.style.paddingTop = `max(${u(130)}, env(safe-area-inset-top))`;
    C.app.append(h('button', { class: 'pause-btn', onclick: () => { sfx.click(); showRoomMenu(); } }, '≡'));
    C.app.append(h('div', { class: 'room-tag' }, 'RAUM ' + code + (isHost() ? ' · GASTGEBER' : '')));
  }
  return s;
}

function showRoomMenu() {
  lastKey = '';
  const back = () => render(true);
  const s = C.screen(showRoomMenu, { back });
  s.append(spacer(), title('Menü', T.yellow, 64), body('Raum ' + code, T.muted, 44), spacer(0.5),
    btn('Zurück zum Spiel', T.green, back, { size: 'big', font: 48 }),
    btn('Einladen', T.blue, invite),
    btn('Einstellungen', T.purple, () => C.showSettings(showRoomMenu, { online: true, host: isHost() })),
    btn('Spielregeln', T.gray, () => C.showRules(showRoomMenu)),
    spacer(0.5),
    btn('Raum verlassen', T.red, leaveToMenu),
    body(isHost() ? 'Du bist Gastgeber: Ohne dich geht es nicht weiter, bis du zurückkommst.' : 'Du kannst über den Code wieder beitreten.', T.muted, 36),
    spacer());
}

function invite() {
  const url = location.origin + location.pathname + '?raum=' + code + (net.mode === 'local' ? '&test' : net.multi ? '&multi' : '');
  const text = 'Komm in meinen Kritzel-Imposter-Raum ' + code + ': ' + url;
  if (navigator.share) navigator.share({ title: 'Kritzel-Imposter', text, url }).catch(() => {});
  else navigator.clipboard?.writeText(url).then(() => toast('Link kopiert!', T.green), () => toast(url, T.yellow));
}

function waitLine(s, uids, label = 'Warte auf') {
  const missing = uids.filter(Boolean);
  if (!missing.length) return;
  const line = h('div', { class: 'body', style: { fontSize: u(42), color: T.muted } }, label + ': ');
  missing.forEach((uid, j) => {
    const i = P().findIndex(p => p.uid === uid);
    if (j) line.append(', ');
    line.append(pname(NAME(i), i), online(uid) ? '' : ' (offline)');
  });
  s.append(line);
}

const hostOnlyBtn = (s, label, color, fn, o = {}) => {
  if (isHost()) s.append(btn(label, color, fn, { size: 'big', font: 50, ...o }));
  else s.append(body('Warte auf den Gastgeber …', T.muted, 42, 'blink'));
};

// ----------------------------------------------------------------------- Lobby

function showLobby() {
  const s = scr();
  const list = Object.entries(room.players || {}).sort((a, b) => (a[1].joined || 0) - (b[1].joined || 0));
  s.append(title('Lobby', T.yellow, 60),
    h('div', { class: 'code-big' }, code),
    btn('Freunde einladen', T.blue, invite, { font: 40 }));
  const c = card(h('div', { class: 'card-title' }, list.length + ' / ' + K.MAX_PLAYERS + ' Spieler'));
  list.forEach(([uid, p], i) => {
    const r = h('div', { class: 'list-row' }, face(p.face, i, 64),
      h('div', { class: 'grow' }, pname(p.name, i), uid === room.host ? h('span', { class: 'note' }, '  Gastgeber') : null, uid === me ? h('span', { style: { color: T.muted } }, ' (du)') : null),
      p.online === false ? h('div', { class: 'pts', style: { color: T.muted } }, 'OFFLINE') : null);
    if (isHost() && uid !== me) r.append(btn('X', T.red, () => net.remove(path('players/' + uid)), { size: 70, font: 30 }));
    c.append(r);
  });
  s.append(c, spacer());
  const n = list.filter(([uid, p]) => p.online !== false).length;
  if (isHost()) {
    const st = G.settings;
    s.append(body([K.MODE_NAMES[st.mode], K.goal() ? 'Ziel ' + K.goal() + ' Punkte' : 'Endlos', LEVEL_NAMES[st.difficulty], 'Imposter beginnt: ' + K.START_NAMES[st.startIdx]].join(' · '), T.muted, 38),
      btn('Optionen', T.purple, () => C.showOptions({ back: () => render(true), go: hostStartGame, goLabel: 'Starten!', online: true, players: Math.max(n, K.MIN_PLAYERS) }), { font: 42 }),
      btn(n < K.MIN_PLAYERS ? 'Mind. ' + K.MIN_PLAYERS + ' Spieler' : 'Spiel starten!', T.green, hostStartGame, { size: 'big', font: 50, disabled: n < K.MIN_PLAYERS || n > K.MAX_PLAYERS }));
  } else {
    s.append(body('Der Gastgeber startet das Spiel, sobald alle da sind.', T.muted, 42, 'blink'));
  }
}

function showSpectator() {
  const s = scr();
  s.append(spacer(), title('Spiel läuft', T.yellow, 56),
    body('Du bist in der nächsten Partie dabei, sobald der Gastgeber zurück in die Lobby geht.', T.text, 46), spacer());
}

// ----------------------------------------------------------------------- Rolle

function catTitle(st) { return st.round.cat + (st.settings.mode === K.CHAOS ? '' : ' · ' + st.round.level); }

function showRole() {
  const st = room.state, i = myIdx(), pv = room.priv;
  const s = scr();
  if (!pv || pv.rid !== st.rid) { s.append(spacer(), title('Rollen werden verteilt …', T.yellow, 44, 'blink'), spacer()); return; }
  const isReady = uid => room.ready[uid] === st.rid;
  if (!isReady(me)) haptic.short();
  s.append(chip(playerColor(i), NAME(i), 40), face(P()[i].face, i, 150, 'center'));
  const mode = st.settings.mode;
  if (pv.role === 'imp') {
    s.append(body('DU BIST DER', T.text, 52), title('Imposter', T.red, 92),
      card(info('Kategorie · ' + st.round.level, st.round.cat, T.yellow, 76), body('Das Wort kennst du nicht.', T.muted, 44)),
      body(mode === K.RANDOM ? 'ZUFALL: Wie viele Imposter es gibt, weiß niemand – vielleicht bist du nicht allein!'
        : 'Zeichne unauffällig mit und finde heraus, worum es geht!', mode === K.RANDOM ? T.yellow : T.text, 44));
  } else {
    s.append(title('Du bist', T.text, 34), title('Künstler', T.green, 68),
      card(body('DAS GEHEIME WORT', T.muted, 40), title(pv.word, T.yellow, pv.word.length > 12 ? 52 : 66),
        body('Kategorie: ' + catTitle(st), T.muted, 44)),
      body(mode === K.CHAOS ? 'CHAOS: Einer von euch hat ein anderes Wort – vielleicht sogar du!'
        : mode === K.RANDOM ? 'ZUFALL: Es kann keinen, einen, mehrere oder sogar nur Imposter geben!'
        : 'Zeig, dass du es kennst – aber verrate es nicht!', mode === K.CHAOS ? light(T.purple) : mode === K.RANDOM ? T.yellow : T.text, 44));
  }
  s.append(spacer());
  if (isReady(me)) waitLine(s, P().map(p => p.uid).filter(uid => !isReady(uid)));
  else s.append(btn('Bereit!', T.green, () => net.set(path('ready/' + me), st.rid), { size: 'big', font: 60 }));
}

// ----------------------------------------------------------------------- Zeichnen

function showDraw() {
  const st = room.state, r = st.round, n = P().length;
  const p = r.order[r.turn % n], mine = p === myIdx();
  const max = K.STROKE_OPTIONS[st.settings.strokesIdx], limit = K.TIME_OPTIONS[st.settings.timeIdx];
  const timer = room.timer && room.timer.rid === st.rid && room.timer.turn === r.turn ? room.timer : null;
  const s = scr({ cls: 'online-draw' });
  s.style.gap = u(14);
  const my = C.token;

  const counter = h('div', { class: 'body', style: { fontSize: u(38), textAlign: 'right', flex: 'none' } });
  const timeChip = limit ? chip(T.yellow, timer ? '' : limit + 's', 34) : null;
  if (timeChip) { timeChip.style.minWidth = u(140); timeChip.style.textAlign = 'center'; }
  const head = row(face(P()[p].face, p, 76),
    h('div', { class: 'body', style: { fontSize: u(56), textAlign: 'left', flex: '1', fontWeight: 'bold', color: light(playerColor(p)) } }, mine ? 'Du bist dran!' : NAME(p) + ' zeichnet'),
    timeChip);
  const legend = h('div', { class: 'legend' });
  r.order.forEach(q => legend.append(h('div', { class: 'legend-item' + (q === p ? ' cur' : ' dim') }, face(P()[q].face, q, q === p ? 48 : 38), pname(NAME(q), q))));
  const hint = h('div', { class: 'body', style: { fontSize: u(36), color: T.muted, textAlign: 'left' } });
  s.append(head, row(h('div', { class: 'body', style: { fontSize: u(38), color: T.yellow, textAlign: 'left', flex: '1' } }, 'KATEGORIE: ' + st.round.cat.toUpperCase()), counter), legend, hint);
  const b = boardSlot(s);

  const update = () => {
    const count = strokes.filter(x => x.t === r.turn).length;
    counter.textContent = 'RUNDE ' + (Math.floor(r.turn / n) + 1) + (max === 1 ? '' : max === 0 ? ' · STRICHE ' + count : ' · STRICH ' + count + '/' + max);
    if (!mine) hint.textContent = 'Schau genau hin, wer komisch zeichnet!';
    else hint.textContent = count === 0
      ? (max === 1 ? 'Ein Strich, irgendwo – Finger nicht absetzen!' : max === 0 ? 'Zeichne so viele Striche du willst!' : 'Zeichne bis zu ' + max + ' Striche!')
      : b.canDrawMore ? 'Noch ein Strich? Oder FERTIG.' : 'Zufrieden? Dann FERTIG. Sonst LÖSCHEN.';
    if (mine) { undo.disabled = done.disabled = count === 0; }
  };

  let undo, done, sent = false;
  const finish = () => { if (sent) return; sent = true; b.lock(); net.set(path('done'), { rid: st.rid, turn: r.turn }); };
  if (mine) {
    undo = btn('Löschen', T.gray, () => {
      for (let i = strokes.length - 1; i >= 0; i--) if (strokes[i].t === r.turn && strokes[i].mine) {
        const k = strokes[i].key; strokes.splice(i, 1); net.remove(path('strokes/' + st.rid + '/' + k)); break;
      }
      b.render(); update();
    }, { size: 120, flex: 1, font: 40 });
    done = btn('Fertig', T.green, () => { if (strokes.some(x => x.t === r.turn)) finish(); }, { size: 120, flex: 1.4, font: 50 });
    s.append(row(undo, done));

    let lastLive = 0, cur = null;
    b.enableDrawing(p, r.turn, max, ev => {
      if (ev === 'start') {
        cur = b.drawing; cur.key = net.key(); cur.mine = true; sfx.stroke();
      } else if (ev === 'end' && cur) {
        net.set(path('strokes/' + st.rid + '/' + cur.key), { p, t: r.turn, pts: round3(cur.pts) });
        net.set(path('live'), null);
        cur = null;
      }
      update();
    });
    // Live-Übertragung des laufenden Strichs (gedrosselt)
    const pump = () => {
      if (my !== C.token) return;
      if (cur && performance.now() - lastLive > 70) {
        lastLive = performance.now();
        net.set(path('live'), { rid: st.rid, key: cur.key, p, t: r.turn, pts: round3(cur.pts) });
      }
      requestAnimationFrame(pump);
    };
    requestAnimationFrame(pump);
    if (!timer) haptic.short();
  } else {
    s.append(body(NAME(p) + ' zeichnet gerade …', T.muted, 40));
  }
  update();
  const origRender = b.render.bind(b);
  b.render = () => { origRender(); update(); };

  // Zeitlimit
  if (limit) {
    if (!timer && mine) {
      const ov = h('div', { class: 'ready-overlay' }, face(P()[p].face, p, 220), chip(playerColor(p), NAME(p), 44),
        title('Du bist dran!', T.yellow, 54, 'blink'), body('Du hast ' + limit + ' Sekunden.\nTippe irgendwo, dann läuft die Zeit!', T.text, 50));
      ov.addEventListener('click', () => { unlockAudio(); sfx.start(); ov.remove(); net.set(path('timer'), { rid: st.rid, turn: r.turn, end: net.now() + limit * 1000 }); });
      C.app.append(ov);
      b.locked = true;
    }
    if (timer) {
      let lastSec = -1;
      const tick = () => {
        if (my !== C.token) return;
        const left = (timer.end - net.now()) / 1000;
        const sec = Math.max(0, Math.ceil(left));
        const hurry = left <= 3.01;
        timeChip.textContent = sec + 's';
        timeChip.style.background = hurry ? T.red : T.yellow;
        timeChip.style.color = hurry ? T.text : T.ink;
        if (sec !== lastSec) { lastSec = sec; if (mine && sec > 0 && sec <= 3) { sfx.tick(); haptic.tap(); } }
        if (left <= 0) {
          if (mine && !sent) { sfx.timeUp(); haptic.strong(); toast('ZEIT UM!'); finish(); }
          return;
        }
        requestAnimationFrame(tick);
      };
      tick();
    }
  }
}

// ----------------------------------------------------------------------- Rundenende

function showRoundEnd() {
  const st = room.state, n = P().length;
  const finished = Math.floor(st.round.turn / n);
  const s = scr();
  s.append(title('Runde ' + finished + ' geschafft!', T.yellow, 46),
    body('Noch eine Runde zeichnen oder abstimmen? Die Mehrheit entscheidet.', T.muted, 42));
  boardSlot(s);
  const tag = st.rid + '.' + st.round.turn + '.';
  const ch = uid => { const v = room.choice[uid]; return typeof v === 'string' && v.startsWith(tag) ? v.slice(tag.length) : null; };
  const mineC = ch(me);
  const cnt = v => P().filter(p => ch(p.uid) === v).length;
  s.append(row(
    btn('Runde ' + (finished + 1) + (cnt('more') ? ' (' + cnt('more') + ')' : ''), mineC === 'more' ? T.green : T.gray, () => net.set(path('choice/' + me), tag + 'more'), { flex: 1, font: 30 }),
    btn('Abstimmen' + (cnt('vote') ? ' (' + cnt('vote') + ')' : ''), mineC === 'vote' ? T.red : T.gray, () => net.set(path('choice/' + me), tag + 'vote'), { flex: 1, font: 30 })));
  waitLine(s, P().map(p => p.uid).filter(uid => !ch(uid)));
}

// ----------------------------------------------------------------------- Abstimmung

function showVote() {
  const st = room.state, i = myIdx(), n = P().length;
  const multi = st.settings.mode === K.RANDOM;
  if (marks.rid !== st.rid + ':' + st.voteNo) marks = { rid: st.rid + ':' + st.voteNo, list: P().map(() => false), pick: -1 };
  const s = scr();
  const voted = st.voted?.[me];
  s.append(title(voted ? 'Abgestimmt!' : 'Dein Verdacht', T.red, 52),
    body(multi ? 'Wer ist Imposter? Markiere alle – auch keinen oder mehrere.' : 'Wer ist der Imposter? Diskutiert und stimmt geheim ab.', T.muted, 42));
  boardSlot(s);
  if (voted) {
    waitLine(s, P().map(p => p.uid).filter(uid => !st.voted[uid]));
    return;
  }
  const cands = P().map((_, k) => k).filter(k => k !== i);
  const g = h('div', { class: 'grid one' });
  let go;
  const paint = () => {
    [...g.children].forEach((b, j) => {
      const c = cands[j], on = multi ? marks.list[c] : marks.pick === c;
      setBtn(b, (on ? '[X] ' : '[ ] ') + NAME(c), on ? playerColor(c) : T.card);
    });
    if (multi) { const k = cands.filter(c => marks.list[c]).length; setBtn(go, k === 0 ? "Keiner ist's!" : k + ' verdächtigen', k === 0 ? T.blue : T.red); }
    else { setBtn(go, marks.pick < 0 ? 'Wähle jemanden' : NAME(marks.pick) + ' wählen!', T.red); go.disabled = marks.pick < 0; }
  };
  cands.forEach(c => g.append(btn('', T.card, () => { if (multi) marks.list[c] = !marks.list[c]; else marks.pick = c; paint(); }, { font: 40 })));
  go = btn('', T.red, () => {
    net.set(path('ballots/' + me), JSON.stringify({ n: st.rid + ':' + st.voteNo, v: multi ? marks.list : marks.pick }));
  }, { size: 'big', font: 48 });
  s.append(g, go);
  paint();
}

function showTie() {
  const st = room.state, t = st.tally;
  const s = scr();
  s.append(title('Gleichstand!', T.red, 56, 'blink'));
  tallyCard(s, t.votes, Math.max(...t.votes), k => t.votes[k] === Math.max(...t.votes), k => playerColor(k));
  boardSlot(s, 1, 280);
  if (isHost()) {
    s.append(body('Entscheidet gemeinsam – du als Gastgeber tippst an, wer aufgedeckt wird:', T.muted, 42));
    const g = h('div', { class: 'grid one' });
    t.top.forEach(k => g.append(btn(NAME(k), playerColor(k), () => hostVerdict(k), { font: 44 })));
    s.append(g);
  } else s.append(body('Diskutiert! Der Gastgeber entscheidet, wer aufgedeckt wird.', T.muted, 42, 'blink'));
}

function tallyCard(s, votes, max, hi, color) {
  const c = card();
  P().map((_, k) => k).sort((a, b) => votes[b] - votes[a]).forEach(k => c.append(h('div', { class: 'list-row' },
    face(P()[k].face, k, 58), h('div', { style: { width: u(230), flex: 'none', overflow: 'hidden', whiteSpace: 'nowrap' } }, pname(NAME(k), k)),
    h('div', { class: 'bar-track' }, votes[k] > 0 ? h('div', { class: 'bar-fill', style: { width: (votes[k] / Math.max(1, max) * 100) + '%', background: color(k) } }) : null),
    h('div', { class: 'pts', style: { color: hi(k) ? T.yellow : T.muted, width: u(60), textAlign: 'right' } }, votes[k]))));
  s.append(c);
}

// ----------------------------------------------------------------------- Urteil (klassisch / Chaos)

function showVerdict() {
  const st = room.state, v = st.verdict, a = v.accused, caught = v.caught;
  const s = scr();
  if (v.votes) tallyCard(s, v.votes, Math.max(...v.votes), k => k === a, k => playerColor(k));
  s.append(spacer(), face(P()[a].face, a, 220, 'center'), chip(playerColor(a), NAME(a), 50),
    title(caught ? 'ist der' : 'ist', T.text, 42), title(caught ? 'Imposter!' : 'unschuldig!', caught ? T.green : T.red, 78));
  if (!caught) {
    const imp = v.imposter;
    s.append(card(body('DER ECHTE IMPOSTER WAR', T.muted, 40), face(P()[imp].face, imp, 100, 'center'), title(NAME(imp), light(playerColor(imp)), 64)));
  } else if (v.impWord) {
    s.append(body('…und wusste es nicht mal! Sein Wort war: ' + v.impWord, light(T.purple), 44));
  }
  s.append(spacer());
  if (lastVerdictSound !== st.rid + ':' + st.voteNo) { lastVerdictSound = st.rid + ':' + st.voteNo; if (caught) { sfx.win(); haptic.short(); } else { sfx.lose(); haptic.strong(); } }
  hostOnlyBtn(s, caught ? 'Wort raten lassen' : 'Zum Ergebnis', caught ? T.green : T.red, hostAfterVerdict);
}
let lastVerdictSound = null;

function showGuess() {
  const st = room.state, g = st.guess, imp = g.imposter;
  const s = scr();
  s.append(title('Letzte Chance!', T.green, 60, 'blink'));
  if (myIdx() === imp) {
    s.append(body('Welches Wort war gemeint?', T.text, 52), body(g.impWord ? 'Dein Wort war: ' + g.impWord : 'Kategorie: ' + st.round.cat, T.muted, 42), spacer(0.5));
    const grid = h('div', { class: 'grid' });
    g.options.forEach(o => grid.append(btn(o, T.blue, () => net.set(path('guess'), { rid: st.rid, word: o }), { font: o.length > 12 ? 30 : 38 })));
    s.append(grid, spacer());
  } else {
    s.append(spacer(), face(P()[imp].face, imp, 200, 'center'),
      h('div', { class: 'body', style: { fontSize: u(54) } }, pname(NAME(imp), imp), ' rät jetzt das Wort …'),
      body('Errät der Imposter das Wort, gewinnt er trotzdem!', T.muted, 42), spacer());
    const grid = h('div', { class: 'grid' });
    g.options.forEach(o => grid.append(btn(o, T.card, null, { font: o.length > 12 ? 30 : 38, disabled: true })));
    s.append(grid, spacer());
  }
}

// ----------------------------------------------------------------------- Zufall: Auszählung & Aufdeckung

function showMultiTally() {
  const st = room.state, t = st.tally, n = P().length;
  const s = scr();
  s.append(title('Auszählung', T.yellow, 60), body('Angeklagt ist, wer mindestens ' + t.need + ' von ' + (n - 1) + ' Stimmen hat.', T.muted, 42), spacer());
  tallyCard(s, t.votes, n - 1, k => t.accusation[k], k => t.accusation[k] ? playerColor(k) : T.gray);
  const acc = P().map((_, k) => k).filter(k => t.accusation[k]).map(NAME);
  s.append(spacer(), body(acc.length ? 'Angeklagt: ' + acc.join(', ') : 'Niemand wird angeklagt.', T.text, 48));
  hostOnlyBtn(s, 'Aufdecken!', T.red, hostMultiReveal);
}

function showMultiReveal() {
  const st = room.state, rv = st.reveal, n = P().length;
  const s = scr();
  const my = C.token;
  s.append(title('Aufdeckung', T.yellow, 60), spacer());
  const c = card(), roles = [];
  for (let k = 0; k < n; k++) {
    const role = h('div', { class: 'pts', style: { color: T.muted, width: u(250), textAlign: 'right' } }, '???');
    roles.push(role);
    c.append(h('div', { class: 'list-row' }, face(P()[k].face, k, 70), h('div', { class: 'grow' }, pname(NAME(k), k)),
      h('div', { style: { color: T.yellow, fontSize: u(32), width: u(220), textAlign: 'center' } }, st.tally.accusation[k] ? 'ANGEKLAGT' : ''), role));
  }
  const summary = title(' ', T.text, 44);
  s.append(c, spacer(), summary);
  const holder = h('div');
  s.append(holder);
  let k = 0;
  const step = () => {
    if (my !== C.token) return;
    if (k < n) {
      const imp = rv.isImp[k];
      roles[k].textContent = imp ? 'IMPOSTER' : 'KÜNSTLER';
      roles[k].style.color = imp ? T.red : T.green;
      imp ? sfx.timeUp() : sfx.tick();
      k++; setTimeout(step, 800); return;
    }
    const cnt = rv.isImp.filter(Boolean).length;
    summary.textContent = (cnt === 0 ? 'Kein Imposter!' : cnt === n ? 'Alle Imposter!' : cnt === 1 ? '1 Imposter' : cnt + ' Imposter').toUpperCase();
    summary.style.color = rv.exact ? T.green : T.red;
    summary.classList.add('blink');
    sfx.reveal();
    hostOnlyBtn(holder, 'Weiter', T.green, hostMultiResult);
  };
  setTimeout(step, 700);
}

// ----------------------------------------------------------------------- Ergebnis

function scoreList(s, notes) {
  const st = room.state;
  const order = P().map((_, k) => k).sort((a, b) => st.scores[b] - st.scores[a]);
  const c = card(); c.style.gap = u(8);
  let rank = 0, last = null;
  order.forEach((k, j) => {
    if (st.scores[k] !== last) { rank = j + 1; last = st.scores[k]; }
    c.append(h('div', { class: 'list-row' }, h('div', { class: 'rank', style: { color: rank === 1 ? T.yellow : T.muted } }, rank + '.'),
      face(P()[k].face, k, 52), h('div', { class: 'grow' }, pname(NAME(k), k), notes?.[k] ? h('span', { class: 'note' }, '  ' + notes[k]) : null),
      h('div', { class: 'pts' }, st.scores[k] + ' PKT')));
  });
  s.append(c);
}

function showResult() {
  const st = room.state, res = st.result;
  const s = scr();
  s.style.gap = u(16);
  if (lastResultSound !== st.rid) { lastResultSound = st.rid; res.good ? sfx.win() : sfx.lose(); }
  s.append(title(res.title, res.good ? T.green : T.red, 48));
  if (res.reason) s.append(body(res.reason, T.text, 46));
  const line = h('div', { class: 'body', style: { fontSize: u(42), color: T.muted } }, 'WORT: ', h('span', { style: { color: T.yellow } }, res.word.toUpperCase()), '   IMPOSTER: ');
  const imps = res.isImp.map((x, k) => x ? k : -1).filter(k => k >= 0);
  if (!imps.length) line.append('keiner');
  imps.forEach((k, j) => { if (j) line.append(', '); line.append(pname(NAME(k).toUpperCase(), k)); });
  s.append(line);
  if (res.impWord) s.append(body('Imposter-Wort: ' + res.impWord, light(T.purple), 40));
  boardSlot(s, 1, 240);
  const goal = K.GOAL_OPTIONS[st.settings.goalIdx], best = Math.max(...st.scores);
  if (goal) s.append(best >= goal ? body('ZIEL ERREICHT!', T.yellow, 40, 'blink') : body('Erster mit ' + goal + ' Punkten gewinnt · noch ' + (goal - best) + ' bis zum Sieg', T.muted, 36));
  scoreList(s, res.notes);
  const reached = goal > 0 && best >= goal;
  const r = row(btn('Zeitraffer', T.purple, () => showReplay(), { flex: 1, font: 34 }));
  if (isHost()) r.append(btn(reached ? 'Sieger!' : 'Nächste Runde', reached ? T.yellow : T.green, hostNext, { size: 'big', flex: 1.3, font: 38 }));
  s.append(r);
  if (!isHost()) s.append(body('Der Gastgeber startet die nächste Runde.', T.muted, 38, 'blink'));
}
let lastResultSound = null;

function showReplay() {
  const st = room.state, res = st.result;
  lastKey = '';
  const s = C.screen(showReplay, { back: () => render(true) });
  const my = C.token;
  s.style.gap = u(18);
  const who = h('div', { class: 'body', style: { fontSize: u(54), textAlign: 'left', flex: '1' } });
  const stepT = h('div', { class: 'pts', style: { color: T.muted } });
  const faceBox = h('div', { style: { width: u(86), height: u(86), flex: 'none' } });
  s.append(title('Zeitraffer', T.purple, 56), row(faceBox, who, stepT));
  const b = boardSlot(s);
  const legend = h('div', { class: 'legend', style: { justifyContent: 'center' } });
  const items = st.round.order.map(q => { const it = h('div', { class: 'legend-item' }, face(P()[q].face, q, 44), pname(NAME(q), q)); legend.append(it); return it; });
  s.append(legend, row(btn('Zurück', T.gray, () => render(true), { flex: 1, font: 40 }), btn('Nochmal', T.purple, showReplay, { flex: 1, font: 40 })));
  const list = strokes.filter(x => !x.live);
  b.strokes = list;
  b.limit = new Map(); b.render();
  let i = 0, t0 = 0;
  const frame = now => {
    if (my !== C.token) return;
    if (i >= list.length) {
      b.limit = null; b.render();
      who.textContent = 'Fertig!'; who.style.color = T.yellow; faceBox.innerHTML = '';
      st.round.order.forEach((q, k) => { if (res.isImp[q]) { items[k].style.outline = `${u(6)} solid ${T.red}`; items[k].append(h('span', { style: { color: T.red, fontFamily: 'Press', fontSize: u(22) } }, ' IMP')); } });
      return;
    }
    const sk = list[i];
    if (!t0) { t0 = now; faceBox.innerHTML = ''; faceBox.append(face(P()[sk.p].face, sk.p, 86)); who.innerHTML = ''; who.append(pname(NAME(sk.p), sk.p), ' malt …'); stepT.textContent = (i + 1) + '/' + list.length; sfx.stroke(); }
    const k = Math.min(1, (now - t0) / Math.min(1100, 350 + sk.pts.length * 10));
    b.limit.set(i, 1 + (sk.pts.length - 1) * k);
    b.render();
    if (k >= 1) { i++; t0 = 0; setTimeout(() => requestAnimationFrame(frame), 200); return; }
    requestAnimationFrame(frame);
  };
  setTimeout(() => requestAnimationFrame(frame), 400);
}

function showVictory() {
  const st = room.state;
  const s = scr();
  const order = P().map((_, k) => k).sort((a, b) => st.scores[b] - st.scores[a]);
  const rank = []; let last = null, r = 0;
  order.forEach((k, j) => { if (st.scores[k] !== last) { r = j + 1; last = st.scores[k]; } rank[k] = r; });
  const winners = order.filter(k => rank[k] === 1);
  s.append(title(winners.length > 1 ? 'Unentschieden!' : 'Sieger!', T.yellow, 70));
  const wl = h('div', { class: 'body', style: { fontSize: u(46) } });
  winners.forEach((k, j) => { if (j) wl.append(j === winners.length - 1 ? ' & ' : ', '); wl.append(pname(NAME(k), k)); });
  wl.append((winners.length === 1 ? ' gewinnt' : ' gewinnen') + ' mit ' + st.scores[winners[0]] + ' Punkten!');
  s.append(wl, spacer());
  const podium = h('div', { class: 'podium' });
  const heights = [330, 230, 160], colors = [T.yellow, T.muted, playerColor(3)];
  for (const slot of [1, 0, 2]) {
    const k = order[slot], col = h('div', { class: 'podium-slot' });
    if (k != null) {
      const rk = rank[k];
      if (rk === 1) col.append(h('div', { class: 'title blink', style: { color: T.yellow, fontSize: u(40) } }, '*'));
      const f = face(P()[k].face, k, slot === 0 ? 170 : 124, 'bounce'); f.style.animationDelay = slot * 0.2 + 's';
      col.append(f, h('div', { class: 'body', style: { fontSize: u(46) } }, pname(NAME(k), k)), h('div', { class: 'pts' }, st.scores[k] + ' PKT'),
        h('div', { class: 'podium-block', style: { height: u(heights[Math.min(2, rk - 1)]), background: colors[Math.min(2, rk - 1)], color: rk === 1 ? T.ink : T.text } }, rk + '.'));
    }
    podium.append(col);
  }
  s.append(podium);
  if (order.length > 3) {
    const c = card(); c.style.gap = u(6);
    order.slice(3).forEach(k => c.append(h('div', { class: 'list-row', style: { fontSize: u(44) } }, h('div', { class: 'rank', style: { color: T.muted } }, rank[k] + '.'),
      face(P()[k].face, k, 46), h('div', { class: 'grow' }, pname(NAME(k), k)), h('div', { class: 'pts' }, st.scores[k] + ' PKT'))));
    s.append(c);
  }
  if (isHost()) s.append(row(btn('Lobby', T.gray, hostToLobby, { flex: 0.8, font: 44 }), btn('Neues Spiel', T.green, hostNewGame, { size: 'big', flex: 1.2, font: 44 })));
  else s.append(body('Der Gastgeber entscheidet, wie es weitergeht.', T.muted, 40, 'blink'));
  const conf = h('div', { class: 'confetti' });
  const cols = [T.yellow, T.red, T.green, T.blue, T.purple, '#E0479E'];
  for (let k = 0; k < 60; k++) {
    const size = 8 + Math.random() * 10;
    conf.append(h('i', { style: { left: Math.random() * 100 + '%', width: u(size * 1.6), height: u(size * 1.6), background: cols[k % cols.length],
      animationDuration: 3 + Math.random() * 4 + 's', animationDelay: -Math.random() * 7 + 's', '--sway': Math.random() * 80 - 40 + 'px', '--spin': Math.random() * 720 - 360 + 'deg' } }));
  }
  C.app.append(conf);
  if (lastWinSound !== st.gid) { lastWinSound = st.gid; sfx.win(); haptic.strong(); }
}
let lastWinSound = null;

// ======================================================================= Gastgeber (Schiedsrichter)

function startHosting() {
  if (hostTimer) return;
  hostTimer = setInterval(hostCheck, 1000);
  subs.push(net.on(path('ballots'), v => { hostSeen.ballots = v || {}; hostCheck(); }));
  subs.push(net.on(path('guess'), v => { hostSeen.guess = v; hostCheck(); }));
  subs.push(net.on(path('done'), v => { hostSeen.done = v; hostCheck(); }));
  // Nach einem Neuladen: Spielstand aus dem geheimen Knoten wiederherstellen
  net.get(path('secret')).then(async v => {
    if (!v || S) return;
    const x = JSON.parse(v);
    G.players = x.players; G.scores = x.scores; G.r = x.r; G.settings = { ...G.settings, ...x.settings };
    S = room.state || JSON.parse((await net.get(path('state'))) || 'null');
    hostCheck();
  });
}
function stopHosting() { clearInterval(hostTimer); hostTimer = null; S = null; }

async function publish(extra = {}) {
  const upd = { state: JSON.stringify(S), ...extra };
  upd.secret = JSON.stringify({ players: G.players, scores: G.scores, r: G.r, settings: G.settings });
  await net.update(path(), upd);
}

const gameUids = () => S.players.map(p => p.uid);
const activeUids = () => gameUids().filter(online);

function hostStartGame() {
  if (!isHost()) return;
  const list = Object.entries(room.players || {}).filter(([, p]) => p.online !== false).sort((a, b) => (a[1].joined || 0) - (b[1].joined || 0)).slice(0, K.MAX_PLAYERS);
  if (list.length < K.MIN_PLAYERS) return toast('Mind. ' + K.MIN_PLAYERS + ' Spieler!', T.yellow);
  const names = new Set();
  G.players = list.map(([, p]) => {
    let n = (p.name || 'Spieler').trim().slice(0, 14) || 'Spieler', base = n, k = 2;
    while (names.has(n)) n = base.slice(0, 12) + ' ' + k++;
    names.add(n);
    return { name: n, face: p.face | 0 };
  });
  G.gameOver = true;     // Punkte auf 0
  K.startGame();
  S = { phase: 'lobby', gid: (room.state?.gid || 0) + 1, rid: room.state?.rid || 0, players: list.map(([uid], i) => ({ uid, name: G.players[i].name, face: G.players[i].face })) };
  hostStartRound();
}

async function hostStartRound() {
  K.startRound(ASPECT);
  const r = G.r, oldRid = S.rid;
  S.rid = (S.rid || 0) + 1;
  S.voteNo = 0;
  S.players.forEach((p, i) => { p.face = G.players[i].face; });
  S.settings = { mode: G.settings.mode, goalIdx: G.settings.goalIdx, strokesIdx: G.settings.strokesIdx, timeIdx: G.settings.timeIdx, secret: G.settings.secret };
  S.scores = [...G.scores];
  S.round = { cat: CATEGORIES[r.cat].name, level: LEVEL_NAMES[levelOf(r.cat, r.word)], order: r.order, turn: 0 };
  Object.assign(S, { phase: 'role', voted: {}, tally: null, verdict: null, guess: null, reveal: null, result: null });
  const priv = {};
  S.players.forEach((p, i) => {
    const imp = r.isImp[i];
    priv['private/' + p.uid] = JSON.stringify(imp && r.impWord == null
      ? { rid: S.rid, role: 'imp' }
      : { rid: S.rid, role: 'artist', word: imp ? r.impWord : r.word });
  });
  hostSeen.ballots = {}; hostSeen.guess = null; hostSeen.done = null;
  await publish({ ...priv, ready: null, choice: null, ballots: null, guess: null, done: null, timer: null, live: null, ['strokes/' + oldRid]: null });
  sfx.start();
}

function hostCheck() {
  if (!isHost() || !S || !code) return;
  const n = S.players.length;
  if (S.phase === 'role' && activeUids().every(uid => room.ready[uid] === S.rid)) { S.phase = 'draw'; return publish(); }

  if (S.phase === 'draw') {
    const r = S.round, drawer = S.players[r.order[r.turn % n]].uid;
    const d = hostSeen.done;
    const t = room.timer && room.timer.rid === S.rid && room.timer.turn === r.turn ? room.timer : null;
    const expired = t && net.now() > t.end + 3000;
    // Abwesende Zeichner werden nach kurzer Wartezeit übersprungen
    if (!online(drawer)) { S._offlineSince ??= net.now(); } else delete S._offlineSince;
    const skipOffline = S._offlineSince && net.now() - S._offlineSince > 4000;
    if ((d && d.rid === S.rid && d.turn === r.turn) || expired || skipOffline) {
      delete S._offlineSince;
      r.turn++;
      G.r.turn = r.turn;
      if (r.turn % n === 0) S.phase = 'roundEnd';
      return publish({ timer: null, choice: null });
    }
  }

  const tag = S.round ? S.rid + '.' + S.round.turn + '.' : '';
  const ch = uid => { const v = room.choice[uid]; return typeof v === 'string' && v.startsWith(tag) ? v.slice(tag.length) : null; };
  if (S.phase === 'roundEnd' && activeUids().every(ch)) {
    const votes = activeUids().map(ch);
    const wantVote = votes.filter(v => v === 'vote').length * 2 >= votes.length;
    if (wantVote) { S.phase = 'vote'; S.voted = {}; S.voteNo = (S.voteNo || 0) + 1; hostSeen.ballots = {}; return publish({ choice: null, ballots: null }); }
    S.phase = 'draw';
    return publish({ choice: null });
  }

  if (S.phase === 'vote') {
    const b = {};
    for (const [uid, raw] of Object.entries(hostSeen.ballots)) { try { const x = JSON.parse(raw); if (x.n === S.rid + ':' + S.voteNo) b[uid] = JSON.stringify(x.v); } catch { /* ungültig */ } }
    let changed = false;
    for (const uid of gameUids()) if (b[uid] != null && !S.voted[uid]) { S.voted[uid] = true; changed = true; }
    if (activeUids().every(uid => b[uid] != null)) return hostTally(b);
    if (changed) return publish();
  }

  if (S.phase === 'guess') {
    const g = hostSeen.guess;
    if (g && g.rid === S.rid) {
      const imp = G.r.imposter;
      hostSeen.guess = null;
      if (g.word === G.r.word) hostClassicResult(true, NAME(imp) + ' hat das Wort erraten!');
      else hostClassicResult(false, NAME(imp) + ' hat falsch geraten: ' + g.word);
    }
  }
}

function hostTally(b) {
  const n = S.players.length;
  const val = uid => { try { return JSON.parse(b[uid]); } catch { return null; } };
  if (S.settings.mode === K.RANDOM) {
    G.r.ballots = S.players.map(p => { const v = val(p.uid); return Array.isArray(v) ? v.map(Boolean) : null; });
    const { votes, need } = K.multiTally();
    S.tally = { votes, need, accusation: G.r.accusation };
    S.phase = 'multiTally';
    return publish();
  }
  G.r.voteOf = S.players.map(p => { const v = val(p.uid); return Number.isInteger(v) && v >= 0 && v < n ? v : -1; });
  const t = K.classicTally();
  S.tally = { votes: t.votes, top: t.top };
  if (t.top.length > 1) { S.phase = 'tie'; return publish(); }
  return hostVerdict(t.top[0]);
}

function hostVerdict(a) {
  const r = G.r, caught = a === r.imposter;
  S.verdict = { accused: a, caught, imposter: r.imposter, votes: S.tally?.votes, impWord: caught && r.impWord ? r.impWord : null };
  S.phase = 'verdict';
  return publish();
}

function hostAfterVerdict() {
  const v = S.verdict, r = G.r;
  if (!v.caught) return hostClassicResult(true, NAME(v.accused) + ' war unschuldig!');
  S.guess = { imposter: r.imposter, impWord: r.impWord || null, options: guessOptions(r.cat, r.word, K.GUESS_COUNT, r.impWord || null) };
  S.phase = 'guess';
  hostSeen.guess = null;
  return publish({ guess: null });
}

function hostClassicResult(imposterWon, reason) {
  const before = [...G.scores];
  K.scoreClassic(imposterWon);
  const notes = G.scores.map((v, i) => { const d = v - before[i]; return d ? '+' + d + (K.tipped(i) ? ' (Tipp)' : '') : ''; });
  S.scores = [...G.scores];
  S.result = { title: imposterWon ? 'Imposter gewinnt!' : 'Künstler gewinnen!', good: !imposterWon, reason, word: G.r.word, impWord: G.r.impWord, isImp: G.r.isImp, notes };
  S.phase = 'result';
  return publish();
}

function hostMultiReveal() {
  S.reveal = { isImp: G.r.isImp, exact: K.exactHit() };
  S.phase = 'multiReveal';
  return publish();
}

function hostMultiResult() {
  const exact = K.scoreMulti();
  S.scores = [...G.scores];
  const k = K.impCount(), n = S.players.length;
  S.result = { title: exact ? 'Volltreffer!' : 'Daneben!', good: exact, reason: k === 0 ? 'Es gab keinen Imposter!' : k === n ? 'Alle waren Imposter!' : '',
    word: G.r.word, impWord: null, isImp: G.r.isImp, notes: G.r.notes };
  S.phase = 'result';
  return publish();
}

function hostNext() {
  if (K.goalReached()) { G.gameOver = true; S.phase = 'victory'; return publish(); }
  hostStartRound();
}

function hostNewGame() {
  G.scores = G.players.map(() => 0);
  G.gameOver = false;
  S.gid++;
  hostStartRound();
}

function hostToLobby() {
  S.phase = 'lobby';
  return publish({ ['strokes/' + S.rid]: null, live: null });
}
