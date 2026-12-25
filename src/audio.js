// Sentezlenmiş ses efektleri (harici dosya gerektirmez) + titreşim
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Capacitor } from '@capacitor/core';
import { settings } from './settings.js';

let ctx;
function ac() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
document.addEventListener('pointerdown', () => { try { ac(); } catch {} }, { once: true });

function tone(freq, dur, { type = 'sine', vol = 0.15, delay = 0, slide = 0 } = {}) {
  if (!settings.sound) return;
  try {
    const c = ac();
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  } catch {}
}
function noise(dur, { vol = 0.12, delay = 0, freq = 2500 } = {}) {
  if (!settings.sound) return;
  try {
    const c = ac();
    const t = c.currentTime + delay;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    const g = c.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(c.destination);
    src.start(t);
  } catch {}
}

export const sfx = {
  swish: () => noise(0.12, { vol: 0.18, freq: 3000 }),
  deal: () => noise(0.05, { vol: 0.1, freq: 4000 }),
  shuffle: () => { for (let i = 0; i < 6; i++) noise(0.05, { vol: 0.1, delay: i * 0.05, freq: 3500 }); },
  tap: () => tone(700, 0.06, { type: 'triangle', vol: 0.08 }),
  pair: () => { tone(660, 0.12, { type: 'triangle' }); tone(990, 0.18, { type: 'triangle', delay: 0.09 }); },
  king: () => { tone(220, 0.25, { type: 'sawtooth', vol: 0.06 }); tone(180, 0.35, { type: 'sawtooth', vol: 0.06, delay: 0.2 }); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.2, { type: 'triangle', delay: i * 0.12 })),
  lose: () => [392, 370, 349, 311].forEach((f, i) => tone(f, 0.35, { type: 'sawtooth', vol: 0.07, delay: i * 0.3, slide: -15 })),
  turn: () => tone(880, 0.1, { type: 'sine', vol: 0.1 }),
  pop: () => tone(500, 0.08, { type: 'sine', vol: 0.1, slide: 400 }),
};

export function vibrate(strong = false) {
  if (!settings.vibrate) return;
  try {
    if (Capacitor.isNativePlatform()) Haptics.impact({ style: strong ? ImpactStyle.Heavy : ImpactStyle.Light });
    else navigator.vibrate?.(strong ? 60 : 20);
  } catch {}
}
