'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { Game, RuleError, newDeck, strength, trickWinner, legalCards, isKritisch, KRITISCHE, teamOf, RULES } = require('../engine');
RULES.dreiKritische = 0; // Zufallsblätter sollen diese Tests nicht vorzeitig beenden, geprüft wird das in drei.test.js

const T = (...cards) => cards.map((card, seat) => ({ seat, card }));
const pick = (a) => a[Math.floor(Math.random() * a.length)];

/** Spiel mit festgelegten Händen direkt beim Ausspielen. */
function playing({ hands, trumpf = 'H', schlag = 'U', score = [0, 0], dealer = 3 }) {
  const g = new Game({ dealer });
  g.score = score;
  g.act(g.turn, { type: 'skipCut' });
  if (hands) g.hands = hands;
  g.schlag = schlag;
  g.setTrumpf(trumpf);
  return g;
}

test('Blatt: 32 Karten, kein Weli, keine Doppelten', () => {
  const d = newDeck();
  assert.equal(new Set(d).size, 32);
  assert.ok(!d.includes('S6'));
  assert.deepEqual(KRITISCHE, ['HK', 'S7', 'E7']);
});

test('Rangfolge: Max > Bell > Spitz > Haubi > Schläge > Trumpf > Farbe', () => {
  const order = ['HK', 'S7', 'E7', 'GU', 'EU', 'GA', 'G7', 'SA', 'S8', 'EA'];
  const v = order.map((c) => strength(c, 'S', 'G', 'U'));
  for (let i = 1; i < v.length; i++) assert.ok(v[i - 1] > v[i], order[i]);
});

test('Stich: der zuerst gespielte Schlag gewinnt, Farbwechsel ohne Trumpf verliert', () => {
  assert.equal(trickWinner(T('SA', 'EU', 'SU', 'HA'), 'G', 'U'), 1);
  assert.equal(trickWinner(T('S8', 'EA', 'S9', 'HA'), 'G', 'U'), 2);
  assert.equal(trickWinner(T('GU', 'E7', 'S7', 'GA'), 'G', 'U'), 2);
});

test('Trumpf-Oder nur bei Haubi als erster Karte des ersten Stichs', () => {
  const hand = ['H8', 'E7', 'EU', 'SA'];
  assert.deepEqual(legalCards(hand, T('HU'), true, 'H', 'U'), ['H8', 'E7']);
  assert.deepEqual(legalCards(['EU', 'SA'], T('HU'), true, 'H', 'U'), ['EU', 'SA']);
  assert.equal(legalCards(hand, T('HU'), false, 'H', 'U').length, 4);
  assert.equal(legalCards(hand, T('EA', 'HU'), true, 'H', 'U').length, 4);
  assert.equal(legalCards(hand, T('EU'), true, 'H', 'U').length, 4);
});

test('Trumpf-Oder endet, sobald der Haubi weggestochen ist', () => {
  const hand = ['H8', 'E7', 'SA', 'GO'];
  for (const k of ['HK', 'S7']) {                                                                    // vom Max oder von der Bell
    assert.equal(legalCards(hand, T('HU', k), true, 'H', 'U').length, 4);
    assert.equal(legalCards(hand, T('HU', 'H9', k), true, 'H', 'U').length, 4);
    assert.equal(legalCards(hand, T('HU', k, 'H9'), true, 'H', 'U').length, 4);
  }
  for (const k of ['HA', 'EU', 'G9']) assert.deepEqual(legalCards(hand, T('HU', k), true, 'H', 'U'), ['H8', 'E7']); // sticht nicht
});

test('Nach dem Wegstechen nimmt der Server jede Karte an, davor nicht', () => {
  const g = new Game({ dealer: 3 });
  g.act(g.turn, { type: 'skipCut' });
  g.hands = [['HU', 'E8', 'E9', 'EX', 'EO'], ['H9', 'SA', 'S8', 'S9', 'SX'], ['HK', 'GA', 'G8', 'G9', 'GX'], ['H8', 'SO', 'SK', 'GO', 'GK']];
  Object.assign(g, { phase: 'play', trumpf: 'H', schlag: 'U', turn: 0, trick: [], trickNo: 1 });
  g.act(0, { type: 'play', card: 'HU' });
  assert.throws(() => g.act(1, { type: 'play', card: 'SA' }), RuleError);
  g.act(1, { type: 'play', card: 'H9' });
  g.act(2, { type: 'play', card: 'HK' });
  assert.equal(g.view(3).legal.length, 5);
  g.act(3, { type: 'play', card: 'SO' });
});

test('Trumpf-Oder wird vom Server durchgesetzt', () => {
  const g = playing({ hands: [['HU', 'E8', 'E9', 'EX', 'EO'], ['H8', 'SA', 'S8', 'S9', 'SX'], ['GA', 'G8', 'G9', 'GX', 'GO'], ['S7', 'EA', 'EK', 'GK', 'SK']] });
  g.act(0, { type: 'play', card: 'HU' });
  assert.throws(() => g.act(1, { type: 'play', card: 'SA' }), RuleError);
  g.act(1, { type: 'play', card: 'H8' });
  g.act(2, { type: 'play', card: 'GA' });
  assert.throws(() => g.act(3, { type: 'play', card: 'EA' }), RuleError);
  g.act(3, { type: 'play', card: 'S7' });
  assert.equal(g.lastWinner, 3);
});

test('Rollen: rechts vom Geber hebt ab, links sagt Schlag, Geber sagt Trumpf, links spielt aus', () => {
  const g = new Game({ dealer: 2 });
  assert.equal(g.turn, 1);
  g.act(1, { type: 'skipCut' });
  assert.equal(g.turn, 3);
  const c = g.hands[3][0];
  assert.throws(() => g.act(3, { type: 'schlag', card: g.hands[2][0] }), RuleError);
  g.act(3, { type: 'schlag', card: c });
  assert.equal(g.schlag, c[1]);
  assert.equal(g.turn, 2);
  assert.throws(() => g.act(2, { type: 'trumpf', card: c }), RuleError);
  g.act(2, { type: 'trumpf', card: g.hands[2][4] });
  assert.equal(g.trumpf, g.trick.length ? null : g.hands[2][4][0]);
  assert.equal(g.turn, 3);
});

test('Abheben: abwechselnd nehmen, Hand bleibt bei fünf Karten', () => {
  const g = new Game({ dealer: 0 });
  const rest = newDeck().filter((c) => !isKritisch(c));
  g.deck = [...rest.slice(0, 5), 'HK', ...rest.slice(5, 15), 'S7', ...rest.slice(15), 'E7'];
  g.act(3, { type: 'cut', pos: 6 });
  assert.deepEqual(g.view(3).peek, { card: 'HK', kritisch: true });
  for (const s of [0, 1, 2]) assert.equal(g.view(s).peek, null);
  g.act(3, { type: 'take' });
  assert.equal(g.turn, 0);
  g.act(0, { type: 'cut', pos: g.deck.indexOf('S7') + 1 });
  g.act(0, { type: 'take' });
  assert.equal(g.turn, 3);
  g.act(3, { type: 'cut', pos: g.deck.indexOf('E7') + 1 });
  g.act(3, { type: 'take' }); // alle drei weg: sofort austeilen
  assert.equal(g.phase, 'schlag');
  assert.deepEqual(g.hands.map((h) => h.length), [5, 5, 5, 5]);
  assert.deepEqual(g.hands[3].slice(0, 2), ['HK', 'E7']);
  assert.equal(new Set([...g.hands.flat(), ...g.deck]).size, 32);
});

test('Abheben endet, sobald keine Kritische gefunden wird; liegen lassen ist erlaubt', () => {
  const g = new Game({ dealer: 0 });
  const rest = newDeck().filter((c) => !isKritisch(c));
  g.deck = ['E8', 'HK', ...rest.filter((c) => c !== 'E8'), 'S7', 'E7'];
  g.act(3, { type: 'cut', pos: 2 });
  g.act(3, { type: 'leave' });
  assert.equal(g.phase, 'cut');
  assert.equal(g.turn, 0);
  g.act(0, { type: 'cut', pos: 1 });
  assert.throws(() => g.act(0, { type: 'take' }), RuleError);
  g.tick();
  assert.equal(g.phase, 'schlag');
});

test('Bieten: halten, abwechselndes Recht, gehen kostet den bisherigen Wert', () => {
  const g = playing({});
  g.act(2, { type: 'raise' });
  assert.throws(() => g.act(0, { type: 'hold' }), RuleError);
  assert.throws(() => g.act(0, { type: 'play', card: g.hands[0][0] }), RuleError);
  g.act(1, { type: 'hold' });
  assert.equal(g.value, 3);
  assert.throws(() => g.act(0, { type: 'raise' }), RuleError);
  g.act(3, { type: 'raise' });
  g.act(0, { type: 'fold' });
  assert.deepEqual(g.score, [0, 3]);
});

test('Gestrichen: gehen gibt 2, spielen zählt 3 und ohne Bieten', () => {
  let g = playing({ score: [13, 5] });
  assert.equal(g.phase, 'gestrichen');
  assert.throws(() => g.act(1, { type: 'decide', play: true }), RuleError);
  g.act(2, { type: 'decide', play: false });
  assert.deepEqual(g.score, [13, 7]);
  g = playing({ score: [13, 5] });
  g.act(0, { type: 'decide', play: true });
  assert.equal(g.value, 3);
  assert.throws(() => g.act(1, { type: 'raise' }), RuleError);
  assert.equal(playing({ score: [12, 12] }).phase, 'play');
});

test('Beide gestrichen: beide Teams entscheiden, Vorhand-Team zuerst', () => {
  const g = playing({ score: [13, 14] });
  g.act(0, { type: 'decide', play: true });
  assert.equal(g.phase, 'gestrichen');
  g.act(3, { type: 'decide', play: false });
  assert.equal(g.phase, 'gameEnd');
  assert.deepEqual(g.score, [15, 14]);
  assert.deepEqual(g.bummerl, [0, 1]);
});

test('Schlagtausch: beliebig oft, bis einer ablehnt; Ausspielen bleibt bei Vorhand', () => {
  const g = new Game({ dealer: 3 });
  g.act(2, { type: 'skipCut' });
  assert.throws(() => g.act(1, { type: 'offer', offer: 'tausch' }), RuleError);
  assert.throws(() => g.act(0, { type: 'offer', offer: 'toString' }), RuleError);
  g.act(3, { type: 'offer', offer: 'tausch' });
  assert.throws(() => g.act(3, { type: 'accept' }), RuleError);
  assert.throws(() => g.act(0, { type: 'schlag', card: g.hands[0][0] }), RuleError);
  g.act(0, { type: 'accept' });
  assert.equal(g.turn, 3);
  g.act(0, { type: 'offer', offer: 'tausch' });
  g.act(3, { type: 'accept' });
  g.act(0, { type: 'offer', offer: 'tausch' });
  g.act(3, { type: 'accept' });
  g.act(3, { type: 'offer', offer: 'tausch' });
  g.act(0, { type: 'decline' });
  assert.throws(() => g.act(0, { type: 'offer', offer: 'tausch' }), RuleError);
  g.act(3, { type: 'schlag', card: g.hands[3][0] });
  g.act(0, { type: 'trumpf', card: g.hands[0][0] });
  assert.equal(g.turn, 0);
});

test('Nach der Schlag-Ansage: Schlagtausch und Schönere gehen noch, der Schlag wird neu angesagt', () => {
  for (const offer of ['tausch', 'schoenere']) for (const from of [0, 3]) {
    const g = new Game({ dealer: 3 }), to = 3 - from;
    g.act(2, { type: 'skipCut' });
    g.act(0, { type: 'schlag', card: g.hands[0][0] });
    g.act(from, { type: 'offer', offer });
    assert.throws(() => g.act(3, { type: 'trumpf', card: g.hands[3][0] }), RuleError);
    assert.throws(() => g.act(from, { type: 'accept' }), RuleError);
    g.act(to, { type: 'accept' });
    assert.equal(g.phase, 'schlag');
    assert.equal(g.schlag, null);
    assert.equal(g.turn, offer === 'tausch' ? 3 : 0);
    const s = g.schlagSeat, t = g.trumpfSeat;
    g.act(s, { type: 'schlag', card: g.hands[s][0] });
    const said = g.schlag;
    g.act(from, { type: 'offer', offer });
    g.act(to, { type: 'decline' });
    assert.equal(g.phase, 'trumpf'); // abgelehnt: Der Schlag bleibt
    assert.equal(g.schlag, said);
    assert.throws(() => g.act(to, { type: 'offer', offer }), RuleError);
    g.act(t, { type: 'trumpf', card: g.hands[t][0] });
    assert.throws(() => g.act(from, { type: 'offer', offer: offer === 'tausch' ? 'schoenere' : 'tausch' }), RuleError);
    assert.equal(g.turn, 0); // Vorhand spielt weiter aus
  }
});

test('Wer nichts ansagt, sieht sein Blatt, sobald der Partner angesagt hat', () => {
  const g = new Game({ dealer: 0 }); // Ansager: 1 (Schlag) und 0 (Trumpf)
  const rest = newDeck().filter((c) => !isKritisch(c));
  g.deck = ['HK', ...rest, 'S7', 'E7'];
  g.act(3, { type: 'cut', pos: 1 });
  g.act(3, { type: 'take' });
  g.act(0, { type: 'skipCut' });
  const check = () => {
    assert.deepEqual([0, 1, 2, 3].map((s) => g.view(s).hidden), [0, 0, 5, 4]);
    assert.deepEqual(g.view(2).hand, []);
    assert.deepEqual(g.view(3).hand, ['HK']); // selbst genommen, also bekannt
    for (const s of [2, 3]) for (const c of g.hands[s].slice(g.taken[s])) assert.ok(!JSON.stringify(g.view(s)).includes(`"${c}"`));
  };
  check();
  g.act(1, { type: 'schlag', card: g.hands[1][0] });
  const partner = () => { // 3 ist der Partner vom Schlag-Ansager, 2 der vom Geber
    assert.deepEqual([0, 1, 2, 3].map((s) => g.view(s).hidden), [0, 0, 5, 0]);
    assert.deepEqual(g.view(3).hand, g.hands[3]);
    for (const c of g.hands[2]) assert.ok(!JSON.stringify(g.view(2)).includes(`"${c}"`));
  };
  partner();
  g.act(0, { type: 'offer', offer: 'schoenere' }); g.act(1, { type: 'accept' }); partner(); // einmal gesehen bleibt gesehen
  g.act(1, { type: 'schlag', card: g.hands[1][0] });
  g.act(0, { type: 'trumpf', card: g.hands[0][0] });
  for (const s of [0, 1, 2, 3]) { assert.equal(g.view(s).hidden, 0); assert.deepEqual(g.view(s).hand, g.hands[s]); }
  const two = new Game({ players: 2, dealer: 0 }); two.act(1, { type: 'skipCut' });
  assert.deepEqual([0, 1].map((s) => two.view(s).hidden), [0, 0]);
});

test('Schönere: nur die zwei Ansager bekommen neue Karten', () => {
  const g = new Game({ dealer: 3 });
  g.act(2, { type: 'skipCut' });
  const [b, c] = [g.hands[1].slice(), g.hands[2].slice()];
  g.act(0, { type: 'offer', offer: 'schoenere' });
  g.act(3, { type: 'accept' });
  assert.deepEqual(g.hands[1], b);
  assert.deepEqual(g.hands[2], c);
  assert.deepEqual(g.hands.map((h) => h.length), [5, 5, 5, 5]);
  assert.equal(new Set([...g.deck, ...g.hands.flat()]).size, 32);
});

test('Hinschmeißen: Gegner bekommt den aktuellen Rundenwert', () => {
  let g = playing({});
  g.act(2, { type: 'throwIn' });
  assert.deepEqual(g.score, [0, 2]);
  g = playing({});
  g.act(0, { type: 'raise' });
  assert.throws(() => g.act(1, { type: 'throwIn' }), RuleError);
  g.act(1, { type: 'hold' });
  g.act(1, { type: 'throwIn' });
  assert.deepEqual(g.score, [3, 0]);
});

test('Bummerl: Partie auf Null, bei zwei Bummerln ist Schluss, endlos nie', () => {
  const lose = (g, team) => { g.score[1 - team] = 14; g.phase = 'play'; g.bid = null; g.value = 2; g.act(team, { type: 'throwIn' }); };
  const g = new Game({ bummerl: 2 });
  lose(g, 0); assert.equal(g.phase, 'gameEnd');
  for (const s of [0, 1, 2, 3]) g.act(s, { type: 'ready' });
  assert.deepEqual(g.score, [0, 0]);
  lose(g, 1); assert.equal(g.phase, 'gameEnd'); g.tick();
  lose(g, 0); assert.equal(g.phase, 'gameOver');
  assert.deepEqual(g.bummerl, [2, 1]);
  const one = new Game({ bummerl: 1 }); lose(one, 1); assert.equal(one.phase, 'gameOver');
  const e = new Game({ bummerl: 0 });
  for (let i = 0; i < 30; i++) { lose(e, 0); assert.equal(e.phase, 'gameEnd'); e.tick(); }
});

test('3000 zufällige Partien: Regeln halten, keine fremden Karten in der Sicht', () => {
  for (let n = 0; n < 3000; n++) {
    const g = new Game({ bummerl: 1 });
    let steps = 0;
    while (g.phase !== 'gameOver') {
      assert.ok(++steps < 5000);
      const all = [...g.deck, ...g.hands.flat(), ...g.trick.map((t) => t.card)];
      assert.equal(new Set(all).size, all.length);
      if (n % 50 === 0) for (let s = 0; s < 4; s++) {
        const { haubi, guater, ...sicht } = g.view(s); // beide ergeben sich aus der Ansage
        assert.ok(haubi === null || haubi === g.trumpf + g.schlag);
        const txt = JSON.stringify(sicht);
        const hidden = [...g.deck, ...g.hands.filter((_, i) => i !== s).flat()].filter((c) => !(g.peek === c && g.turn === s) );
        for (const c of hidden) assert.ok(!txt.includes(`"${c}"`), 'Leck: ' + c);
      }
      if (g.phase === 'play' && g.bid) g.act((g.bid.seat + 1) % 4, { type: pick(['hold', 'hold', 'fold']) });
      else if (g.phase === 'cut') g.act(g.turn, { type: 'cut', pos: 1 + Math.floor(Math.random() * (g.deck.length - 1)) });
      else if (g.phase === 'peek') isKritisch(g.peek) ? g.act(g.turn, { type: pick(['take', 'take', 'leave']) }) : g.tick();
      else if (g.phase === 'schlag') { assert.ok(g.hands.every((h) => h.length === 5)); 
        assert.equal(new Set([...g.deck, ...g.hands.flat()]).size, 32);
        const o = g.view(pick([g.schlagSeat, g.trumpfSeat]));
        if (g.offer) g.act(g.offer.to, { type: pick(['accept', 'decline']) });
        else if (o.offers.length && Math.random() < 0.3) g.act(o.seat, { type: 'offer', offer: pick(o.offers) });
        else g.act(g.turn, { type: 'schlag', card: pick(g.hands[g.turn]) }); }
      else if (g.phase === 'trumpf' && g.offer) g.act(g.offer.to, { type: pick(['accept', 'decline']) });
      else if (g.phase === 'trumpf' && g.view(g.schlagSeat).offers.length && Math.random() < 0.3) g.act(g.schlagSeat, { type: 'offer', offer: pick(g.view(g.schlagSeat).offers) });
      else if (g.phase === 'trumpf') g.act(g.turn, { type: 'trumpf', card: pick(g.hands[g.turn]) });
      else if (g.phase === 'gestrichen') g.act(g.deciding[0], { type: 'decide', play: Math.random() < 0.6 });
      else if (g.phase === 'play') {
        const s = pick([0, 1, 2, 3]);
        if (g.canRaise(s) && Math.random() < 0.05) g.act(s, { type: 'raise' });
        else if (Math.random() < 0.02) g.act(s, { type: 'throwIn' });
        else g.act(g.turn, { type: 'play', card: pick(g.legal(g.turn)) });
      } else g.tick();
      if (g.phase === 'roundEnd' && g.result.reason === 'tricks') assert.equal(Math.max(...g.tricksWon), 3);
      g.takeEvents();
    }
    assert.ok(Math.max(...g.score) >= 15 && Math.min(...g.score) < 15);
    assert.equal(g.result.team, teamOf(g.score[0] >= 15 ? 0 : 1));
  }
});

test('Letzter Stich: sichtbar nach dem Abräumen, weg in der neuen Runde', () => {
  const g = new Game({ dealer: 0 }); g.act(3, { type: 'skipCut' }); if (g.phase !== 'schlag') return; // jemand hat gleich alle drei aufgelegt
  g.act(1, { type: 'schlag', card: g.hands[1][0] }); if (g.phase !== 'trumpf') return; g.act(0, { type: 'trumpf', card: g.hands[0][0] }); if (g.phase !== 'play') return;
  assert.equal(g.view(0).letzter, null); const gelegt = [];
  for (let k = 0; k < 4; k++) { const s = g.turn, c = g.legal(s)[0]; gelegt.push({ seat: s, card: c }); g.act(s, { type: 'play', card: c }); }
  assert.equal(g.view(2).letzter, null, 'erst wenn er weggeräumt ist'); g.tick();
  assert.deepEqual(g.view(2).letzter, { stich: gelegt, seat: g.lastWinner });
  g.act(g.turn, { type: 'throwIn' }); if (g.phase === 'roundEnd') { g.tick(); assert.equal(g.view(1).letzter, null); }
});
