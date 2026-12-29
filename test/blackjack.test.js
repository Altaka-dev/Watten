'use strict';
const test = require('node:test');
const assert = require('node:assert');
const R = require('../public/blackjack-regeln');
const { Tisch, ZEIT, PAUSE_RUNDEN } = require('../blackjack/engine');
const { simuliere, auswerten } = require('../blackjack/simulation');
const { RuleError } = require('../engine');
const K = (s) => s.split(' ').filter(Boolean), w = (l) => l[Math.floor(Math.random() * l.length)];
const nein = (f, text) => assert.throws(f, (e) => e instanceof RuleError && (!text || text.test(e.message)));

/** Fremde Rechnung zur Gegenprobe: benutzt nichts aus der Regel-Datei. */
const W = { X: 10, B: 10, D: 10, K: 10, A: 1 };
function best(k) { const s = k.reduce((x, c) => x + (W[c[1]] || +c[1]), 0); return k.some((c) => c[1] === 'A') && s + 10 <= 21 ? s + 10 : s; }
function kontrolle(s, bank, rules) { // Chips zurück an den Spieler
  const b = best(bank), bj = bank.length === 2 && b === 21; let zurueck = 0;
  if (bj) {
    const einsaetze = s.haende.reduce((x, h) => x + h.e, 0), tot = s.haende.filter((h) => best(h.k) > 21).reduce((x, h) => x + h.e, 0);
    zurueck = s.haende.length === 1 && !s.geteilt && s.haende[0].k.length === 2 && best(s.haende[0].k) === 21 ? einsaetze : einsaetze - Math.max(tot, s.grund);
    return zurueck + 3 * s.v;
  }
  for (const h of s.haende) {
    const p = best(h.k);
    if (h.weg) zurueck += h.e / 2; else if (p > 21) continue; else if (h.k.length === 2 && p === 21 && !s.geteilt) zurueck += rules.blackjack === '3:2' ? 2.5 * h.e : 2 * h.e; else if (b > 21 || p > b) zurueck += 2 * h.e; else if (p === b) zurueck += h.e;
  }
  return zurueck;
}

/* ---------- Tisch mit festen Karten ---------- */
let zeit = 1000;
/** Ein Spieler oder mehrere, danach die Karten in der Reihenfolge, wie sie vom Stapel kommen: je 1, Bank, je 1, dann alles Weitere. */
function tisch(karten, { rules, leute = ['a'], chips } = {}) {
  const t = new Tisch({ rules, stapel: [...K(karten), ...Array(300).fill('K2')], uhr: () => zeit });
  for (const id of leute) { const s = t.kommen({ id, name: id.toUpperCase(), schluessel: id }); if (chips) s.chips = s.bekommen = chips; }
  return t;
}
const spiel = (karten, zuege = '', o = {}) => { const t = tisch(karten, o); t.setzen('a', o.einsatz || 100, true); if (t.phase === 'versicherung') t.versichern('a', !!o.versichert); for (const z of K(zuege)) t.zug('a', { z: 'ziehen', h: 'halten', v: 'verdoppeln', t: 'teilen', a: 'aufgeben' }[z]); return t; };
const erg = (t) => { assert.equal(t.phase, 'abrechnung', 'Runde ist fertig'); return t.finde('a').ergebnis; };
/** Prüft: Netto stimmt, und die Chips haben sich genau darum verändert. */
const netto = (t, soll, art) => { const e = erg(t), s = t.finde('a'); assert.equal(e.netto, soll); assert.equal(t.gewinn(s), soll); assert.equal(s.chips, s.bekommen + soll); if (art) assert.deepEqual(e.haende.map((h) => h.art), K(art)); return t; };

test('Karten: 52 je Spiel, 6 Spiele, Werte, Dateinamen für eigene Bilder', () => {
  assert.equal(new Set(R.DECK).size, 52); assert.equal(R.DECKS * 52, 312); assert.equal(R.MISCHEN_AB, 78);
  assert.deepEqual(['K2', 'P9', 'HX', 'RB', 'KD', 'PK', 'HA'].map(R.kartenwert), [2, 9, 10, 10, 10, 10, 11]);
  assert.deepEqual(['K2', 'PX', 'HB', 'RD', 'KK', 'PA'].map(R.datei), ['kreuz-2', 'pik-10', 'herz-bube', 'karo-dame', 'kreuz-koenig', 'pik-ass']);
});
test('Werte: mehrere Asse, weiche und harte Hände', () => {
  for (const [k, s, weich, text] of [['HA', 11, true, '1 / 11'], ['HA PA', 12, true, '2 / 12'], ['HA PA KA', 13, true, '3 / 13'], ['HA H6', 17, true, '7 / 17'], ['HA H6 KK', 17, false, '17'], ['HA PA K9', 21, true, '21'], ['HA PA KK P9', 21, false, '21'], ['HA KK', 21, true, '21'], ['HK PD K2', 22, false, '22'], ['HA PA KA RA KK P8', 22, false, '22']]) {
    assert.deepEqual(R.wert(K(k)), { summe: s, weich }, k); assert.equal(R.punkte(K(k)), text, k); assert.equal(best(K(k)), s, k);
  }
  assert.ok(R.istBlackjack(K('HA KK'))); assert.ok(!R.istBlackjack(K('H7 K7 P7')));
});
test('Bank: zieht bis 16, hält ab 17, auch bei weicher 17; mit Einstellung zieht sie dort', () => {
  const z = { ...R.STANDARD, weich17: 'zieht' };
  assert.deepEqual(['HK K6', 'HK K7', 'HA K6', 'HA K7', 'HA K6 KK'].map((k) => [R.bankZieht(K(k), R.STANDARD), R.bankZieht(K(k), z)]), [[true, true], [false, false], [false, true], [false, false], [false, false]]);
  netto(spiel('HK H6 K8 PA', 'h'), 100, 'gewonnen'); // Bank 17 weich hält, 18 gewinnt
  const t = netto(spiel('HK H6 K8 PA K4', 'h', { rules: { weich17: 'zieht' } }), -100, 'verloren'); assert.deepEqual(t.bank, K('H6 PA K4'));
});
test('Zwei offene Karten für den Spieler, eine für die Bank; die zweite kommt erst am Schluss', () => {
  const t = tisch('HK H6 K8 PA'); t.setzen('a', 50, true); assert.deepEqual(t.bank, ['H6']); assert.deepEqual(t.finde('a').haende[0].karten, K('HK K8')); assert.equal(t.view('a').bank.length, 1); assert.ok(!JSON.stringify(t.view('a')).includes('PA')); assert.ok(!('stapel' in t.view('a')));
});
test('Blackjack zahlt 3:2 oder 1:1, schlägt jede 21, gegen Blackjack Einsatz zurück', () => {
  netto(spiel('HA H9 KK'), 150, 'blackjack'); netto(spiel('HA H9 KK', '', { einsatz: 10 }), 15); netto(spiel('HA H9 KK', '', { rules: { blackjack: '1:1' } }), 100);
  const t = netto(spiel('HA HK KK P5 K6'), 150, 'blackjack'); assert.deepEqual(t.bank, K('HK P5'), 'zweite Karte ja, danach nicht weiterziehen');
  netto(spiel('HA HK KK PA'), 0, 'gleich');
  assert.deepEqual(spiel('HA H9 KK').bank, ['H9'], 'Bank kann keinen Blackjack bekommen, also keine Karte');
  netto(spiel('H7 HK K7 P7 PA', 'z'), -100, 'bankblackjack'); // 21 aus drei Karten verliert gegen Blackjack
});
test('21 geht automatisch weiter, Gleichstand, verloren, Bank überkauft', () => {
  netto(spiel('H5 HK K6 KK PK', 'z'), 100, 'gewonnen'); netto(spiel('HK HK KK PK', 'h'), 0, 'gleich'); netto(spiel('HK HK K9 PK', 'h'), -100, 'verloren'); netto(spiel('HK HK K2 P6 KK', 'h'), 100, 'gewonnen');
});
test('Überkauft ist sofort verloren, auch wenn die Bank später überkauft', () => {
  const t = tisch('HK HK HK K6 KK K5 KB P6 KD', { leute: ['a', 'b'] }); t.setzen('a', 100, true); t.setzen('b', 100, true); // a: K 6, b: K K, Bank K
  assert.deepEqual(t.finde('a').haende[0].karten, K('HK K6')); t.zug('a', 'ziehen'); assert.equal(t.finde('a').haende[0].karten.length, 3);
  const u = tisch('HK HK H6 K6 KK KB KB KD', { leute: ['a', 'b'] }); u.setzen('a', 100, true); u.setzen('b', 100, true); u.zug('a', 'ziehen'); assert.equal(u.finde('a').haende[0].ueberkauft, true); u.zug('b', 'halten');
  assert.ok(best(u.bank) > 21); assert.equal(u.finde('a').ergebnis.netto, -100); assert.equal(u.finde('b').ergebnis.netto, 100);
});
test('Alle überkauft: Bank zieht nicht', () => { const t = netto(spiel('HK HK K6 KD', 'z'), -100, 'ueberkauft'); assert.deepEqual(t.bank, ['HK']); });
test('Verdoppeln: genau eine Karte, nur mit den ersten zwei, Chips müssen reichen', () => {
  netto(spiel('H5 H6 K6 KK PK KD', 'v'), 200, 'gewonnen'); netto(spiel('H5 H6 K6 K2 PK PA', 'v'), -200, 'verloren');
  const t = spiel('H5 H6 K2 K2', 'z'); nein(() => t.zug('a', 'verdoppeln'), /Verdoppeln/);
  const arm = spiel('H5 H6 K6', '', { chips: 150 }); assert.ok(!arm.view('a').zuege.includes('verdoppeln')); nein(() => arm.zug('a', 'verdoppeln')); assert.ok(spiel('H5 H6 K6', '', { chips: 200 }).view('a').zuege.includes('verdoppeln'));
  netto(spiel('HK H6 K6 KK', 'v'), -200, 'ueberkauft');
});
test('Teilen: gleicher Wert reicht, zweiter Einsatz, 21 nach dem Teilen ist kein Blackjack', () => {
  const t = spiel('HK H9 KX PA H5', 't'); assert.deepEqual(t.finde('a').haende.map((h) => h.karten), [K('HK PA'), K('KX H5')]); assert.equal(t.finde('a').chips, 800);
  assert.equal(t.finde('a').handNr, 1, '21 geht von selbst weiter'); t.zug('a', 'halten'); netto(t, erg(t).netto); assert.equal(erg(t).haende[0].art, 'gewonnen'); assert.equal(erg(t).haende[0].netto, 100, '1:1, nicht 3:2');
  assert.ok(!spiel('HK H9 K9').view('a').zuege.includes('teilen')); assert.ok(!spiel('H8 H9 K8', '', { chips: 190 }).view('a').zuege.includes('teilen'));
});
test('Geteilte Asse: je genau eine Karte, nur einmal, kein Verdoppeln', () => {
  const t = spiel('HA H9 KA PA KK HK', 't'); assert.equal(t.phase, 'abrechnung'); assert.deepEqual(t.finde('a').haende.map((h) => h.karten.length), [2, 2]); assert.deepEqual(t.finde('a').ergebnis.haende.map((h) => h.art), ['verloren', 'gewonnen']); assert.equal(t.finde('a').blackjacks, 0);
});
test('Höchstens vier Hände, Verdoppeln nach dem Teilen', () => {
  const t = spiel('H8 H6 K8 P8 R8 H8 H3', 't t'); assert.equal(t.finde('a').haende.length, 3); t.zug('a', 'teilen'); assert.equal(t.finde('a').haende.length, 4);
  while (t.phase === 'zuege') { const h = t.finde('a').haende[t.finde('a').handNr]; assert.ok(!t.view('a').zuege.includes('teilen')); if (h.karten.length === 2 && best(h.karten) <= 11) { t.zug('a', 'verdoppeln'); assert.equal(h.einsatz || h.gesetzt, 200); } else t.zug('a', 'halten'); }
  assert.ok(erg(t).einsaetze.includes(200)); netto(t, erg(t).netto);
});
test('Versicherung mit und ohne Blackjack, nur beim Ass, nur wenn die Chips reichen', () => {
  netto(spiel('HK HA K9 PK', '', { versichert: true }).phase === 'zuege' ? spiel('HK HA K9 PK', 'h', { versichert: true }) : null, 0); // −100 + 100
  netto(spiel('HK HA K9 P5 P5', 'h', { versichert: true }), -150); netto(spiel('HA HA KK PK', '', { versichert: true }), 100); netto(spiel('HA HA KK P5', '', { versichert: true }), 100); // 150 − 50
  netto(spiel('HK HA K6 KK KK', 'z', { versichert: true }), 0); // überkauft, Bank zieht trotzdem noch wegen der Versicherung: hier Blackjack
  const zu = tisch('HK HA K9', { chips: 140 }); zu.setzen('a', 100, true); assert.equal(zu.phase, 'zuege', 'zu wenig Chips: keine Frage');
  const aus = tisch('HK HA K9', { rules: { versicherung: false } }); aus.setzen('a', 100, true); assert.equal(aus.phase, 'zuege'); const k = tisch('HK HK K9'); k.setzen('a', 100, true); nein(() => k.versichern('a', true));
  const klein = netto(spiel('HK HA K9 P5 P5', 'h', { versichert: true, einsatz: 10 }), -15); assert.ok(Number.isInteger(klein.finde('a').chips));
  const zeitab = tisch('HK HA K9'); zeitab.setzen('a', 100, true); assert.equal(zeitab.phase, 'versicherung'); zeit += 60000; zeitab.tick(); assert.equal(zeitab.phase, 'zuege'); assert.equal(zeitab.finde('a').versicherung, 0);
});
test('Bank-Blackjack nach Verdoppeln und Teilen: nur der erste Einsatz ist weg, außer eine Hand war über 21', () => {
  netto(spiel('H5 HK K6 K2 PA', 'v'), -100, 'bankblackjack'); netto(spiel('HK HK K6 K9 PA', 'v'), -200, 'ueberkauft');
  netto(spiel('H8 HK K8 KK PK PA', 't h h'), -100, 'bankblackjack bankblackjack');
  netto(spiel('H8 HK K8 KK PK PK PA', 't z h'), -100, 'ueberkauft bankblackjack'); // die überkaufte Hand ist der verlorene Einsatz, die andere kommt zurück
  netto(spiel('H8 HK K8 KK PK PK PD PA', 't z z'), -200, 'ueberkauft ueberkauft');
});
test('Aufgeben: nur eingeschaltet, nur als erster Zug, halber Einsatz zurück, bei Bank-Blackjack alles weg', () => {
  const an = { rules: { aufgeben: true } }; assert.ok(!spiel('HK HK K6').view('a').zuege.includes('aufgeben'));
  netto(spiel('HK HK K6 K5', 'a', an), -50, 'aufgegeben'); netto(spiel('HK HK K6 KA', 'a', an), -100, 'bankblackjack'); netto(spiel('HK H9 K6', 'a', { ...an, einsatz: 10 }), -5); assert.deepEqual(spiel('HK H9 K6', 'a', an).bank, ['H9']);
  const t = spiel('HK HK K2 K2', 'z', an); nein(() => t.zug('a', 'aufgeben'), /erster Zug/); const g = spiel('H8 HK K8 K2 K2', 't', an); assert.ok(!g.view('a').zuege.includes('aufgeben'));
});
test('Einsätze: ab 10 in Zehnerschritten, nach oben alles, was da ist, Nachholen erst unter 10', () => {
  const t = tisch(''); for (const n of [5, 15, 1010, -10, 10.5, NaN, '50', null]) nein(() => t.setzen('a', n, true)); nein(() => t.setzen('a', 0, true)); nein(() => t.nachholen('a'), /weniger als 10/);
  const s = t.finde('a'); t.setzen('a', 1000, false); assert.equal(s.chips, 0, 'alles setzen geht'); t.setzen('a', 0, false); s.chips = 5000005; t.setzen('a', 5000000, false); assert.equal(s.chips, 5); t.setzen('a', 0, false); assert.equal(R.maxEinsatz(5e15), 1e12); s.chips = 25; nein(() => t.setzen('a', 30, false), /10 bis 20/); t.setzen('a', 20, false); assert.equal(s.chips, 5); nein(() => t.nachholen('a')); t.setzen('a', 0, false); assert.equal(s.chips, 25); s.chips = 5; s.bekommen = 1000; t.nachholen('a'); assert.equal(s.chips, 1005); assert.equal(t.gewinn(s), -995, 'Nachholen bringt keinen Vorteil');
});
test('Alles gesetzt: kein Verdoppeln, Teilen oder Versichern mehr; große Beträge gehen genau auf', () => {
  const alles = (st, chips = 1000) => { const t = tisch(st); t.finde('a').chips = chips; t.finde('a').bekommen = chips; t.setzen('a', chips, true); return t; };
  const t = alles('H8 HK K8 K2'); assert.deepEqual(t.view('a').zuege, ['ziehen', 'halten']); nein(() => t.zug('a', 'verdoppeln')); nein(() => t.zug('a', 'teilen'));
  const g = alles('HA HK KK K9 K8', 123456780); assert.equal(g.phase, 'abrechnung'); assert.equal(g.finde('a').chips, 123456780 * 2.5); assert.equal(g.finde('a').ergebnis.netto, 185185170);
});
test('Mischen, wenn drei Viertel weg sind; leerer Stapel mitten in der Runde', () => {
  const t = new Tisch({ uhr: () => zeit }); t.kommen({ id: 'a', name: 'A', schluessel: 'a' }); let gemischt = 0; const da = () => t.stapel.length + t.ablage.length + t.bank.length + t.finde('a').haende.flatMap((h) => h.karten).length;
  for (let i = 0; i < 200; i++) { const vorher = t.stapel.length; t.finde('a').chips = 1000; t.setzen('a', 10, true); if (t.takeEvents().some((e) => e.t === 'mischen')) { gemischt++; assert.ok(vorher <= 78); } else assert.ok(vorher > 78); if (t.phase === 'versicherung') t.versichern('a', false); while (t.phase === 'zuege') t.zug('a', 'halten'); assert.equal(da(), 312); t.neueRunde(); }
  assert.ok(gemischt >= 3);
  t.ablage.push(...t.stapel.splice(0, t.stapel.length - 79)); t.finde('a').chips = 1000; t.setzen('a', 10, true); t.ablage.push(...t.stapel.splice(0)); if (t.phase === 'versicherung') t.versichern('a', false); if (t.phase === 'zuege') { t.takeEvents(); t.zug('a', 'ziehen'); assert.ok(t.takeEvents().some((e) => e.t === 'mischen')); } assert.equal(da(), 312);
});
test('Uhren: 15 Sekunden ab dem Ersten, 20 Sekunden je Zug, dann wird gehalten', () => {
  const t = tisch('HK HK H6 K6 K5 KB', { leute: ['a', 'b', 'c'] }); assert.equal(t.naechsteUhr(), null, 'setzt niemand, wartet der Tisch'); t.setzen('a', 50, true); assert.equal(t.naechsteUhr() - zeit, ZEIT.setzen); t.setzen('b', 20, false);
  zeit += ZEIT.setzen; t.tick(); assert.equal(t.phase, 'zuege'); assert.deepEqual(t.dabei, ['a', 'b'], 'hingelegte Chips zählen, wer nichts setzt, fehlt'); assert.equal(t.finde('c').ohne, 1);
  assert.equal(t.finde('a').handNr, 0); assert.equal(t.finde('b').handNr, null, 'reihum'); nein(() => t.zug('b', 'halten'), /nicht dran/); t.takeEvents(); zeit += 60000; t.tick(); assert.equal(t.finde('a').handNr, null); assert.equal(t.finde('b').handNr, 0); zeit += 60000; t.tick(); assert.equal(t.phase, 'abrechnung'); zeit += 60000; t.tick(); assert.equal(t.phase, 'setzen');
});
test('Alle gleichzeitig: jeder zieht unabhängig, Änderung gilt erst ab der nächsten Runde', () => {
  const t = tisch('HK HK H6 K6 K5 KB K2 K2', { leute: ['a', 'b'] }); t.setzen('a', 10, true); t.einstellen({ gleichzeitig: true }); t.setzen('b', 10, true); assert.equal(t.finde('a').handNr, 0); assert.equal(t.finde('b').handNr, 0); t.einstellen({ aufgeben: true }); assert.equal(t.rules.aufgeben, false); t.zug('b', 'halten'); t.zug('a', 'halten'); t.neueRunde(); assert.equal(t.rules.aufgeben, false); t.setzen('a', 10, true); t.setzen('b', 10, true); assert.equal(t.rules.aufgeben, true); assert.equal(t.rules.gleichzeitig, false);
});

/* ---------- Tipp-Hilfe: jede Zeile aus dem Auftrag, ausgeschrieben ---------- */
test('Tipp-Hilfe: ganze Tabelle', () => {
  const B = ['2', '3', '4', '5', '6', '7', '8', '9', 'X', 'A'], alle = ['ziehen', 'halten', 'verdoppeln', 'teilen'], T = (k, erw, kann = alle) => B.forEach((b, i) => { const t = R.tipp(K(k), 'P' + b, kann); assert.equal(t.zug[0], erw[i], `${k} gegen ${b}`); assert.ok(t.grund.length > 10 && t.grund.length < 130, t.grund); });
  const o = alle.slice(0, 3), arm = alle.slice(0, 2);
  // gegen      23456789XA   z ziehen, h halten, v verdoppeln, t teilen
  T('H5 K3', 'zzzzzzzzzz', o); T('H5 K4', 'zvvvvzzzzz', o); T('H6 K4', 'vvvvvvvvzz', o); T('H6 K5', 'vvvvvvvvvz', o); T('H7 K5', 'zzhhhzzzzz', o); T('HK K3', 'hhhhhzzzzz', o); T('HK K6', 'hhhhhzzzzz', o); T('HK K7', 'hhhhhhhhhh', o); T('HK K9', 'hhhhhhhhhh', o);
  T('HA K2', 'zzzvvzzzzz', o); T('HA K3', 'zzzvvzzzzz', o); T('HA K4', 'zzvvvzzzzz', o); T('HA K5', 'zzvvvzzzzz', o); T('HA K6', 'zvvvvzzzzz', o); T('HA K7', 'hvvvvhhzzz', o); T('HA K8', 'hhhhhhhhhh', o); T('HA K9', 'hhhhhhhhhh', o);
  T('HA KA', 'tttttttttt'); T('H8 K8', 'tttttttttt'); for (const p of ['2', '3', '7']) T(`H${p} K${p}`, p === '7' ? 'ttttttzzzz' : 'ttttttzzzz'); T('H4 K4', 'zzzttzzzzz'); T('H6 K6', 'tttttzzzzz'); T('H9 K9', 'ttttthtthh'); T('HK KX', 'hhhhhhhhhh'); T('H5 K5', 'vvvvvvvvzz');
  T('H5 K4', 'zzzzzzzzzz', arm); T('HA K7', 'hhhhhhhzzz', arm); T('H6 K5', 'zzzzzzzzzz', arm); T('H8 K8', 'hhhhhzzzzz', arm); T('HA KA', 'zzzzzzzzzz', arm); T('H7 K2 P2', 'zzzzzzzzzz', arm);
  assert.ok(R.tippGilt(R.STANDARD) && R.tippGilt(R.pruefen({ gleichzeitig: true })) && !R.tippGilt(R.pruefen({ aufgeben: true })));
});

/* ---------- Zweite Rechnung und Zufall ---------- */
test('20.000 Zufallsrunden mit allen Einstellungen: zweite Rechnung stimmt immer überein, Karten und Chips bleiben erhalten', { timeout: 120000 }, () => {
  const seen = {};
  for (let n = 0; n < 200; n++) {
    const rules = Object.fromEntries(R.SCHALTER.map((s) => [s.id, w(s.werte)[0]])), t = new Tisch({ rules, uhr: () => zeit }), ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].slice(0, 1 + (n % 7));
    for (const id of ids) t.kommen({ id, name: id, schluessel: id });
    for (let r = 0; r < 100; r++) {
      const vorher = {}; for (const id of ids) { const s = t.finde(id); if (s.chips < 10) t.nachholen(id); vorher[id] = s.chips; }
      for (const id of ids) t.setzen(id, 10 * (1 + Math.floor(Math.random() * (R.maxEinsatz(t.finde(id).chips) / 10))), true);
      while (t.phase === 'versicherung') { const s = t.sitzende().find((x) => t.dabei.includes(x.id) && !x.vEntschieden); t.versichern(s.id, s.chips >= s.haende[0].einsatz / 2 && Math.random() < 0.5); }
      let v = null; const snap = () => t.sitzende().map((s) => ({ id: s.id, grund: s.grund, v: s.versicherung }));
      v = snap(); let guard = 0;
      while (t.phase === 'zuege') { const s = w(t.sitzende().filter((x) => x.handNr != null)), z = t.view(s.id).zuege; assert.ok(++guard < 300); t.zug(s.id, z.includes('teilen') && Math.random() < 0.7 ? 'teilen' : w(z)); }
      for (const x of v) {
        const s = t.finde(x.id), e = s.ergebnis, soll = kontrolle({ grund: x.grund, v: e.versichert, geteilt: s.haende.length > 1, haende: s.haende.map((h) => ({ k: h.karten, e: h.gesetzt, weg: h.aufgegeben })) }, t.bank, t.rules), gelegt = e.einsaetze.reduce((a, b) => a + b, 0) + e.versichert;
        assert.equal(s.chips, vorher[x.id] - gelegt + soll, JSON.stringify([t.bank, s.haende, t.rules])); assert.ok(Number.isInteger(s.chips) && s.chips >= 0); assert.equal(e.netto, soll - gelegt); for (const h of e.haende) seen[h.art] = 1; if (s.haende.length === 4) seen.vier = 1;
        // Bank darf nur ziehen, wenn es noch zählt
      }
      const lebt = t.sitzende().some((s) => s.haende.some((h) => best(h.karten) <= 21 && !h.aufgegeben && !h.blackjack)); if (lebt) { const b = best(t.bank); assert.ok(b >= 17); } else assert.ok(t.bank.length <= 2);
      assert.equal(t.stapel.length + t.ablage.length + t.bank.length + t.sitzende().flatMap((s) => s.haende.flatMap((h) => h.karten)).length, 312); t.takeEvents(); t.neueRunde();
    }
  }
  for (const a of ['gewonnen', 'verloren', 'gleich', 'blackjack', 'ueberkauft', 'bankblackjack', 'aufgegeben', 'vier']) assert.ok(seen[a], a);
});
test('Kurze Simulation: Vorteil der Bank liegt im erwarteten Bereich (die lange mit 10 Millionen: blackjack/simulation.js)', { timeout: 60000 }, () => { const e = auswerten([simuliere(1_000_000, {})]); assert.ok(e.vorteil > 0.45 - 0.25 - 2 * e.fehler && e.vorteil < 0.45 + 0.25 + 2 * e.fehler, `${e.vorteil}`); assert.ok(Math.abs(e.blackjacks - 4.749) < 0.1); });
