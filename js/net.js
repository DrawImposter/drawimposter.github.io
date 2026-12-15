// Netzwerk-Schicht: eine kleine, einheitliche Schnittstelle über
//  - Firebase Realtime Database (echtes Online-Spiel) oder
//  - einen lokalen Testmodus (localStorage, nur zwischen Tabs desselben Browsers).
//
// API:  uid, mode, now(), key(), get(p), set(p,v), update(p,obj), remove(p),
//       on(p, cb) → aus, children(p, {added, changed, removed}) → aus, onDisconnect(p, v)
import { firebaseConfig } from './firebase-config.js';

const FB = 'https://www.gstatic.com/firebasejs/10.14.1/';
let net = null;

export async function connect() {
  if (net) return net;
  const test = new URLSearchParams(location.search).has('test');
  net = firebaseConfig && !test ? await firebaseNet() : localNet();
  return net;
}

// ------------------------------------------------------------------ Firebase

async function firebaseNet() {
  const [{ initializeApp }, A, D] = await Promise.all([
    import(FB + 'firebase-app.js'), import(FB + 'firebase-auth.js'), import(FB + 'firebase-database.js')]);
  const app = initializeApp(firebaseConfig);
  const auth = A.getAuth(app);
  // ?multi: jeder Tab ist ein eigener Spieler (zum Testen mit mehreren Tabs)
  const multi = new URLSearchParams(location.search).has('multi');
  if (multi) await A.setPersistence(auth, A.browserSessionPersistence);
  const cred = await A.signInAnonymously(auth);
  const db = D.getDatabase(app);
  const r = p => D.ref(db, p);
  let offset = 0;
  D.onValue(r('.info/serverTimeOffset'), s => { offset = s.val() || 0; });
  return {
    mode: 'firebase',
    multi,
    uid: cred.user.uid,
    now: () => Date.now() + offset,
    key: () => D.push(r('k')).key,
    get: async p => (await D.get(r(p))).val(),
    set: (p, v) => D.set(r(p), v),
    update: (p, o) => D.update(r(p), o),
    remove: p => D.remove(r(p)),
    on: (p, cb) => D.onValue(r(p), s => cb(s.val())),
    children(p, h) {
      const offs = [];
      if (h.added) offs.push(D.onChildAdded(r(p), s => h.added(s.key, s.val())));
      if (h.changed) offs.push(D.onChildChanged(r(p), s => h.changed(s.key, s.val())));
      if (h.removed) offs.push(D.onChildRemoved(r(p), s => h.removed(s.key)));
      return () => offs.forEach(f => f());
    },
    onDisconnect: (p, v) => v == null ? D.onDisconnect(r(p)).remove() : D.onDisconnect(r(p)).set(v),
    async oldRooms(maxAgeMs) {
      const q = D.query(r('roomIndex'), D.orderByValue(), D.endAt(Date.now() + offset - maxAgeMs), D.limitToFirst(20));
      const v = (await D.get(q)).val() || {};
      return Object.keys(v);
    },
  };
}

// ------------------------------------------------------------------ Lokaler Testmodus

function localNet() {
  const KEY = 'kritzel.localdb';
  let uid = sessionStorage.getItem('kritzel.localuid');
  if (!uid) { uid = 'u' + Math.random().toString(36).slice(2, 10); sessionStorage.setItem('kritzel.localuid', uid); }

  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
  let db = load();
  const parts = p => p.split('/').filter(Boolean);
  const at = (tree, p) => parts(p).reduce((n, k) => (n && typeof n === 'object' ? n[k] : undefined), tree) ?? null;
  const clone = v => v == null ? null : JSON.parse(JSON.stringify(v));

  function write(p, v) {
    const ks = parts(p);
    if (ks.length === 0) { db = v ?? {}; }
    else {
      let n = db;
      for (const k of ks.slice(0, -1)) { if (!n[k] || typeof n[k] !== 'object') n[k] = {}; n = n[k]; }
      const last = ks[ks.length - 1];
      if (v == null) delete n[last]; else n[last] = clone(v);
      prune(db, ks);
    }
  }
  function prune(tree, ks) {   // leere Objekte wie bei Firebase entfernen
    const chain = [tree];
    for (const k of ks.slice(0, -1)) { const n = chain[chain.length - 1][k]; if (!n || typeof n !== 'object') return; chain.push(n); }
    for (let d = chain.length - 1; d > 0; d--) {
      if (Object.keys(chain[d]).length === 0) delete chain[d - 1][ks[d - 1]]; else break;
    }
  }
  function commit() { localStorage.setItem(KEY, JSON.stringify(db)); notify(); }

  const listeners = new Set();
  function notify() {
    db = load();
    for (const l of [...listeners]) l.check();
  }
  window.addEventListener('storage', e => { if (e.key === KEY) notify(); });

  let counter = 0;
  const disconnects = new Map();
  window.addEventListener('pagehide', () => {
    db = load();
    for (const [p, v] of disconnects) write(p, v);
    if (disconnects.size) localStorage.setItem(KEY, JSON.stringify(db));
  });

  return {
    mode: 'local',
    uid,
    now: () => Date.now(),
    key: () => Date.now().toString(36).padStart(9, '0') + (counter++).toString(36).padStart(4, '0') + Math.random().toString(36).slice(2, 5),
    get: async p => clone(at(load(), p)),
    async set(p, v) { db = load(); write(p, v); commit(); },
    async update(p, o) { db = load(); for (const [k, v] of Object.entries(o)) write(p + '/' + k, v); commit(); },
    async remove(p) { db = load(); write(p, null); commit(); },
    on(p, cb) {
      let last;
      const l = { check() { const v = at(db, p); const s = JSON.stringify(v ?? null); if (s !== last) { last = s; cb(clone(v)); } } };
      listeners.add(l);
      db = load();
      l.check();
      return () => listeners.delete(l);
    },
    children(p, h) {
      let prev = {};
      const l = {
        check() {
          const v = at(db, p) || {};
          const cur = {};
          for (const k of Object.keys(v).sort()) {
            const s = JSON.stringify(v[k]);
            cur[k] = s;
            if (!(k in prev)) h.added?.(k, clone(v[k]));
            else if (prev[k] !== s) h.changed?.(k, clone(v[k]));
          }
          for (const k of Object.keys(prev)) if (!(k in cur)) h.removed?.(k);
          prev = cur;
        },
      };
      listeners.add(l);
      db = load();
      l.check();
      return () => listeners.delete(l);
    },
    async onDisconnect(p, v) { disconnects.set(p, v); },
    async oldRooms(maxAgeMs) {
      const idx = at(load(), 'roomIndex') || {};
      return Object.keys(idx).filter(k => idx[k] < Date.now() - maxAgeMs);
    },
  };
}
