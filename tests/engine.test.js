import { createDeck, newGame, drawCard, KING, extractPairs, activeCount, shuffleHand, normalize } from '../src/game/engine.js';
import assert from 'node:assert';

assert.equal(createDeck().length, 49);
assert.ok(createDeck().includes(KING));
assert.deepEqual(extractPairs(['H5', 'S5', 'D5']).hand.length, 1);
assert.equal(extractPairs(['H5', 'S5', 'D5', 'C5']).hand.length, 0);
assert.equal(extractPairs(['H5', 'S5'], true).hand.length, 2);
assert.equal(extractPairs(['H5', 'D5'], true).hand.length, 0);

let games = 0;
for (let n = 2; n <= 8; n++) {
  for (const colorMatch of [false, true]) {
    for (let t = 0; t < 300; t++) {
      const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i }));
      let s = newGame({ players, dealer: t % n, colorMatch });
      const total = () => s.players.reduce((a, p) => a + p.hand.length, 0) + s.pairsCount * 2;
      assert.equal(total(), 49);
      let steps = 0;
      while (s.phase === 'play') {
        if (steps % 7 === 0) s = shuffleHand(s, s.turn);
        s = drawCard(JSON.parse(JSON.stringify(s)), Math.floor(Math.random() * 20));
        s = normalize(JSON.parse(JSON.stringify(s)));
        assert.equal(total(), 49);
        assert.ok(++steps < 5000, 'sonsuz döngü');
      }
      assert.equal(activeCount(s), 1);
      assert.deepEqual(s.players[s.loser].hand, [KING]);
      assert.equal(s.finished.length, n - 1);
      games++;
    }
  }
}
console.log('OK —', games, 'oyun simüle edildi');
