'use strict';
/* Blackjack: Kommen, Pausieren, Aufhören. Die übrigen müssen immer weiterspielen können, und Chips dürfen nie verloren gehen oder doppelt entstehen. */
const test = require('node:test');
const assert = require('node:assert');
const R = require('../public/blackjack-regeln');
const { Tisch, PAUSE_RUNDEN } = require('../blackjack/engine');
const { RuleError } = require('../engine');
let zeit = 1000, nr = 0;
const w = (l) => l[Math.floor(Math.random() * l.length)], nein = (f, t) => assert.throws(f, (e) => e instanceof RuleError && (!t || t.test(e.message)));
const neu = (namen, o = {}) => { const t = new Tisch({ uhr: () => zeit, stapel: o.stapel && [...o.stapel.split(' '), ...Array(300).fill('K9')], rules: { versicherung: false, ...o.rules } }); for (const n of namen) dazu(t, n); return t; };
const dazu = (t, n, o = {}) => t.kommen({ id: n, name: n, schluessel: n, ...o });
const ruhig = 'HK HK HK HK HK HK'; // lauter Zehner: kein Blackjack
const sitzt = (t) => t.sitzende().map((s) => s.id).join('');
const fertig = (t) => { let k = 0; while (t.phase !== 'abrechnung') { assert.ok(++k < 100, t.phase); if (t.phase === 'versicherung') { zeit += 60000; t.tick(); } else { const s = t.sitzende().find((x) => x.handNr != null); t.zug(s.id, 'halten'); } } };

test('Einer spielt sofort allein; wer mitten in der Runde kommt, sitzt schon, spielt aber erst ab der nächsten mit', () => {
  const t = neu(['a'], { stapel: ruhig }); t.setzen('a', 100, true); assert.equal(t.phase, 'zuege'); dazu(t, 'b'); assert.equal(sitzt(t), 'ab'); assert.deepEqual(t.dabei, ['a']); nein(() => t.setzen('b', 10, true), /läuft eine Runde/); nein(() => t.zug('b', 'ziehen'));
  fertig(t); t.neueRunde(); t.setzen('a', 10, true); assert.equal(t.phase, 'setzen'); t.setzen('b', 10, true); assert.deepEqual(t.dabei, ['a', 'b']);
});
test('Aufhören zwischen den Runden sofort, Einsatz zurück, Übersicht, die andern spielen weiter', () => {
  const t = neu(['a', 'b']); t.setzen('a', 100, true); t.takeEvents(); assert.equal(t.aufhoeren('a'), true); const e = t.takeEvents().find((x) => x.t === 'geht'); assert.deepEqual(e.uebersicht, { runden: 0, gewinn: 0, blackjacks: 0, beste: null, chips: 1000 }); assert.equal(t.naechsteUhr(), null, 'niemand hat mehr gesetzt, die Uhr steht'); t.setzen('b', 10, true); assert.notEqual(t.phase, 'setzen');
});
test('Aufhören, während man dran ist: Hand fertig spielen, danach aufstehen; lässt sich zurücknehmen', () => {
  const t = neu(['a', 'b'], { stapel: 'HK HK H7 K6 KK KK' }); t.setzen('a', 100, true); t.setzen('b', 100, true); assert.equal(t.aufhoeren('a'), false); assert.equal(sitzt(t), 'ab'); t.zug('a', 'halten'); t.zug('b', 'halten'); assert.equal(t.phase, 'abrechnung'); t.neueRunde(); assert.equal(sitzt(t), 'b');
  const g = t.takeEvents().find((x) => x.t === 'geht'); assert.equal(g.uebersicht.runden, 1); assert.equal(g.uebersicht.gewinn, t.staende.a.chips - 1000);
  const u = neu(['a'], { stapel: ruhig }); u.setzen('a', 10, true); u.aufhoeren('a'); u.bleiben('a'); u.zug('a', 'halten'); u.neueRunde(); assert.equal(sitzt(u), 'a');
  const v = neu(['a'], { stapel: ruhig }); v.setzen('a', 10, true); v.aufhoeren('a'); v.zug('a', 'halten'); v.bleiben('a'); v.neueRunde(); assert.equal(sitzt(v), 'a', 'auch noch bei der Abrechnung');
});
test('Zwei hören gleichzeitig auf, nur einer bleibt übrig', () => {
  const t = neu(['a', 'b', 'c'], { stapel: ruhig + ' K9 K9 K9' }); for (const x of 'abc') t.setzen(x, 50, true); t.aufhoeren('a'); t.aufhoeren('c'); fertig(t); t.neueRunde(); assert.equal(sitzt(t), 'b'); assert.equal(t.gastgeber, 'b'); t.setzen('b', 10, true); assert.deepEqual(t.dabei, ['b']);
  const u = neu(['a', 'b', 'c']); u.setzen('b', 10, true); u.aufhoeren('a'); assert.equal(u.phase, 'setzen'); u.aufhoeren('c'); assert.notEqual(u.phase, 'setzen', 'der letzte Wartende ist weg, es geht sofort los');
});
test('Gastgeber geht: es folgt der Mensch, der am längsten sitzt, nie ein Bot', () => {
  const t = neu(['a']); dazu(t, 'x', { bot: true }); dazu(t, 'b'); dazu(t, 'c'); assert.equal(t.gastgeber, 'a'); t.aufhoeren('a'); assert.equal(t.gastgeber, 'b'); dazu(t, 'a'); assert.equal(t.gastgeber, 'b'); t.getrennt('b'); assert.equal(t.gastgeber, 'c', 'wer weg ist, gibt ab'); t.aufhoeren('c'); assert.equal(t.gastgeber, 'a'); t.aufhoeren('a'); assert.equal(t.gastgeber, 'b'); t.aufhoeren('b'); assert.equal(t.gastgeber, null);
});
test('Alter Stand beim Zurückkommen, auch mit Runden und bester Runde', () => {
  const t = neu(['a'], { stapel: 'HK HK K8 K9' }); t.setzen('a', 100, true); fertig(t); assert.equal(t.finde('a').chips, 900); t.aufhoeren('a'); const s = t.kommen({ id: 'neu', name: 'a', schluessel: 'a' }); assert.equal(s.chips, 900); assert.equal(t.gewinn(s), -100); assert.equal(s.runden, 1); assert.equal(s.beste, -100); t.aufhoeren('neu'); assert.equal(dazu(t, 'z').chips, 1000);
});
test('Voller Tisch: zuschauen, nächster freier Platz, Bot macht nach der Runde Platz', () => {
  const t = neu(['a', 'b', 'c', 'd', 'e', 'f', 'g']); dazu(t, 'h'); dazu(t, 'i'); assert.deepEqual(t.zuschauer.map((s) => s.id), ['h', 'i']); nein(() => t.setzen('h', 10, true), /sitzt gerade nicht/); t.aufhoeren('d'); assert.equal(t.platzVon('h'), 3); assert.equal(t.zuschauer.length, 1);
  const u = neu(['a']); for (let i = 0; i < 6; i++) dazu(u, 'x' + i, { bot: true }); u.setzen('a', 10, true); for (let i = 0; i < 6; i++) u.setzen('x' + i, 10, true); assert.notEqual(u.phase, 'setzen'); dazu(u, 'b'); assert.equal(u.platzVon('b'), -1, 'erst nach der Runde'); fertig(u); assert.equal(u.platzVon('b'), -1); u.neueRunde(); assert.ok(u.platzVon('b') >= 0); assert.equal(u.sitzende().filter((s) => s.bot).length, 5);
  u.zuschauen('a'); assert.equal(u.gastgeber, 'b'); assert.equal(u.finde('a').warten, false); u.aufhoeren('b'); assert.equal(u.platzVon('a'), -1, 'wer zuschauen will, wird nicht hingesetzt'); u.hinsetzen('a'); assert.ok(u.platzVon('a') >= 0);
});
test('Pause: niemand wartet darauf, nach 5 Runden ohne Einsatz steht man auf', () => {
  const t = neu(['a', 'b']); t.pause('b', true); for (let i = 1; i <= PAUSE_RUNDEN; i++) { t.setzen('a', 10, true); assert.notEqual(t.phase, 'setzen'); fertig(t); assert.equal(sitzt(t), 'ab'); t.neueRunde(); } assert.equal(sitzt(t), 'a'); assert.equal(t.takeEvents().filter((e) => e.t === 'geht')[0].grund, 'pause');
  const u = neu(['a', 'b']); u.pause('b', true); for (let i = 0; i < 4; i++) { u.setzen('a', 10, true); fertig(u); u.neueRunde(); } u.pause('b', false); u.setzen('a', 10, true); assert.equal(u.phase, 'setzen'); u.setzen('b', 10, true); fertig(u); u.neueRunde(); assert.equal(u.finde('b').ohne, 0); assert.equal(sitzt(u), 'ab');
});
test('Verbindung weg: Hand wird gehalten und abgerechnet, danach Pause; wer zurückkommt, macht weiter', () => {
  const t = neu(['a', 'b'], { stapel: 'HK HK H6 K6 KK KK K9' }); t.setzen('a', 100, true); t.setzen('b', 100, true); t.getrennt('a'); assert.equal(t.finde('a').haende[0].fertig, true); assert.equal(t.finde('b').handNr, 0); t.zug('b', 'halten'); assert.ok(t.finde('a').ergebnis); assert.equal(t.finde('a').pause, 'weg'); t.neueRunde(); t.setzen('b', 10, true); assert.notEqual(t.phase, 'setzen', 'niemand wartet'); t.zurueck('a'); assert.equal(t.finde('a').pause, null); fertig(t); t.neueRunde(); t.setzen('a', 10, true); assert.equal(t.finde('a').einsatz, 10);
  const u = neu(['a', 'b'], { stapel: 'HK HK H6 K6 KK KK K9' }); u.setzen('a', 100, true); u.setzen('b', 100, true); u.pause('b', true); u.getrennt('b'); u.zug('a', 'halten'); assert.equal(u.phase, 'abrechnung', 'auch wer schon in Pause war, hält automatisch'); u.zurueck('b'); assert.equal(u.finde('b').pause, 'selbst');
  const v = neu(['a', 'b']); v.setzen('a', 10, true); v.getrennt('b'); assert.notEqual(v.phase, 'setzen'); const x = neu(['a', 'b']); x.setzen('b', 50, false); x.getrennt('b'); assert.equal(x.finde('b').chips, 1000, 'nicht bestätigte Chips kommen zurück');
});
test('Letzter Mensch geht: Bots setzen und spielen nie allein weiter', () => {
  const t = neu(['a']); dazu(t, 'x', { bot: true }); dazu(t, 'y', { bot: true }); t.setzen('x', 50, true); assert.equal(t.finde('x').einsatz, 0, 'Bots setzen erst nach einem Menschen'); t.setzen('a', 10, true); t.setzen('x', 50, true); t.aufhoeren('a'); assert.equal(t.finde('x').einsatz, 0); assert.equal(t.finde('x').chips, 1000); assert.equal(t.naechsteUhr(), null); zeit += 1e6; t.tick(); assert.equal(t.phase, 'setzen');
});
test('Pleite: neue Chips, zuschauen oder aufhören; bremst die andern nicht', () => {
  const t = neu(['a', 'b']); Object.assign(t.finde('b'), { chips: 5 }); t.setzen('a', 10, true); assert.notEqual(t.phase, 'setzen'); fertig(t); t.neueRunde(); nein(() => t.setzen('b', 10, true), /zu wenig Chips/); t.nachholen('b'); assert.equal(t.finde('b').chips, 1005); nein(() => t.nachholen('b'));
});
test('Neustart: Tisch geht genau so weiter, Uhren laufen nicht sofort ab', () => {
  const t = neu(['a', 'b'], { stapel: ruhig + ' K9' }); t.setzen('a', 10, true); t.setzen('b', 10, true); zeit += 1e7; const u = Tisch.fromJSON(JSON.parse(JSON.stringify(t)), { uhr: () => zeit }); assert.deepEqual(u.finde('a').haende, t.finde('a').haende); assert.deepEqual(u.stapel, t.stapel); u.tick(); assert.equal(u.phase, 'zuege'); assert.ok(u.naechsteUhr() - zeit > 40000); fertig(u); u.neueRunde(); assert.equal(sitzt(u), 'ab');
});

test('Dauertest: 150.000 zufällige Aktionen mit Kommen, Gehen, Abstürzen und Neustarts; Chips und Karten stimmen nach jedem Schritt', { timeout: 200000 }, () => {
  const namen = 'abcdefghij'.split(''); let runden = 0, wechsel = 0, voll = 0;
  for (let lauf = 0; lauf < 50; lauf++) {
    let t = new Tisch({ uhr: () => zeit, rules: Object.fromEntries(R.SCHALTER.map((s) => [s.id, w(s.werte)[0]])) }); const konto = Object.fromEntries(namen.map((n) => [n, { bekommen: 1000, netto: 0, da: false }])), botNetto = {}; let still = 0;
    const pruefe = (was) => {
      const leute = [...t.sitzende(), ...t.zuschauer]; assert.equal(new Set(leute.map((s) => s.id)).size, leute.length, 'jemand doppelt');
      for (const e of t.takeEvents()) { if (e.t === 'abrechnung') { runden++; for (const x of e.liste) { const k = konto[x.id] || (botNetto[x.id] ??= { netto: 0 }); k.netto += x.netto; } } if (e.t === 'nachgeholt' && konto[e.id]) konto[e.id].bekommen += 1000; if (e.t === 'geht') { wechsel++; if (konto[e.id]) konto[e.id].da = false; } }
      for (const n of namen) { const s = t.finde(n), a = t.staende[n]; assert.ok(!(s && a), 'Stand doppelt'); assert.equal(!!s, konto[n].da, was); if (!s && !a) { assert.equal(konto[n].netto, 0); continue; } const chips = s ? s.chips + t.liegt(s) : a.chips; assert.equal(chips, konto[n].bekommen + konto[n].netto, `${n} nach ${was}`); assert.equal((s || a).bekommen, konto[n].bekommen); if (s) assert.ok(s.chips >= 0 && Number.isInteger(s.chips)); }
      assert.equal(t.stapel.length + t.ablage.length + t.bank.length + leute.flatMap((s) => s.haende.flatMap((h) => h.karten)).length, 312, `Karten nach ${was}`);
      const m = t.menschen(); if (m.length) assert.ok(m.some((s) => s.id === t.gastgeber), 'Gastgeber'); else assert.equal(t.gastgeber, null);
      if (t.plaetze.includes(null)) assert.ok(!t.zuschauer.some((s) => s.warten), 'Platz frei, aber jemand wartet'); else voll++;
      if (t.phase === 'zuege') assert.ok(t.sitzende().some((s) => s.handNr != null), 'hängt'); if (t.phase !== 'setzen' || t.menschen().some((s) => s.fertig)) assert.ok(t.naechsteUhr(), `keine Uhr in ${t.phase}`);
      if (!t.rules.gleichzeitig && t.phase === 'zuege') assert.equal(t.sitzende().filter((s) => s.handNr != null).length, 1);
    };
    for (let i = 0; i < 3000; i++) {
      const n = w(namen), s = t.finde(n), x = Math.random(); let was = '';
      const tu = (name, f) => { was = `${name} ${n}`; try { f(); } catch (e) { if (!(e instanceof RuleError)) throw e; } };
      if (!s) { if (x < 0.25) { tu('kommt', () => { dazu(t, n); konto[n].da = true; }); } } else if (x < 0.012) tu('hört auf', () => t.aufhoeren(n)); else if (x < 0.02) tu('bleibt', () => t.bleiben(n)); else if (x < 0.035) tu('Pause', () => t.pause(n, Math.random() < 0.4)); else if (x < 0.045) tu('getrennt', () => t.getrennt(n)); else if (x < 0.1) tu('zurück', () => t.zurueck(n)); else if (x < 0.106) tu('schaut', () => t.zuschauen(n)); else if (x < 0.13) tu('setzt sich', () => t.hinsetzen(n)); else if (x < 0.3) tu('holt', () => t.nachholen(n)); else if (t.phase === 'setzen') tu('setzt', () => t.setzen(n, 10 * Math.floor(Math.random() * 51), Math.random() < 0.8)); else if (t.phase === 'versicherung') tu('versichert', () => t.versichern(n, Math.random() < 0.5)); else if (t.phase === 'zuege') tu('zieht', () => t.zug(n, w(['ziehen', 'halten', 'verdoppeln', 'teilen', 'aufgeben'])));
      pruefe(was);
      if (Math.random() < 0.05) { const b = t.sitzende().filter((q) => q.bot); tu('Bot', () => { if (b.length && Math.random() < 0.4) t.aufhoeren(w(b).id, 'platz'); else if (t.plaetze.includes(null) && b.length < 3) dazu(t, 'bot' + ++nr, { bot: true }); }); pruefe('Bot'); }
      for (const b of t.sitzende().filter((q) => q.bot)) { if (Math.random() < 0.3) { tu('Bot spielt', () => { if (t.phase === 'setzen') t.setzen(b.id, 10, true); else if (t.phase === 'zuege') t.zug(b.id, 'ziehen'); }); pruefe('Bot spielt'); } }
      if (Math.random() < 0.08) { zeit += w([500, 6000, 30000]); t.tick(); pruefe('Uhr'); }
      if (Math.random() < 0.01) t.einstellen(Object.fromEntries(R.SCHALTER.map((q) => [q.id, w(q.werte)[0]])));
      if (Math.random() < 0.004) { t = Tisch.fromJSON(JSON.parse(JSON.stringify(t)), { uhr: () => zeit }); pruefe('Neustart'); }
    }
  }
  assert.ok(runden > 800 && wechsel > 1000 && voll > 1000, `${runden} Runden, ${wechsel} Wechsel, ${voll} voll`); console.log(`# ${runden} Runden, ${wechsel} Wechsel`);
});
