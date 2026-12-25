const KEY = 'pk_settings';
const NAMES = ['Kaptan', 'Şanslı', 'Kurnaz', 'Neşeli', 'Sessiz', 'Hızlı', 'Usta', 'Cesur'];
const ANIMALS = ['Tilki', 'Kartal', 'Panda', 'Kedi', 'Aslan', 'Baykuş', 'Kurt', 'Yunus'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export const AVATARS = ['🦊', '🐻', '🐼', '🐸', '🐯', '🦁', '🐨', '🐵', '🐰', '🐧', '🦉', '🐶'];

const defaults = () => ({
  name: pick(NAMES) + ' ' + pick(ANIMALS),
  avatar: pick(AVATARS),
  sound: true,
  vibrate: true,
  bots: 3,
  difficulty: 'normal',
  colorMatch: false,
  speed: 1,
});

export const settings = { ...defaults(), ...JSON.parse(localStorage.getItem(KEY) || '{}') };
export function saveSettings() {
  localStorage.setItem(KEY, JSON.stringify(settings));
}
saveSettings();
