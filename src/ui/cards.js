import { KING, SUIT_SYMBOL, suitOf, rankOf, isRed, rankLabel } from '../game/engine.js';

const FACE_ART = { 11: '💂', 12: '👸', 13: '🤴' };

function pipLayout(r) {
  // basit pip düzenleri (sütun x, satır y yüzdeleri)
  const L = {
    1: [[50, 50]],
    2: [[50, 22], [50, 78]],
    3: [[50, 20], [50, 50], [50, 80]],
    4: [[32, 24], [68, 24], [32, 76], [68, 76]],
    5: [[32, 24], [68, 24], [50, 50], [32, 76], [68, 76]],
    6: [[32, 22], [68, 22], [32, 50], [68, 50], [32, 78], [68, 78]],
    7: [[32, 22], [68, 22], [50, 36], [32, 50], [68, 50], [32, 78], [68, 78]],
    8: [[32, 20], [68, 20], [50, 35], [32, 50], [68, 50], [50, 65], [32, 80], [68, 80]],
    9: [[32, 19], [68, 19], [32, 39], [68, 39], [50, 50], [32, 61], [68, 61], [32, 81], [68, 81]],
    10: [[32, 18], [68, 18], [50, 30], [32, 40], [68, 40], [32, 60], [68, 60], [50, 70], [32, 82], [68, 82]],
  };
  return L[r] || [];
}

export function frontHTML(card) {
  const s = suitOf(card);
  const r = rankOf(card);
  const sym = SUIT_SYMBOL[s];
  const lbl = rankLabel(card);
  const corner = `<div class="corner tl"><b>${lbl}</b><i>${sym}</i></div><div class="corner br"><b>${lbl}</b><i>${sym}</i></div>`;
  let center;
  if (card === KING) {
    center = `<div class="king-art"><div class="crown">👑</div><div class="kface">🤴</div><div class="ribbon">PAPAZ</div></div>`;
  } else if (r >= 11) {
    center = `<div class="face-art"><span>${FACE_ART[r]}</span><em>${sym}</em></div>`;
  } else if (r === 1) {
    center = `<div class="ace">${sym}</div>`;
  } else {
    center = `<div class="pips">${pipLayout(r).map(([x, y]) => `<i style="left:${x}%;top:${y}%">${sym}</i>`).join('')}</div>`;
  }
  return `${corner}${center}`;
}

/** Kart DOM elemanı: ön ve arka yüzlü, 3B döndürülebilir */
export function makeCard(card, faceUp = true, cls = '') {
  const el = document.createElement('div');
  el.className = `card ${faceUp ? 'up' : 'down'} ${cls}`;
  if (card) {
    el.dataset.card = card;
    if (isRed(card)) el.classList.add('red');
    if (card === KING) el.classList.add('papaz');
  }
  el.innerHTML = `<div class="inner"><div class="face front">${card ? frontHTML(card) : ''}</div><div class="face back"><div class="back-emblem">♛</div></div></div>`;
  return el;
}

const layer = () => document.getElementById('fly-layer');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export { wait };

export function speedMul() {
  return window.__pkSpeed || 1;
}

/**
 * Bir kartı ekranda A noktasından B noktasına uçurur.
 * from/to: DOMRect veya {x,y,w,h} (x,y = merkez)
 */
export async function flyCard({ card, from, to, fromUp = false, toUp = false, duration = 520, rotFrom = 0, rotTo = 0, arc = 60, scaleMid = 1.15, keep = false, delay = 0 }) {
  const f = toBox(from);
  const t = toBox(to);
  const el = makeCard(card, fromUp, 'fly');
  el.style.width = t.w + 'px';
  el.style.height = t.h + 'px';
  el.style.left = t.x - t.w / 2 + 'px';
  el.style.top = t.y - t.h / 2 + 'px';
  el.style.opacity = '0';
  layer().appendChild(el);
  const d = duration / speedMul();
  if (delay) await wait(delay / speedMul());
  el.style.opacity = '1';
  const sx = f.w / t.w;
  const dx = f.x - t.x;
  const dy = f.y - t.y;
  const midX = dx / 2;
  const midY = dy / 2 - arc;
  const anim = el.animate(
    [
      { transform: `translate(${dx}px,${dy}px) rotate(${rotFrom}deg) scale(${sx})` },
      { transform: `translate(${midX}px,${midY}px) rotate(${(rotFrom + rotTo) / 2}deg) scale(${scaleMid})`, offset: 0.5 },
      { transform: `translate(0,0) rotate(${rotTo}deg) scale(1)` },
    ],
    { duration: d, easing: 'cubic-bezier(.4,.1,.3,1)', fill: 'forwards' },
  );
  if (fromUp !== toUp) {
    const inner = el.querySelector('.inner');
    const a = fromUp ? 0 : 180;
    const b = toUp ? 0 : 180;
    inner.animate([{ transform: `rotateY(${a}deg)` }, { transform: `rotateY(${b}deg)` }], { duration: d, easing: 'ease-in-out', fill: 'forwards' });
  }
  await anim.finished.catch(() => {});
  if (!keep) el.remove();
  return el;
}

export function toBox(r) {
  if (!r) return { x: innerWidth / 2, y: innerHeight / 2, w: 60, h: 86 };
  if (r instanceof Element) r = r.getBoundingClientRect();
  if ('left' in r && 'width' in r) return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  return r;
}
