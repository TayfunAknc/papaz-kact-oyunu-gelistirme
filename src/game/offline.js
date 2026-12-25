import { newGame, drawCard, shuffleHand, setRaised, sourceOf, KING } from './engine.js';
import { createBotBrain, botOfferTactics, botLine } from './bots.js';
import { Table } from '../ui/table.js';
import { wait } from '../ui/cards.js';
import { modal } from '../ui/fx.js';
import { settings, AVATARS } from '../settings.js';
import { markGameDone } from '../rate.js';

const BOT_NAMES = ['Ayşe', 'Mehmet', 'Zeynep', 'Ali', 'Elif', 'Can', 'Deniz', 'Selin', 'Emre', 'Ece', 'Burak', 'Nazlı'];

export class OfflineGame {
  constructor(root, { onExit }) {
    this.root = root;
    this.onExit = onExit;
    this.dead = false;
    this.dealer = Math.floor(Math.random() * (settings.bots + 1));
    this.start();
  }

  makePlayers() {
    const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5);
    const avs = AVATARS.filter((a) => a !== settings.avatar).sort(() => Math.random() - 0.5);
    const ps = [{ id: 'me', name: settings.name, avatar: settings.avatar }];
    for (let i = 0; i < settings.bots; i++) ps.push({ id: 'bot' + i, name: names[i], avatar: avs[i], isBot: true });
    return ps;
  }

  async start() {
    this.locked = false;
    this.brain = createBotBrain();
    this.state = newGame({ players: this.players || (this.players = this.makePlayers()), dealer: this.dealer, colorMatch: settings.colorMatch });
    this.dealer = (this.dealer + 1) % this.players.length;
    if (!this.table) {
      this.table = new Table(this.root, {
        viewer: 0,
        label: `${{ easy: 'Kolay', normal: 'Normal', hard: 'Zor' }[settings.difficulty]}${settings.colorMatch ? ' · Renk kuralı' : ''}`,
        onShuffle: () => this.humanShuffle(),
        onRaise: (pos) => this.humanRaise(pos),
        onEmote: (e) => this.humanEmote(e),
        onExit: () => this.confirmExit(),
      });
    }
    this.table.hideResult();
    this.table.render(this.state, true);
    await this.table.playDeal(this.state);
    this.loop();
  }

  async loop() {
    const T = this.table;
    while (!this.dead && this.state.phase === 'play') {
      const d = this.state.turn;
      const src = sourceOf(this.state);
      const human = d === 0;
      // Kaynak bot ise taktik yapabilir (karıştırma / blöf)
      if (this.state.players[src].isBot) {
        const tac = botOfferTactics(this.state, src);
        if (tac.shuffle) {
          this.state = shuffleHand(this.state, src);
          T.render(this.state);
          await T.playShuffle(src);
        }
        if (tac.raise >= 0) {
          this.state = setRaised(this.state, src, tac.raise);
          T.render(this.state);
        }
      }
      let pos;
      if (human) {
        T.render(this.state);
        pos = await T.pickFrom();
      } else {
        T.render(this.state);
        await wait((350 + Math.random() * 500) / settings.speed);
        if (this.dead) return;
        if (src === 0) {
          this.locked = true;
          await wait(150);
          pos = this.brain.choosePos(this.state, d, settings.difficulty);
          await T.hoverOverMyHand(pos, (1100 + Math.random() * 800) / settings.speed);
          this.locked = false;
        } else {
          pos = this.brain.choosePos(this.state, d, settings.difficulty);
          await T.hoverOverSeat(src, 500 / settings.speed);
        }
      }
      if (this.dead) return;
      const next = drawCard(this.state, pos);
      this.brain.observe(next);
      await T.animateDraw(next);
      this.state = next;
      this.reactions(next);
    }
    if (!this.dead) {
      const s = this.state;
      markGameDone();
      if (s.players[s.loser].isBot) setTimeout(() => this.table.bubble(s.loser, botLine('lost'), 3000), 600);
      this.table.showResult(s, { onAgain: () => this.start(), onMenu: () => this.exit() });
    }
  }

  reactions(s) {
    const a = s.lastAction;
    const T = this.table;
    const diff = settings.difficulty;
    const P = s.players;
    if (P[a.to].isBot) {
      if (a.card === KING) {
        // kolay botlar heyecanını belli eder 😄
        const tell = diff === 'easy' ? 0.6 : diff === 'normal' ? 0.25 : 0;
        if (Math.random() < tell) T.bubble(a.to, botLine('gotKingEasy'));
        else if (Math.random() < 0.15) T.bubble(a.to, botLine('gotKing'));
      } else if (a.paired && Math.random() < 0.22) T.bubble(a.to, botLine('pair'));
    }
    if (P[a.from].isBot && a.card === KING) {
      const tell = diff === 'hard' ? 0.1 : 0.5;
      if (Math.random() < tell) T.bubble(a.from, botLine('lostKing'));
    }
    for (const i of [a.from, a.to]) {
      if (P[i].isBot && P[i].hand.length === 0 && s.finished.includes(i) && Math.random() < 0.7) T.bubble(i, botLine('finished'));
    }
  }

  humanShuffle() {
    if (this.locked || this.state.phase !== 'play') return;
    this.state = shuffleHand(this.state, 0);
    this.table.render(this.state);
    this.table.playShuffle(0);
  }

  humanRaise(pos) {
    if (this.locked || this.state.phase !== 'play') return;
    this.state = setRaised(this.state, 0, pos);
    this.table.render(this.state);
  }

  humanEmote(e) {
    this.table.bubble(0, e);
    const bots = this.state.players.map((p, i) => i).filter((i) => i > 0);
    if (Math.random() < 0.6) {
      const b = bots[Math.floor(Math.random() * bots.length)];
      const rep = { '😂': '😂', '😏': '🙄', '😱': '😅', '🤔': '🤐', '👍': '👍', '😴': '⏰' }[e] || '🙂';
      setTimeout(() => !this.dead && this.table.bubble(b, rep), 700);
    }
  }

  async confirmExit() {
    if (this.state.phase === 'over') return this.exit();
    const ok = await modal('<h3>Oyundan çıkılsın mı?</h3><p>Bu el kaybolacak.</p>', { buttons: [{ label: 'Vazgeç', value: false, cls: 'ghost' }, { label: 'Çık', value: true, cls: 'danger' }] });
    if (ok) this.exit();
  }

  exit() {
    this.dead = true;
    this.table.closeOffer();
    this.table.destroy();
    this.onExit();
  }
}
