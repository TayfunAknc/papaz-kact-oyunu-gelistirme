import { KING, sourceOf } from './engine.js';

export const DIFFICULTY = { easy: 'Kolay', normal: 'Normal', hard: 'Zor' };

/** Botların hafızası: Papaz'ı kime verdiklerini hatırlarlar (Zor modda kullanılır) */
export function createBotBrain() {
  const memory = {}; // botIdx -> {holder, shuffles}
  return {
    observe(state) {
      const a = state.lastAction;
      if (!a || a.type !== 'draw') return;
      if (a.card === KING) memory[a.from] = { holder: a.to, shuffles: state.players[a.to].shuffles };
      if (memory[a.to] && memory[a.to].holder !== a.to && a.card === KING) delete memory[a.to];
    },
    choosePos(state, bot, difficulty) {
      const src = sourceOf(state, bot);
      const p = state.players[src];
      const n = p.hand.length;
      if (n <= 1) return 0;
      let avoid = -1;
      const m = memory[bot];
      if (difficulty === 'hard' && m && m.holder === src && m.shuffles === p.shuffles) {
        avoid = p.hand.indexOf(KING);
      }
      if (p.raised >= 0 && p.raised < n && p.raised !== avoid) {
        const trust = { easy: 0.55, normal: 0.4, hard: 0.3 }[difficulty] ?? 0.4;
        if (Math.random() < trust) return p.raised;
      }
      let pos;
      do pos = Math.floor(Math.random() * n);
      while (pos === avoid && n > 1);
      return pos;
    },
  };
}

/** Bot, birisi kendisinden kart çekmeden önce kartlarını karıştırabilir/blöf yapabilir */
export function botOfferTactics(state, botIdx) {
  const p = state.players[botIdx];
  const res = { shuffle: Math.random() < 0.35, raise: -1 };
  if (p.hand.length > 2 && Math.random() < 0.45) {
    const k = p.hand.indexOf(KING);
    if (k >= 0 && Math.random() < 0.5) res.raise = k; // Papaz'ı öne çıkararak tuzak kur
    else res.raise = Math.floor(Math.random() * p.hand.length);
  }
  return res;
}

const LINES = {
  gotKing: ['Hmm...', 'Neyse...', '😐', 'Sıradaki!', 'Hehe'],
  gotKingEasy: ['😱', 'Eyvah!', 'Olamaz!'],
  pair: ['Eşledim!', '😎', 'Bir çift daha', 'Süper!', '✌️'],
  lostKing: ['Oh be! 😌', 'Kurtuldum!', 'Hehehe 😏', 'Güle güle Papaz!'],
  finished: ['Ben çıktım! 🏆', 'Bitti bende!', 'Görüşürüz! 👋'],
  lost: ['Papaz bende kaldı 😭', 'Bir dahakine!', 'Yaa! 😤'],
};
export function botLine(type) {
  const l = LINES[type];
  return l[Math.floor(Math.random() * l.length)];
}
