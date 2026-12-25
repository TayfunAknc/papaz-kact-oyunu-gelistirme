import { drawCard, shuffleHand, setRaised, normalize, sourceOf } from '../game/engine.js';
import { Table } from '../ui/table.js';
import { modal, toast } from '../ui/fx.js';
import { online } from './service.js';
import { markGameDone } from '../rate.js';

const TURN_SECONDS = 25;
const OFFLINE_SECONDS = 4;

/** Online oyun denetleyicisi: odadaki oyun durumunu izler, sırası gelince oyuncunun hamlesini yazar */
export class OnlineGame {
  constructor(root, roomId, { onExit, onBackToRoom }) {
    this.root = root;
    this.roomId = roomId;
    this.onExit = onExit;
    this.onBackToRoom = onBackToRoom;
    this.db = online.db;
    this.me = online.uid;
    this.queue = Promise.resolve();
    this.seq = -1;
    this.ver = -1;
    this.gameNo = null;
    this.picking = false;
    this.dead = false;
    this.lastEmote = {};
    this.unsub = online.watchRoom(roomId, (room) => this.onRoom(room));
  }

  path(p = '') { return `rooms/${this.roomId}${p}`; }

  onRoom(room) {
    if (this.dead) return;
    if (!room) { this.queue = this.queue.then(() => this.fail('Oda kapandı')); return; }
    this.room = room;
    if (room.status !== 'playing' && !room.game) return;
    const s = normalize(JSON.parse(JSON.stringify(room.game)));
    s.players.forEach((p) => { const m = room.members?.[p.id]; p.online = !!m && m.online !== false && !m.left; });
    this.queue = this.queue.then(() => this.process(s, room)).catch((e) => console.error(e));
    // emojiler
    for (const [uid, e] of Object.entries(room.emotes || {})) {
      if (this.lastEmote[uid] === e.ts) continue;
      const fresh = this.lastEmote[uid] !== undefined || this.db.now() - e.ts < 4000;
      this.lastEmote[uid] = e.ts;
      if (!fresh || !this.table) continue;
      const idx = s.players.findIndex((p) => p.id === uid);
      if (idx >= 0) this.table.bubble(idx, e.e);
    }
  }

  async process(s, room) {
    if (this.dead) return;
    const viewer = s.players.findIndex((p) => p.id === this.me);
    if (viewer < 0) { // bu ele dahil değilim (sonradan katıldı / atıldı)
      return this.fail('Bu elde yer almıyorsun. Bir sonraki eli bekle.');
    }
    if (!this.table) {
      this.table = new Table(this.root, {
        viewer,
        label: `Oda ${this.roomId}`,
        onShuffle: () => this.mutate((x) => shuffleHand(x, this.viewer)),
        onRaise: (pos) => this.mutate((x) => setRaised(x, this.viewer, pos)),
        onEmote: (e) => this.db.set(this.path(`/emotes/${this.me}`), { e, ts: this.db.now() }),
        onExit: () => this.confirmExit(),
      });
    }
    this.viewer = viewer;
    this.table.viewer = viewer;
    const T = this.table;

    if (s.gameNo !== this.gameNo) {
      // yeni el
      this.gameNo = s.gameNo;
      T.hideResult();
      T.closeOffer();
      this.picking = false;
      this.resultShown = false;
      this.seq = s.seq;
      this.ver = s.ver;
      T.render(s, true);
      if (s.seq === 0) await T.playDeal(s);
      else T.render(s, true);
    } else if (s.seq === this.seq + 1 && s.lastAction) {
      await T.animateDraw(s);
      this.seq = s.seq;
      this.ver = s.ver;
    } else if (s.seq !== this.seq) {
      this.seq = s.seq;
      this.ver = s.ver;
      T.render(s, true);
    } else {
      if (s.lastShuffle && s.lastShuffle.ver > this.ver && s.lastShuffle.idx !== viewer) T.playShuffle(s.lastShuffle.idx);
      this.ver = s.ver;
      T.render(s);
    }
    this.state = s;

    if (s.phase === 'over') {
      T.setTimer(0);
      clearTimeout(this.watchdog);
      if (!this.resultShown) {
        this.resultShown = true;
        markGameDone();
        const host = room.host === this.me;
        T.showResult(s, {
          onAgain: host ? () => this.rematch() : null,
          againLabel: 'Yeni El Başlat',
          note: host ? '' : 'Yeni el için oda sahibinin başlatmasını bekle…',
          onMenu: () => this.leave(),
        });
      }
      return;
    }
    this.armWatchdog(s, room);
    if (s.turn === viewer && !this.picking) this.pick(s.seq);
  }

  async pick(seq) {
    this.picking = true;
    const pos = await this.table.pickFrom();
    if (this.dead) return;
    const r = await this.db.tx(this.path('/game'), (cur) => {
      if (!cur) return cur;
      const x = normalize(cur);
      if (x.seq !== seq || x.turn !== this.viewer || x.phase !== 'play') return undefined;
      return drawCard(x, pos);
    });
    this.picking = false;
    if (!r.committed) {
      this.table.closeOffer();
      if (this.state && this.state.turn === this.viewer && this.state.phase === 'play') this.pick(this.state.seq);
    }
  }

  mutate(fn) {
    if (!this.state || this.state.phase !== 'play') return;
    this.db.tx(this.path('/game'), (cur) => {
      if (!cur) return cur;
      const x = normalize(cur);
      if (x.phase !== 'play') return undefined;
      return fn(x);
    });
  }

  /** Sırası gelen oyuncu oynamazsa/ayrılırsa hakem (ilk çevrimiçi oyuncu) onun yerine rastgele çeker */
  armWatchdog(s, room) {
    clearTimeout(this.watchdog);
    const drawer = s.players[s.turn];
    const drawerOnline = drawer.online;
    const secs = drawerOnline ? TURN_SECONDS : OFFLINE_SECONDS;
    if (this.armedFor !== s.seq) { this.armedFor = s.seq; this.table.setTimer(drawerOnline ? secs : 0); }
    const referee = s.players.find((p) => p.online);
    const iAmReferee = referee && referee.id === this.me;
    const iAmDrawer = s.turn === this.viewer;
    if (!iAmReferee && !iAmDrawer) return;
    const seq = s.seq;
    this.watchdog = setTimeout(async () => {
      if (this.dead || !this.state || this.state.seq !== seq) return;
      if (iAmDrawer) this.table.closeOffer();
      await this.db.tx(this.path('/game'), (cur) => {
        if (!cur) return cur;
        const x = normalize(cur);
        if (x.seq !== seq || x.phase !== 'play') return undefined;
        const src = sourceOf(x);
        return drawCard(x, Math.floor(Math.random() * x.players[src].hand.length));
      });
      if (iAmDrawer) { this.picking = false; toast('Süre doldu, rastgele kart çekildi ⏰'); }
    }, secs * 1000 + (iAmDrawer ? 0 : 1500));
  }

  async rematch() {
    try { await online.startGame(this.roomId); } catch (e) { toast(e.message); }
  }

  async confirmExit() {
    const playing = this.state && this.state.phase === 'play';
    const ok = !playing || (await modal('<h3>Oyundan ayrılınsın mı?</h3><p>Ayrılırsan senin yerine kartlar otomatik çekilir.</p>', { buttons: [{ label: 'Kal', value: false, cls: 'ghost' }, { label: 'Ayrıl', value: true, cls: 'danger' }] }));
    if (ok) this.leave();
  }

  async leave() {
    this.cleanup();
    await online.leaveRoom(this.roomId, this.room).catch(() => {});
    this.onExit();
  }

  async fail(msg) {
    toast(msg, 3500);
    this.cleanup();
    this.onExit();
  }

  cleanup() {
    if (this.dead) return;
    this.dead = true;
    clearTimeout(this.watchdog);
    this.unsub?.();
    this.table?.closeOffer();
    this.table?.destroy();
  }
}
