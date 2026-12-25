'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { Game, RuleError, newDeck, trickWinner, legalCards, strength, teamOf } = require('../engine');
const R = require('../public/regeln');
const { decide } = require('../bots');

const V = Object.fromEntries(R.VORLAGEN.map((v) => [v.id, v.r]));
const T = (...cards) => cards.map((card, seat) => ({ seat, card }));
const order = (cards, led, trumpf, schlag, r) => { const v = cards.map((c) => strength(c, led, trumpf, schlag, r)); for (let i = 1; i < v.length; i++) assert.ok(v[i - 1] > v[i], `${cards[i - 1]} > ${cards[i]}`); };

test('Hausregeln sind der Standard und ungültige Eingaben fallen darauf zurück', () => {
  for (const x of [undefined, null, 5, 'x', {}, { punkte: 99, krit: '__proto__', weli: 1, guate: 'ja' }]) assert.deepEqual(R.pruefen(x), V.haus);
  const g = new Game();
  assert.deepEqual([g.rules.target, g.rules.gestrichenFrom, g.deck.length], [15, 13, 32]);
  assert.equal(R.pruefen({ krit: 'weli', weli: 'ohne' }).weli, 'trumpf');
  for (const v of R.VORLAGEN) { assert.deepEqual(R.pruefen(v.r), v.r); assert.equal(R.vorlage(v.r).id, v.id); }
});

test('Mit Weli sind es 33 Karten, gestrichen ist man zwei Punkte vor dem Ziel', () => {
  assert.equal(new Set(newDeck(V.tirol)).size, 33);
  for (const [punkte, ab] of [[11, 9], [15, 13], [18, 16]]) assert.equal(new Game({ rules: { ...V.haus, punkte } }).rules.gestrichenFrom, ab);
});

test('Tirol: Rechter > Schläge > Trumpf > Weli > Farbe, Herz-König ist eine normale Karte', () => {
  order(['GU', 'EU', 'GA', 'G7', 'S6', 'HA', 'HK', 'EA'], 'H', 'G', 'U', V.tirol);
  assert.equal(trickWinner(T('EA', 'S6', 'EK', 'E9'), 'G', 'U', V.tirol), 1);
});

test('Weli als Schlag ist der Rechte, weitere Schläge gibt es dann nicht', () => {
  for (const r of [V.tirol, V.suedtirol]) {
    order(['S6', 'GA', 'G7', 'EA'], 'E', 'G', '6', r);
    assert.equal(R.haubi('G', '6'), 'S6');
    assert.equal(R.guater('G', '6', r), null);
  }
});

test('Tirol kritisch: Max > Weli > Spitz > Rechter, der Schell-Siebener ist normal, Weli nicht als Schlag', () => {
  order(['HK', 'S6', 'E7', 'GU', 'EU', 'GA', 'G7', 'SA', 'S7'], 'S', 'G', 'U', V.tirolkrit);
  const g = new Game({ rules: V.tirolkrit, dealer: 3 });
  g.rules.dreiKritische = 0;
  g.act(g.turn, { type: 'skipCut' });
  g.hands[0] = ['S6', 'EA', 'EK', 'E8', 'E9'];
  assert.throws(() => g.act(0, { type: 'schlag', card: 'S6' }), RuleError);
  assert.ok(!g.view(0).sayable.includes('S6'));
  g.act(0, { type: 'schlag', card: 'EA' });
  assert.equal(g.schlag, 'A');
});

test('Südtirol: Der Guate liegt über dem Rechten, bei Sau ist es der Siebener; Weli zählt zu Schell', () => {
  const r = V.suedtirol;
  assert.deepEqual(['7', '9', 'U', 'K', 'A'].map((s) => R.guater('G', s, r)), ['G8', 'GX', 'GO', 'GA', 'G7']);
  order(['GO', 'GU', 'EU', 'GA', 'EA'], 'E', 'G', 'U', r);
  assert.equal(strength('S6', 'E', 'G', 'U', r), 0);
  order(['GU', 'S7', 'S6', 'EA'], 'S', 'G', 'U', r);
  order(['S7', 'S6', 'EA'], 'E', 'S', 'U', r);
});

test('Trumpf zugeben: Trumpf oder Schlag, in jedem Stich, sonst freie Wahl', () => {
  const r = V.tirol, hand = ['G8', 'EU', 'HA', 'E9'];
  for (const led of ['GU', 'GA', 'S6']) assert.deepEqual(legalCards(hand, T(led), false, 'G', 'U', r), ['G8', 'EU']);
  assert.equal(legalCards(hand, T('HU'), true, 'G', 'U', r).length, 4);            // Schlag anderer Farbe
  assert.equal(legalCards(hand, T('E8'), true, 'G', 'U', r).length, 4);
  assert.equal(legalCards(['EU', 'HA'], T('GA'), true, 'G', 'U', r).length, 2);    // kein Trumpf, der Schlag zwingt nicht
  assert.deepEqual(legalCards(['S6', 'HA'], T('GA'), true, 'G', 'U', r), ['S6']);  // Weli ist Trumpf
  assert.equal(legalCards(['S6', 'HA'], T('GA'), true, 'G', 'U', V.suedtirol).length, 2);
  assert.equal(legalCards(hand, T('E7'), true, 'G', 'U', V.tirolkrit).length, 4);  // Kritische zwingen nicht
  assert.deepEqual(legalCards(['HK', 'H8', 'EA'], T('HA'), true, 'H', 'U', V.tirolkrit), ['HK', 'H8']);
  assert.equal(legalCards(['HK', 'EA'], T('HA'), true, 'H', 'U', V.tirolkrit).length, 2);
});

test('Ohne Kritische wird nach dem Abheben gleich ausgeteilt', () => {
  const g = new Game({ rules: V.tirol, dealer: 3 });
  const deck = g.deck.slice();
  g.act(2, { type: 'cut', pos: 10 });
  assert.equal(g.phase, 'schlag');
  assert.deepEqual(g.hands[0].slice(0, 3), deck.slice(10, 13));
  assert.equal(g.deck.length, 13);
});

test('Alte Spielstände ohne Regeln laufen mit den Hausregeln weiter, neue behalten ihre', () => {
  const alt = JSON.parse(JSON.stringify(new Game()));
  delete alt.rules;
  assert.deepEqual(Game.fromJSON(alt).rules, new Game().rules);
  const neu = new Game({ rules: V.suedtirol });
  assert.deepEqual(Game.fromJSON(JSON.parse(JSON.stringify(neu))).rules, neu.rules);
});

const alle = [];
for (const punkte of [11, 18]) for (const krit of ['bayern', 'weli', 'ohne']) for (const weli of ['ohne', 'trumpf', 'schell']) for (const guate of [false, true]) for (const zwang of ['haubi', 'trumpf']) alle.push(R.pruefen({ punkte, krit, weli, guate, zwang }));

test(`Bots spielen alle ${alle.length} Kombinationen zu zweit und zu viert zu Ende`, () => {
  for (const r of alle) for (const players of [2, 4]) for (let k = 0; k < 3; k++) {
    const g = new Game({ players, bummerl: 1, rules: r }), memos = Array.from({ length: players }, () => ({}));
    let steps = 0;
    while (g.phase !== 'gameOver') {
      assert.ok(++steps < 5000, JSON.stringify(r));
      if (g.phase === 'trickEnd') { g.tick(); continue; }
      let ok = false;
      for (let s = 0; s < players && !ok; s++) {
        const { haubi, guater, ...v } = g.view(s), txt = JSON.stringify(v);
        assert.deepEqual([haubi, guater], [R.haubi(g.trumpf, g.schlag), R.guater(g.trumpf, g.schlag, r)]);
        for (const c of [...g.deck, ...g.hands.filter((_, i) => i !== s).flat()]) assert.ok(!txt.includes(`"${c}"`) || (c === g.peek && g.turn === s), 'Leck: ' + c);
        const a = decide(g.view(s), { memo: memos[s] });
        if (a) { g.act(s, a); ok = true; }
      }
      assert.ok(ok, 'niemand handelt in ' + g.phase);
      const all = [...g.deck, ...g.hands.flat(), ...g.trick.map((t) => t.card)];
      assert.equal(new Set(all).size, all.length);
    }
    assert.ok(g.score[g.result.team] >= r.punkte);
  }
});

test('Bots spielen mit jeder Vorlage besser als Zufall', () => {
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  for (const v of R.VORLAGEN) {
    let won = 0; const N = 150;
    for (let k = 0; k < N; k++) {
      const g = new Game({ bummerl: 1, rules: v.r }), memos = [{}, {}, {}, {}];
      while (g.phase !== 'gameOver') {
        if (g.phase === 'trickEnd') { g.tick(); continue; }
        for (let s = 0; s < 4; s++) {
          const w = g.view(s), a = decide(w, { memo: memos[s] });
          if (!a) continue;
          if (teamOf(s) === 1 && ['schlag', 'trumpf'].includes(a.type)) a.card = pick(w.sayable);
          if (teamOf(s) === 1 && a.type === 'play') a.card = pick(w.legal);
          g.act(s, a); break;
        }
      }
      won += g.result.team === 0;
    }
    console.log(`# ${v.name}: ${Math.round(won / N * 100)} % Siege gegen Zufall`);
    assert.ok(won / N > 0.55, v.name);
  }
});
