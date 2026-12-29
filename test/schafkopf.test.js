'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const R = require('../public/schafkopf-regeln');
const { Game, RuleError } = require('../schafkopf/engine');
const Kontrolle = require('../schafkopf/kontrolle');

const K = (s) => s.split(' ').filter(Boolean);
const SAU = { art: 'sauspiel', sau: 'EA' }, WENZ = { art: 'wenz' }, SOLO = (f) => ({ art: 'solo', farbe: f });
const alle = [0, 1, 2, 3], w = (l) => l[crypto.randomInt(l.length)];
/** Füllt angefangene Blätter zufällig auf acht Karten auf. voll(blaetter, sperren): sperren[i] sind Karten, die Platz i nicht bekommen darf. */
function voll(blaetter, sperren = []) {
  const h = alle.map((i) => K(blaetter[i] || '')), belegt = new Set(h.flat()); assert.equal(belegt.size, h.flat().length, 'Karte doppelt im Test');
  for (let versuch = 0; versuch < 5000; versuch++) {
    const rest = R.DECK.filter((c) => !belegt.has(c)).sort(() => Math.random() - 0.5), x = h.map((l) => l.slice());
    for (const l of x) while (l.length < 8) l.push(rest.pop());
    if (x.every((l, i) => !R.istSie(l) && !(sperren[i] || []).some((c) => l.includes(c)))) return x;
  }
  throw new Error('Blätter gehen nicht auf');
}
const OHNE = { geier: false, farbwenz: false, farbgeier: false }; // die Zusatzspiele haben eigene Tests
/** Spiel mit festen Blättern. Geber ist Platz 3, also sagt und spielt Platz 0 zuerst. */
const neu = (haende, rules) => new Game({ geber: 3, haende: Array.isArray(haende[0]) ? haende : voll(haende), rules: { ...OHNE, ...rules } });
/** Platz `wer` spielt sp, alle andern sagen „Weiter“. */
function ansagen(g, wer, a) { while (g.phase === 'ansage') g.act(g.turn, { type: g.turn === wer ? 'spiele' : 'weiter' }); g.act(wer, { type: 'spiel', ...a }); return g; }
const nein = (f, text) => assert.throws(f, (e) => e instanceof RuleError && (!text || text.test(e.message)));
const pause = (g) => { if (g.phase === 'pause') g.tick(); };
/** Legt Karten der Reihe nach, wer immer dran ist, und überspringt Pausen. */
function leg(g, karten) { for (const c of K(karten)) { pause(g); if (g.phase === 'stichende') g.tick(); g.act(g.turn, { type: 'karte', karte: c }); } }
function zuEnde(g) { while (!['spielende', 'gameOver', 'zusammen'].includes(g.phase)) { if (g.timer) g.tick(); else g.act(g.turn, { type: 'karte', karte: w(R.erlaubt(g.haende[g.turn], g.stich.map((x) => x.karte), g.spiel, g.gesucht)) }); } return g; }
const sortiert = (l) => l.slice().sort();
/** Nur die Abrechnung, mit Augen und Stichen der Spielerseite. */
function rechne(sp, augenS, sticheS, extra = {}, rules = R.STANDARD) {
  const allein = R.ARTEN[sp.art].allein, haende = extra.haende || [K('E7'), K('EA'), K('G7'), K('G8')];
  return R.abrechnen({ sp, spieler: 0, partner: allein ? null : 1, augen: [augenS, 0, 120 - augenS, 0], stiche: [sticheS, 0, 8 - sticheS, 0], haende, kontra: extra.kontra || 1 }, rules);
}

/* ---------- KARTEN ---------- */
test('32 Karten, vier Farben, zusammen 120 Augen, Augenwerte einzeln', () => {
  assert.equal(new Set(R.DECK).size, 32); assert.equal(R.augen(R.DECK), 120);
  assert.deepEqual(['EA', 'EX', 'EK', 'EO', 'EU', 'E9', 'E8', 'E7'].map((c) => R.augen([c])), [11, 10, 4, 3, 2, 0, 0, 0]);
  assert.equal(R.name('GA'), 'Laub-Sau'); assert.equal(R.name('SX'), 'Schell-Zehn');
});
test('Jeder bekommt zweimal vier Karten, der Geber wandert im Uhrzeigersinn, links vom Geber beginnt Ansage und Ausspiel', () => {
  for (let k = 0; k < 50; k++) {
    const g = new Game({ geber: k % 4 }); if (g.phase !== 'ansage') continue;
    assert.deepEqual(g.haende.map((h) => h.length), [8, 8, 8, 8]); assert.equal(new Set(g.haende.flat()).size, 32); assert.equal(g.turn, (k + 1) % 4);
  }
  const g = ansagen(neu(['E7', '', '', 'EA']), 2, WENZ); assert.equal(g.turn, 0, 'links vom Geber spielt aus, nicht der Spieler');
  zuEnde(g); assert.equal(g.phase, 'spielende'); alle.forEach((i) => g.act(i, { type: 'ready' })); assert.equal(g.geber, 0); assert.equal(g.nr, 2);
});

/* ---------- SPIELARTEN ---------- */
test('Sauspiel: 14 Trümpfe in der richtigen Reihenfolge', () => {
  assert.deepEqual(R.truempfe(SAU), K('EO GO HO SO EU GU HU SU HA HX HK H9 H8 H7'));
  assert.deepEqual(R.farbreihe(SAU), K('A X K 9 8 7'));
});
test('Wenz: nur die vier Unter sind Trumpf, Herz ist normale Farbe, Ober stehen zwischen König und Neun', () => {
  assert.deepEqual(R.truempfe(WENZ), K('EU GU HU SU')); assert.deepEqual(R.farbreihe(WENZ), K('A X K O 9 8 7'));
  assert.equal(R.istTrumpf('EO', WENZ), false); assert.equal(R.istTrumpf('HA', WENZ), false);
  assert.equal(R.gewinner(K('E9 EO EK E7'), WENZ), 2, 'König schlägt Ober'); assert.equal(R.gewinner(K('E9 EO E8 E7'), WENZ), 1, 'Ober schlägt Neun');
  assert.equal(R.gewinner(K('H7 EO GO HO'), WENZ), 3, 'fremde Ober stechen nicht'); assert.equal(R.gewinner(K('HA SU HX HK'), WENZ), 1);
  assert.deepEqual(R.erlaubt(K('EO E7 GU HA'), ['E9'], WENZ, false), K('EO E7'), 'Eichel-Ober bedient Eichel'); assert.deepEqual(R.erlaubt(K('EO HA GU'), ['SU'], WENZ, false), ['GU']);
});
test('Solo: gewählte Farbe ist Trumpf, Herz dann normale Farbe; Herz ist auch wählbar', () => {
  assert.deepEqual(R.truempfe(SOLO('G')), K('EO GO HO SO EU GU HU SU GA GX GK G9 G8 G7')); assert.deepEqual(R.truempfe(SOLO('H')), R.truempfe(SAU));
  assert.equal(R.istTrumpf('HA', SOLO('G')), false); assert.equal(R.istTrumpf('HO', SOLO('G')), true);
  assert.deepEqual(R.erlaubt(K('H7 HO GA S7'), ['HA'], SOLO('G'), false), ['H7'], 'Herz bedienen, Herz-Ober ist Trumpf'); assert.equal(R.gewinner(K('HA G7 HX HK'), SOLO('G')), 1);
});
test('Solo braucht eine Karte der Farbe außer Ober und Unter', () => {
  const h = K('EO EU GO GA HX H7 HK SU'); assert.deepEqual(R.soloFarben(h), ['G', 'H']);
  const g = neu([h.join(' ')]); g.act(0, { type: 'spiele' }); for (const i of [1, 2, 3]) g.act(i, { type: 'weiter' });
  nein(() => g.act(0, { type: 'spiel', art: 'solo', farbe: 'E' }), /geht mit deinem Blatt nicht/); g.act(0, { type: 'spiel', art: 'solo', farbe: 'G' }); assert.equal(g.spiel.farbe, 'G');
});
test('Tout: Trümpfe wie Wenz und Solo, nur alle acht Stiche gewinnen', () => {
  assert.deepEqual(R.truempfe({ art: 'wenztout' }), R.truempfe(WENZ)); assert.deepEqual(R.truempfe({ art: 'solotout', farbe: 'S' }), R.truempfe(SOLO('S')));
  assert.equal(rechne({ art: 'wenztout' }, 120, 8).gewonnen, true); assert.equal(rechne({ art: 'wenztout' }, 118, 7).gewonnen, false); assert.equal(rechne({ art: 'solotout', farbe: 'E' }, 120, 7).gewonnen, false);
});
test('Sie wird sofort aufgedeckt und ist gewonnen, 52 Punkte, kein Kontra; ohne Laufende 20', () => {
  const sie = 'EO GO HO SO EU GU HU SU', rest = R.DECK.filter((c) => !K(sie).includes(c)), h = [rest.slice(0, 8), K(sie), rest.slice(8, 16), rest.slice(16)];
  const g = neu(h); assert.equal(g.phase, 'spielende'); assert.equal(g.spieler, 1); assert.deepEqual(g.stand, [-52, 156, -52, -52]);
  nein(() => g.act(0, { type: 'kontra' })); assert.ok(g.takeEvents().some((e) => e.t === 'sie' && e.karten.length === 8));
  assert.deepEqual(neu(h, { laufende: false }).stand, [-20, 60, -20, -20]);
  assert.equal(R.istSie(K('EO GO HO SO EU GU HU HA')), false);
});

/* ---------- ZUSATZSPIELE ---------- */
const GEIER = { art: 'geier' }, FW = (farbe) => ({ art: 'farbwenz', farbe }), FG = (farbe) => ({ art: 'farbgeier', farbe }), EXTRA = { geier: true, farbwenz: true, farbgeier: true };
test('Geier: nur die vier Ober sind Trumpf, Unter stehen zwischen König und Neun', () => {
  assert.deepEqual(R.truempfe(GEIER), K('EO GO HO SO')); assert.deepEqual(R.farbreihe(GEIER), K('A X K U 9 8 7'));
  assert.equal(R.gewinner(K('E9 EU EK E7'), GEIER), 2, 'König schlägt Unter'); assert.equal(R.gewinner(K('HA SO EU HX'), GEIER), 1); assert.equal(R.gewinner(K('H7 EU GU HU'), GEIER), 3, 'fremde Unter stechen nicht');
  assert.deepEqual(R.erlaubt(K('EU E7 GO HA'), ['E9'], GEIER, false), K('EU E7'), 'Eichel-Unter bedient Eichel'); assert.deepEqual(R.erlaubt(K('EU HA GO'), ['SO'], GEIER, false), ['GO']);
});
test('Farbwenz und Farbgeier: elf Trümpfe, die andern Bilder sind normale Karten', () => {
  assert.deepEqual(R.truempfe(FW('G')), K('EU GU HU SU GA GX GK GO G9 G8 G7')); assert.deepEqual(R.truempfe(FG('H')), K('EO GO HO SO HA HX HK HU H9 H8 H7'));
  assert.equal(R.istTrumpf('EO', FW('G')), false); assert.equal(R.istTrumpf('GO', FW('G')), true, 'Laub-Ober als Karte der Trumpffarbe'); assert.equal(R.istTrumpf('EU', FG('H')), false);
  assert.equal(R.gewinner(K('EA EO G7 EX'), FW('G')), 2); assert.equal(R.gewinner(K('GK GO GX G9'), FW('G')), 2); assert.equal(R.gewinner(K('HU HK H9 EU'), FG('H')), 1);
  assert.deepEqual(R.erlaubt(K('EO GO SU H7'), ['G7'], FW('G'), false), K('GO SU')); assert.deepEqual(R.erlaubt(K('EO GO SU H7'), ['E7'], FW('G'), false), ['EO']);
});
test('Zusatzspiele: anfangs an, einzeln abschaltbar, Rang zwischen Sauspiel und Wenz', () => {
  const h = K('EO GO EU GU E7 G7 S7 H7'), art = (r) => R.moeglich(h, R.pruefen(r)); assert.deepEqual(art({}), art(EXTRA)); assert.deepEqual(art(OHNE), ['sauspiel', 'wenz', 'solo', 'wenztout', 'solotout']);
  assert.deepEqual(art(EXTRA), ['sauspiel', 'farbgeier', 'farbwenz', 'geier', 'wenz', 'solo', 'wenztout', 'solotout']); for (const a of Object.keys(EXTRA)) { assert.ok(art({ ...OHNE, [a]: true }).includes(a)); assert.equal(art({ ...OHNE, [a]: true }).length, 6); }
  const raenge = R.ANSAGBAR.map((a) => R.ARTEN[a].rang); assert.deepEqual(raenge, raenge.slice().sort((a, b) => a - b)); assert.equal(R.spielPruefen({ art: 'geier' }, h, R.pruefen(OHNE)), null);
});
test('Farbe beim Farbwenz: ein Ober reicht, ein Unter nicht; beim Farbgeier umgekehrt', () => {
  const h = K('EO GU SA S7 S8 S9 SX SK'); assert.deepEqual(R.soloFarben(h), ['S']); assert.deepEqual(R.soloFarben(h, 'farbwenz'), ['E', 'S']); assert.deepEqual(R.soloFarben(h, 'farbgeier'), ['G', 'S']);
  const r = R.pruefen(EXTRA); assert.equal(R.spielPruefen({ art: 'farbwenz', farbe: 'G' }, h, r), null); assert.deepEqual(R.spielPruefen({ art: 'farbwenz', farbe: 'E' }, h, r), FW('E')); assert.equal(R.spielName(FG('G')), 'Laub-Farbgeier');
});
test('Zusatzspiele rechnen wie der Wenz: 5, Laufende ab 2, ohne Trumpffarbe höchstens 4, mit höchstens 8', () => {
  assert.deepEqual([GEIER, FW('E'), FG('E')].map((sp) => rechne(sp, 70, 5).betrag), [5, 5, 5]); assert.deepEqual(rechne(GEIER, 95, 7).punkte, [18, -6, -6, -6]);
  assert.equal(lauf(GEIER, 'EO', '').lauf, 0); assert.equal(lauf(GEIER, 'EO GO', '').lauf, 2); assert.equal(lauf(GEIER, 'EO GO HO SO EU', '').lauf, 4); assert.equal(lauf(FW('E'), 'EU GU', '').lauf, 2); assert.equal(lauf(FG('E'), 'EO GO HO SO EA', '').lauf, 5);
  assert.equal(rechne(FW('E'), 70, 5, { haende: [[], K('EU GU HU SU EA EX'), K('EK EO E9 E8'), []] }).lauf, 8);
});
test('Ansagen mit Zusatzspielen: übernehmen, halten, mindestens das Genannte', () => {
  const g = neu(['EO GO E7 G7', 'HO SO G8 S7', 'EU GU E8 H7', 'HU SU S8 H8'], EXTRA); g.act(0, { type: 'spiele' }); g.act(1, { type: 'hoeher', art: 'farbgeier' }); g.act(0, { type: 'halten' }); assert.equal(g.optionen(1).hoeher[0], 'farbwenz');
  g.act(1, { type: 'hoeher', art: 'geier' }); g.act(0, { type: 'abgeben' }); assert.deepEqual(g.optionen(2).hoeher, ['wenz', 'solo', 'wenztout', 'solotout']); g.act(2, { type: 'weiter' }); g.act(3, { type: 'weiter' });
  nein(() => g.act(1, { type: 'spiel', art: 'farbwenz', farbe: 'S' }), /mindestens Geier/); g.act(1, { type: 'spiel', art: 'geier' }); zuEnde(g); assert.equal(g.phase, 'spielende');
});

/* ---------- ANSAGEN ---------- */
test('Rangfolge der Spielarten', () => { assert.deepEqual(['sauspiel', 'wenz', 'solo', 'wenztout', 'solotout', 'sie'].map((a) => R.ARTEN[a].rang), [1, 2, 3, 4, 5, 6]); });
const A4 = () => neu(['EO GO E7 G7', 'HO SO G8 S7', 'EU GU E8 H7', 'HU SU S8 H8']);
test('Reihum einmal, „Ich spiele“ verrät die Spielart nicht', () => {
  const g = A4(); nein(() => g.act(1, { type: 'weiter' }), /noch nicht dran/); g.act(0, { type: 'spiele' });
  assert.deepEqual(g.view(2).gesagt[0], { was: 'spiele' }); assert.equal(g.view(1).mindest, 1); for (const i of [1, 2, 3]) g.act(i, { type: 'weiter' });
  assert.equal(g.phase, 'wahl'); assert.equal(g.turn, 0); nein(() => g.act(0, { type: 'weiter' }));
});
test('Nach einem andern braucht es eine höhere Spielart, ein zweites „Ich spiele“ geht nicht', () => {
  const g = A4(); g.act(0, { type: 'spiele' }); assert.deepEqual(g.optionen(1).hoeher, ['wenz', 'solo', 'wenztout', 'solotout']);
  nein(() => g.act(1, { type: 'spiele' })); nein(() => g.act(1, { type: 'hoeher', art: 'sauspiel' }), /höhere Spielart/); g.act(1, { type: 'hoeher', art: 'wenz' }); assert.equal(g.turn, 0, 'der Vorherige entscheidet');
});
test('Abgeben: der Höhere übernimmt und muss mindestens das spielen, was er genannt hat', () => {
  const g = A4(); g.act(0, { type: 'spiele' }); g.act(1, { type: 'hoeher', art: 'solo' }); g.act(0, { type: 'abgeben' }); assert.equal(g.fuehrt, 1); assert.equal(g.turn, 2);
  assert.deepEqual(g.optionen(2).hoeher, ['wenztout', 'solotout']); g.act(2, { type: 'weiter' }); g.act(3, { type: 'weiter' }); assert.equal(g.turn, 1);
  nein(() => g.act(1, { type: 'spiel', art: 'wenz' }), /mindestens Solo/); g.act(1, { type: 'spiel', art: 'solo', farbe: 'S' }); assert.equal(g.spieler, 1);
});
test('Dagegenhalten mit gleicher Spielart: der früher Sitzende hat Vorrang; der andere darf weiter hochgehen, bis einer nachgibt', () => {
  const g = A4(); g.act(0, { type: 'spiele' }); g.act(1, { type: 'hoeher', art: 'wenz' }); g.act(0, { type: 'halten' }); assert.equal(g.turn, 1); assert.deepEqual(g.optionen(1).hoeher, ['solo', 'wenztout', 'solotout']);
  g.act(1, { type: 'hoeher', art: 'solo' }); g.act(0, { type: 'halten' }); g.act(1, { type: 'weiter' }); assert.equal(g.turn, 2, 'weiter reihum'); assert.deepEqual(g.optionen(2).hoeher, ['wenztout', 'solotout']);
  g.act(2, { type: 'weiter' }); g.act(3, { type: 'weiter' }); nein(() => g.act(0, { type: 'spiel', art: 'wenz' })); g.act(0, { type: 'spiel', art: 'solo', farbe: 'E' });
});
test('Halten geht nur mit einem Blatt dafür; die Farbe beim Solo zählt nicht für den Rang', () => {
  const h = voll(['EO GO HO EU GU HU SU EA', 'E7 S7']), g = neu(h); g.act(0, { type: 'spiele' }); g.act(1, { type: 'hoeher', art: 'solo' }); assert.equal(g.optionen(0).halten, true);
  g.act(0, { type: 'halten' }); assert.ok(!g.optionen(1).hoeher.includes('solo'), 'ein anderes Solo ist nicht höher');
  const t = A4(); t.rules.tout = false; t.act(0, { type: 'spiele' }); t.act(1, { type: 'hoeher', art: 'solo' }); t.act(0, { type: 'halten' }); assert.deepEqual(t.optionen(1).hoeher, []); nein(() => t.act(1, { type: 'hoeher', art: 'wenztout' }));
});
test('Alle „Weiter“: neu geben, der Nächste ist Geber, das Spiel zählt nicht mit', () => {
  const g = A4(); for (const i of alle) g.act(i, { type: 'weiter' }); assert.equal(g.phase, 'zusammen'); g.tick(); assert.equal(g.geber, 0); assert.equal(g.turn, 1); assert.equal(g.nr, 1); assert.equal(g.verlauf.length, 0);
});

/* ---------- GERUFENE SAU ---------- */
test('Rufbar: Eichel, Laub, Schell, nie Herz, nicht die eigene Sau, mit einer Karte der Farbe außer Ober und Unter', () => {
  assert.deepEqual(R.rufbar(K('E7 G9 S8 H7 EO GO HO SO')), ['E', 'G', 'S']); assert.deepEqual(R.rufbar(K('EA E7 GO GU SX H7 H8 HK')), ['S']); assert.deepEqual(R.rufbar(K('EO EU GO GU SO SU HA H7')), []);
});
test('Geht keine Sau, ist das Sauspiel gesperrt', () => {
  const h = K('EO EU GO GU SO SU HA H7'); assert.ok(!R.moeglich(h, R.STANDARD).includes('sauspiel'));
  const g = neu([h.join(' ')]); g.act(0, { type: 'spiele' }); for (const i of [1, 2, 3]) g.act(i, { type: 'weiter' }); assert.ok(!g.view(0).wahl.includes('sauspiel')); for (const f of R.FARBEN) nein(() => g.act(0, { type: 'spiel', art: 'sauspiel', farbe: f }));
});
test('Wer die Sau hat, ist Partner; nur er weiß es, bis sie fällt', () => {
  const g = ansagen(neu(['E7 G8', 'S9', 'EA E8', 'EK S8']), 0, { art: 'sauspiel', farbe: 'E' }); assert.equal(g.partner, 2);
  assert.deepEqual(alle.map((i) => g.view(i).ichPartner), [false, false, true, false]); assert.deepEqual(alle.map((i) => g.view(i).partner), [null, null, null, null]);
  for (const i of [0, 1, 3]) assert.ok(!JSON.stringify(g.view(i)).includes('"EA"') || g.view(i).spiel.sau === 'EA'); g.act(0, { type: 'karte', karte: 'E7' }); pause(g);
  g.act(1, { type: 'karte', karte: w(R.erlaubt(g.haende[1], ['E7'], g.spiel, false)) }); nein(() => g.act(2, { type: 'karte', karte: 'E8' }), /gerufene Sau legen/); g.act(2, { type: 'karte', karte: 'EA' }); assert.deepEqual(alle.map((i) => g.view(i).partner), [2, 2, 2, 2]);
});
test('Beim ersten Anspielen der Farbe muss die Sau fallen, danach ist sie nicht mehr gebunden', () => {
  assert.deepEqual(R.erlaubt(K('EA EX E7 HO'), ['E9'], SAU, false), ['EA']); assert.deepEqual(R.erlaubt(K('EA EX E7 HO'), ['E9'], SAU, true), K('EA EX E7'));
  assert.deepEqual(R.erlaubt(K('EA EO E7'), ['H7'], SAU, false), ['EO'], 'Eichel-Ober ist Trumpf');
});
test('Selbst anspielen: mit drei Karten nur die Sau, mit vier darf er davonlaufen', () => {
  assert.deepEqual(R.erlaubt(K('EA EX E7 HO G7'), [], SAU, false), K('EA HO G7'), 'drei Karten'); assert.deepEqual(R.erlaubt(K('EA EX E8 E7 HO'), [], SAU, false), K('EA EX E8 E7 HO'), 'vier Karten');
  assert.deepEqual(R.erlaubt(K('EA EX E7 EO EU'), [], SAU, false), K('EA EO EU'), 'Ober und Unter zählen nicht mit'); assert.deepEqual(R.erlaubt(K('EA EX E7'), [], SAU, true), K('EA EX E7'), 'schon angespielt');
});
test('Davonlaufen im Spiel: danach ist die Sau eine normale Karte und der Partner bleibt geheim, bis sie fällt', () => {
  const g = ansagen(neu([K('EA EX E8 E7 G7 G8 S7 S8'), K('EK HO HU HA H7 GX G9 SX'), K('E9 EO GO SO H8 H9 GA SA'), K('GO EU GU SU HX HK GK S9').map((c) => (c === 'GO' ? 'SK' : c))]), 1, { art: 'sauspiel', farbe: 'E' });
  assert.equal(g.partner, 0); leg(g, 'E7 EK E9'); g.act(3, { type: 'karte', karte: 'SU' }); assert.equal(g.davon, true); assert.equal(g.gesucht, true); assert.equal(g.view(1).partner, null); g.tick();
  g.act(3, { type: 'karte', karte: 'EU' }); assert.ok(R.erlaubt(g.haende[0], ['EU'], g.spiel, g.gesucht).includes('EA'), 'jetzt darf sie geschmiert werden'); g.act(0, { type: 'karte', karte: 'EA' }); assert.equal(g.view(1).partner, 0);
});
test('Nicht abwerfen oder schmieren, solange nicht angespielt; außer als letzte Karte', () => {
  assert.deepEqual(R.erlaubt(K('EA E7 S7'), ['GK'], SAU, false), K('E7 S7')); assert.deepEqual(R.erlaubt(K('EA S7'), ['HO'], SAU, false), ['S7']); assert.deepEqual(R.erlaubt(['EA'], ['GK'], SAU, false), ['EA']); assert.deepEqual(R.erlaubt(K('EA E7 S7'), ['GK'], SAU, true), K('EA E7 S7'));
});

/* ---------- STICHE ---------- */
test('Trumpf bedienen, Farbe bedienen, Trümpfe zählen nie als Farbkarten', () => {
  assert.deepEqual(R.erlaubt(K('GO H7 EA S7'), ['SU'], SAU, true), K('GO H7')); assert.deepEqual(R.erlaubt(K('SO SU S7 HA'), ['SK'], SAU, false), ['S7']); assert.deepEqual(R.erlaubt(K('SO SU HA'), ['SK'], SAU, false), K('SO SU HA'));
});
test('Kein Zwang zu stechen oder zu übertrumpfen', () => { assert.deepEqual(R.erlaubt(K('EO G7 E7'), ['SA'], SAU, true), K('EO G7 E7')); assert.deepEqual(R.erlaubt(K('EO H7'), ['GO'], SAU, false), K('EO H7')); });
test('Höchster Trumpf gewinnt, sonst die höchste der angespielten Farbe; der Gewinner spielt aus', () => {
  assert.equal(R.gewinner(K('EA H7 EX E7'), SAU), 1); assert.equal(R.gewinner(K('SU HA EU GO'), SAU), 3); assert.equal(R.gewinner(K('E7 GA SA E8'), SAU), 3); assert.equal(R.gewinner(K('HA SU HX H7'), SAU), 1);
  const g = ansagen(neu([K('EA E7 G7 G8 S7 S8 H7 H8'), K('EK HO HU HA GO GX G9 SX'), K('E9 EO SO SU H9 GA SA S9'), K('EX E8 EU GU HX HK GK SK')]), 1, WENZ); leg(g, 'EA EK E9 EX'); assert.equal(g.gewinner, 0); g.tick(); assert.equal(g.turn, 0); assert.deepEqual(g.view(3).letzter.seat, 0);
});
test('Der Server lehnt falsche Karten mit Begründung ab', () => {
  const g = ansagen(neu([K('E7 E8 G7 G8 S7 S8 H7 H8'), K('EK HO HU HA GO GX G9 SX'), K('EA EO SO SU H9 GA SA S9'), K('EX E9 EU GU HX HK GK SK')]), 1, { art: 'sauspiel', farbe: 'E' });
  leg(g, 'E7'); pause(g); nein(() => g.act(1, { type: 'karte', karte: 'HO' }), /Eichel ist angespielt/); nein(() => g.act(2, { type: 'karte', karte: 'EA' }), /nicht dran/); nein(() => g.act(1, { type: 'karte', karte: 'EA' }), /hast du nicht/);
});

/* ---------- ERGEBNIS UND ABRECHNUNG ---------- */
test('Grenzen 60/61, Schneider 90/91 und 29/30/31, Schwarz ersetzt Schneider', () => {
  assert.equal(rechne(SAU, 61, 4).gewonnen, true); assert.equal(rechne(SAU, 60, 4).gewonnen, false);
  assert.equal(rechne(SAU, 90, 6).schneider, false); assert.equal(rechne(SAU, 91, 6).schneider, true);
  assert.equal(rechne(SAU, 30, 2).schneider, true, 'Gegner haben 90'); assert.equal(rechne(SAU, 31, 2).schneider, false, 'Gegner haben 89'); assert.equal(rechne(SAU, 29, 2).schneider, true);
  const s = rechne(SAU, 120, 8); assert.equal(s.schwarz, true); assert.equal(s.schneider, false); assert.equal(rechne(SAU, 0, 0).schwarz, true, 'auch die Gegner'); assert.equal(rechne(SAU, 120, 7).schwarz, false, 'ein Stich ohne Augen reicht dagegen');
});
test('Grundwerte: Sauspiel 1, Wenz 5, Solo 5, Schneider +1, Schwarz +2', () => {
  assert.deepEqual([rechne(SAU, 70, 5), rechne(SAU, 95, 7), rechne(SAU, 120, 8), rechne(WENZ, 70, 5), rechne(SOLO('S'), 70, 5), rechne(WENZ, 95, 7), rechne(SOLO('S'), 120, 8)].map((x) => x.betrag), [1, 2, 3, 5, 5, 6, 7]);
});
test('Sauspiel: jeder Verlierer zahlt an einen Gewinner. Allein: der Spieler gegen jeden', () => {
  assert.deepEqual(rechne(SAU, 70, 5).punkte, [1, 1, -1, -1]); assert.deepEqual(rechne(SAU, 50, 4).punkte, [-1, -1, 1, 1]); assert.deepEqual(rechne(WENZ, 70, 5).punkte, [15, -5, -5, -5]); assert.deepEqual(rechne(WENZ, 50, 3).punkte, [-15, 5, 5, 5]);
});
const lauf = (sp, a, b) => rechne(sp, 70, 5, { haende: [K(a), ['EA'], K(b), []].map((h, i) => (i === 1 && sp !== SAU ? [] : h)) });
test('Laufende Sauspiel: ab 3, höchstens 14, Spieler und Partner zusammen, lückenlos, auf beiden Seiten', () => {
  assert.equal(lauf(SAU, 'EO GO', '').lauf, 0); assert.equal(lauf(SAU, 'EO GO HO', '').lauf, 3); assert.equal(lauf(SAU, 'EO GO SO EU', '').lauf, 0, 'Lücke');
  assert.equal(rechne(SAU, 70, 5, { haende: [K('EO HO'), K('EA GO SO'), [], []] }).lauf, 4, 'zusammen'); assert.equal(lauf(SAU, R.truempfe(SAU).join(' '), '').lauf, 14);
  const x = rechne(SAU, 70, 5, { haende: [['E7'], ['EA'], K('EO HO'), K('GO SO')] }); assert.equal(x.lauf, 4); assert.equal(x.laufSeite, 'G'); assert.equal(x.betrag, 5); assert.deepEqual(x.punkte, [5, 5, -5, -5], 'zählen immer für den Gewinner');
});
test('Laufende Wenz ab 2 bis 4, Solo ab 3 bis 8', () => {
  assert.equal(lauf(WENZ, 'EU', '').lauf, 0); assert.equal(lauf(WENZ, 'EU GU', '').lauf, 2); assert.equal(lauf(WENZ, 'EU GU HU SU EO', '').lauf, 4); assert.equal(lauf(WENZ, '', 'EU GU HU').lauf, 3);
  assert.equal(lauf(SOLO('E'), 'EO GO', '').lauf, 0); assert.equal(lauf(SOLO('E'), 'EO GO HO', '').lauf, 3); assert.equal(rechne(SOLO('E'), 70, 5, { haende: [['E7'], K('EO GO HO SO EU GU HU SU'), K('EA EX EK'), []] }).lauf, 8, 'Gegner zusammen, höchstens 8');
});
test('Laufende gelten nach dem Austeilen, nicht nach dem Spielen', () => {
  const g = ansagen(neu([K('EO GO HO E7 G7 S7 H7 H8'), K('SO EU GX G8 G9 S8 S9 SK'), K('EA E8 E9 GU HU H9 HK SX'), K('EX EK SU HA HX GA GK SA')]), 0, { art: 'sauspiel', farbe: 'E' }); zuEnde(g); assert.equal(g.ergebnis.lauf, 3);
});
test('Tout: (Grundwert + Laufende) mal 2 ohne Schneider und Schwarz', () => {
  const x = rechne({ art: 'wenztout' }, 120, 8, { haende: [K('EU GU HU'), [], [], []] }); assert.equal(x.betrag, 16); assert.equal(x.schwarz || x.schneider, false); assert.deepEqual(x.punkte, [48, -16, -16, -16]); assert.equal(rechne({ art: 'solotout', farbe: 'E' }, 100, 7).betrag, 10);
});
test('Kontra mal 2, Retour mal 4, auch auf Schneider und Laufende', () => {
  const h = { haende: [K('EO GO HO'), ['EA'], [], []] }; assert.deepEqual([1, 2, 4].map((kontra) => rechne(SAU, 95, 7, { ...h, kontra }).betrag), [5, 10, 20]);
  assert.deepEqual(rechne(SAU, 95, 7, { ...h, kontra: 2 }).schritte.map((x) => x[1]), ['1', '+1', '+3', '×2']);
});
test('Laufende ausgeschaltet zählen nicht', () => { assert.equal(rechne(SAU, 70, 5, { haende: [K('EO GO HO'), ['EA'], [], []] }, { ...R.STANDARD, laufende: false }).betrag, 1); });

/* ---------- KONTRA ---------- */
const kon = (rules) => ansagen(neu([K('E7 E8 G7 G8 S7 S8 H7 H8'), K('EK HO HU HA GO GX G9 SX'), K('EA EO SO SU H9 GA SA S9'), K('EX E9 EU GU HX HK GK SK')], rules), 1, { art: 'sauspiel', farbe: 'E' });
test('Kontra nur von den Gegnern, solange höchstens die erste Karte liegt, mit kurzer Pause', () => {
  let g = kon(); nein(() => g.act(1, { type: 'kontra' }), /nur die Gegner/); nein(() => g.act(2, { type: 'kontra' }), /nur die Gegner/); assert.deepEqual(alle.map((i) => g.view(i).darfKontra), [true, false, false, true]);
  leg(g, 'E7'); assert.equal(g.phase, 'pause'); nein(() => g.act(1, { type: 'karte', karte: 'EK' }), /Kurz warten/); g.act(3, { type: 'kontra' }); assert.equal(g.kontra, 3); nein(() => g.act(0, { type: 'kontra' }), /schon gegeben/);
  g = kon(); leg(g, 'E7 EK'); nein(() => g.act(3, { type: 'kontra' }), /zu spät/);
});
test('Retour nur vom Spieler und vor der zweiten Karte', () => {
  let g = kon(); nein(() => g.act(1, { type: 'retour' }), /nach einem Kontra/); g.act(0, { type: 'kontra' }); nein(() => g.act(2, { type: 'retour' }), /nur der Spieler|Retour gibt/); leg(g, 'E7'); assert.equal(g.phase, 'pause', 'noch Zeit für Retour'); g.act(1, { type: 'retour' }); assert.equal(g.phase, 'spiel'); assert.equal(g.turn, 1); zuEnde(g); assert.equal(g.ergebnis.kontra, 4);
  g = kon(); g.act(0, { type: 'kontra' }); leg(g, 'E7 EK'); nein(() => g.act(1, { type: 'retour' })); g = kon(); leg(g, 'E7'); g.act(0, { type: 'kontra' }); g.act(1, { type: 'passt' }); assert.equal(g.turn, 1); zuEnde(g); assert.equal(g.ergebnis.kontra, 2);
});
test('Kontra ausgeschaltet: keine Pause und kein Kontra', () => { const g = kon({ kontra: false }); nein(() => g.act(0, { type: 'kontra' }), /ausgeschaltet/); leg(g, 'E7'); assert.equal(g.phase, 'spiel'); });

/* ---------- RAMSCH ---------- */
const ram = (augen, stiche, stichkarten = [[], [], [], []]) => R.ramschAbrechnen({ augen, stiche, stichkarten });
test('Ramsch nur wenn eingeschaltet: jeder für sich, Trumpf wie beim Sauspiel, kein Kontra', () => {
  const g = neu(['EO GO', 'HO'], { weiter: 'ramsch' }); for (const i of alle) g.act(i, { type: 'weiter' }); assert.equal(g.phase, 'spiel'); assert.equal(g.spiel.art, 'ramsch'); assert.equal(g.spieler, null); assert.equal(g.turn, 0); assert.deepEqual(R.truempfe(g.spiel), R.truempfe(SAU));
  nein(() => g.act(0, { type: 'kontra' })); g.act(0, { type: 'karte', karte: 'EO' }); assert.equal(g.phase, 'spiel', 'keine Kontra-Pause'); zuEnde(g); assert.equal(g.ergebnis.punkte.reduce((a, b) => a + b), 0); assert.equal(g.nr, 1); assert.equal(g.verlauf.length, 1);
});
test('Ramsch: meiste Augen zahlt jedem 1, Jungfrau verdoppelt', () => {
  assert.deepEqual(ram([50, 30, 20, 20], [3, 2, 2, 1]).punkte, [-3, 1, 1, 1]); assert.deepEqual(ram([50, 40, 30, 0], [3, 3, 2, 0]).punkte, [-6, 2, 2, 2]); assert.deepEqual(ram([70, 50, 0, 0], [5, 3, 0, 0]).punkte, [-12, 4, 4, 4]);
  assert.equal(ram([60, 40, 20, 0], [3, 3, 1, 1]).betrag, 1, 'ein Stich ohne Augen ist keine Jungfrau');
});
test('Ramsch Gleichstand: mehr Stiche, dann mehr Trümpfe, dann höchster Trumpf, sonst zahlt niemand', () => {
  assert.equal(ram([40, 40, 20, 20], [2, 3, 2, 1]).verlierer, 1); assert.equal(ram([40, 40, 20, 20], [3, 3, 1, 1], [K('H7 EA'), K('H8 HO'), [], []]).verlierer, 1); assert.equal(ram([40, 40, 20, 20], [3, 3, 1, 1], [K('GO H7'), K('HO SO'), [], []]).verlierer, 0);
  const x = ram([40, 40, 20, 20], [3, 3, 1, 1], [['EA'], ['GA'], K('EO'), []]); assert.equal(x.verlierer, null); assert.deepEqual(x.punkte, [0, 0, 0, 0]);
  assert.equal(ram([40, 40, 40, 0], [2, 3, 3, 0], [[], K('H7'), K('H8 H9'), []]).verlierer, 2, 'zu dritt');
});
test('Ramsch Durchmarsch: alle acht Stiche gewinnen, 7 von jedem', () => { assert.deepEqual(ram([0, 120, 0, 0], [0, 8, 0, 0]).punkte, [-7, 21, -7, -7]); assert.equal(ram([0, 120, 0, 0], [0, 7, 1, 0]).verlierer, 1); });

/* ---------- EINSTELLUNGEN UND PARTIE ---------- */
test('Einstellungen: Standard und ungültige Werte', () => {
  assert.deepEqual(R.STANDARD, { weiter: 'neu', kontra: true, laufende: true, tout: true, geier: true, farbwenz: true, farbgeier: true, spiele: 16 }); assert.deepEqual(R.pruefen({ spiele: 5, tout: 'ja', weiter: 'x' }), R.STANDARD); assert.deepEqual(R.SCHALTER.at(-1).werte.map(([x]) => x), [16, 8, 32, 0]);
  assert.ok(!R.moeglich(K('E7 G7 S7 H7'), R.pruefen({ tout: false })).some((a) => a.endsWith('tout')));
});
test('Augen und fremde Karten bleiben bis zum Ende geheim', () => {
  for (let k = 0; k < 40; k++) {
    const g = ansagen(neu(voll(['E7 G7 S7'], [K('EA GA SA')])), 0, { art: w(['wenz', 'solo', 'sauspiel']), farbe: w(R.rufbar(K('E7 G7 S7'))) });
    while (g.phase !== 'spielende') {
      for (const i of alle) { const v = g.view(i), t = JSON.stringify(v), offen = new Set([...g.haende[i], ...g.stich.map((x) => x.karte), ...(g.letzter ? g.letzter.stich.map((x) => x.karte) : []), g.spiel.sau]); for (const c of t.match(/"[EGHS][AXKOU987]"/g) || []) assert.ok(offen.has(c.slice(1, 3)), 'fremde Karte'); assert.ok(!t.includes('augen')); assert.equal(v.partner == null, !g.partnerBekannt); }
      if (g.timer) g.tick(); else g.act(g.turn, { type: 'karte', karte: w(R.erlaubt(g.haende[g.turn], g.stich.map((x) => x.karte), g.spiel, g.gesucht)) });
    }
    assert.equal(g.view(0).ergebnis.augenS + g.view(0).ergebnis.augenG, 120);
  }
});
test('Speichern und Laden mitten im Spiel ändert nichts', () => { const g = kon(); leg(g, 'E7'); const h = Game.fromJSON(JSON.parse(JSON.stringify(g))); assert.deepEqual(h.view(2), g.view(2)); h.act(3, { type: 'kontra' }); zuEnde(h); assert.equal(h.phase, 'spielende'); });
test('Erklärungen und Sortierung passen zum Spiel', () => {
  assert.deepEqual(R.sortieren(K('E7 HA EO SU GA'), SAU), K('EO SU HA E7 GA')); assert.deepEqual(R.sortieren(K('E7 HA EO SU GA'), WENZ), K('SU EO E7 GA HA'));
  assert.match(R.warum(K('EA H7 EX E7'), SAU), /Herz-Sieben ist Trumpf und sticht Eichel/); assert.match(R.warum(K('E7 GA SA E8'), SAU), /Kein Trumpf im Stich, Eichel-Acht ist die höchste Karte in Eichel/); assert.match(R.warum(K('SU HA EU GO'), SAU), /Laub-Ober ist der höchste Trumpf/);
});

/* ---------- ZWEITE PRÜFUNG ---------- */
test('10.000 Zufallsspiele: beide Prüfungen stimmen überein, immer 120 Augen, Punkte immer 0', { timeout: 300000 }, () => {
  const ANZAHL = 10000, zahl = {}; let gespielt = 0, sau = 0, davon = 0;
  while (gespielt < ANZAHL) {
    const rules = { weiter: w(['neu', 'ramsch']), kontra: w([true, true, false]), laufende: w([true, true, false]), tout: w([true, false]), geier: w([true, false]), farbwenz: w([true, false]), farbgeier: w([true, false]), spiele: 0 };
    let haende; if (gespielt % 50 === 0) { const s = K('EO GO HO SO EU GU HU SU'), r = R.DECK.filter((c) => !s.includes(c)).sort(() => Math.random() - 0.5); haende = [r.slice(0, 8), r.slice(8, 16), s, r.slice(16)]; }
    const g = new Game({ rules, haende }), start = g.haende.map((h) => h.slice()), stiche = []; let gesucht = false; const nurRamsch = rules.weiter === 'ramsch' && Math.random() < 0.3;
    while (!['spielende', 'zusammen'].includes(g.phase)) {
      if (g.spiel && g.stichNr === 1 && Math.random() < 0.3) for (const i of alle) { if (g.darfKontra(i) && Math.random() < 0.3) g.act(i, { type: 'kontra' }); else if (g.darfRetour(i) && Math.random() < 0.4) g.act(i, { type: 'retour' }); }
      if (g.timer) { g.tick(); continue; }
      const s = g.turn, h = g.haende[s];
      if (g.phase === 'ansage') { const o = g.optionen(s), l = Object.keys(o).filter((x) => o[x] && x !== 'hoeher').map((type) => ({ type })); if (o.hoeher && Math.random() < 0.15) for (const art of o.hoeher) l.push({ type: 'hoeher', art }); g.act(s, nurRamsch ? { type: 'weiter' } : w(l)); continue; }
      if (g.phase === 'wahl') { const l = g.view(s).wahl, art = l.includes('sauspiel') && Math.random() < 0.6 ? 'sauspiel' : w(l); g.act(s, { type: 'spiel', art, farbe: w(art === 'sauspiel' ? R.rufbar(h) : R.ARTEN[art].trumpf === 'wahl' ? R.soloFarben(h, art) : ['E']) }); continue; }
      const liegt = g.stich.map((x) => x.karte), a = R.erlaubt(h, liegt, g.spiel, g.gesucht), b = Kontrolle.erlaubt(h, liegt, g.spiel, gesucht);
      assert.deepEqual(sortiert(a), sortiert(b), JSON.stringify([h, liegt, g.spiel, gesucht])); assert.ok(a.length);
      for (const c of h) if (!a.includes(c)) { nein(() => g.act(s, { type: 'karte', karte: c })); break; }
      g.act(s, { type: 'karte', karte: w(a) });
      if (g.phase === 'stichende') { const k = g.stich.map((x) => x.karte), i = Kontrolle.gewinner(k, g.spiel); assert.equal(g.gewinner, g.stich[i].seat, JSON.stringify([k, g.spiel])); stiche.push({ seat: g.stich[i].seat, karten: k }); if (g.spiel.sau && k[0][0] === g.spiel.sau[0] && k[0][1] !== 'O' && k[0][1] !== 'U') gesucht = true; }
    }
    if (g.phase === 'zusammen') continue;
    gespielt++; zahl[g.spiel.art] = (zahl[g.spiel.art] || 0) + 1; if (g.davon) davon++;
    const p = g.ergebnis.punkte; assert.equal(p.reduce((a, b) => a + b), 0); assert.deepEqual(g.stand, p);
    if (g.spiel.art === 'sie') { assert.equal(g.ergebnis.betrag, rules.laufende ? 52 : 20); continue; }
    assert.equal(g.ergebnis.augen.reduce((a, b) => a + b), 120); assert.equal(stiche.length, 8); assert.equal(Kontrolle.zaehle(stiche.flatMap((s) => s.karten)), 120);
    assert.deepEqual(p, Kontrolle.abrechnung({ sp: g.spiel, spieler: g.spieler, haende: start, stiche, kontra: g.kontra != null, retour: g.retour }, rules).map((x) => x + 0), JSON.stringify([g.spiel, g.ergebnis, start]));
    if (g.spiel.sau) sau++;
  }
  for (const a of ['geier', 'farbwenz', 'farbgeier', 'sauspiel', 'wenz', 'solo', 'wenztout', 'solotout', 'sie', 'ramsch']) assert.ok(zahl[a] > 50, `${a} zu selten: ${JSON.stringify(zahl)}`); assert.ok(davon > 5, 'Davonlaufen kam vor');
  console.log('# Zufallsspiele', JSON.stringify(zahl), 'davongelaufen', davon);
});
