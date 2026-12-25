// Çevrimiçi Parti ekranları: kodun, arkadaşlar, davetler, oda lobisi
import { screen, setCleanup, setBack, showMenu, esc } from '../main.js';
import { online } from './service.js';
import { firebaseConfigured } from './db.js';
import { OnlineGame } from './onlineGame.js';
import { showInterstitial, preloadInterstitial } from '../ads.js';
import { maybeAskReview } from '../rate.js';
import { toast, modal } from '../ui/fx.js';
import { sfx } from '../audio.js';
import { Capacitor } from '@capacitor/core';

const $ = (s, r = document) => r.querySelector(s);
let inviteHookInstalled = false;
let inRoomId = null;

export function handleBackOnline() { return false; }

export async function showOnline() {
  if (!online.ready) {
    if (!firebaseConfigured()) return showSetupNeeded();
    await connect('firebase');
    if (!online.ready) return;
  }
  showLobby();
}

async function connect(kind) {
  const el = screen(`<div class="panel center-col"><div class="spinner"></div><p>Bağlanılıyor…</p></div>`);
  try {
    await online.init(kind);
    installInviteHook();
  } catch (e) {
    console.error(e);
    toast('Bağlanılamadı: ' + (e.code || e.message), 4000);
    showMenu();
  }
}

function showSetupNeeded() {
  const el = screen(`
    <div class="panel">
      <div class="panel-head"><button class="icon-btn back">‹</button><h2>Çevrimiçi Parti</h2></div>
      <div class="info-box">
        <p>🔧 Çevrimiçi Parti için bir <b>Firebase</b> projesi bağlanmalı. Kurulum adımları <code>README.md</code> dosyasında.</p>
        <p>Firebase yapılandırması <code>src/firebase-config.js</code> dosyasına eklenince Çevrimiçi Parti çalışır.</p>
      </div>
      ${Capacitor.isNativePlatform() ? '' : `
      <div class="info-box soft">
        <p>🧪 <b>Yerel test modu:</b> Bu tarayıcıda iki (veya daha fazla) sekme açıp Çevrimiçi Parti'yi deneyebilirsin. Her sekme ayrı bir oyuncu olur.</p>
        <button class="btn accent local">Yerel test modunu aç</button>
      </div>`}
    </div>`);
  $('.back', el).onclick = showMenu;
  setBack(showMenu);
  const l = $('.local', el);
  if (l) l.onclick = async () => { await connect('local'); if (online.ready) showLobby(); };
}

function installInviteHook() {
  if (inviteHookInstalled) return;
  inviteHookInstalled = true;
  online.onInvite(async (inv) => {
    if (inRoomId === inv.roomId) return online.deleteInvite(inv.id);
    sfx.turn();
    const ok = await modal(`<div class="invite-pop"><div class="big-av">${esc(inv.fromAvatar || '🙂')}</div><h3>${esc(inv.fromName)} seni oyuna davet ediyor!</h3><p>Oda: <b>${esc(inv.roomId)}</b></p></div>`, {
      buttons: [{ label: 'Reddet', value: false, cls: 'ghost' }, { label: 'Katıl', value: true, cls: 'primary' }],
    });
    online.deleteInvite(inv.id);
    if (ok) joinWithAd(inv.roomId);
  });
}

async function gateAd() {
  await showInterstitial(); // geçiş reklamı: kapatılınca devam edilir
  return true;
}

async function joinWithAd(roomId) {
  try {
    await online.checkRoom(roomId);
  } catch (e) { return toast(e.message, 3000); }
  if (!(await gateAd())) return;
  try {
    const id = await online.joinRoom(roomId);
    showRoom(id);
  } catch (e) { toast(e.message, 3000); }
}

// ---------------- Çevrimiçi Parti lobisi ----------------
function showLobby() {
  inRoomId = null;
  const el = screen(`
    <div class="panel lobby">
      <div class="panel-head"><button class="icon-btn back">‹</button><h2>Çevrimiçi Parti</h2>${online.db.kind === 'local' ? '<span class="tag-local">YEREL TEST</span>' : ''}</div>
      <div class="my-code">
        <div><small>Senin kodun</small><b>${online.code}</b></div>
        <button class="btn small ghost copy">📋 Paylaş</button>
      </div>
      <div class="row gap">
        <button class="btn primary big create">🎉 Parti Kur</button>
      </div>
      <div class="field join-row">
        <input class="room-in" maxlength="5" placeholder="Oda kodu (ör. K7Q2M)" autocapitalize="characters">
        <button class="btn accent join">Katıl</button>
      </div>
      <p class="hint">📺 Partiye katılırken ya da parti kurarken kısa bir reklam gösterilir.</p>
      <div class="section-title">Arkadaşlar</div>
      <div class="field join-row">
        <input class="friend-in" inputmode="numeric" maxlength="6" placeholder="Arkadaşının 6 haneli kodu">
        <button class="btn ghost add">Ekle</button>
      </div>
      <div class="friends"><p class="hint">Henüz arkadaşın yok. Kodunu paylaş ya da arkadaşının kodunu ekle!</p></div>
    </div>`);
  const exitLobby = () => { showMenu(); maybeAskReview(); };
  $('.back', el).onclick = exitLobby;
  setBack(exitLobby);
  preloadInterstitial();
  $('.copy', el).onclick = () => shareCode();
  $('.create', el).onclick = async () => {
    if (!(await gateAd())) return;
    try { const id = await online.createRoom(); showRoom(id); } catch (e) { toast(e.message); }
  };
  $('.join', el).onclick = () => {
    const v = $('.room-in', el).value.trim().toUpperCase();
    if (v.length !== 5) return toast('Oda kodu 5 karakter olmalı');
    joinWithAd(v);
  };
  $('.add', el).onclick = async () => {
    try {
      const u = await online.addFriend($('.friend-in', el).value);
      $('.friend-in', el).value = '';
      sfx.pop();
      toast(`${u?.name || 'Oyuncu'} arkadaş olarak eklendi 🎉`);
    } catch (e) { toast(e.message); }
  };
  const un = online.watchFriends((list) => renderFriends($('.friends', el), list, null));
  setCleanup(un);
}

function renderFriends(box, list, roomId, roomMembers = {}) {
  if (!list.length) {
    box.innerHTML = `<p class="hint">Henüz arkadaşın yok. Kodunu paylaş ya da arkadaşının kodunu ekle!</p>`;
    return;
  }
  box.innerHTML = list.map((f) => `
    <div class="friend ${f.online ? 'on' : ''}" data-uid="${f.uid}">
      <span class="av">${esc(f.avatar || '🙂')}</span>
      <div class="fi"><b>${esc(f.name || '...')}</b><small>${f.code || ''} · ${f.online ? '🟢 çevrimiçi' : '⚪ çevrimdışı'}</small></div>
      ${roomId ? (roomMembers[f.uid] ? '<span class="in-room">Odada</span>' : `<button class="btn small accent inv">Davet</button>`) : `<button class="icon-btn small del" title="Sil">✕</button>`}
    </div>`).join('');
  box.querySelectorAll('.friend').forEach((row) => {
    const uid = row.dataset.uid;
    const inv = row.querySelector('.inv');
    if (inv) inv.onclick = () => { online.sendInvite(uid, roomId); inv.disabled = true; inv.textContent = 'Gönderildi ✓'; sfx.pop(); };
    const del = row.querySelector('.del');
    if (del) del.onclick = async () => {
      const ok = await modal('<h3>Arkadaşı sil?</h3>', { buttons: [{ label: 'Vazgeç', value: false, cls: 'ghost' }, { label: 'Sil', value: true, cls: 'danger' }] });
      if (ok) online.removeFriend(uid);
    };
  });
}

async function shareCode() {
  const text = `Papaz Kaçtı'da beni ekle! Oyuncu kodum: ${online.code}`;
  try {
    if (navigator.share) await navigator.share({ text });
    else { await navigator.clipboard.writeText(online.code); toast('Kod kopyalandı 📋'); }
  } catch {
    try { await navigator.clipboard.writeText(online.code); toast('Kod kopyalandı 📋'); } catch {}
  }
}

// ---------------- Oda ----------------
function showRoom(roomId) {
  inRoomId = roomId;
  const el = screen(`
    <div class="panel room">
      <div class="panel-head"><button class="icon-btn back">‹</button><h2>Oda <span class="room-code">${roomId}</span></h2></div>
      <p class="hint">Arkadaşların oda koduyla ya da davetinle katılabilir. (2-8 oyuncu)</p>
      <div class="members"></div>
      <div class="host-only field"><label class="switch"><input type="checkbox" class="color"> <span></span> Renk kuralı</label></div>
      <button class="btn primary big start">▶ Oyunu Başlat</button>
      <p class="hint wait-host">Oda sahibinin oyunu başlatması bekleniyor…</p>
      <div class="section-title">Arkadaşlarını davet et</div>
      <div class="friends"></div>
    </div>`);
  let room = null;
  let friends = [];
  let game = null;
  const leave = async () => { await online.leaveRoom(roomId, room); showLobby(); };
  $('.back', el).onclick = leave;
  setBack(leave);
  $('.start', el).onclick = async () => {
    try { await online.startGame(roomId); } catch (e) { toast(e.message); }
  };
  $('.color', el).onchange = (e) => online.setRoomOption(roomId, 'colorMatch', e.target.checked);
  const draw = () => {
    if (!room) return;
    const members = Object.entries(room.members || {}).filter(([, m]) => !m.left).sort((a, b) => a[1].joinedAt - b[1].joinedAt);
    const isHost = room.host === online.uid;
    $('.members', el).innerHTML = members.map(([uid, m]) => `
      <div class="member ${m.online === false ? 'off' : ''}"><span class="av">${esc(m.avatar)}</span><b>${esc(m.name)}${uid === online.uid ? ' (sen)' : ''}</b>${uid === room.host ? '<span class="crown">👑</span>' : ''}</div>`).join('')
      + Array.from({ length: Math.max(0, 2 - members.length) }, () => `<div class="member empty"><span class="av">❔</span><b>Bekleniyor…</b></div>`).join('');
    el.querySelector('.host-only').style.display = isHost ? '' : 'none';
    $('.start', el).style.display = isHost ? '' : 'none';
    $('.start', el).disabled = members.length < 2;
    $('.wait-host', el).style.display = isHost ? 'none' : '';
    $('.color', el).checked = !!room.colorMatch;
    renderFriends($('.friends', el), friends, roomId, room.members || {});
  };
  const unRoom = online.watchRoom(roomId, (r) => {
    if (game) return;
    room = r;
    if (!r) { toast('Oda kapandı'); return showLobby(); }
    if (!r.members?.[online.uid]) { toast('Odadan çıkarıldın'); return showLobby(); }
    if (r.status === 'playing' && r.game) {
      // oyuna geç
      unRoom(); unFriends();
      startGame(roomId);
      return;
    }
    draw();
  });
  const unFriends = online.watchFriends((l) => { friends = l; draw(); });
  setCleanup(() => { unRoom(); unFriends(); });
}

function startGame(roomId) {
  const el = screen('', 'game-screen');
  const g = new OnlineGame(el, roomId, { onExit: () => showLobby() });
  setCleanup(() => g.cleanup());
  setBack(() => g.confirmExit());
}
