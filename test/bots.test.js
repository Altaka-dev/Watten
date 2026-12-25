'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { Game, teamOf, rulesFor, RULES } = require('../engine');
RULES.dreiKritische = 0; // Zufallsblätter sollen diese Tests nicht vorzeitig beenden, geprüft wird das in drei.test.js
const { decide } = require('../bots');

const pick = (a) => a[Math.floor(Math.random() * a.length)];

/** Spielt ein Spiel; Team 0 sind Bots, Team 1 Bots oder Zufallsspieler. */
function match(players, randomTeam1) {
  const g = new Game({ players, bummerl: 1 });
  const memos = Array.from({ length: players }, () => ({}));
  let steps = 0;
  while (g.phase !== 'gameOver') {
    assert.ok(++steps < 5000, 'hängt in ' + g.phase);
    if (g.phase === 'trickEnd') { g.tick(); continue; }
    let acted = false;
    for (let s = 0; s < players; s++) {
      const v = g.view(s);
      let a = decide(v, { memo: memos[s] });
      if (a && randomTeam1 && teamOf(s) === 1) {
        if (['schlag', 'trumpf'].includes(a.type)) a.card = pick(v.hand);
        if (a.type === 'play') a.card = pick(v.legal);
      }
      if (a) { g.act(s, a); acted = true; break; }
    }
    assert.ok(acted, 'niemand handelt in ' + g.phase);
    const all = [...g.deck, ...g.hands.flat(), ...g.trick.map((t) => t.card)];
    assert.equal(new Set(all).size, all.length);
  }
  return g.result.team;
}

test('Zu zweit: gleiche Rollen und Regeln', () => {
  const g = new Game({ players: 2, dealer: 0 });
  assert.equal(g.turn, 1);
  g.act(1, { type: 'skipCut' });
  assert.deepEqual(g.hands.map((h) => h.length), [5, 5]);
  assert.equal(g.deck.length, 22);
  g.act(1, { type: 'schlag', card: g.hands[1][0] });
  g.act(0, { type: 'trumpf', card: g.hands[0][0] });
  assert.equal(g.turn, 1);
  g.act(1, { type: 'play', card: g.hands[1][0] });
  g.act(0, { type: 'play', card: g.view(0).legal[0] });
  assert.equal(g.phase, 'trickEnd');
});

for (const n of [2, 4]) {
  test(`Bots spielen zu ${n === 2 ? 'zweit' : 'viert'} fehlerfrei und besser als Zufall`, () => {
    let won = 0;
    for (let i = 0; i < 600; i++) { match(n, false); if (match(n, true) === 0) won++; }
    console.log(`# ${n} Spieler: Bots gewinnen ${Math.round(won / 6)} %`);
    assert.ok(won > 390);
  });
}

test('Bot überlässt Teamentscheidungen dem Menschen', () => {
  const v = { seat: 0, n: 4, phase: 'play', roundNo: 1, turn: 0, bid: { team: 1 }, hand: ['HK'], tricksWon: [0, 0], score: [0, 0], trumpf: 'E', schlag: 'U', value: 2, rules: rulesFor() };
  assert.equal(decide(v, { partnerHuman: true }), null);
  assert.ok(decide(v, {}));
});
