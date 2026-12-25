// Papaz Kaçtı — saf oyun mantığı (UI'dan bağımsız, hem çevrimdışı hem online kullanılır)
// Kart kimliği: <renk harfi><değer>  S=Maça H=Kupa D=Karo C=Sinek, 1=As ... 11=Vale 12=Kız 13=Papaz

export const SUITS = ['S', 'H', 'D', 'C'];
export const KING = 'S13';
export const SUIT_SYMBOL = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const SUIT_NAME = { S: 'Maça', H: 'Kupa', D: 'Karo', C: 'Sinek' };
export const RANK_LABEL = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };

export const suitOf = (c) => c[0];
export const rankOf = (c) => Number(c.slice(1));
export const isRed = (c) => c[0] === 'H' || c[0] === 'D';
export const rankLabel = (c) => RANK_LABEL[rankOf(c)] || String(rankOf(c));

/** 52'lik desteden 3 papaz çıkarılır, yalnızca Maça Papazı kalır → 49 kart */
export function createDeck() {
  const deck = [];
  for (const s of SUITS) {
    for (let r = 1; r <= 13; r++) {
      if (r === 13 && s !== 'S') continue;
      deck.push(s + r);
    }
  }
  return deck;
}

export function shuffle(arr, rng = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function isPair(a, b, colorMatch = false) {
  if (a === KING || b === KING) return false;
  if (rankOf(a) !== rankOf(b)) return false;
  return !colorMatch || isRed(a) === isRed(b);
}

/** Eldeki tüm çiftleri ayıklar. 3 aynı kart → 2'si atılır 1'i kalır, 4 → hepsi atılır. */
export function extractPairs(hand, colorMatch = false) {
  const rest = [];
  const pairs = [];
  for (const c of hand) {
    const idx = rest.findIndex((x) => isPair(x, c, colorMatch));
    if (idx >= 0) {
      pairs.push([rest[idx], c]);
      rest.splice(idx, 1);
    } else rest.push(c);
  }
  return { hand: rest, pairs };
}

const handOf = (s, i) => s.players[i].hand;
export const activeCount = (s) => s.players.filter((p) => p.hand.length > 0).length;

/** i'den sonra (saat yönünde) elinde kart olan ilk oyuncu */
export function nextActive(s, i) {
  const n = s.players.length;
  for (let k = 1; k <= n; k++) {
    const j = (i + k) % n;
    if (handOf(s, j).length > 0) return j;
  }
  return -1;
}

/** i'den önceki (saat yönünün tersi) elinde kart olan ilk oyuncu — i'nin kart çekeceği kişi */
export function prevActive(s, i) {
  const n = s.players.length;
  for (let k = 1; k < n; k++) {
    const j = (i - k + n) % n;
    if (handOf(s, j).length > 0) return j;
  }
  return -1;
}

/** Sırası gelen (kart çekecek) oyuncunun çekeceği kişi */
export const sourceOf = (s, drawer = s.turn) => prevActive(s, drawer);

function finishCheck(s) {
  for (let i = 0; i < s.players.length; i++) {
    if (s.players[i].hand.length === 0 && !s.finished.includes(i)) s.finished.push(i);
  }
  if (activeCount(s) <= 1) {
    s.phase = 'over';
    s.loser = s.players.findIndex((p) => p.hand.length > 0);
    s.turn = -1;
    return true;
  }
  return false;
}

/**
 * Yeni oyun.
 * players: [{id, name, avatar, isBot}]
 */
export function newGame({ players, dealer = 0, colorMatch = false, rng = Math.random }) {
  const n = players.length;
  if (n < 2 || n > 8) throw new Error('Oyuncu sayısı 2-8 olmalı');
  const deck = shuffle(createDeck(), rng);
  const hands = players.map(() => []);
  const dealOrder = []; // animasyon için: her kartın kime gittiği
  deck.forEach((c, k) => {
    const p = (dealer + 1 + k) % n;
    hands[p].push(c);
    dealOrder.push(p);
  });
  const initialPairs = [];
  let pairsCount = 0;
  const ps = players.map((p, i) => {
    const { hand, pairs } = extractPairs(hands[i], colorMatch);
    initialPairs.push(pairs);
    pairsCount += pairs.length;
    return {
      id: p.id, name: p.name, avatar: p.avatar || '🙂', isBot: !!p.isBot,
      hand: shuffle(hand, rng), raised: -1, shuffles: 0,
    };
  });
  const s = {
    v: 1, phase: 'play', seq: 0, ver: 0, colorMatch: !!colorMatch, dealer,
    players: ps, dealtHands: hands, dealOrder, initialPairs, pairsCount,
    finished: [], loser: -1, turn: -1, lastAction: null, lastPair: null,
  };
  if (!finishCheck(s)) {
    const offerer = nextActive(s, dealer); // dağıtıcının solundaki oyuncu başlar ve elini uzatır
    s.turn = nextActive(s, offerer);
  }
  return s;
}

const clone = (s) => JSON.parse(JSON.stringify(s));

/** Sıradaki oyuncu, kaynağın elinden pos sırasındaki kartı çeker. Yeni durum döner. */
export function drawCard(state, pos, rng = Math.random) {
  const s = clone(state);
  if (s.phase !== 'play') throw new Error('Oyun bitti');
  const d = s.turn;
  const src = sourceOf(s, d);
  const sh = s.players[src].hand;
  if (pos < 0 || pos >= sh.length) pos = Math.floor(rng() * sh.length);
  const card = sh.splice(pos, 1)[0];
  const dh = s.players[d].hand;
  const mi = dh.findIndex((x) => isPair(x, card, s.colorMatch));
  let paired = null;
  let insertPos = -1;
  if (mi >= 0) {
    paired = [dh.splice(mi, 1)[0], card];
    s.pairsCount++;
    s.lastPair = paired;
  } else {
    insertPos = Math.floor(rng() * (dh.length + 1));
    dh.splice(insertPos, 0, card);
  }
  s.players[src].raised = -1;
  s.players[d].raised = -1;
  s.seq++;
  s.lastAction = { type: 'draw', seq: s.seq, from: src, to: d, pos, card, paired, matchPos: mi, insertPos };
  if (!finishCheck(s)) s.turn = nextActive(s, d);
  return s;
}

export function shuffleHand(state, idx, rng = Math.random) {
  const s = clone(state);
  s.players[idx].hand = shuffle(s.players[idx].hand, rng);
  s.players[idx].raised = -1;
  s.players[idx].shuffles++;
  s.ver++;
  s.lastShuffle = { idx, ver: s.ver };
  return s;
}

export function setRaised(state, idx, pos) {
  const s = clone(state);
  const p = s.players[idx];
  p.raised = p.raised === pos ? -1 : pos;
  s.ver++;
  return s;
}

/** Firebase boş dizileri silebilir: durumu güvenli hale getir */
export function normalize(s) {
  if (!s) return s;
  const arr = (x) => (Array.isArray(x) ? x : x && typeof x === 'object' ? Object.values(x) : []);
  s.players = arr(s.players).map((p) => ({ raised: -1, shuffles: 0, ...p, hand: arr(p.hand) }));
  s.finished = arr(s.finished);
  s.dealOrder = arr(s.dealOrder);
  s.dealtHands = arr(s.dealtHands).map(arr);
  s.initialPairs = arr(s.initialPairs).map((x) => arr(x).map(arr));
  while (s.dealtHands.length < s.players.length) s.dealtHands.push([]);
  while (s.initialPairs.length < s.players.length) s.initialPairs.push([]);
  if (s.lastAction && s.lastAction.paired) s.lastAction.paired = arr(s.lastAction.paired);
  if (s.lastAction && !s.lastAction.paired) s.lastAction.paired = null;
  if (s.lastPair) s.lastPair = arr(s.lastPair);
  return s;
}
