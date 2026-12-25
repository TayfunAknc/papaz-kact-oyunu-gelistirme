// Google Play "puan ver" ekranı (In-App Review)
// İlk oyun tamamlandıktan sonra, oyuncu Çevrimiçi Parti lobisinden ayrılırken bir kez gösterilir.
import { Capacitor } from '@capacitor/core';

const DONE = 'pk_games_done';
const ASKED = 'pk_review_asked';

/** Bir oyun (tek kişilik ya da parti) sonuna kadar oynandığında çağrılır */
export function markGameDone() {
  localStorage.setItem(DONE, String(Number(localStorage.getItem(DONE) || 0) + 1));
}

/** Koşullar uygunsa puan verme ekranını bir kez açar */
export async function maybeAskReview() {
  if (localStorage.getItem(ASKED)) return;
  if (Number(localStorage.getItem(DONE) || 0) < 1) return;
  localStorage.setItem(ASKED, '1');
  if (!Capacitor.isNativePlatform()) {
    console.info('[PapazKacti] Puan verme ekranı burada açılırdı (yalnızca Android).');
    return;
  }
  try {
    const { InAppReview } = await import('@capacitor-community/in-app-review');
    await InAppReview.requestReview();
  } catch (e) {
    console.warn('Puan ekranı açılamadı', e);
  }
}
