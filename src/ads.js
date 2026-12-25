// AdMob geçiş (interstitial) reklamı — yalnızca Çevrimiçi Parti'ye katılırken / parti kurarken gösterilir.
// Şu an Google'ın TEST reklam kimlikleri kullanılıyor. Yayına çıkmadan önce kendi kimliklerinle değiştir.
import { Capacitor } from '@capacitor/core';

export const ADMOB = {
  // AndroidManifest.xml içindeki APPLICATION_ID de test kimliği: ca-app-pub-3940256099942544~3347511713
  interstitialId: 'ca-app-pub-3940256099942544/1033173712',
  isTesting: true,
};

let admob = null;
let ready = null;
let loaded = false;
let loading = null;

export function initAds() {
  if (!Capacitor.isNativePlatform()) return Promise.resolve(false);
  if (ready) return ready;
  ready = (async () => {
    try {
      const mod = await import('@capacitor-community/admob');
      admob = mod;
      await mod.AdMob.initialize({ initializeForTesting: ADMOB.isTesting });
      try {
        const consent = await mod.AdMob.requestConsentInfo();
        if (consent.isConsentFormAvailable && consent.status === mod.AdmobConsentStatus.REQUIRED) {
          await mod.AdMob.showConsentForm();
        }
      } catch {}
      return true;
    } catch (e) {
      console.warn('AdMob başlatılamadı', e);
      return false;
    }
  })();
  return ready;
}

/** Reklamı önceden yükler (lobi açılınca çağrılır, böylece katılırken bekleme olmaz) */
export async function preloadInterstitial() {
  if (!Capacitor.isNativePlatform() || loaded) return;
  if (loading) return loading;
  loading = (async () => {
    if (!(await initAds()) || !admob) return;
    try {
      await admob.AdMob.prepareInterstitial({ adId: ADMOB.interstitialId, isTesting: ADMOB.isTesting });
      loaded = true;
    } catch (e) {
      console.warn('Geçiş reklamı yüklenemedi', e);
    }
  })();
  try { await loading; } finally { loading = null; }
}

/** Geçiş reklamını gösterir; kapatılınca (ya da yüklenemezse) devam eder. Oyuncuyu asla engellemez. */
export async function showInterstitial() {
  if (!Capacitor.isNativePlatform()) return fakeInterstitial();
  await preloadInterstitial();
  if (!loaded || !admob) return;
  const { AdMob, InterstitialAdPluginEvents } = admob;
  loaded = false;
  await new Promise(async (resolve) => {
    const subs = [];
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      subs.forEach((s) => s.then((h) => h.remove()).catch(() => {}));
      resolve();
    };
    subs.push(AdMob.addListener(InterstitialAdPluginEvents.Dismissed, finish));
    subs.push(AdMob.addListener(InterstitialAdPluginEvents.FailedToShow, finish));
    try {
      await AdMob.showInterstitial();
    } catch (e) {
      console.warn('Geçiş reklamı gösterilemedi', e);
      finish();
    }
  });
  preloadInterstitial(); // bir sonraki için hazırla
}

/** Tarayıcıda deneme için sahte geçiş reklamı */
function fakeInterstitial() {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'fake-ad';
    el.innerHTML = `<div class="fake-ad-box"><div class="fake-ad-tag">TEST REKLAMI</div>
      <div class="fake-ad-title">📺 Geçiş Reklamı</div>
      <div class="fake-ad-sub">Telefonda burada AdMob geçiş reklamı çıkar.</div>
      <div class="fake-ad-count">3</div>
      <button class="btn small ghost fake-ad-close" disabled>Kapat ✕</button></div>`;
    document.body.appendChild(el);
    let n = 3;
    const btn = el.querySelector('.fake-ad-close');
    const t = setInterval(() => {
      n--;
      el.querySelector('.fake-ad-count').textContent = n > 0 ? n : '✔';
      if (n <= 0) { clearInterval(t); btn.disabled = false; }
    }, 1000);
    btn.onclick = () => { clearInterval(t); el.remove(); resolve(); };
  });
}
