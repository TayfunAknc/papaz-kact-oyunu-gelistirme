# Papaz Kaçtı 🤴

Android için klasik "Papaz Kaçtı" (Old Maid) kart oyunu.

- **Tek kişilik:** 1–7 bota karşı, çevrimdışı ve reklamsız. Zorluk: Kolay / Normal / Zor. İsteğe bağlı renk kuralı var.
- **Çevrimiçi Parti:** Kayıt gerekmez. Her oyuncuya rastgele 6 haneli bir kod verilir. Arkadaşını koduyla ekleyip odaya davet edersin ya da 5 karakterlik oda koduyla katılırsın. Partiye katılırken ya da parti kurarken AdMob geçiş reklamı gösterilir. İlk oyundan sonra lobiden çıkarken bir kez Google Play puan verme ekranı açılır.

## Teknoloji
| Katman | Seçim |
|---|---|
| Oyun / arayüz | JavaScript (ES modülleri), DOM + Web Animations API, Vite |
| Android paketi | Capacitor 9 |
| Reklam | `@capacitor-community/admob` (geçiş reklamı, şimdilik Google TEST kimlikleri) |
| Online | Firebase Realtime Database + Anonim Giriş |

## Klasörler
```
src/game/engine.js     Kurallar (saf mantık, testli)
src/game/bots.js       Bot yapay zekası (blöf, hafıza)
src/game/offline.js    Tek kişilik oyun döngüsü
src/ui/table.js        Masa, kartlar ve animasyonlar
src/online/*           Kod, arkadaş, davet, oda, online oyun
src/ads.js             AdMob ödüllü reklam
src/firebase-config.js Firebase ayarları (bunu sen doldurmalısın)
database.rules.json    Firebase güvenlik kuralları
```

## Çalıştırma
```bash
npm install
npm run dev        # tarayıcıda dener (online için "Yerel test modu": iki sekme aç)
npm test           # kural motoru testi (4200 simüle oyun)
npm run sync       # web'i derleyip android/ klasörüne kopyalar (Node 24 gerekir)
cd android && ./gradlew assembleDebug   # APK üretir
```
Android Studio ile açmak için: `npx cap open android`.

## Online için Firebase kurulumu (yaklaşık 5 dakika)
1. https://console.firebase.google.com → **Proje ekle**.
2. **Build → Authentication → Sign-in method → Anonymous** seçeneğini aç.
3. **Build → Realtime Database → Veritabanı oluştur** (europe-west1 önerilir).
4. **Rules** sekmesine `database.rules.json` dosyasının içeriğini yapıştır → **Yayınla**.
5. **Proje ayarları → Uygulamalarınız → Web (</>)** ile bir uygulama ekle ve config değerlerini `src/firebase-config.js` dosyasına yapıştır (`databaseURL` dahil).
6. `npm run sync` çalıştırıp APK'yı yeniden derle.

## Yayından önce
- `src/ads.js` → `interstitialId` ve `isTesting: false`
- `android/app/src/main/AndroidManifest.xml` → AdMob `APPLICATION_ID`
- Uygulama simgesi ve imzalı release derlemesi

## İmzalı sürüm (Play Store)
`android/app/build.gradle`, imzalama bilgilerini `keystore/keystore.properties` dosyasından okur (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`). Bu klasör ve tüm `.jks` dosyaları git'e **girmez**. Anahtarını ve şifresini güvenli bir yerde yedekle; kaybedilirse uygulama güncellenemez.
