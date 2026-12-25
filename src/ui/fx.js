export function toast(msg, ms = 2200) {
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.classList.add('out'), ms);
  setTimeout(() => el.remove(), ms + 400);
}

export function confetti(n = 120) {
  const layer = document.getElementById('fly-layer');
  const colors = ['#ffd54a', '#ff5d73', '#4fc3f7', '#81c784', '#ba68c8', '#ffffff'];
  for (let i = 0; i < n; i++) {
    const p = document.createElement('div');
    p.className = 'confetti';
    p.style.background = colors[i % colors.length];
    p.style.left = Math.random() * 100 + 'vw';
    p.style.width = 6 + Math.random() * 6 + 'px';
    p.style.height = 8 + Math.random() * 10 + 'px';
    layer.appendChild(p);
    const dx = (Math.random() - 0.5) * 200;
    p.animate(
      [
        { transform: `translate(0,-20px) rotate(0deg)`, opacity: 1 },
        { transform: `translate(${dx}px, ${innerHeight + 40}px) rotate(${Math.random() * 900}deg)`, opacity: 0.9 },
      ],
      { duration: 1800 + Math.random() * 1800, delay: Math.random() * 600, easing: 'cubic-bezier(.2,.6,.4,1)', fill: 'forwards' },
    ).finished.then(() => p.remove());
  }
}

/** Belirli bir noktada parıltı patlaması */
export function sparkle(x, y, n = 14) {
  const layer = document.getElementById('fly-layer');
  for (let i = 0; i < n; i++) {
    const s = document.createElement('div');
    s.className = 'spark';
    s.style.left = x + 'px';
    s.style.top = y + 'px';
    layer.appendChild(s);
    const a = (i / n) * Math.PI * 2;
    const r = 40 + Math.random() * 40;
    s.animate(
      [{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * r}px), calc(-50% + ${Math.sin(a) * r}px)) scale(0.2)`, opacity: 0 }],
      { duration: 600, easing: 'ease-out', fill: 'forwards' },
    ).finished.then(() => s.remove());
  }
}

export function floatText(text, x, y, cls = '') {
  const layer = document.getElementById('fly-layer');
  const el = document.createElement('div');
  el.className = 'float-text ' + cls;
  el.textContent = text;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  layer.appendChild(el);
  el.animate([{ transform: 'translate(-50%,-50%) scale(.6)', opacity: 0 }, { transform: 'translate(-50%,-90%) scale(1.1)', opacity: 1, offset: 0.25 }, { transform: 'translate(-50%,-160%) scale(1)', opacity: 0 }], {
    duration: 1300, easing: 'ease-out', fill: 'forwards',
  }).finished.then(() => el.remove());
}

/** Basit modal */
export function modal(html, { buttons = [], cls = '', dismissable = false } = {}) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    wrap.innerHTML = `<div class="modal ${cls}"><div class="modal-body">${html}</div><div class="modal-btns"></div></div>`;
    const btns = wrap.querySelector('.modal-btns');
    const close = (v) => { wrap.classList.add('out'); setTimeout(() => wrap.remove(), 250); resolve(v); };
    buttons.forEach((b) => {
      const el = document.createElement('button');
      el.className = 'btn ' + (b.cls || '');
      el.textContent = b.label;
      el.onclick = () => close(b.value);
      btns.appendChild(el);
    });
    if (dismissable) wrap.addEventListener('click', (e) => { if (e.target === wrap) close(null); });
    document.body.appendChild(wrap);
    wrap._close = close;
  });
}
