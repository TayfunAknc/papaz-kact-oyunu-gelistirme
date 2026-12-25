import './style.css';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { settings, saveSettings, AVATARS } from './settings.js';
import { makeCard } from './ui/cards.js';
import { toast, modal } from './ui/fx.js';
import { sfx } from './audio.js';
import { OfflineGame } from './game/offline.js';
import { localCode } from './online/service.js';
import { showOnline, handleBackOnline } from './online/screens.js';
import { initAds } from './ads.js';

const app = document.getElementById('app');
let current = null; // aktif ekranın temizleyicisi
let backHandler = null;

function fitCards() {
  const w = Math.min(innerWidth, 900);
  const h = innerHeight;
  const cw = Math.max(46, Math.min(w * 0.17, h * 0.095, 92));
  document.documentElement.style.setProperty('--cw', cw + 'px');
  window.__pkSpeed = settings.speed;
}
addEventListener('resize', fitCards);
fitCards();

export function screen(html, cls = '') {
  current?.();
  current = null;
  backHandler = null;
  app.innerHTML = `<div class="screen ${cls}">${html}</div>`;
  return app.firstElementChild;
}
export function setCleanup(fn) { current = fn; }
export function setBack(fn) { backHandler = fn; }
const $ = (s, r = document) => r.querySelector(s);

// ---------------- Ana Menü ----------------
export function showMenu() {
  const el = screen(`
    <div class="menu">
      <div class="logo">
        <div class="logo-cards"></div>
        <h1>Papaz<span>Kaçtı!</span></h1>
        <p class="tag">Papaz'ı kaçır, son kalan sen olma 🤴</p>
      </div>
      <div class="menu-btns">
        <button class="btn primary big m-offline">🃏 Tek Kişilik <small>Botlara karşı · reklamsız</small></button>
        <button class="btn accent big m-online">🎉 Çevrimiçi Parti <small>Arkadaşlarınla</small></button>
        <div class="row">
          <button class="btn ghost m-howto">📖 Nasıl Oynanır</button>
          <button class="btn ghost m-settings">⚙️ Ayarlar</button>
        </div>
      </div>
      <div class="menu-foot">
        <div class="me-card"><span class="av">${settings.avatar}</span><span>${esc(settings.name)}</span></div>
        <div class="code-pill">Kodun: <b>${localCode()}</b></div>
      </div>
      <div class="version">v${__APP_VERSION__}
      </div>
    </div>`, 'menu-screen');
  const lc = $('.logo-cards', el);
  ['H1', 'S13', 'D12'].forEach((c, i) => {
    const k = makeCard(c, true, 'logo-card');
    k.style.setProperty('--r', `${(i - 1) * 16}deg`);
    k.style.animationDelay = i * 0.15 + 's';
    lc.appendChild(k);
  });
  $('.m-offline', el).onclick = () => { sfx.tap(); showOfflineSetup(); };
  $('.m-online', el).onclick = () => { sfx.tap(); showOnline(); };
  $('.m-howto', el).onclick = () => { sfx.tap(); showHowTo(); };
  $('.m-settings', el).onclick = () => { sfx.tap(); showSettings(); };
  backHandler = async () => {
    const ok = await modal('<h3>Oyundan çıkılsın mı?</h3>', { buttons: [{ label: 'Hayır', value: false, cls: 'ghost' }, { label: 'Çık', value: true, cls: 'danger' }] });
    if (ok) CapApp.exitApp();
  };
}

// ---------------- Tek kişilik kurulum ----------------
function showOfflineSetup() {
  const el = screen(`
    <div class="panel">
      <div class="panel-head"><button class="icon-btn back">‹</button><h2>Tek Kişilik</h2></div>
      <div class="field">
        <label>Oyuncu sayısı <small>(sen + botlar)</small></label>
        <div class="stepper"><button class="minus">−</button><b class="count"></b><button class="plus">+</button></div>
        <div class="bot-row"></div>
      </div>
      <div class="field">
        <label>Bot zorluğu</label>
        <div class="seg diff">
          <button data-v="easy">😊 Kolay</button><button data-v="normal">🙂 Normal</button><button data-v="hard">😈 Zor</button>
        </div>
        <p class="hint diff-hint"></p>
      </div>
      <div class="field">
        <label class="switch"><input type="checkbox" class="color"> <span></span> Renk kuralı <small>(sadece aynı renkli çiftler: ♥♦ / ♠♣)</small></label>
      </div>
      <button class="btn primary big start">Oyuna Başla ▶</button>
    </div>`);
  const upd = () => {
    $('.count', el).textContent = settings.bots + 1;
    $('.bot-row', el).innerHTML = `<span>${settings.avatar}</span>` + Array.from({ length: settings.bots }, () => '<span>🤖</span>').join('');
    el.querySelectorAll('.diff button').forEach((b) => b.classList.toggle('on', b.dataset.v === settings.difficulty));
    $('.diff-hint', el).textContent = {
      easy: 'Botlar Papaz\'ı çekince heyecanlarını belli edebilir 😄',
      normal: 'Dengeli rakipler.',
      hard: 'Poker suratlı botlar, Papaz\'ın yerini takip eder. Elini karıştırmayı unutma!',
    }[settings.difficulty];
    $('.color', el).checked = settings.colorMatch;
    saveSettings();
  };
  $('.minus', el).onclick = () => { settings.bots = Math.max(1, settings.bots - 1); sfx.tap(); upd(); };
  $('.plus', el).onclick = () => { settings.bots = Math.min(7, settings.bots + 1); sfx.tap(); upd(); };
  el.querySelectorAll('.diff button').forEach((b) => (b.onclick = () => { settings.difficulty = b.dataset.v; sfx.tap(); upd(); }));
  $('.color', el).onchange = (e) => { settings.colorMatch = e.target.checked; upd(); };
  $('.back', el).onclick = showMenu;
  $('.start', el).onclick = () => startOffline();
  backHandler = showMenu;
  upd();
}

function startOffline() {
  const el = screen('', 'game-screen');
  const g = new OfflineGame(el, { onExit: showMenu });
  current = () => { if (!g.dead) { g.dead = true; g.table?.destroy(); } };
  backHandler = () => g.confirmExit();
}

// ---------------- Nasıl oynanır ----------------
function showHowTo() {
  const el = screen(`
    <div class="panel howto">
      <div class="panel-head"><button class="icon-btn back">‹</button><h2>Nasıl Oynanır?</h2></div>
      <div class="rules">
        <h3>🎯 Amaç</h3>
        <p>Elindeki tüm kartları eşleştirip bitirmek ve oyun sonunda tek kalan <b>Papaz</b>'ı (Maça Papazı) elinde tutmamak.</p>
        <h3>🃏 Deste</h3>
        <p>52'lik desteden 3 Papaz çıkarılır, sadece Maça Papazı kalır: <b>49 kart</b>. Kartlar tüm oyunculara dağıtılır.</p>
        <h3>✌️ Eşleştirme</h3>
        <p>Aynı sayı ya da harfteki iki kart (iki 7'li, iki Vale…) çift olur ve masaya atılır. 3 aynı kartta 2'si atılır, 4'ünde hepsi. <i>Renk kuralı</i> açıksa yalnızca aynı renkler eşleşir (♥♦ / ♠♣). Eşleştirmeler otomatik yapılır.</p>
        <h3>🔄 Sıra</h3>
        <p>Sırası gelen oyuncu, sağındaki oyuncunun kapalı kartlarından <b>rastgele bir tane çeker</b>. Eşleşirse çift masaya gider, eşleşmezse eline katılır. Sonra sıra soldakine geçer ve o da senden çeker.</p>
        <h3>🏆 Bitiş</h3>
        <p>Kartı biten oyuncu kurtulur. Sona Papaz'la kalan <b>kaybeder</b>!</p>
        <h3>😏 Taktikler</h3>
        <ul>
          <li><b>Kart öne çıkarma:</b> Kendi kartına dokunarak onu yukarı kaldır. Papaz'ı öne çıkarıp rakibi tuzağa çek ya da başka kartı çıkarıp kafasını karıştır.</li>
          <li><b>Karıştır:</b> 🔀 düğmesiyle elini karıştır, Papaz'ın yeri takip edilemesin.</li>
          <li><b>Botları oku:</b> Kolay botlar Papaz'ı çekince heyecanlanıp belli edebilir!</li>
        </ul>
      </div>
    </div>`);
  $('.back', el).onclick = showMenu;
  backHandler = showMenu;
}

// ---------------- Ayarlar ----------------
function showSettings() {
  const el = screen(`
    <div class="panel">
      <div class="panel-head"><button class="icon-btn back">‹</button><h2>Ayarlar</h2></div>
      <div class="field"><label>Adın</label><input class="name" maxlength="16" value="${esc(settings.name)}"></div>
      <div class="field"><label>Avatar</label><div class="avatars">${AVATARS.map((a) => `<button class="${a === settings.avatar ? 'on' : ''}">${a}</button>`).join('')}</div></div>
      <div class="field"><label class="switch"><input type="checkbox" class="snd" ${settings.sound ? 'checked' : ''}> <span></span> Ses efektleri</label></div>
      <div class="field"><label class="switch"><input type="checkbox" class="vib" ${settings.vibrate ? 'checked' : ''}> <span></span> Titreşim</label></div>
      <div class="field"><label>Animasyon hızı</label>
        <div class="seg speed"><button data-v="0.75">Yavaş</button><button data-v="1">Normal</button><button data-v="1.5">Hızlı</button></div></div>
      <div class="field"><label>Oyuncu kodun</label><div class="code-pill big">${localCode()}</div><p class="hint">Arkadaşların seni bu kodla ekleyebilir. Kayıt gerekmez.</p></div>
      <p class="version">Papaz Kaçtı v${__APP_VERSION__}</p>
    </div>`);
  const name = $('.name', el);
  name.oninput = () => { settings.name = name.value.trim().slice(0, 16) || 'Oyuncu'; saveSettings(); };
  el.querySelectorAll('.avatars button').forEach((b) => (b.onclick = () => {
    settings.avatar = b.textContent; saveSettings(); sfx.pop();
    el.querySelectorAll('.avatars button').forEach((x) => x.classList.toggle('on', x === b));
  }));
  $('.snd', el).onchange = (e) => { settings.sound = e.target.checked; saveSettings(); };
  $('.vib', el).onchange = (e) => { settings.vibrate = e.target.checked; saveSettings(); };
  const sp = () => el.querySelectorAll('.speed button').forEach((b) => b.classList.toggle('on', +b.dataset.v === settings.speed));
  el.querySelectorAll('.speed button').forEach((b) => (b.onclick = () => { settings.speed = +b.dataset.v; window.__pkSpeed = settings.speed; saveSettings(); sp(); }));
  sp();
  $('.back', el).onclick = showMenu;
  backHandler = showMenu;
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Android geri tuşu
CapApp.addListener?.('backButton', () => {
  if (document.querySelector('.modal-wrap')) return document.querySelector('.modal-wrap')._close?.(null);
  if (handleBackOnline()) return;
  backHandler ? backHandler() : showMenu();
}).catch?.(() => {});

if (Capacitor.isNativePlatform()) initAds();
showMenu();
