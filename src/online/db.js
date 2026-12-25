// Gerçek zamanlı veritabanı soyutlaması.
//  - Firebase Realtime Database (anonim giriş → kayıt gerekmez)
//  - Yerel test arka ucu: aynı tarayıcıdaki sekmeler arasında localStorage ile çalışır (geliştirme için)
import { firebaseConfig } from '../firebase-config.js';

export const firebaseConfigured = () => !!(firebaseConfig.apiKey && firebaseConfig.databaseURL);

export async function createDb(kind) {
  return kind === 'local' ? createLocalDb() : createFirebaseDb();
}

async function createFirebaseDb() {
  const { initializeApp } = await import('firebase/app');
  const { getAuth, signInAnonymously, onAuthStateChanged } = await import('firebase/auth');
  const D = await import('firebase/database');
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const user = await new Promise((resolve, reject) => {
    const un = onAuthStateChanged(auth, (u) => {
      if (u) { un(); resolve(u); }
    });
    signInAnonymously(auth).catch(reject);
  });
  const db = D.getDatabase(app);
  const R = (p) => D.ref(db, p);
  let offset = 0;
  D.onValue(R('.info/serverTimeOffset'), (s) => (offset = s.val() || 0));
  return {
    kind: 'firebase',
    uid: user.uid,
    now: () => Date.now() + offset,
    get: async (p) => (await D.get(R(p))).val(),
    set: (p, v) => D.set(R(p), v),
    update: (p, v) => D.update(R(p), v),
    remove: (p) => D.remove(R(p)),
    push: (p, v) => D.push(R(p), v).key,
    on: (p, cb) => D.onValue(R(p), (s) => cb(s.val())),
    tx: async (p, fn) => {
      const r = await D.runTransaction(R(p), fn, { applyLocally: false });
      return { committed: r.committed, value: r.snapshot.val() };
    },
    onDisconnectSet: (p, v) => D.onDisconnect(R(p)).set(v),
    onDisconnectRemove: (p) => D.onDisconnect(R(p)).remove(),
    cancelDisconnect: (p) => D.onDisconnect(R(p)).cancel(),
    onConnected: (cb) => D.onValue(R('.info/connected'), (s) => cb(!!s.val())),
  };
}

// ---------------- Yerel test arka ucu ----------------
const LKEY = 'pk_localdb';
function clean(v) {
  if (v === null || v === undefined) return undefined;
  if (Array.isArray(v)) {
    const a = v.map(clean);
    if (!a.length) return undefined;
    return a.map((x) => (x === undefined ? null : x));
  }
  if (typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) {
      const c = clean(x);
      if (c !== undefined) o[k] = c;
    }
    return Object.keys(o).length ? o : undefined;
  }
  return v;
}
const parts = (p) => p.split('/').filter(Boolean);
function getAt(root, p) {
  let cur = root;
  for (const k of parts(p)) {
    if (cur == null || typeof cur !== 'object') return null;
    cur = cur[k];
  }
  return cur === undefined ? null : cur;
}
function setAt(root, p, v) {
  const ks = parts(p);
  if (!ks.length) return clean(v) || {};
  let cur = root;
  for (let i = 0; i < ks.length - 1; i++) {
    if (cur[ks[i]] == null || typeof cur[ks[i]] !== 'object') cur[ks[i]] = {};
    cur = cur[ks[i]];
  }
  const c = clean(v);
  if (c === undefined) delete cur[ks[ks.length - 1]];
  else cur[ks[ks.length - 1]] = c;
  return clean(root) || {};
}

function createLocalDb() {
  window.__pkLocalMode = true;
  let uid = sessionStorage.getItem('pk_local_uid');
  if (!uid) {
    uid = 'u' + Math.random().toString(36).slice(2, 10);
    sessionStorage.setItem('pk_local_uid', uid);
  }
  const load = () => JSON.parse(localStorage.getItem(LKEY) || '{}');
  const save = (r) => localStorage.setItem(LKEY, JSON.stringify(r));
  const listeners = new Set();
  const notify = () => {
    const r = load();
    for (const l of listeners) {
      const v = getAt(r, l.path);
      const j = JSON.stringify(v);
      if (j !== l.last) {
        l.last = j;
        try { l.cb(v == null ? null : JSON.parse(j)); } catch (e) { console.error(e); }
      }
    }
  };
  window.addEventListener('storage', (e) => e.key === LKEY && notify());
  const write = (fn) => { save(fn(load())); setTimeout(notify, 0); };
  const disconnects = new Map();
  window.addEventListener('pagehide', () => {
    let r = load();
    for (const [p, v] of disconnects) r = setAt(r, p, v);
    save(r);
  });
  return {
    kind: 'local',
    uid,
    now: () => Date.now(),
    get: async (p) => { const v = getAt(load(), p); return v == null ? null : JSON.parse(JSON.stringify(v)); },
    set: async (p, v) => write((r) => setAt(r, p, v)),
    update: async (p, obj) => write((r) => { for (const [k, v] of Object.entries(obj)) r = setAt(r, p + '/' + k, v); return r; }),
    remove: async (p) => write((r) => setAt(r, p, null)),
    push: (p, v) => { const k = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); write((r) => setAt(r, p + '/' + k, v)); return k; },
    on: (p, cb) => {
      const l = { path: p, cb, last: undefined };
      listeners.add(l);
      setTimeout(notify, 0);
      return () => listeners.delete(l);
    },
    tx: async (p, fn) => {
      const r = load();
      const cur = getAt(r, p);
      const next = fn(cur == null ? null : JSON.parse(JSON.stringify(cur)));
      if (next === undefined) return { committed: false, value: cur };
      save(setAt(r, p, next));
      setTimeout(notify, 0);
      return { committed: true, value: next };
    },
    onDisconnectSet: async (p, v) => disconnects.set(p, v),
    onDisconnectRemove: async (p) => disconnects.set(p, null),
    cancelDisconnect: async (p) => disconnects.delete(p),
    onConnected: (cb) => setTimeout(() => cb(true), 0),
  };
}
