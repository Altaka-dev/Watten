'use strict';
const test = require('node:test');
const assert = require('node:assert');
const R = require('../public/stiche-regeln');
const { Game } = require('../stiche/engine');
const Bots = require('../stiche/bots');

const K = (s) => s.split(' ').filter(Boolean);
/** Runde mit festen Karten. haende[0] gehört Platz 1 (links vom Geber), der letzte dem Geber auf Platz 0. */
function spiel(haende, trumpf, { rules, ansagen } = {}) {
  const fest = [...haende.flatMap(K), ...K(trumpf || '')];
  assert.equal(new Set(fest).size, fest.length, 'Karte doppelt im Test');
  const g = new Game({ players: haende.length, geber: 0, runde: K(haende[0]).length, rules: { eins: false, hellsehen: false, ...rules }, deck: [...fest, ...R.DECK.filter((c) => !fest.includes(c))] });
  if (ansagen) for (const [k, z] of ansagen.entries()) g.act((k + 1) % g.n, { type: 'ansage', zahl: z });
  return g;
}
const leg = (g, ...karten) => { for (const c of karten) g.act(g.turn, { type: 'karte', karte: c }); };
const alleBereit = (g) => { for (let i = 0; i < g.n; i++) if (g.phase === 'rundenende') g.act(i, { type: 'ready' }); };
const gew = (s, trumpf) => R.gewinner(K(s), trumpf);
const bot = (g, seat) => g.act(seat, Bots.decide(g.botView(seat)));
const werIst = (g) => (g.phase === 'ansage' && !g.offen ? g.ansagen.findIndex((a) => a == null) : g.phase === 'rundenende' ? [...Array(g.n).keys()].find((i) => !g.ready.includes(i)) : g.turn);

test('60 Karten, Rundenzahl je Spielerzahl, kurze Partie, Spielerzahl', () => {
  assert.equal(new Set(R.DECK).size, 60);
  assert.deepEqual([3, 4, 5, 6].map((n) => R.runden(n)), [20, 15, 12, 10]);
  assert.deepEqual([3, 4, 5, 6].map((n) => R.runden(n, R.pruefen({ laenge: 'kurz' }))), [8, 8, 8, 8]);
  assert.deepEqual(R.STANDARD, { ansage: 'offen', eins: true, hellsehen: true, laenge: 'alle' });
  for (const n of [2, 7]) assert.throws(() => new Game({ players: n }), /drei bis sechs/);
  assert.equal(new Set(R.DECK.map(R.datei)).size, 60); assert.equal(R.datei('G13'), 'gruen-13'); assert.equal(R.datei('Z2'), 'zauberer-2');
});

test('Austeilen: Runde r gibt r Karten, Geber wandert, letzte Runde ohne Trumpf', () => {
  for (const n of [3, 4, 5, 6]) {
    const g = new Game({ players: n, geber: 1 }), geber = [];
    while (g.phase !== 'gameOver') {
      if (g.phase === 'ansage' && g.ansagen.every((a) => a == null)) {
        geber.push(g.geber); assert.ok(g.haende.every((h) => h.length === g.runde)); assert.equal(new Set(g.haende.flat()).size, n * g.runde);
        if (g.runde === 60 / n) { assert.equal(g.trumpfkarte, null); assert.equal(g.trumpf, null); } else assert.ok(!g.haende.flat().includes(g.trumpfkarte));
        assert.equal(g.turn, (g.geber + 1) % n);
      }
      if (g.phase === 'stichende') g.tick(); else bot(g, werIst(g));
    }
    assert.deepEqual(geber, geber.map((_, i) => (1 + i) % n)); assert.equal(g.verlauf.length, 60 / n);
  }
});

test('Trumpf: Zahl, Narr und Zauberer aufgedeckt', () => {
  assert.equal(spiel(['R1', 'R2', 'R3'], 'B5').trumpf, 'B');
  const narr = spiel(['R1', 'R2', 'R3'], 'N1'); assert.equal(narr.trumpf, null); assert.equal(narr.phase, 'ansage');
  const g = spiel(['R1', 'R2', 'R3'], 'Z1');
  assert.equal(g.phase, 'trumpfwahl'); assert.equal(g.turn, 0);
  assert.throws(() => g.act(1, { type: 'ansage', zahl: 0 }), /zuerst Trumpf/); assert.throws(() => g.act(1, { type: 'trumpf', farbe: 'G' }), /Geber/); assert.throws(() => g.act(0, { type: 'trumpf', farbe: 'X' }), /vier Farben/);
  g.act(0, { type: 'trumpf', farbe: 'G' }); assert.equal(g.trumpf, 'G'); assert.equal(g.phase, 'ansage'); assert.equal(g.turn, 1);
  assert.throws(() => g.act(0, { type: 'trumpf', farbe: 'R' }), /steht schon/);
});

test('Ansage: der Reihe nach, 0 bis Kartenzahl, wer zuerst ansagt spielt an', () => {
  const g = spiel(['R1 R2', 'R3 R4', 'R5 R6'], 'B5');
  assert.throws(() => g.act(2, { type: 'ansage', zahl: 0 }), /nicht dran/);
  for (const z of [-1, 3, 1.5, '1', null]) assert.throws(() => g.act(1, { type: 'ansage', zahl: z }), /von 0 bis 2/);
  g.act(1, { type: 'ansage', zahl: 2 }); assert.equal(g.view(0).ansagen[1], 2); assert.throws(() => g.act(2, { type: 'karte', karte: 'R3' }), /keine Karte/);
  g.act(2, { type: 'ansage', zahl: 0 }); g.act(0, { type: 'ansage', zahl: 0 });
  assert.equal(g.phase, 'spiel'); assert.equal(g.turn, 1);
});

test('Bedienen', () => {
  const e = (hand, stich) => R.erlaubt(K(hand), K(stich)).join(' ');
  assert.equal(e('R1 B2 Z1 N1', 'R5'), 'R1 Z1 N1', 'Farbe bedienen, Zauberer und Narr gehen immer');
  assert.equal(e('B2 G3 N1', 'R5'), 'B2 G3 N1', 'ohne die Farbe frei, kein Trumpfzwang');
  assert.equal(e('R1 B2', 'Z1'), 'R1 B2', 'Zauberer angespielt: frei'); assert.equal(e('R1 B2', 'Z1 R5'), 'R1 B2', 'bleibt frei');
  assert.equal(e('R1 B2', 'N1'), 'R1 B2'); assert.equal(e('R1 B2', 'N1 N2'), 'R1 B2');
  assert.equal(e('R1 B2', 'N1 B9'), 'B2', 'erste Zahl nach dem Narren legt die Farbe fest');
  assert.equal(e('R1 B2', 'N1 Z1 B9'), 'R1 B2', 'Narr, dann Zauberer: frei');
  assert.equal(e('R1 B2', 'R9 Z1'), 'R1', 'Farbe vor dem Zauberer gilt weiter'); assert.equal(e('R1 B2', 'R9 N1 B3'), 'R1');
  const g = spiel(['R5 B1', 'R1 B2', 'G3 G4'], 'Y5', { ansagen: [0, 0, 0] });
  leg(g, 'R5'); assert.throws(() => leg(g, 'B2'), /Rot bedienen/); assert.throws(() => leg(g, 'G9'), /hast du nicht/); leg(g, 'R1', 'G3'); assert.equal(g.gewinner, 1);
});

test('Wer gewinnt den Stich', () => {
  assert.equal(gew('R5 R9 R2', 'B'), 1); assert.equal(gew('R5 B1 R13', 'B'), 1, 'Trumpf schlägt Farbe'); assert.equal(gew('R5 B1 B9', 'B'), 2);
  assert.equal(gew('R5 G13 Y13', null), 0, 'andere Farben stechen nicht'); assert.equal(gew('R5 Z1 Z2', 'R'), 1, 'erster Zauberer'); assert.equal(gew('Z3 B13 Z1', 'B'), 0);
  assert.equal(gew('N1 N2 N3', 'B'), 0, 'nur Narren: der erste'); assert.equal(gew('N1 R1 N2', 'B'), 1); assert.equal(gew('N1 R1 G13', null), 1); assert.equal(gew('N1 N2 Z1', null), 2);
  assert.equal(gew('N1 R4 B1', 'B'), 2);
});

test('Stich liegt noch kurz, Gewinner spielt an, Abrechnung', () => {
  const g = spiel(['R5 B1', 'R9 B2', 'G3 Z1'], 'Y5', { ansagen: [0, 1, 2] });
  leg(g, 'R5', 'R9', 'G3'); assert.equal(g.phase, 'stichende'); assert.equal(g.turn, null); assert.equal(g.stich.length, 3); assert.throws(() => g.act(2, { type: 'karte', karte: 'B2' }), /keine Karte/);
  g.tick(); assert.equal(g.turn, 2); assert.deepEqual(g.stich, []);
  leg(g, 'B2', 'Z1', 'B1'); g.tick();
  assert.equal(g.phase, 'rundenende'); assert.deepEqual(g.stiche, [1, 0, 1]); assert.deepEqual(g.stand, [-10, 20, 30]); assert.deepEqual(g.verlauf, [[[2, 0, 1], [1, 0, 1]]]);
  g.act(0, { type: 'ready' }); g.act(0, { type: 'ready' }); assert.equal(g.phase, 'rundenende'); g.act(1, { type: 'ready' }); g.act(2, { type: 'ready' });
  assert.equal(g.runde, 3); assert.equal(g.geber, 1); assert.deepEqual(g.stand, [-10, 20, 30]); assert.deepEqual(g.ansagen, [null, null, null]);
});

test('Punkte', () => { assert.deepEqual([[0, 0], [1, 1], [3, 3], [2, 0], [0, 4], [20, 20]].map(([a, s]) => R.punkte(a, s)), [20, 30, 50, -20, -40, 220]); });

test('Gleichstand am Ende: Sieg wird geteilt', () => {
  const g = spiel(['R5', 'R9', 'G3'], 'Y5', { ansagen: [1, 0, 0] }); // Platz 1: -10, Platz 2: -10, Platz 0: 20
  g.runden = 1; g.stand = [0, 30, 0]; leg(g, 'R5', 'R9', 'G3'); g.tick();
  assert.equal(g.phase, 'gameOver'); assert.deepEqual(g.stand, [20, 20, -10]); assert.deepEqual(g.sieger, [0, 1]); assert.equal(g.timer, null);
});

test('Plus/minus Eins: verbotene Zahl nur beim Letzten und nur bei offener Ansage', () => {
  const g = spiel(['R1 R2', 'R3 R4', 'R5 R6'], 'B5', { rules: { eins: true } });
  assert.equal(g.view(1).verboten, null); g.act(1, { type: 'ansage', zahl: 1 }); assert.equal(g.view(2).verboten, null); g.act(2, { type: 'ansage', zahl: 0 });
  assert.equal(g.view(0).verboten, 1); assert.equal(g.view(1).verboten, null);
  assert.throws(() => g.act(0, { type: 'ansage', zahl: 1 }), /geht nicht/); g.act(0, { type: 'ansage', zahl: 2 }); assert.equal(g.phase, 'spiel');
  const zuviel = spiel(['R1 R2', 'R3 R4', 'R5 R6'], 'B5', { rules: { eins: true }, ansagen: [2, 1] }); assert.equal(zuviel.view(0).verboten, null, 'schon zu viele: alles erlaubt');
  for (const ansage of ['verdeckt', 'geheim']) assert.equal(R.pruefen({ ansage, eins: true }).eins, false);
  assert.deepEqual(R.pruefen({ ansage: 'x', laenge: 7, hellsehen: 'ja' }), R.STANDARD);
});

test('Verdeckte Ansage: alle gleichzeitig, erst am Ende aufgedeckt', () => {
  const g = spiel(['R5', 'R9', 'G3'], 'Y5', { rules: { ansage: 'verdeckt' } }); g.takeEvents();
  assert.equal(g.turn, null);
  g.act(0, { type: 'ansage', zahl: 1 }); assert.throws(() => g.act(0, { type: 'ansage', zahl: 0 }), /schon angesagt/); g.act(2, { type: 'ansage', zahl: 0 });
  assert.deepEqual(g.view(1).ansagen, [null, null, null]); assert.deepEqual(g.view(1).angesagt, [true, false, true]); assert.deepEqual(g.view(0).ansagen, [1, null, null]);
  assert.ok(g.takeEvents().every((e) => !('zahl' in e)));
  g.act(1, { type: 'ansage', zahl: 1 }); assert.deepEqual(g.view(1).ansagen, [1, 1, 0]); assert.equal(g.turn, 1, 'links vom Geber spielt an');
});

test('Geheime Ansage: erst zum Rundenende sichtbar', () => {
  const g = spiel(['R5', 'R9', 'G3'], 'Y5', { rules: { ansage: 'geheim' }, ansagen: [1, 1, 0] });
  assert.equal(g.phase, 'spiel'); assert.deepEqual(g.view(1).ansagen, [null, 1, null]);
  assert.ok(g.takeEvents().every((e) => !('zahl' in e) && e.t !== 'aufgedeckt'));
  leg(g, 'R5', 'R9', 'G3'); assert.deepEqual(g.view(1).ansagen, [null, 1, null]); g.tick();
  assert.deepEqual(g.view(1).ansagen, [0, 1, 1]); alleBereit(g); assert.deepEqual(g.view(1).ansagen, [null, null, null]);
});

test('Hellsehen: eigene Karte geheim, die andern sichtbar, nur in Runde 1', () => {
  const g = spiel(['R5', 'R9', 'G3'], 'Z1', { rules: { hellsehen: true } });
  const geheim = (i) => { const t = JSON.stringify([g.view(i), g.botView(i)]); assert.ok(!t.includes(`"${g.haende[i][0]}"`), 'eigene Karte verraten'); };
  [0, 1, 2].forEach(geheim); assert.deepEqual(g.view(0).hand, ['?']); assert.deepEqual(g.view(0).andere, [null, 'R5', 'R9']); assert.ok(!JSON.stringify(g.takeEvents()).includes('G3'));
  g.act(0, { type: 'trumpf', farbe: 'R' }); for (const i of [1, 2, 0]) g.act(i, { type: 'ansage', zahl: 0 });
  [0, 1, 2].forEach(geheim); leg(g, '?'); assert.deepEqual(g.stich, [{ seat: 1, karte: 'R5' }]); [0, 2].forEach(geheim); assert.deepEqual(g.view(2).andere, ['G3', null, null]);
  leg(g, '?', '?'); g.tick(); alleBereit(g); assert.equal(g.runde, 2); assert.equal(g.view(0).andere, null); assert.ok(!g.view(0).hand.includes('?'));
});

test('Nichts Fremdes sichtbar, Speichern und Laden, alle Einstellungen, viele Bot-Partien', () => {
  const s = { partien: 0, ansagen: 0, treffer: 0 };
  const alle = R.SCHALTER.reduce((l, x) => l.flatMap((r) => x.werte.map(([w]) => ({ ...r, [x.id]: w }))), [{}]);
  for (let k = 0; k < 24 * 4 * 2; k++) {
    const rules = alle[k % 24], n = 3 + (Math.floor(k / 24) % 4), pruefen = k < 96;
    let g = new Game({ players: n, rules }), z = 0;
    while (g.phase !== 'gameOver') {
      assert.ok(++z < 2000);
      if (pruefen) {
        if (z % 7 === 0) g = Game.fromJSON(JSON.parse(JSON.stringify(g)));
        const ev = JSON.stringify(g.takeEvents());
        for (let i = 0; i < n; i++) {
          const v = g.view(i), t = JSON.stringify(v), geheim = g.blind ? g.haende[i] : g.haende.filter((_, x) => x !== i).flat();
          for (const c of geheim) assert.ok(!t.includes(`"${c}"`) && !ev.includes(`"${c}"`), `${c} sichtbar in ${g.phase}`);
          if (g.phase !== 'trumpfwahl' && g.trumpfkarte) assert.ok(!g.haende.flat().includes(g.trumpfkarte));
          const verdeckt = !g.offen && (g.rules.ansage === 'geheim' ? !['rundenende'].includes(g.phase) : g.phase === 'ansage');
          if (verdeckt) assert.ok(v.ansagen.every((a, x) => x === i || a == null), 'geheime Ansage verraten');
          assert.ok(!('gespielt' in v));
        }
      } else g.takeEvents();
      if (g.phase === 'stichende') g.tick(); else bot(g, werIst(g));
      if (g.rules.eins && g.phase === 'spiel') assert.notEqual(g.ansagen.reduce((a, b) => a + b, 0), g.runde);
    }
    assert.equal(g.verlauf.length, g.runden); assert.ok(g.verlauf.every(([, st], r) => st.reduce((a, b) => a + b, 0) === r + 1));
    assert.deepEqual(g.stand, g.verlauf.reduce((x, [a, st]) => x.map((p, i) => p + R.punkte(a[i], st[i])), Array(n).fill(0)));
    assert.ok(g.sieger.length && g.sieger.every((i) => g.stand[i] === Math.max(...g.stand)));
    s.partien++; for (const [a, st] of g.verlauf) a.forEach((x, i) => { s.ansagen++; if (x === st[i]) s.treffer++; });
  }
  if (process.env.ZAHLEN) console.log(s, (s.treffer / s.ansagen).toFixed(2));
  assert.ok(s.treffer / s.ansagen > 0.5, 'Bots treffen ihre Ansagen zu selten');
});
