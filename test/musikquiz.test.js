'use strict';
const test = require('node:test'), assert = require('node:assert'), http = require('http'), path = require('path'), os = require('os'), fs = require('fs');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const Q = require('../public/musikquiz-regeln');
const { LIEDER } = require('../musikquiz/lieder');
const { Quiz } = require('../musikquiz/spiel');
const { Zeitleiste } = require('../musikquiz/zeitleiste');
const { guete } = require('../musikquiz/deezer');

test('Songliste: vollständig, ohne Doppelte, jede einzelne Auswahl reicht für ein Spiel', () => {
  assert.equal(new Set(LIEDER.map((l) => l.id.toLowerCase())).size, LIEDER.length);
  for (const l of LIEDER) { assert.ok(l.titel && l.interpret && l.jahr >= Q.JAHR_VON && l.jahr <= Q.JAHR_BIS, l.id); for (const g of l.genres) assert.ok(Q.GENRES[g], `${l.id}: ${g}`); }
  for (const j of Q.JAHRZEHNTE) assert.ok(LIEDER.filter((l) => Q.passt(l, { jahrzehnte: [j], genres: [], stufe: 'gemischt' })).length >= 20, String(j));
  for (const g of Object.keys(Q.GENRES)) assert.ok(LIEDER.filter((l) => Q.passt(l, { jahrzehnte: [], genres: [g], stufe: 'hits' })).length >= 40, g);
});
test('Einstellungen werden geprüft', () => {
  assert.deepEqual(Q.pruefen(null), Q.STANDARD);
  assert.deepEqual(Q.pruefen({ jahrzehnte: [1980, 5], genres: ['rock', 'x'], modus: 'constructor', anzahl: 999, zeit: 10, ziel: 4 }), { ...Q.STANDARD, jahrzehnte: [1980], genres: ['rock'], zeit: 10 });
});
test('Vier verschiedene Antworten, eine davon stimmt, und die Lösung bleibt bis zur Auflösung geheim', () => {
  for (const l of LIEDER) {
    const q = new Quiz({ lieder: LIEDER, regeln: Q.pruefen({ genres: ['deutschrap'], jahrzehnte: [2020] }) });
    q.naechstes(l, { ton: 'x', cover: 'COVER', link: 'LINK' });
    assert.equal(q.optionen.length, 4); assert.equal(new Set(q.optionen.map((o) => o.interpret)).size, 4); assert.ok(q.optionen.includes(l));
    q.los(); const v = JSON.stringify(q.view('a')); assert.ok(!v.includes('COVER') && !v.includes('LINK') && !v.includes('"jahr":1') && !v.includes('"jahr":2'));
  }
});
test('Punkte: nur eine Antwort zählt, Tempo und Nähe', () => {
  const q = new Quiz({ lieder: LIEDER, regeln: Q.STANDARD }); q.naechstes(LIEDER[0], { ton: 'x' });
  const n = q.optionen.indexOf(LIEDER[0]);
  assert.equal(q.antwort('a', n, 1), false); q.los();
  assert.ok(q.antwort('a', n, 1)); assert.equal(q.antwort('a', 0, 1), false); assert.ok(q.antwort('b', (n + 1) % 4, 1)); assert.equal(q.antwort('c', 4, 1), false);
  q.aufloesen(['a', 'b', 'c']);
  assert.deepEqual([q.punkte.get('a'), q.punkte.get('b'), q.punkte.get('c')], [1000, 0, 0]);
  assert.deepEqual([0, 1, -2, 3, 5, 10, 11].map(Q.punkteJahr), [1000, 800, 650, 500, 300, 100, 0]);
});
test('Deezer: Original vor Remix, Cover und Karaoke', () => {
  const l = LIEDER.find((x) => x.titel === 'Bohemian Rhapsody'), t = (title, name, album = 'A') => ({ title, artist: { name }, album: { title: album }, preview: 'p' });
  assert.ok(guete(t('Bohemian Rhapsody (Remastered 2011)', 'Queen'), l) > 5);
  for (const [a, b] of [['Bohemian Rhapsody (Karaoke Version)', 'Queen'], ['Bohemian Rhapsody', 'Karaoke Hits'], ['Bohemian Rhapsody', 'Queen Tribute Band'], ['Bohemian Rhapsody (2017 Acoustic)', 'Queen'], ['Bohemian Rhapsody (Neuaufnahme)', 'Queen']]) assert.equal(guete(t(a, b), l), 0, `${a} / ${b}`);
  assert.ok(guete(t('Bohemian Rhapsody (Radio Mix)', 'Queen'), l) > 5);
  assert.equal(guete(t('Walk This Way (Remix)', 'MØ'), { id: 'x', titel: 'Walk This Way', interpret: 'Run-D.M.C.' }), 0);
  assert.ok(guete(t('Bohemian Rhapsody', 'Queen'), l) > guete(t('Bohemian Rhapsody (Live Aid)', 'Queen', 'Live'), l));
});

test('Tippen: kulant bei Schreibfehlern und Teilen, streng bei anderen Liedern und Interpreten', () => {
  const { titelStimmt: t, interpretStimmt: i } = require('../musikquiz/tippen');
  for (const [a, b] of [['smels like teen spirit', 'Smells Like Teen Spirit'], ['atemlos durch nacht', 'Atemlos durch die Nacht'], ['queen bohemian rapsody', 'Bohemian Rhapsody'], ['sweet dreams', 'Sweet Dreams (Are Made of This)'], ['ueber den wolken', 'Über den Wolken'], ['luftballons', '99 Luftballons'], ['ymca', 'Y.M.C.A.'], ['bad', 'Bad']]) assert.ok(t(a, b), `${a} = ${b}`);
  for (const [a, b] of [['bat', 'Bad'], ['teen spirit', 'Smells Like Teen Spirit'], ['another brick', 'Another Brick in the Wall'], ['atemlos', 'Atemlos durch die Nacht'], ['i want to break free', 'I Want It That Way'], ['love', 'Love Story'], ['', 'Bad'], ["Don't Stop", "Don't Stop Me Now"]]) assert.ok(!t(a, b), `${a} != ${b}`);
  for (const [a, b] of [['gronemeyer', 'Herbert Grönemeyer'], ['chilli peppers', 'Red Hot Chili Peppers'], ['rhcp', 'Red Hot Chili Peppers'], ['acdc', 'AC/DC'], ['guns and roses', "Guns N' Roses"], ['pink', 'P!nk'], ['aerzte', 'Die Ärzte'], ['the beatels', 'The Beatles'], ['macklemore', 'Macklemore & Ryan Lewis']]) assert.ok(i(a, b), `${a} = ${b}`);
  for (const [a, b] of [['pink', 'Pink Floyd'], ['peppers', 'Red Hot Chili Peppers'], ['red hot', 'Red Hot Chili Peppers'], ['abbo', 'ABBA'], ['michael', 'Michael Jackson'], ['queen', 'Freddy Quinn'], ['billy joel', 'Billy Idol'], ['the', 'The Who']]) assert.ok(!i(a, b), `${a} != ${b}`);
  for (const l of LIEDER) assert.ok(t(l.titel, l.titel) && i(l.interpret, l.interpret), l.id);
});
test('Tippen: jeder für sich und der Schnellste', () => {
  const l = LIEDER.find((x) => x.titel === 'Bohemian Rhapsody');
  const q = new Quiz({ lieder: LIEDER, regeln: Q.pruefen({ modus: 'tippen' }) }); q.naechstes(l, { ton: 'x' }); q.los();
  assert.deepEqual(q.versuch('a', 'abba'), []); assert.deepEqual(q.versuch('a', 'queen'), ['interpret']); assert.deepEqual(q.versuch('a', 'queen'), []); assert.deepEqual(q.versuch('b', 'queen bohemian rapsody'), ['titel', 'interpret']);
  assert.ok(q.fertig('b') && !q.fertig('a')); assert.ok(!JSON.stringify(q.view('c')).includes('Queen')); assert.equal(q.view('a').zeig.titel, undefined);
  q.aufloesen(['a', 'b', 'c']); assert.deepEqual(['a', 'b', 'c'].map((x) => q.punkte.get(x)), [1, 2, 0]);
  const s = new Quiz({ lieder: LIEDER, regeln: Q.pruefen({ modus: 'tippen', wertung: 'schnellster' }) }); s.naechstes(l, { ton: 'x' }); s.los();
  assert.deepEqual(s.versuch('a', 'queen'), ['interpret']); assert.deepEqual(s.versuch('b', 'queen'), []); assert.equal(s.view('b').zeig.interpret, 'Queen'); assert.deepEqual(s.versuch('b', 'bohemian rhapsody'), ['titel']); assert.ok(s.fertig('c'));
  s.aufloesen(['a', 'b']); assert.deepEqual([s.punkte.get('a'), s.punkte.get('b')], [1, 1]);
});
test('Zeitleiste: einordnen, Münze für Titel und Interpret, Karte klauen, Sieg', () => {
  const z = new Zeitleiste({ lieder: LIEDER, regeln: Q.pruefen({ modus: 'zeitleiste', ziel: 5 }), teams: [0, 1, 2] }), L = (jahr) => ({ titel: `Lied ${jahr} Test`, interpret: 'Irgendwer', jahr });
  for (const t of z.teams) t.karten = [{ titel: 'x', interpret: 'y', jahr: 1980 }];
  const zug = (jahr) => { z.naechstes(L(jahr), { ton: 'x' }); z.los(); return z.aktiv; };
  let t = zug(1990); const [a, b, c] = [z.teams[0], z.teams[1], z.teams[2]]; assert.equal(t, a);
  assert.equal(z.legen(b.nr, 1), false); assert.ok(z.legen(a.nr, 0)); assert.ok(z.legen(a.nr, 1)); z.schreiben(a.nr, { titel: 'lied 1990 test', interpret: 'irgendwehr' });
  assert.equal(z.view('q', b.nr).tipp, null); assert.ok(!JSON.stringify(z.view('q', a.nr)).includes('1990 Test'));
  assert.ok(z.festlegen()); assert.equal(z.setzen(b.nr, 1), false); assert.ok(z.setzen(b.nr, 0)); assert.equal(z.setzen(c.nr, 0), false); assert.ok(z.passen(c.nr)); assert.equal(z.passen(c.nr), false);
  z.aufloesen(); assert.ok(z.ergebnis.ok && z.ergebnis.muenze); assert.deepEqual([a.karten.length, a.muenzen, b.muenzen, b.karten.length], [2, 3, 1, 1]);
  t = zug(1970); assert.equal(t, b); z.legen(b.nr, 1); z.festlegen(); assert.ok(z.setzen(a.nr, 0)); z.aufloesen(); // a klaut und sortiert bei sich richtig ein
  assert.equal(z.ergebnis.dieb, a.nr); assert.deepEqual(a.karten.map((k) => k.jahr), [1970, 1980, 1990]); assert.equal(b.karten.length, 1);
  t = zug(1980); assert.equal(t, c); z.legen(c.nr, 0); z.festlegen(); z.aufloesen(); assert.ok(z.ergebnis.ok, 'gleiches Jahr passt auf beiden Seiten');
  zug(2000); z.festlegen(); z.aufloesen(); assert.equal(z.ergebnis.ok, false); assert.equal(z.letztes, false);
  z.naechstes(L(1999), { ton: 'x' }, (nr) => nr === a.nr); assert.equal(z.aktiv, a); z.los(); z.legen(a.nr, 3); z.festlegen(); z.aufloesen();
  z.naechstes(L(2005), { ton: 'x' }, (nr) => nr === a.nr); z.los(); z.legen(a.nr, 4); z.festlegen(); z.aufloesen(); assert.equal(z.sieger, a.nr);
});

/* ---------- Mit Server und nachgemachtem Deezer ---------- */
const PORT = 3991, DZ = 3992;
let kaputt = false, p, dz;
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
test.before(async () => {
  dz = http.createServer((q, r) => {
    if (kaputt) { r.writeHead(500).end(); return; }
    const u = new URL(q.url, 'http://x'), m = /^artist:"(.*)" track:"(.*)"$/.exec(u.searchParams.get('q') || '');
    r.end(JSON.stringify(m ? { data: [{ id: 1, title: m[2], artist: { name: m[1] }, album: { title: 'A', cover_medium: 'https://c/x.jpg' }, link: 'https://www.deezer.com/track/1', preview: `https://ton/${Math.random()}.mp3` }] } : { data: [] }));
  }).listen(DZ);
  p = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT, QUIZ_TEMPO: '0.05', DEEZER_API: `http://localhost:${DZ}`, DATABASE_URL: '', RENDER: '', DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'quiz-')) } });
  await new Promise((ok) => p.stdout.on('data', (d) => /läuft/.test(d) && ok()));
});
test.after(() => { p.kill(); dz.close(); });
async function gast(erste) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`), c = { ws, s: null, alle: [], fehler: [], send: (m) => ws.send(JSON.stringify(m)) };
  ws.on('message', (d) => { const m = JSON.parse(d); if (m.type === 'state') { c.s = m; c.alle.push(m); } if (m.type === 'joined') c.token = m.token; if (m.type === 'error') c.fehler.push(m.message); });
  await new Promise((ok) => ws.on('open', ok));
  if (erste) c.send(erste);
  c.bis = async (f, was) => { for (let i = 0; i < 400; i++) { if (c.s && f(c.s)) return c.s; await warte(10); } throw new Error(`Zeit um: ${was} ${JSON.stringify(c.s && c.s.game)} ${c.fehler}`); };
  return c;
}
test('Ganzes Spiel zu zweit, einer steigt später ein, einer fliegt raus und kommt wieder', async () => {
  const a = await gast({ type: 'create', spiel: 'musikquiz', name: 'Anna' }); await a.bis((s) => s.code, 'Tisch');
  const b = await gast({ type: 'join', spiel: 'musikquiz', name: 'Beni', code: a.s.code }); await b.bis((s) => s.players.length === 2, 'Beni');
  b.send({ type: 'start' }); await warte(50); assert.match(b.fehler[0], /Gastgeber/);
  a.send({ type: 'rules', rules: { ...a.s.rules, anzahl: 5, zeit: 10, jahrzehnte: [1990] } }); await a.bis((s) => s.rules.anzahl === 5, 'Regeln');
  a.send({ type: 'start' });
  let c;
  for (let nr = 1; nr <= 5; nr++) {
    for (const x of [a, b]) { await x.bis((s) => s.game?.nr === nr && s.game.ton, `Lied ${nr}`); x.send({ type: 'act', action: { type: 'geladen', nr } }); }
    await a.bis((s) => s.game.nr === nr && s.game.phase === 'raten', 'raten');
    assert.equal(a.s.game.loesung, null); assert.equal(a.s.game.optionen.length, 4);
    if (nr === 2) { c = await gast({ type: 'join', spiel: 'musikquiz', name: 'Cilli', code: a.s.code }); await c.bis((s) => s.game, 'Cilli dabei'); }
    if (nr === 3) { b.ws.close(); await a.bis((s) => !s.players[1].online, 'Beni weg'); const neu = await gast({ type: 'resume', spiel: 'musikquiz', code: a.s.code, token: b.token }); await neu.bis((s) => s.game, 'Beni zurück'); Object.assign(b, neu, { token: b.token }); b.s = neu.s; Object.defineProperty(b, 's', { get: () => neu.s }); }
    for (const x of [a, b, c].filter(Boolean)) x.send({ type: 'act', action: { type: 'antwort', nr, wert: 1 } });
    const s = await a.bis((q) => q.game.nr === nr && q.game.phase === 'aufloesung', 'Auflösung');
    assert.ok(s.game.loesung.jahr >= 1990 && s.game.loesung.jahr < 2000);
    a.send({ type: 'act', action: { type: 'weiter' } });
  }
  const e = await a.bis((s) => s.game.phase === 'gameOver', 'Ende'); assert.equal(e.players.length, 3); assert.equal(Object.keys(e.game.stand).length, 3);
  a.send({ type: 'rematch' }); await b.bis((s) => s.game?.nr === 1 && s.game.phase !== 'gameOver', 'Nochmal');
  a.ws.close(); await b.bis((s) => s.host, 'Beni ist Gastgeber'); b.send({ type: 'toLobby' }); await b.bis((s) => !s.game, 'Lobby');
  assert.deepEqual(b.s.players.map((x) => x.name), ['Beni', 'Cilli']);
  kaputt = true; b.send({ type: 'start' }); await b.bis((s) => !s.game && b.fehler.length > 1 || c.fehler.length, 'zurück'); kaputt = false; assert.equal(b.s.game, null);
  assert.ok(c.fehler.some((f) => /Deezer/.test(f)));
  b.ws.close(); c.ws.close();
});
test('Ohne Antwort läuft es von allein weiter, und ohne Leute hält es an', async () => {
  const a = await gast({ type: 'create', spiel: 'musikquiz', name: 'Solo' }); await a.bis((s) => s.code, 'Tisch');
  a.send({ type: 'rules', rules: { ...a.s.rules, modus: 'jahr', anzahl: 5, zeit: 10 } }); a.send({ type: 'start' });
  await a.bis((s) => s.game?.nr === 1 && s.game.phase === 'raten', 'raten'); assert.equal(a.s.game.optionen, null);
  a.send({ type: 'act', action: { type: 'antwort', nr: 1, wert: 1990 } });
  await a.bis((s) => s.game.nr === 2 && s.game.ton, 'Lied 2');
  const { code } = a.s; a.ws.close(); await warte(2500);
  const z = await gast({ type: 'resume', spiel: 'musikquiz', code, token: a.token }); await z.bis((s) => s.game, 'zurück'); assert.equal(z.s.game.nr, 2);
  await z.bis((s) => s.game.nr === 3, 'geht weiter'); z.ws.close();
});
test('Zeitleiste mit Server: Teams, Tippen im Team, Klauen, Team weg', async () => {
  const a = await gast({ type: 'create', spiel: 'musikquiz', name: 'Anna' }); await a.bis((s) => s.code, 'Tisch');
  const [b, c] = [await gast({ type: 'join', spiel: 'musikquiz', name: 'Beni', code: a.s.code }), await gast({ type: 'join', spiel: 'musikquiz', name: 'Cilli', code: a.s.code })];
  a.send({ type: 'rules', rules: { ...a.s.rules, modus: 'zeitleiste', ziel: 5, bedenken: 0 } }); await a.bis((s) => s.players.length === 3 && s.rules.modus === 'zeitleiste', 'Regeln');
  assert.deepEqual(a.s.players.map((p) => p.team), [0, 1, 0]);
  for (const x of [a, c]) x.send({ type: 'wahl', wahl: { team: 1 } }); await a.bis((s) => s.players.every((p) => p.team === 1), 'alle in einem'); a.send({ type: 'start' }); await a.bis(() => a.fehler.length, 'Fehler'); assert.match(a.fehler[0], /selben Team/);
  a.send({ type: 'wahl', wahl: { team: 0 } }); await a.bis((s) => s.players[0].team === 0, 'verteilt'); a.send({ type: 'start' });
  const leute = { 0: a, 1: b };
  for (let runde = 1; runde <= 4; runde++) {
    const s = await a.bis((q) => q.game?.nr === runde && q.game.phase === 'legen', `legen ${runde}`), dran = leute[s.game.dran], gegen = leute[1 - s.game.dran], n = s.game.teams.find((t) => t.nr === s.game.dran).karten.length;
    gegen.send({ type: 'act', action: { type: 'lage', nr: runde, lage: 0 } });
    dran.send({ type: 'act', action: { type: 'abspielen', nr: runde, an: true } }); await a.bis((q) => q.game.abspiel === 2, 'nochmal');
    dran.send({ type: 'act', action: { type: 'tipp', nr: runde, titel: 'geheim', interpret: 'x' } }); dran.send({ type: 'act', action: { type: 'lage', nr: runde, lage: n } }); await dran.bis((q) => q.game.lage === n && q.game.tipp.titel === 'geheim', 'Lage'); await gegen.bis((q) => q.game.lage === n, 'sieht Lage'); assert.equal(gegen.s.game.tipp, null);
    dran.send({ type: 'act', action: { type: 'fest', nr: runde } }); await gegen.bis((q) => ['klauen', 'aufloesung'].includes(q.game.phase), 'klauen');
    if (gegen.s.game.kannKlauen) { gegen.send({ type: 'act', action: { type: 'setzen', nr: runde, lage: 0 } }); }
    await a.bis((q) => q.game.phase === 'aufloesung', 'Auflösung'); assert.ok(a.s.game.loesung.jahr); if (a.s.game.letztes) break;
    dran.send({ type: 'act', action: { type: 'weiter', nr: runde } });
  }
  if (!a.s.game.letztes) { await a.bis((q) => q.game.nr === 5 && q.game.phase === 'legen', 'Lied 5'); a.send({ type: 'act', action: { type: 'zugweg', nr: 5 } }); await a.bis((q) => q.game.phase === 'aufloesung', 'Zug beendet'); }
  b.ws.close(); c.ws.close(); await a.bis((q) => q.players.filter((p) => !p.online).length === 2, 'Team weg'); const nr = a.s.game.nr;
  if (!a.s.game.letztes) { a.send({ type: 'act', action: { type: 'weiter', nr } }); await a.bis((q) => q.game.nr === nr + 1 && q.game.dran === 0, 'nur noch Team 0'); }
  a.ws.close();
});
