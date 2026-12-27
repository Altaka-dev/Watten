'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { Game, newDeck } = require('../engine');
const R = require('../public/regeln');
const { decide } = require('../bots');

const DREI = ['HK', 'S7', 'E7'];
/** Stapel so legen, dass Platz seat beim Austeilen genau diese Karten bekommt. */
function spiel(seat, cards, opts = {}) {
  const g = new Game({ dealer: 3, ...opts }), n = g.n, rest = newDeck(g.rules).filter((c) => !cards.includes(c)), hands = [], want = cards.slice();
  for (let s = 0; s < n; s++) hands[s] = s === seat ? [...want, ...rest.splice(0, 5 - want.length)] : rest.splice(0, 5);
  const deck = [];
  for (const [a, b] of [[0, 3], [3, 5]]) for (let i = 1; i <= n; i++) deck.push(...hands[(g.dealer + i) % n].slice(a, b));
  g.deck = deck.concat(rest);
  return g;
}
const heb = (g) => g.act(g.turn, { type: 'skipCut' });
const gewonnen = (g, seat) => {
  assert.deepEqual({ ...g.result }, { team: seat % 2, points: 2, reason: 'auflegen', seat, cards: R.kritische(g.rules).slice() });
  assert.equal(g.phase, 'roundEnd');
};

test('Ansager mit allen dreien legt sofort nach dem Austeilen auf und gewinnt 2 Punkte', () => {
  for (const seat of [0, 3]) { const g = spiel(seat, DREI); heb(g); gewonnen(g, seat); assert.equal(g.score[seat % 2], 2); assert.equal(g.hands[seat].length, 2); }
});

test('Wer nichts ansagt, legt auf, sobald der Partner angesagt hat', () => {
  for (const seat of [1, 2]) {
    const g = spiel(seat, DREI); heb(g);
    assert.equal(g.phase, 'schlag');
    for (let s = 0; s < 4; s++) { const t = JSON.stringify({ ...g.view(s), rules: 0 }); for (const c of DREI) assert.ok(!t.includes(`"${c}"`), 'verraten'); }
    g.act(0, { type: 'schlag', card: g.hands[0][0] });
    if (seat === 1) { // Partner vom Farb-Ansager: muss noch warten
      assert.equal(g.phase, 'trumpf');
      for (let s = 0; s < 4; s++) { const t = JSON.stringify({ ...g.view(s), rules: 0 }); for (const c of DREI) assert.ok(!t.includes(`"${c}"`), 'verraten'); }
      g.act(3, { type: 'trumpf', card: g.hands[3][0] });
    }
    gewonnen(g, seat);
    for (let s = 0; s < 4; s++) assert.deepEqual(g.view(s).result.cards, DREI);
  }
});

test('Auch gestrichen zählt es 2 Punkte und niemand muss mehr entscheiden', () => {
  const g = spiel(1, DREI); g.score = [13, 14]; heb(g);
  g.act(0, { type: 'schlag', card: g.hands[0][0] }); g.act(3, { type: 'trumpf', card: g.hands[3][0] });
  assert.deepEqual(g.score, [13, 16]);
  assert.equal(g.result.points, 2);
  assert.equal(g.phase, 'gameEnd');
  assert.equal(g.view(0).deciding, null);
});

test('Durch Schönere bekommen: sofort auflegen', () => {
  let treffer = 0;
  for (let k = 0; k < 4000 && treffer < 3; k++) {
    const g = spiel(0, []); heb(g);
    if (g.phase !== 'schlag') continue;
    g.act(0, { type: 'offer', offer: 'schoenere' }); g.act(3, { type: 'accept' });
    const s = [0, 3].find((x) => DREI.every((c) => g.hands[x].includes(c)));
    assert.equal(s, undefined, 'offen liegen gelassen');
    if (g.phase === 'roundEnd') { treffer++; assert.ok([0, 3].includes(g.result.seat)); gewonnen(g, g.result.seat); }
  }
  assert.ok(treffer > 0);
});

test('Zwei Kritische reichen nicht, und ohne Kritische gibt es die Regel nicht', () => {
  const g = spiel(0, ['HK', 'S7', 'GA', 'G8', 'G9']); heb(g); assert.equal(g.phase, 'schlag');
  const v = (id) => R.VORLAGEN.find((x) => x.id === id).r;
  const t = spiel(0, DREI, { rules: v('tirol') }); heb(t); assert.equal(t.phase, 'schlag');
  const k = spiel(0, ['HK', 'S6', 'E7'], { rules: v('tirolkrit') }); heb(k); gewonnen(k, 0);
});

test('Zu zweit und danach geht es normal weiter, auch aus einem gespeicherten Stand', () => {
  const g = spiel(0, DREI, { players: 2, dealer: 1 }); heb(g); gewonnen(g, 0);
  const h = Game.fromJSON(JSON.parse(JSON.stringify(g)));
  for (let s = 0; s < 2; s++) h.act(s, decide(h.view(s), { memo: {} }) || { type: 'ready' });
  assert.equal(h.phase, 'cut');
  assert.deepEqual(h.score, [2, 0]);
});
