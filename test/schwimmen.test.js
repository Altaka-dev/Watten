'use strict';
const test = require('node:test');
const assert = require('node:assert');
const R = require('../public/schwimmen-regeln');
const { Game } = require('../schwimmen/engine');
const Bots = require('../schwimmen/bots');

const K = (s) => s.split(' ').filter(Boolean);
/** Spiel mit festen Karten. haende[0] bekommt der Spieler links vom Geber (Platz 1), der letzte ist der Geber (Platz 0). */
function spiel(haende, mitte, { rest = '', wahl = true, ...o } = {}) {
  const fest = [...haende.flatMap(K), ...K(mitte), ...K(rest)];
  assert.equal(new Set(fest).size, fest.length, 'Karte doppelt im Test');
  const g = new Game({ players: haende.length, dealer: 0, deck: [...fest, ...R.DECK.filter((c) => !fest.includes(c))], ...o });
  if (wahl) g.act(0, { type: 'behalten' });
  return g;
}
const zug = (g, a) => g.act(g.turn, a);
/** Schieben als Zeitvertreib: Die Sperre nach dem ersten Mal wird hier aufgehoben, sie hat einen eigenen Test. */
const schieb = (g, n = 1) => { for (let i = 0; i < n; i++) { g.schubWeg[g.turn] = false; zug(g, { type: 'schieben' }); } };
const DREI = ['E7 G8 H9', 'E8 G9 H7', 'E9 G7 H8']; // Platz 1: 9, Platz 2: 9, Geber (Platz 0): 9
const alleKarten = (g) => [...g.stapel, ...g.ablage, ...g.mitte, ...(g.zweites || []), ...g.haende.flat()];

test('Punkte: beste Farbe, 31, drei Gleiche, Feuer', () => {
  const w = (s, r) => R.werten(K(s), r && R.pruefen(r));
  assert.equal(w('EA EK G9').punkte, 21);
  assert.equal(w('E7 G8 H9').punkte, 9);
  assert.deepEqual(w('HA HK HX'), { punkte: 31, farbe: 'H', art: '31' });
  assert.equal(w('E7 E8 E9').punkte, 24);
  assert.equal(w('E7 G7 H7').punkte, 30.5); assert.equal(R.text(w('EK GK SK')), '30,5');
  assert.equal(w('EA GA SA').art, 'feuer');
  assert.equal(w('EA GA SA', { feuer: false }).punkte, 30.5);
  assert.equal(w('SK HK E7').farbe, 'H', 'bei gleicher Summe zählt die höhere Farbe');
  assert.equal(R.DECK.length, 32);
});

test('Austeilen: Reihenfolge, Wahl des Gebers, Geber wechselt', () => {
  let g = spiel(DREI, 'SK SO S9', { wahl: false });
  assert.equal(g.phase, 'geber'); assert.equal(g.turn, 0);
  assert.deepEqual(g.view(0).mitte, []); assert.equal(g.view(0).verdeckt, 3);
  assert.ok(!JSON.stringify([0, 1, 2].map((i) => g.view(i))).includes('SK'), 'zweites Päckchen bleibt geheim');
  assert.throws(() => g.act(1, { type: 'schieben' }), /nicht dran/);
  assert.throws(() => g.act(0, { type: 'schieben' }), /Päckchen/);
  g.act(0, { type: 'behalten' });
  assert.deepEqual(g.mitte, K('SK SO S9')); assert.equal(g.turn, 1, 'links vom Geber beginnt');
  g = spiel(DREI, 'SK SO S9', { wahl: false }); g.act(0, { type: 'anderes' });
  assert.deepEqual(g.haende[0], K('SK SO S9')); assert.deepEqual(g.mitte, K('E9 G7 H8'));
  schieb(g); assert.equal(g.turn, 2); schieb(g); assert.equal(g.turn, 0);
  assert.throws(() => new Game({ players: 1 }), /zwei bis acht/); assert.throws(() => new Game({ players: 9 }), /zwei bis acht/);
});

test('Tauschen: eine oder drei, nie zwei', () => {
  const g = spiel(DREI, 'SK SO S9');
  zug(g, { type: 'tauschen', gib: 'E7', nimm: 'SK' });
  assert.deepEqual(g.haende[1], K('SK G8 H9')); assert.deepEqual(g.mitte, K('E7 SO S9')); assert.equal(g.turn, 2);
  assert.throws(() => zug(g, { type: 'tauschen', gib: ['E8', 'G9'], nimm: ['E7', 'SO'] }), /nicht zwei/);
  assert.throws(() => zug(g, { type: 'tauschen', gib: 'SK', nimm: 'SO' }), /liegt nicht/);
  assert.throws(() => zug(g, { type: 'quatsch' }), /geht nicht/);
  assert.equal(g.turn, 2);
  zug(g, { type: 'alle' });
  assert.deepEqual(g.haende[2], K('E7 SO S9')); assert.deepEqual(g.mitte, K('E8 G9 H7'));
  assert.throws(() => g.act(2, { type: 'schieben' }), /nicht dran/, 'nur ein Zug');
});

test('31 beim Austeilen: sofort aufdecken, vor der Wahl des Gebers', () => {
  const g = spiel(['HA HK HX', 'E8 G9 H7', 'E9 G7 S8'], 'SK SO S9', { wahl: false });
  assert.equal(g.phase, 'aufdecken'); assert.equal(g.ergebnis.grund, '31'); assert.deepEqual(g.ergebnis.einund, [1]);
  assert.deepEqual(g.leben, [2, 3, 2], 'die schlechtesten Hände verlieren auch bei 31');
});

test('31 nach der Wahl des Gebers und durch Tauschen in der ersten Runde', () => {
  let g = spiel(DREI, 'SA SK SX', { wahl: false });
  assert.equal(g.phase, 'geber', 'das verdeckte Päckchen zählt noch nicht');
  g.act(0, { type: 'anderes' });
  assert.equal(g.phase, 'aufdecken'); assert.deepEqual(g.ergebnis.einund, [0]); assert.deepEqual(g.ergebnis.verlierer, [1, 2]);
  g = spiel(['HA HK G8', 'E8 G9 H7', 'E9 G7 H8'], 'HX SO S9');
  zug(g, { type: 'tauschen', gib: 'G8', nimm: 'HX' });
  assert.equal(g.phase, 'aufdecken'); assert.equal(g.ergebnis.grund, '31');
});

test('Feuer: alle andern verlieren, auch wer 31 hat; ausgeschaltet zählt es 30,5', () => {
  let g = spiel(['EA GA G8', 'HX HK H7', 'E9 G7 H8'], 'SA SO S9');
  zug(g, { type: 'tauschen', gib: 'G8', nimm: 'SA' });
  assert.equal(g.ergebnis.grund, 'feuer'); assert.deepEqual(g.leben, [2, 3, 2]);
  g = spiel(['EA GA SA', 'HX HK H7', 'E9 G7 H8'], 'S8 SO S9', { wahl: false });
  assert.equal(g.ergebnis.grund, 'feuer', 'auch direkt beim Austeilen');
  g = spiel(['EA GA G8', 'HX HK H7', 'E9 G7 H8'], 'SA SO S9', { rules: { feuer: false } });
  zug(g, { type: 'tauschen', gib: 'G8', nimm: 'SA' });
  assert.equal(g.phase, 'zug');
});

test('Klopfen: nicht in der ersten Runde, nur anstelle eines Zuges, danach hat jeder genau einen Zug', () => {
  const g = spiel(DREI, 'SK SO S9');
  for (let i = 0; i < 3; i++) {
    assert.equal(g.view(g.turn).klopfen, false); assert.match(g.view(g.turn).sperre, /jeder einmal/);
    assert.throws(() => zug(g, { type: 'klopfen' }), /jeder einmal/);
    if (i) schieb(g); else zug(g, { type: 'tauschen', gib: 'E7', nimm: 'S9' });
  }
  assert.equal(g.turn, 1); assert.equal(g.view(1).klopfen, true);
  zug(g, { type: 'tauschen', gib: 'S9', nimm: 'SK' });
  assert.throws(() => g.act(1, { type: 'klopfen' }), /nicht dran/, 'nach dem Tauschen kein Klopfen');
  zug(g, { type: 'klopfen' });
  assert.equal(g.geklopft, 2); assert.deepEqual(g.offen, [0, 1]);
  schieb(g); assert.deepEqual(g.offen, [1]); assert.equal(g.phase, 'zug');
  zug(g, { type: 'tauschen', gib: 'G8', nimm: 'SO' });
  assert.equal(g.phase, 'aufdecken'); assert.equal(g.ergebnis.grund, 'klopfen');
});

test('Einstellung: Klopfen auch nach dem Zug und schon in der ersten Runde', () => {
  let g = spiel(DREI, 'SK SO S9', { rules: { klopfen: 'danach' } });
  schieb(g, 2); zug(g, { type: 'tauschen', gib: 'E9', nimm: 'S9' }); // erste Runde: keine Nachfrage
  assert.equal(g.turn, 1); schieb(g);
  assert.equal(g.turn, 1); assert.equal(g.nach, true); assert.ok(g.timer);
  assert.throws(() => zug(g, { type: 'schieben' }), /nur noch klopfen/);
  zug(g, { type: 'klopfen' }); assert.deepEqual(g.offen, [0, 2]); assert.equal(g.turn, 2);
  schieb(g); assert.equal(g.nach, false); schieb(g); assert.equal(g.phase, 'aufdecken');
  g = spiel(DREI, 'SK SO S9', { rules: { klopfen: 'danach' } });
  schieb(g, 3); schieb(g); zug(g, { type: 'fertig' }); assert.equal(g.turn, 2);
  zug(g, { type: 'klopfen' }); assert.equal(g.geklopft, 2, 'anstelle geht weiterhin');
  g = spiel(DREI, 'SK SO S9', { rules: { klopfen: 'danach' } }); schieb(g, 4); g.tick(); assert.equal(g.turn, 2, 'Uhr beendet den Zug');
  // Der Letzte schiebt und klopft: keine neue Mitte
  g = spiel(DREI, 'SK SO S9', { rules: { klopfen: 'danach', ersteRunde: true } });
  for (let i = 0; i < 2; i++) { schieb(g); zug(g, { type: 'fertig' }); }
  schieb(g); zug(g, { type: 'klopfen' }); assert.deepEqual(g.mitte, K('SK SO S9'));
  g = spiel(DREI, 'SK SO S9', { rules: { ersteRunde: true } }); zug(g, { type: 'klopfen' }); assert.equal(g.geklopft, 1);
});

test('Alle schieben: neue Mitte, aber nur direkt nacheinander und nie nach dem Klopfen', () => {
  let g = spiel(DREI, 'SK SO S9', { rest: 'EK GK HA' });
  schieb(g, 2); assert.deepEqual(g.mitte, K('SK SO S9'));
  schieb(g); assert.deepEqual(g.mitte, K('EK GK HA')); assert.deepEqual(g.ablage, K('SK SO S9')); assert.equal(g.turn, 1);
  schieb(g, 2); zug(g, { type: 'tauschen', gib: 'E9', nimm: 'EK' }); const m = g.mitte.slice(); schieb(g, 2); assert.deepEqual(g.mitte, m); schieb(g); assert.notDeepEqual(g.mitte, m);
  g = spiel(DREI, 'SK SO S9'); schieb(g, 2); zug(g, { type: 'tauschen', gib: 'E9', nimm: 'S9' });
  schieb(g, 2); zug(g, { type: 'klopfen' }); schieb(g, 2); assert.deepEqual(g.ergebnis && g.mitte, K('SK SO E9'));
});

test('Schieben nur einmal pro Austeilen, auch bei neuer Mitte und nach dem Klopfen', () => {
  const g = spiel(DREI, 'SK SO S9', { rest: 'EK GK HA' }), s = () => zug(g, { type: 'schieben' });
  assert.equal(g.view(1).schieben, true); s(); s(); s();
  assert.deepEqual(g.mitte, K('EK GK HA')); assert.equal(g.view(1).schieben, false); assert.equal(g.view(1).geschobenSchon, true);
  assert.throws(s, /schon geschoben/); assert.equal(g.turn, 1);
  zug(g, { type: 'tauschen', gib: 'E7', nimm: 'EK' }); zug(g, { type: 'klopfen' });
  assert.throws(s, /schon geschoben/, 'auch als letzter Zug nicht');
  zug(g, { type: 'tauschen', gib: 'E9', nimm: 'GK' }); zug(g, { type: 'klopfen' });
  assert.equal(g.phase, 'aufdecken'); g.tick();
  if (g.phase === 'geber') zug(g, { type: 'behalten' });
  if (g.phase === 'zug') assert.equal(g.view(g.turn).schieben, true, 'nach dem Austeilen wieder erlaubt');
});

test('Mitklopfen: mindestens so viel wie der Erste, sonst verliert nur der Zweite', () => {
  const start = (h, mitte, leben, rest) => { const g = spiel(h, mitte, { rest }); if (leben) g.leben = leben; schieb(g, h.length); return g; };
  // Platz 1: 21 Eichel klopft, Platz 2: 20 Laub klopft mit, Geber: 9 bleibt verschont
  let g = start(['EA EK G7', 'GK GO H7', 'E9 S7 H8'], 'S8 HX G9');
  zug(g, { type: 'klopfen' }); assert.equal(g.view(2).klopfen, true); zug(g, { type: 'klopfen' });
  assert.equal(g.geklopft, 1); assert.deepEqual(g.mitgeklopft, [2]); assert.equal(g.phase, 'zug', 'die übrigen haben noch ihren Zug'); assert.deepEqual(g.offen, [0]);
  schieb(g); assert.deepEqual(g.ergebnis.zuwenig, [2]); assert.deepEqual(g.ergebnis.verlierer, [2]); assert.deepEqual(g.leben, [3, 3, 2]);
  // Genauso viel reicht: Dann verliert ganz normal die schlechteste Hand
  g = start(['EA EK G7', 'GA GO H7', 'E9 S7 H8'], 'S8 HX G9'); zug(g, { type: 'klopfen' }); zug(g, { type: 'klopfen' }); schieb(g);
  assert.deepEqual(g.ergebnis.zuwenig, []); assert.deepEqual(g.leben, [2, 3, 3]);
  // Zwei klopfen mit, beide zu wenig; einer schwimmt schon und ist raus
  g = start(['EA EK G7', 'GK GO H7', 'SK SO H8'], 'S8 HX G9', [0, 3, 1]); zug(g, { type: 'klopfen' }); zug(g, { type: 'klopfen' }); zug(g, { type: 'klopfen' });
  assert.deepEqual(g.leben, [-1, 3, 0]); assert.equal(g.phase, 'aufdecken');
  // Feuer geht vor: alle andern verlieren je ein Leben
  g = start(['EX EK G7', 'GK GO H7', 'EA GA H8'], 'S8 HX G9', null, 'SA S9 E8'); zug(g, { type: 'klopfen' }); zug(g, { type: 'klopfen' }); zug(g, { type: 'tauschen', gib: 'H8', nimm: 'SA' });
  assert.deepEqual(g.leben, [3, 2, 2]);
  // Klopfen nach dem Zug: Mitklopfen geht nur anstelle des letzten Zuges
  g = spiel(DREI, 'SK SO S9', { rules: { klopfen: 'danach', ersteRunde: true } }); zug(g, { type: 'klopfen' }); schieb(g); assert.equal(g.nach, false); assert.equal(g.turn, 0);
  // Gespeicherte Partie von vor dieser Regel lässt sich laden
  const alt = JSON.parse(JSON.stringify(spiel(DREI, 'SK SO S9'))); delete alt.schubWeg; delete alt.mitgeklopft;
  const l = Game.fromJSON(alt); l.act(1, { type: 'schieben' }); assert.deepEqual(l.view(1).mitgeklopft, []);
});

test('Leerer Stapel: abgelegte Karten werden neu gemischt, keine Karte geht verloren', () => {
  const g = new Game({ players: 8, dealer: 0, deck: ['E7 G8 H9', 'E8 G9 H7', 'E9 G7 H8', 'EX S7 GU', 'EU S8 GX', 'EO S9 HX', 'EK SX HU', 'GO HO SU'].flatMap(K).concat(K('SK HK GK EA GA HA SA SO')) });
  assert.equal(alleKarten(g).length, 32);
  g.act(0, { type: 'behalten' });
  assert.equal(g.stapel.length, 5);
  let gemischt = 0;
  for (let r = 0; r < 12; r++) {
    const alt = g.mitte.slice(); schieb(g, 8);
    assert.equal(g.mitte.length, 3); assert.ok(!g.mitte.some((c) => alt.includes(c)), 'die eben abgelegte Mitte kommt nicht gleich wieder');
    assert.equal(new Set(alleKarten(g)).size, 32);
    gemischt += g.takeEvents().some((e) => e.gemischt);
  }
  assert.ok(gemischt > 5);
});

test('Gleichstand: alle Betroffenen verlieren, oder die Farbe entscheidet', () => {
  const h = ['EK G7 S8', 'SK G8 H7', 'GA GK E8']; // 10 Eichel, 10 Schell, 21 Laub
  const lauf = (rules) => { const g = spiel(h, 'H9 S7 E9', { rules }); schieb(g); schieb(g); zug(g, { type: 'tauschen', gib: 'E8', nimm: 'E9' }); zug(g, { type: 'klopfen' }); schieb(g, 2); return g; };
  assert.deepEqual(lauf({}).leben, [3, 2, 2]);
  assert.deepEqual(lauf({ gleich: 'farbe' }).leben, [3, 3, 2], 'Schell ist die niedrigste Farbe');
  const v = (hs, gleich) => R.verlierer(hs.map((x, seat) => ({ seat, wert: R.werten(K(x)) })), R.pruefen({ gleich }));
  assert.deepEqual(v(['EK G7 S8', 'EO G8 H7'], 'farbe'), [0, 1], 'gleiche Farbe: beide');
  assert.deepEqual(v(['EK GK HK', 'EO GO HO'], 'farbe'), [0, 1], 'drei Gleiche haben keine Farbe');
});

test('Schwimmen, Ausscheiden, Zuschauen, Sieg', () => {
  const g = spiel(['EK G7 S8', 'E7 G8 H9', 'GA GK E8'], 'H7 S7 E9'); // Platz 2 hat 9 und verliert
  g.leben = [3, 3, 1];
  schieb(g, 3); zug(g, { type: 'klopfen' }); schieb(g, 2);
  assert.deepEqual(g.leben, [3, 3, 0]); assert.deepEqual(g.ergebnis.schwimmt, [2]); assert.deepEqual(g.ergebnis.raus, []);
  for (const i of [0, 1, 2]) g.act(i, { type: 'ready' });
  assert.equal(g.dealer, 1, 'Geber wandert');
  // Schwimmt und verliert noch einmal
  Object.assign(g, spiel(['EK G7 S8', 'E7 G8 H9', 'GA GK E8'], 'H7 S7 E9')); g.leben = [3, 3, 0];
  schieb(g, 3); zug(g, { type: 'klopfen' }); schieb(g, 2);
  assert.deepEqual(g.ergebnis.raus, [2]); assert.equal(g.phase, 'aufdecken');
  g.act(0, { type: 'ready' }); g.act(1, { type: 'ready' });
  assert.notEqual(g.phase, 'gameOver'); assert.deepEqual(g.haende[2], [], 'Ausgeschiedene bekommen keine Karten');
  assert.equal(g.aktive.length, 2); assert.throws(() => g.act(2, { type: 'schieben' }), /ausgeschieden/);
  const z = spiel(['EK G7 S8', 'E7 G8 H9'], 'H7 S7 E9'); z.leben = [0, 2]; // Geber hat 9
  schieb(z, 2); zug(z, { type: 'klopfen' }); schieb(z);
  assert.equal(z.phase, 'gameOver'); assert.equal(z.sieger, 1); assert.equal(z.timer, null);
});

test('Alle Verbliebenen würden gleichzeitig ausscheiden: neu austeilen, niemand verliert', () => {
  const lauf = (leben) => { const g = spiel(['E7 G8 H9', 'E8 G9 H7'], 'SK SO S8'); g.leben = leben; schieb(g); zug(g, { type: 'tauschen', gib: 'E8', nimm: 'S8' }); zug(g, { type: 'klopfen' }); schieb(g); return g; };
  let g = lauf([0, 0]);
  assert.deepEqual(g.ergebnis.haende.map((h) => h.wert.punkte), [9, 9]);
  assert.equal(g.ergebnis.wiederholt, true); assert.deepEqual(g.leben, [0, 0]); assert.equal(g.phase, 'aufdecken');
  g.tick(); assert.equal(g.runde, 2); assert.equal(g.dealer, 1);
  g = lauf([0, 1]); assert.equal(g.phase, 'gameOver'); assert.equal(g.sieger, 1, 'wer noch ein Leben hat, bleibt übrig');
});

test('Fremde Karten bleiben geheim, Speichern und Laden ändert nichts', () => {
  for (let k = 0; k < 200; k++) {
    let g = new Game({ players: 2 + (k % 7) });
    for (let s = 0; s < 40 && g.phase !== 'gameOver'; s++) {
      if (s % 5 === 0) g = Game.fromJSON(JSON.parse(JSON.stringify(g)));
      for (let i = 0; i < g.n; i++) {
        const v = g.view(i), t = JSON.stringify(v), offen = g.phase === 'aufdecken';
        if (!offen) { for (const c of [...g.haende.filter((_, x) => x !== i).flat(), ...g.stapel, ...(g.zweites || [])]) assert.ok(!t.includes(`"${c}"`), `${c} sichtbar in ${g.phase}`); assert.ok(!('bekannt' in v)); }
      }
      const seat = g.phase === 'aufdecken' ? g.aktive.find((i) => !g.ready.includes(i)) : g.turn;
      g.act(seat, Bots.decide(g.botView(seat), {}));
      assert.equal(new Set(alleKarten(g)).size, 32);
      for (let i = 0; i < g.n; i++) if (g.dabei(i)) for (const c of g.phase === 'zug' ? g.bekannt[i] : []) assert.ok(g.haende[i].includes(c));
    }
  }
});

test('Bots: viele komplette Partien mit allen Einstellungen, immer genau ein Sieger', () => {
  const s = { partien: 0, runden: 0, zuege: 0, einund: 0, feuer: 0, klopf: 0, klopfVerliert: 0, mit: 0, mitVerliert: 0, max: 0 };
  for (let k = 0; k < 700; k++) {
    const n = 2 + (k % 7), rules = Object.fromEntries(R.SCHALTER.map((x, j) => [x.id, x.werte[Math.floor(k / 7 / 3 ** j) % x.werte.length][0]]));
    const g = new Game({ players: n, rules }), memo = Array.from({ length: n }, () => ({}));
    let schritte = 0;
    while (g.phase !== 'gameOver') {
      assert.ok(++schritte < 6000, 'Partie endet nicht');
      const seat = g.phase === 'aufdecken' ? g.aktive.find((i) => !g.ready.includes(i)) : g.turn;
      g.act(seat, Bots.decide(g.botView(seat), memo[seat]));
      for (const e of g.takeEvents()) if (e.t === 'aufdecken') { s.runden++; s.max = Math.max(s.max, g.zuege); s.zuege += g.zuege; s.einund += e.einund.length; s.feuer += e.feuer.length; s.mit += e.mitgeklopft.length; s.mitVerliert += e.zuwenig.length; if (e.grund === 'klopfen') { s.klopf++; if (e.verlierer.includes(e.geklopft)) s.klopfVerliert++; } }
    }
    assert.equal(g.aktive.length, 1); assert.equal(g.sieger, g.aktive[0]); s.partien++;
  }
  assert.ok(s.klopf > 0 && s.einund > 0 && s.feuer > 0);
  assert.ok(s.klopfVerliert / s.klopf < 0.25, 'Bots klopfen zu leichtsinnig');
  if (process.env.ZAHLEN) console.log(s);
});

test('Bots warten nicht ewig aufeinander', () => {
  const g = spiel(['HA HK H8', 'SA SK S8'], 'E7 G7 E9'); schieb(g, 2);
  for (const memo of [{ runde: 1, mut: 3, zug: 14 }]) assert.equal(Bots.decide(g.botView(1), memo).type, 'klopfen');
});
