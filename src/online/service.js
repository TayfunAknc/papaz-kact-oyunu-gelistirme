// Online servis: oyuncu kodu, arkadaşlar, davetler ve odalar
import { createDb } from './db.js';
import { settings } from '../settings.js';
import { newGame } from '../game/engine.js';

const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const randCode = () => String(Math.floor(100000 + Math.random() * 900000));
const randRoom = () => Array.from({ length: 5 }, () => ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)]).join('');

// Yerel test modunda her sekme ayrı oyuncudur
const codeStore = () => (window.__pkLocalMode ? sessionStorage : localStorage);

/** Kayıt gerektirmeyen yerel oyuncu kodu (çevrimdışıyken de gösterilir) */
export function localCode() {
  const st = codeStore();
  let c = st.getItem('pk_code');
  if (!c) { c = randCode(); st.setItem('pk_code', c); }
  return c;
}

class Service {
  constructor() {
    this.db = null;
    this.inviteHandlers = new Set();
    this.seenInvites = new Set();
  }
  get uid() { return this.db?.uid; }
  get code() { return localCode(); }
  get ready() { return !!this.db; }

  async init(kind) {
    if (this.db) return this;
    const db = await createDb(kind);
    this.db = db;
    await this.claimCode();
    await this.updateProfile();
    db.onConnected((c) => {
      if (!c) return;
      db.onDisconnectSet(`users/${db.uid}/online`, false);
      db.set(`users/${db.uid}/online`, true);
    });
    db.on(`invites/${db.uid}`, (v) => {
      const list = Object.entries(v || {}).map(([id, x]) => ({ id, ...x }));
      for (const inv of list) {
        if (this.seenInvites.has(inv.id)) continue;
        this.seenInvites.add(inv.id);
        if (db.now() - (inv.ts || 0) > 10 * 60 * 1000) { db.remove(`invites/${db.uid}/${inv.id}`); continue; }
        this.inviteHandlers.forEach((h) => h(inv));
      }
    });
    return this;
  }

  /** 6 haneli kodu bu cihazın kimliğine ayır (çakışırsa yeni kod üret) */
  async claimCode() {
    const db = this.db;
    for (let i = 0; i < 10; i++) {
      const code = localCode();
      const r = await db.tx(`codes/${code}`, (cur) => (cur == null || cur === db.uid ? db.uid : undefined));
      if (r.committed) return code;
      codeStore().setItem('pk_code', randCode());
    }
    throw new Error('Kod alınamadı');
  }

  async updateProfile() {
    const db = this.db;
    if (!db) return;
    await db.update(`users/${db.uid}`, { code: this.code, name: settings.name, avatar: settings.avatar, online: true, lastSeen: db.now() });
  }

  // ----- Arkadaşlar -----
  async addFriend(code) {
    const db = this.db;
    code = String(code).trim();
    if (!/^\d{6}$/.test(code)) throw new Error('Kod 6 haneli olmalı');
    if (code === this.code) throw new Error('Bu senin kendi kodun 🙂');
    const uid = await db.get(`codes/${code}`);
    if (!uid) throw new Error('Bu koda sahip oyuncu bulunamadı');
    await db.update('', { [`friends/${db.uid}/${uid}`]: true, [`friends/${uid}/${db.uid}`]: true });
    const u = await db.get(`users/${uid}`);
    return u;
  }

  removeFriend(uid) {
    const db = this.db;
    return db.update('', { [`friends/${db.uid}/${uid}`]: null, [`friends/${uid}/${db.uid}`]: null });
  }

  /** Arkadaş listesini canlı izler. cb([{uid,name,avatar,code,online}]) */
  watchFriends(cb) {
    const db = this.db;
    const subs = new Map();
    const data = new Map();
    const emit = () => cb([...data.entries()].map(([uid, u]) => ({ uid, ...(u || {}) })).sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0)));
    const off = db.on(`friends/${db.uid}`, (v) => {
      const ids = new Set(Object.keys(v || {}));
      for (const [id, un] of subs) if (!ids.has(id)) { un(); subs.delete(id); data.delete(id); }
      for (const id of ids) {
        if (subs.has(id)) continue;
        data.set(id, null);
        subs.set(id, db.on(`users/${id}`, (u) => { data.set(id, u); emit(); }));
      }
      emit();
    });
    return () => { off(); subs.forEach((u) => u()); };
  }

  // ----- Davetler -----
  onInvite(h) { this.inviteHandlers.add(h); return () => this.inviteHandlers.delete(h); }
  sendInvite(toUid, roomId) {
    const db = this.db;
    return db.push(`invites/${toUid}`, { from: db.uid, fromName: settings.name, fromAvatar: settings.avatar, fromCode: this.code, roomId, ts: db.now() });
  }
  deleteInvite(id) { return this.db.remove(`invites/${this.uid}/${id}`); }

  // ----- Odalar -----
  member() {
    return { name: settings.name, avatar: settings.avatar, code: this.code, joinedAt: this.db.now(), online: true };
  }

  async createRoom() {
    const db = this.db;
    for (let i = 0; i < 10; i++) {
      const id = randRoom();
      const r = await db.tx(`rooms/${id}`, (cur) => (cur == null ? { host: db.uid, status: 'lobby', created: db.now(), colorMatch: false, gameNo: 0, members: { [db.uid]: this.member() } } : undefined));
      if (r.committed) { await this.afterJoin(id); return id; }
    }
    throw new Error('Oda oluşturulamadı');
  }

  async checkRoom(id) {
    id = String(id).trim().toUpperCase();
    const room = await this.db.get(`rooms/${id}`);
    if (!room) throw new Error('Oda bulunamadı');
    const members = room.members || {};
    if (members[this.uid]) return id;
    if (room.status !== 'lobby') throw new Error('Bu odada oyun başlamış');
    if (Object.keys(members).length >= 8) throw new Error('Oda dolu (8 kişi)');
    return id;
  }

  async joinRoom(id) {
    id = await this.checkRoom(id);
    const db = this.db;
    const existing = await db.get(`rooms/${id}/members/${db.uid}`);
    if (existing) await db.update(`rooms/${id}/members/${db.uid}`, { online: true });
    else await db.set(`rooms/${id}/members/${db.uid}`, this.member());
    await this.afterJoin(id);
    return id;
  }

  async afterJoin(id) {
    await this.db.onDisconnectSet(`rooms/${id}/members/${this.uid}/online`, false);
  }

  async leaveRoom(id, room) {
    const db = this.db;
    await db.cancelDisconnect(`rooms/${id}/members/${db.uid}/online`);
    if (!room) room = await db.get(`rooms/${id}`);
    if (!room) return;
    const others = Object.entries(room.members || {}).filter(([u]) => u !== db.uid);
    if (room.status === 'lobby' || !others.length) {
      if (!others.length) return db.remove(`rooms/${id}`);
      const upd = { [`members/${db.uid}`]: null };
      if (room.host === db.uid) upd.host = others.sort((a, b) => a[1].joinedAt - b[1].joinedAt)[0][0];
      return db.update(`rooms/${id}`, upd);
    }
    // oyun sürüyor: çevrimdışı işaretle (oyun onun yerine otomatik oynar)
    const upd = { [`members/${db.uid}/online`]: false, [`members/${db.uid}/left`]: true };
    if (room.host === db.uid) {
      const on = others.filter(([, m]) => m.online !== false && !m.left);
      if (on.length) upd.host = on[0][0];
    }
    return db.update(`rooms/${id}`, upd);
  }

  async startGame(id) {
    const db = this.db;
    const room = await db.get(`rooms/${id}`);
    const members = Object.entries(room.members || {}).filter(([, m]) => !m.left && m.online !== false).sort((a, b) => a[1].joinedAt - b[1].joinedAt);
    if (members.length < 2) throw new Error('En az 2 oyuncu gerekli');
    const players = members.map(([uid, m]) => ({ id: uid, name: m.name, avatar: m.avatar }));
    const gameNo = (room.gameNo || 0) + 1;
    const state = newGame({ players, dealer: (gameNo - 1) % players.length, colorMatch: !!room.colorMatch });
    state.gameNo = gameNo;
    const upd = { status: 'playing', gameNo, game: state };
    // ayrılmış üyeleri temizle
    for (const [uid, m] of Object.entries(room.members || {})) if (m.left || m.online === false) upd[`members/${uid}`] = null;
    await db.update(`rooms/${id}`, upd);
  }

  setRoomOption(id, k, v) { return this.db.update(`rooms/${id}`, { [k]: v }); }
  watchRoom(id, cb) { return this.db.on(`rooms/${id}`, cb); }
}

export const online = new Service();
