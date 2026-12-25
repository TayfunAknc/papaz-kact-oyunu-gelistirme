import { KING, sourceOf } from '../game/engine.js';
import { makeCard, flyCard, toBox, wait, speedMul } from './cards.js';
import { sparkle, floatText, toast, confetti } from './fx.js';
import { sfx, vibrate } from '../audio.js';

const EMOTES = ['😂', '😏', '😱', '🤔', '👍', '😴'];

/**
 * Oyun masası görünümü. Durumu çizer ve animasyonları oynatır.
 * Kontrol (sıra, botlar, ağ) dışarıdaki controller'dadır.
 */
export class Table {
  constructor(root, { viewer = 0, onShuffle, onRaise, onEmote, onExit, label = '' }) {
    this.viewer = viewer;
    this.cb = { onShuffle, onRaise, onEmote, onExit };
    this.state = null;
    this.seats = {};
    this.handEls = new Map();
    this.flipFrom = {};
    this.hidden = new Set();
    this.offer = null;
    this.root = root;
    root.innerHTML = `
      <div class="table">
        <div class="felt"><div class="felt-ring"></div></div>
        <div class="topbar">
          <button class="icon-btn t-exit" title="Çık">✕</button>
          <div class="t-label">${label}</div>
          <div class="t-pairs"><span>🂠</span> <b>0</b> çift</div>
        </div>
        <div class="seats"></div>
        <div class="center">
          <div class="deck-spot"></div>
          <div class="pile"></div>
        </div>
        <div class="status"><span class="status-text"></span><div class="timer"><div></div></div></div>
        <div class="offer"><div class="offer-title"></div><div class="offer-fan"></div></div>
        <div class="me">
          <div class="me-bar">
            <div class="me-info"><span class="me-avatar"></span><span class="me-name"></span><span class="me-badge"></span></div>
            <div class="me-actions">
              <button class="chip t-emote">😀</button>
              <button class="chip t-shuffle">🔀 Karıştır</button>
            </div>
          </div>
          <div class="hand"></div>
          <div class="hand-hint">Bir kartına dokunup öne çıkararak rakibini kandırabilirsin 😉</div>
        </div>
        <div class="emote-bar">${EMOTES.map((e) => `<button>${e}</button>`).join('')}</div>
      </div>`;
    this.$ = (s) => root.querySelector(s);
    this.handEl = this.$('.hand');
    this.seatsEl = this.$('.seats');
    this.pileEl = this.$('.pile');
    this.offerEl = this.$('.offer');
    this.$('.t-exit').onclick = () => this.cb.onExit?.();
    this.$('.t-shuffle').onclick = () => {
      if (!this.state || this.state.players[this.viewer].hand.length < 2) return;
      this.cb.onShuffle?.();
    };
    const bar = this.$('.emote-bar');
    this.$('.t-emote').onclick = () => bar.classList.toggle('open');
    bar.querySelectorAll('button').forEach((b) => (b.onclick = () => { bar.classList.remove('open'); this.cb.onEmote?.(b.textContent); }));
    this._onResize = () => this.state && this.render(this.state, true);
    window.addEventListener('resize', this._onResize);
  }

  destroy() {
    window.removeEventListener('resize', this._onResize);
    clearInterval(this._timerInt);
    document.getElementById('fly-layer').innerHTML = '';
    this.root.innerHTML = '';
  }

  // ---------- Yerleşim ----------
  relIndex(i) {
    const n = this.state.players.length;
    return (i - this.viewer + n) % n;
  }

  seatPos(i) {
    const n = this.state.players.length;
    const k = this.relIndex(i);
    let ang;
    if (n === 2) ang = 270;
    else ang = 168 + ((k - 1) * 204) / (n - 2); // sol → üst → sağ (saat yönü)
    const rad = (ang * Math.PI) / 180;
    const x = 50 + 39 * Math.cos(rad);
    const y = 40 + 26 * Math.sin(rad);
    return { x, y };
  }

  seatBox(i) {
    if (i === this.viewer) {
      const r = this.handEl.getBoundingClientRect();
      const cw = this.cardW();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: cw, h: cw * 1.42 };
    }
    const el = this.seats[i]?.querySelector('.minifan') || this.seats[i];
    const b = toBox(el);
    return { x: b.x, y: b.y, w: this.cardW() * 0.55, h: this.cardW() * 0.55 * 1.42 };
  }

  miniCardBox(i, pos) {
    const fan = this.seats[i]?.querySelector('.minifan');
    if (!fan || !fan.children.length) return this.seatBox(i);
    const n = this.state.players[i].hand.length || 1;
    const idx = Math.min(fan.children.length - 1, Math.floor((pos * fan.children.length) / n));
    const b = toBox(fan.children[idx]);
    return { ...b, w: this.cardW() * 0.55, h: this.cardW() * 0.55 * 1.42 };
  }

  pileBox() {
    const b = toBox(this.pileEl);
    const cw = this.cardW() * 0.8;
    return { x: b.x, y: b.y, w: cw, h: cw * 1.42 };
  }

  cardW() {
    return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cw')) || 64;
  }

  // ---------- Çizim ----------
  render(state, instant = false) {
    this.state = state;
    const n = state.players.length;
    // koltuklar
    for (let i = 0; i < n; i++) {
      if (i === this.viewer) continue;
      let seat = this.seats[i];
      if (!seat) {
        seat = document.createElement('div');
        seat.className = 'seat';
        seat.innerHTML = `<div class="bubble"></div><div class="minifan"></div><div class="avatar"><span></span><div class="badge"></div></div><div class="pname"></div><div class="pcount"></div>`;
        this.seatsEl.appendChild(seat);
        this.seats[i] = seat;
      }
      const p = state.players[i];
      const { x, y } = this.seatPos(i);
      seat.style.left = x + '%';
      seat.style.top = y + '%';
      seat.querySelector('.avatar span').textContent = p.avatar;
      seat.querySelector('.pname').textContent = p.name;
      seat.querySelector('.pcount').textContent = p.hand.length ? `${p.hand.length} kart` : '';
      seat.classList.toggle('offline', p.online === false);
      this.renderMiniFan(seat.querySelector('.minifan'), p, i);
      this.renderBadge(seat.querySelector('.badge'), state, i);
    }
    // ben
    const me = state.players[this.viewer];
    this.$('.me-avatar').textContent = me.avatar;
    this.$('.me-name').textContent = me.name;
    this.renderBadge(this.$('.me-badge'), state, this.viewer);
    this.renderHand(me, instant);
    this.$('.t-pairs b').textContent = state.pairsCount;
    // sıra vurgusu
    const src = state.phase === 'play' ? sourceOf(state) : -1;
    for (const [i, seat] of Object.entries(this.seats)) {
      seat.classList.toggle('turn', +i === state.turn);
      seat.classList.toggle('source', +i === src);
      seat.classList.toggle('out', state.players[i].hand.length === 0);
    }
    this.$('.me').classList.toggle('turn', state.turn === this.viewer);
    this.$('.me').classList.toggle('source', src === this.viewer);
    this.$('.me').classList.toggle('out', me.hand.length === 0);
    this.$('.t-shuffle').disabled = me.hand.length < 2;
    this.renderStatus(state, src);
    if (this.offer) this.renderOffer();
  }

  renderBadge(el, state, i) {
    const f = state.finished.indexOf(i);
    let t = '';
    if (state.phase === 'over' && state.loser === i) t = '🤴';
    else if (f >= 0) t = '🏆' + (f + 1);
    el.textContent = t;
    el.classList.toggle('show', !!t);
  }

  renderMiniFan(fan, p, i) {
    const n = p.hand.length;
    const shown = Math.min(n, 10);
    if (fan.childElementCount !== shown) {
      fan.innerHTML = '';
      for (let k = 0; k < shown; k++) fan.appendChild(makeCard(null, false, 'mini'));
    }
    const raisedMini = p.raised >= 0 ? Math.min(shown - 1, Math.floor((p.raised * shown) / n)) : -1;
    [...fan.children].forEach((c, k) => {
      const mid = (shown - 1) / 2;
      const rot = (k - mid) * 7;
      const dx = (k - mid) * 7;
      const up = k === raisedMini ? -10 : 0;
      c.style.transform = `translate(${dx}px, ${Math.abs(k - mid) * 1.2 + up}px) rotate(${rot}deg)`;
      c.classList.toggle('raised', k === raisedMini);
    });
  }

  handLayout(n, i, raised) {
    const W = this.handEl.clientWidth || innerWidth;
    const cw = this.cardW();
    const spacing = n > 1 ? Math.min(cw * 0.72, (W - cw - 8) / (n - 1)) : 0;
    const total = spacing * (n - 1) + cw;
    const x0 = (W - total) / 2;
    const mid = (n - 1) / 2;
    const rot = n > 1 ? (i - mid) * Math.min(5, 50 / n) : 0;
    const y = Math.pow(Math.abs(i - mid) / Math.max(1, mid), 2) * 10 + (raised ? -26 : 0);
    return { x: x0 + i * spacing, y, rot };
  }

  renderHand(me, instant) {
    const hand = me.hand;
    const keep = new Set(hand);
    for (const [c, el] of this.handEls) {
      if (!keep.has(c)) { el.remove(); this.handEls.delete(c); }
    }
    const hb = this.handEl.getBoundingClientRect();
    hand.forEach((c, i) => {
      let el = this.handEls.get(c);
      const L = this.handLayout(hand.length, i, me.raised === i);
      const target = `translate(${L.x}px, ${L.y}px) rotate(${L.rot}deg)`;
      if (!el) {
        el = makeCard(c, true, 'in-hand');
        el.onclick = () => this.onHandTap(c);
        this.handEl.appendChild(el);
        this.handEls.set(c, el);
        const from = this.flipFrom[c];
        if (from && !instant) {
          const fb = toBox(from);
          const cw = this.cardW();
          el.style.transition = 'none';
          el.style.transform = `translate(${fb.x - hb.left - cw / 2}px, ${fb.y - hb.top - (cw * 1.42) / 2}px) rotate(0deg)`;
          el.getBoundingClientRect();
          el.style.transition = '';
        } else if (!instant) {
          el.style.transition = 'none';
          el.style.transform = target + ' scale(.6)';
          el.style.opacity = '0';
          el.getBoundingClientRect();
          el.style.transition = '';
          el.style.opacity = '';
        }
        delete this.flipFrom[c];
      }
      el.style.zIndex = i + 1;
      el.style.transform = target;
      el.classList.toggle('raised', me.raised === i);
      el.style.visibility = this.hidden.has(c) ? 'hidden' : '';
    });
  }

  onHandTap(card) {
    const me = this.state.players[this.viewer];
    const pos = me.hand.indexOf(card);
    if (pos < 0 || me.hand.length < 2) return;
    sfx.tap();
    this.cb.onRaise?.(pos);
  }

  renderStatus(state, src) {
    const el = this.$('.status-text');
    const P = (i) => (i === this.viewer ? 'Sen' : state.players[i].name);
    let t = '';
    if (state.phase !== 'play' || state.turn < 0 || src < 0) t = state.phase === 'deal' ? 'Kartlar dağıtılıyor…' : '';
    else if (state.turn === this.viewer) t = `Sıra sende! ${state.players[src].name} adlı oyuncudan bir kart çek`;
    else if (src === this.viewer) t = `${P(state.turn)} senden kart çekiyor… 🤫`;
    else t = `${P(state.turn)}, ${P(src)} adlı oyuncudan kart çekiyor`;
    el.textContent = t;
    this.$('.status').classList.toggle('mine', state.turn === this.viewer);
  }

  setTimer(seconds) {
    const bar = this.$('.timer');
    const fill = bar.firstElementChild;
    clearInterval(this._timerInt);
    if (!seconds) { bar.classList.remove('on'); return; }
    bar.classList.add('on');
    const end = Date.now() + seconds * 1000;
    const tick = () => {
      const left = Math.max(0, end - Date.now());
      fill.style.width = (left / (seconds * 1000)) * 100 + '%';
      if (!left) clearInterval(this._timerInt);
    };
    tick();
    this._timerInt = setInterval(tick, 200);
  }

  // ---------- İnsan oyuncunun kart çekmesi ----------
  /** Kaynağın kartlarını büyük olarak gösterir, oyuncunun seçtiği pozisyonu döndürür */
  pickFrom() {
    return new Promise((resolve) => {
      this.offer = { resolve };
      this.offerEl.classList.add('open');
      this.renderOffer(true);
      sfx.turn();
      vibrate();
    });
  }

  renderOffer(first = false) {
    const s = this.state;
    if (!this.offer || s.phase !== 'play' || s.turn !== this.viewer) return this.closeOffer();
    const src = sourceOf(s);
    const p = s.players[src];
    this.offer.src = src;
    this.$('.offer-title').innerHTML = `<b>${p.avatar} ${p.name}</b> kartlarını uzatıyor — birini seç!`;
    const fan = this.$('.offer-fan');
    const n = p.hand.length;
    while (fan.childElementCount > n) fan.lastElementChild.remove();
    while (fan.childElementCount < n) {
      const c = makeCard(null, false, 'offer-card');
      const k = fan.childElementCount;
      c.onclick = () => this.choose(k);
      fan.appendChild(c);
    }
    const W = fan.clientWidth || innerWidth * 0.9;
    const cw = this.cardW() * 1.05;
    const spacing = n > 1 ? Math.min(cw * 0.8, (W - cw) / (n - 1)) : 0;
    const x0 = (W - (spacing * (n - 1) + cw)) / 2;
    const mid = (n - 1) / 2;
    [...fan.children].forEach((c, k) => {
      c.onclick = () => this.choose(k);
      const rot = (k - mid) * Math.min(6, 60 / n);
      const y = Math.pow(Math.abs(k - mid) / Math.max(1, mid), 2) * 18 + (k === p.raised ? -30 : 0);
      c.style.transform = `translate(${x0 + k * spacing}px, ${y}px) rotate(${rot}deg)`;
      c.classList.toggle('raised', k === p.raised);
      if (first) {
        c.animate([{ opacity: 0, transform: `translate(${W / 2 - cw / 2}px, 60px) scale(.5)` }, { opacity: 1, transform: c.style.transform }], {
          duration: 380 / speedMul(), delay: k * 25, easing: 'ease-out', fill: 'backwards',
        });
      }
    });
  }

  choose(k) {
    if (!this.offer || this.offer.chosen != null) return;
    this.offer.chosen = k;
    const el = this.$('.offer-fan').children[k];
    this.offer.pickedBox = toBox(el);
    el.classList.add('picked');
    sfx.tap();
    const r = this.offer.resolve;
    r(k);
  }

  closeOffer() {
    if (!this.offer) return;
    this.offer = null;
    this.offerEl.classList.remove('open');
    this.$('.offer-fan').innerHTML = '';
  }

  // ---------- Animasyonlar ----------
  /** Bot, oyuncunun elinden kart seçerken eli kartların üzerinde gezdirir */
  async hoverOverMyHand(pos, ms = 1500) {
    const me = this.state.players[this.viewer];
    const els = me.hand.map((c) => this.handEls.get(c)).filter(Boolean);
    if (!els.length) return;
    const hand = document.createElement('div');
    hand.className = 'grab-hand';
    hand.textContent = '🫳';
    document.getElementById('fly-layer').appendChild(hand);
    const stops = [];
    const k = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < k; i++) stops.push(Math.floor(Math.random() * els.length));
    stops.push(pos);
    const step = ms / stops.length / speedMul();
    for (const s of stops) {
      const b = toBox(els[s] || els[0]);
      hand.style.left = b.x + 'px';
      hand.style.top = b.y - b.h * 0.55 + 'px';
      els.forEach((e) => e.classList.remove('hover'));
      els[s]?.classList.add('hover');
      await wait(step);
    }
    els.forEach((e) => e.classList.remove('hover'));
    hand.remove();
  }

  /** Bot başka bir botun elinden seçerken */
  async hoverOverSeat(src, ms = 700) {
    const seat = this.seats[src];
    if (!seat) return wait(ms);
    const b = this.seatBox(src);
    const hand = document.createElement('div');
    hand.className = 'grab-hand small';
    hand.textContent = '🫳';
    hand.style.left = b.x + 'px';
    hand.style.top = b.y - 20 + 'px';
    document.getElementById('fly-layer').appendChild(hand);
    hand.animate([{ transform: 'translate(-60%,-50%)' }, { transform: 'translate(-40%,-50%)' }, { transform: 'translate(-60%,-50%)' }], { duration: ms / speedMul(), easing: 'ease-in-out' });
    await wait(ms / speedMul());
    hand.remove();
  }

  async playShuffle(idx) {
    sfx.shuffle();
    if (idx === this.viewer) {
      const els = [...this.handEls.values()];
      els.forEach((e, k) => e.animate([{ translate: '0 0' }, { translate: `${(Math.random() - 0.5) * 60}px -20px` }, { translate: '0 0' }], { duration: 400, delay: k * 15, composite: 'add' }));
    } else {
      const fan = this.seats[idx]?.querySelector('.minifan');
      fan?.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-12deg) scale(.9)' }, { transform: 'rotate(12deg) scale(.9)' }, { transform: 'rotate(0)' }], { duration: 500 });
      if (this.offer && this.offer.src === idx) {
        [...this.$('.offer-fan').children].forEach((c, k) => c.animate([{ translate: '0 0' }, { translate: `${(Math.random() - 0.5) * 80}px ${-20 - Math.random() * 30}px` }, { translate: '0 0' }], { duration: 450, delay: k * 12 }));
      }
    }
    await wait(450 / speedMul());
  }

  bubble(idx, text, ms = 1800) {
    let el, x, y;
    if (idx === this.viewer) {
      const r = this.handEl.getBoundingClientRect();
      x = r.left + r.width / 2;
      y = r.top - 10;
      el = document.createElement('div');
      el.className = 'bubble show me-bubble';
      el.style.left = x + 'px';
      el.style.top = y + 'px';
      el.textContent = text;
      document.getElementById('fly-layer').appendChild(el);
      setTimeout(() => el.remove(), ms);
      return;
    }
    el = this.seats[idx]?.querySelector('.bubble');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), ms);
  }

  addPairToPile(pair, instant = false) {
    const g = document.createElement('div');
    g.className = 'pile-pair';
    const rot = (Math.random() - 0.5) * 50;
    g.style.transform = `translate(${(Math.random() - 0.5) * 30}px, ${(Math.random() - 0.5) * 20}px) rotate(${rot}deg)`;
    pair.forEach((c, k) => {
      const el = makeCard(c, true, 'pile-card');
      el.style.transform = `translateX(${k ? 12 : -12}px) rotate(${k ? 8 : -8}deg)`;
      g.appendChild(el);
    });
    this.pileEl.appendChild(g);
    while (this.pileEl.childElementCount > 14) this.pileEl.firstElementChild.remove();
    if (!instant) g.animate([{ transform: g.style.transform + ' scale(1.3)', opacity: 0.5 }, { transform: g.style.transform }], { duration: 250 });
  }

  /** Dağıtım ve başlangıç çiftlerinin atılması */
  async playDeal(state) {
    const n = state.players.length;
    // dağıtılmış (eşleşme öncesi) eller
    const dealt = { ...state, phase: 'deal', turn: -1, players: state.players.map((p, i) => ({ ...p, hand: [], raised: -1 })), pairsCount: 0, finished: [] };
    this.pileEl.innerHTML = '';
    this.render(dealt, true);
    const deck = this.$('.deck-spot');
    deck.classList.add('show');
    const counts = Array(n).fill(0);
    const flights = [];
    const stagger = 28 / speedMul();
    state.dealOrder.forEach((p, k) => {
      const card = state.dealtHands[p][counts[p]++];
      flights.push(
        (async () => {
          await wait(k * stagger);
          sfx.deal();
          await flyCard({ card, from: deck, to: this.seatBox(p), fromUp: false, toUp: false, duration: 320, arc: 20, scaleMid: 1 });
          dealt.players[p].hand.push(card);
          if (p === this.viewer) this.flipFrom[card] = this.seatBox(p);
          this.render(dealt, p !== this.viewer);
        })(),
      );
    });
    await Promise.all(flights);
    deck.classList.remove('show');
    // kendi kartlarını çevir
    await wait(350 / speedMul());
    // başlangıç çiftleri
    const pile = this.pileBox();
    let any = false;
    for (let p = 0; p < n; p++) {
      const pairs = state.initialPairs[p] || [];
      if (!pairs.length) continue;
      any = true;
      const jobs = pairs.map(async (pair, k) => {
        await wait(k * 90 / speedMul());
        const froms = pair.map((c) => (p === this.viewer ? toBox(this.handEls.get(c)) : this.seatBox(p)));
        pair.forEach((c) => this.hidden.add(c));
        if (p === this.viewer) this.renderHand(dealt.players[p], true);
        await Promise.all(pair.map((c, j) => flyCard({ card: c, from: froms[j], to: pile, fromUp: p === this.viewer, toUp: true, duration: 480, arc: 40, rotTo: j ? 8 : -8 })));
        this.addPairToPile(pair);
        dealt.pairsCount++;
        dealt.players[p].hand = dealt.players[p].hand.filter((c) => !pair.includes(c));
        this.$('.t-pairs b').textContent = dealt.pairsCount;
      });
      sfx.pair();
      await Promise.all(jobs);
      this.render(dealt, true);
    }
    this.hidden.clear();
    if (any) sparkle(pile.x, pile.y, 18);
    this.render(state);
    await wait(300 / speedMul());
  }

  /** Bir kart çekme hamlesini canlandırır (state.lastAction'a göre) */
  async animateDraw(next, { quietKing = false } = {}) {
    const a = next.lastAction;
    const prev = this.state;
    const V = this.viewer;
    let fromBox;
    let fromUp = false;
    if (a.from === V) {
      const c = prev.players[V].hand[a.pos];
      const el = this.handEls.get(c);
      fromBox = toBox(el);
      fromUp = true;
      if (el) el.style.visibility = 'hidden';
    } else if (this.offer && this.offer.pickedBox) {
      fromBox = this.offer.pickedBox;
    } else {
      fromBox = this.miniCardBox(a.from, a.pos);
    }
    this.closeOffer();
    const toUp = a.to === V || !!a.paired;
    let toBoxR = this.seatBox(a.to);
    if (a.to === V && a.paired) {
      const m = this.handEls.get(a.paired[0]);
      if (m) {
        const b = toBox(m);
        toBoxR = { ...b, x: b.x + 26, y: b.y - 30 };
        m.classList.add('match-glow');
      }
    }
    sfx.swish();
    await flyCard({ card: a.card, from: fromBox, to: toBoxR, fromUp, toUp, duration: 560, arc: 70, rotFrom: 0, rotTo: 0 });

    if (a.paired) {
      const pile = this.pileBox();
      const pairFrom = a.paired.map((c, j) => {
        if (a.to === V && j === 0) {
          const el = this.handEls.get(c);
          const b = toBox(el);
          if (el) el.style.visibility = 'hidden';
          return b;
        }
        return j === 0 && a.to !== V ? { ...toBoxR, x: toBoxR.x - 14 } : toBoxR;
      });
      floatText(a.to === V ? 'Eşleşti! ✨' : 'Çift! ✨', toBoxR.x, toBoxR.y - 30, 'good');
      sfx.pair();
      if (a.to === V) vibrate();
      await wait(120 / speedMul());
      await Promise.all(a.paired.map((c, j) => flyCard({ card: c, from: pairFrom[j], to: pile, fromUp: a.to === V || j === 1, toUp: true, duration: 520, arc: 50, rotTo: j ? 8 : -8 })));
      this.addPairToPile(a.paired);
      sparkle(pile.x, pile.y);
    } else if (a.to === V) {
      this.flipFrom[a.card] = toBoxR;
    }

    // Papaz bilgileri (yalnızca ilgili oyuncu görür)
    if (a.card === KING && !quietKing) {
      if (a.to === V) { sfx.king(); vibrate(true); toast('Eyvah! Papaz sende 😬 Belli etme!'); }
      if (a.from === V) { toast('Papaz kaçtı! 😏'); sfx.win(); }
    }
    const newlyFinished = next.finished.filter((i) => !prev.finished.includes(i));
    this.render(next);
    for (const i of newlyFinished) {
      const b = this.seatBox(i);
      floatText(i === V ? 'Kurtuldun! 🏆' : 'Kurtuldu! 🏆', b.x, b.y, 'gold');
      if (i === V) { sfx.win(); confetti(60); }
    }
    await wait(180 / speedMul());
  }

  async showResult(state, { onAgain, onMenu, againLabel = 'Tekrar Oyna', note = '' }) {
    const V = this.viewer;
    const loser = state.loser;
    const lost = loser === V;
    await wait(500);
    if (lost) sfx.lose(); else { sfx.win(); confetti(); }
    const order = state.finished.map((i, k) => `<li><span>${k + 1}.</span> ${state.players[i].avatar} ${i === V ? '<b>Sen</b>' : state.players[i].name}</li>`).join('');
    const wrap = document.createElement('div');
    wrap.className = 'result';
    wrap.innerHTML = `
      <div class="result-box ${lost ? 'lost' : 'won'}">
        <div class="result-card"></div>
        <h2>${lost ? 'Papaz sende kaldı! 😭' : 'Papaz kaçtı, sen kurtuldun! 🎉'}</h2>
        <p>${lost ? 'Bir dahaki sefere poker yüzünü takın 😅' : `Papaz <b>${state.players[loser].avatar} ${state.players[loser].name}</b> adlı oyuncuda kaldı!`}</p>
        <ol class="order">${order}<li class="loser"><span>🤴</span> ${state.players[loser].avatar} ${lost ? '<b>Sen</b>' : state.players[loser].name}</li></ol>
        ${note ? `<p class="note">${note}</p>` : ''}
        <div class="result-btns">
          ${onAgain ? `<button class="btn primary r-again">${againLabel}</button>` : ''}
          <button class="btn ghost r-menu">Menü</button>
        </div>
      </div>`;
    const kc = makeCard(KING, false, 'big');
    wrap.querySelector('.result-card').appendChild(kc);
    this.root.querySelector('.table').appendChild(wrap);
    requestAnimationFrame(() => wrap.classList.add('show'));
    setTimeout(() => kc.classList.replace('down', 'up'), 500);
    if (onAgain) wrap.querySelector('.r-again').onclick = () => { wrap.remove(); onAgain(); };
    wrap.querySelector('.r-menu').onclick = () => onMenu();
    this._result = wrap;
  }

  hideResult() {
    this._result?.remove();
    this._result = null;
  }
}
