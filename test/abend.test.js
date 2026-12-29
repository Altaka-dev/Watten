'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const os = require('node:os'), fs = require('node:fs'), path = require('node:path');
const WebSocket = require('ws');
const A = require('../public/abend-regeln');
const W = require('../public/stiche-regeln');
const S = require('../public/schafkopf-regeln');

const PORT = 3993, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'abend-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const boot = async (env = {}) => {
  const p = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT, SAVE_MS: '50', SCHWIMM_TEMPO: '0.01', BOT_TAKEOVER_MS: '300', ABEND_WARTEN_MS: '600', DATA_DIR: dir, RENDER: '', DATABASE_URL: process.env.TEST_DATABASE_URL || '', ...env } });
  p.stderr.on('data', (d) => { p.err = (p.err || '') + d; });
  await new Promise((r, nein) => { p.once('exit', () => nein(new Error('Server startet nicht: ' + p.err))); p.stdout.on('data', (d) => { if (String(d).includes('läuft')) r(); }); });
  return p;
};
const stop = (p, sig = 'SIGTERM') => new Promise((r) => { p.once('exit', r); p.kill(sig); });

/** Ein Browser: folgt wie die echten Seiten jedem Wechsel und meldet sich dort neu an. */
class C {
  constructor(name) { this.name = name; this.log = []; this.folgt = true; this.seite = 'abend'; }
  async open(first) {
    const ws = this.ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
    ws.on('error', () => {});
    ws.on('message', (d) => {
      const m = JSON.parse(d); this.log.push(m);
      if (m.type === 'joined') this.key = { code: m.code, token: m.token };
      if (m.type === 'state') this.s = m;
      if (m.type === 'wechsel') { this.key = { code: m.code, token: m.token }; this.seite = m.spiel; this.s = null; if (this.folgt) { ws.close(); this.weiter(); } }
    });
    await new Promise((r) => ws.once('open', r));
    if (first) this.send(first);
    return this;
  }
  weiter() { return this.open({ type: 'resume', spiel: this.seite, ...this.key }); }
  send(m) { this.ws.send(JSON.stringify(m)); }
  fehler() { return this.log.filter((m) => m.type === 'error').at(-1)?.message; }
  async until(f, ms = 20000) { const t = Date.now(); while (!f(this)) { if (Date.now() - t > ms) throw new Error(`Zeit um (${this.name}): ${f}`); await wait(5); } return this; }
}
const tisch = async (namen) => { const cs = []; for (const [i, name] of namen.entries()) { const c = await new C(name).open({ type: i ? 'join' : 'create', spiel: 'abend', name, code: i ? cs[0].key.code : undefined }); cs.push(c); await c.until((x) => x.s); } return cs; };
/** Spielt in jedem dieser Spiele irgendeinen erlaubten Zug. */
function zug(c) {
  const s = c.s, g = s && s.game; if (!g || g.phase === 'gameOver' || c.ws.readyState !== 1) return;
  const a = (x) => c.send({ type: 'act', action: x }), me = s.seat;
  if (c.seite === 'schwimmen') {
    if (g.phase === 'aufdecken') { if (g.leben[me] >= 0 && !g.ready.includes(me)) a({ type: 'ready' }); return; }
    if (g.turn === me) a(g.phase === 'geber' ? { type: 'behalten' } : g.nach ? { type: 'fertig' } : g.klopfen ? { type: 'klopfen' } : { type: 'tauschen', gib: g.hand[0], nimm: g.mitte[0] });
  } else if (c.seite === 'stiche') {
    if (g.phase === 'rundenende') { if (!g.ready.includes(me)) a({ type: 'ready' }); return; }
    if (g.turn !== me) return;
    if (g.phase === 'trumpfwahl') a({ type: 'trumpf', farbe: 'R' }); else if (g.phase === 'ansage') a({ type: 'ansage', zahl: g.verboten === 0 ? 1 : 0 });
    else if (g.phase === 'spiel') a({ type: 'karte', karte: g.blind ? '?' : W.erlaubt(g.hand, g.stich.map((x) => x.karte))[0] });
  } else if (c.seite === 'schafkopf') {
    if (g.phase === 'spielende') { if (!g.ready.includes(me)) a({ type: 'ready' }); return; }
    if (g.turn !== me) return;
    if (g.phase === 'ansage') a({ type: g.optionen.abgeben ? 'abgeben' : g.optionen.spiele ? 'spiele' : 'weiter' });
    else if (g.phase === 'wahl') { const art = g.wahl[0]; a({ type: 'spiel', art, farbe: S.ARTEN[art].ruf ? S.rufbar(g.hand)[0] : S.soloFarben(g.hand, art)[0] }); } else if (g.phase === 'spiel') a({ type: 'karte', karte: S.erlaubt(g.hand, g.stich.map((x) => x.karte), g.spiel, g.gesucht)[0] });
  }
}
async function spielen(cs, f, ms = 60000) { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('Spiel hängt: ' + JSON.stringify(cs[0].s && cs[0].s.game && [cs[0].seite, cs[0].s.game.phase, cs[0].s.game.turn])); cs.forEach(zug); await wait(60); } }

test('Punkte, Plätze, Plan und wechselnde Partner', () => {
  assert.deepEqual(A.punkte([1, 2, 3, 4]), [3, 2, 1, 0]); assert.deepEqual(A.punkte([1, 2]), [3, 0]); assert.deepEqual(A.punkte([1, 2, 3]), [3, 2, 0]);
  assert.deepEqual(A.punkte(A.plaetze([1, 0, 1, 0])), [3, 0, 3, 0], 'Watten zu viert');
  assert.deepEqual(A.punkte(A.plaetze([50, 50, 20, -10])), [3, 3, 1, 0]); assert.deepEqual(A.punkte([1, 1, 1]), [3, 3, 3]);
  assert.deepEqual(A.punkte([1, 2, 3, 4, 5, 6, 7, 8]), [3, 2, 1, 0, 0, 0, 0, 0]);
  assert.deepEqual(A.plan(A.pruefen({ spiele: ['stiche', 'watten'], runden: 2 })), ['watten', 'stiche', 'watten', 'stiche']);
  assert.deepEqual(A.pruefen({ spiele: ['x', 'watten'], runden: 99 }).spiele, ['watten']); assert.equal(A.pruefen({ runden: 99 }).runden, 1);
  const partner = new Set([0, 1, 2].map((k) => { const o = A.sitzordnung('watten', 4, k); return o[(o.indexOf(0) + 2) % 4]; })); assert.equal(partner.size, 3, 'jeder spielt einmal mit jedem');
});

test('Auswahl vor dem Start: nur Gastgeber, passende Leutezahl, mindestens ein Spiel', { timeout: 30000 }, async () => {
  const srv = await boot();
  try {
    const [a, b, c] = await tisch(['Anna', 'Ben', 'Cleo']);
    assert.match((await (await fetch(`http://127.0.0.1:${PORT}/abend`)).text()), /Spieleabend/);
    assert.equal((await fetch(`http://127.0.0.1:${PORT}/?tisch=${a.key.code}`, { redirect: 'manual' })).headers.get('location'), `/abend?tisch=${a.key.code}`);
    b.send({ type: 'wahl', wahl: { spiele: ['watten'] } }); await b.until((x) => x.fehler()); assert.match(b.fehler(), /Gastgeber/);
    a.send({ type: 'start' }); await a.until((x) => x.fehler()); assert.match(a.fehler(), /Watten geht nur zu zweit oder zu viert/);
    a.send({ type: 'wahl', wahl: { spiele: [] } }); await a.until((x) => x.s.wahl.spiele.length === 0); a.send({ type: 'start' }); await a.until((x) => /mindestens ein Spiel/.test(x.fehler()));
    a.send({ type: 'wahl', wahl: { spiele: ['schwimmen', 'stiche'], runden: 2 } }); await c.until((x) => x.s.wahl.runden === 2);
    a.send({ type: 'start' }); for (const x of [a, b, c]) await x.until((y) => y.seite === 'schwimmen' && y.s && y.s.game);
    assert.equal(a.key.code, b.key.code); assert.deepEqual([a.s.abend.nr, a.s.abend.von, a.s.abend.spiel], [1, 4, 'schwimmen']);
    const d = await new C('Dora').open({ type: 'join', spiel: 'schwimmen', name: 'Dora', code: a.key.code }); await d.until((x) => x.fehler()); assert.match(d.fehler(), /läuft schon/);
    a.send({ type: 'toLobby' }); await wait(100); assert.equal(a.seite, 'schwimmen', 'mitten im Spiel kommt man nicht zurück');
  } finally { await stop(srv, 'SIGKILL'); }
});

test('Ganzer Abend: Schwimmen und das Ansagespiel, Abwesende, Neustart, Zwischenstand, Gesamtsieger, neue Auswahl', { timeout: 240000 }, async () => {
  let srv = await boot();
  try {
    const cs = await tisch(['Anna', 'Ben']), [a, b] = cs;
    a.send({ type: 'figur', id: 'w36' }); a.send({ type: 'addBot' }); await a.until((x) => x.s.players.filter(Boolean).length === 3);
    a.send({ type: 'wahl', wahl: { spiele: ['schwimmen', 'stiche'] } }); a.send({ type: 'start' });
    await spielen(cs, () => cs.every((c) => c.s && c.s.game && c.s.game.phase === 'gameOver'));
    const p = a.s.abend.punkte; assert.ok(['0,2,3', '0,0,3'].includes(p.slice().sort().join()), `Punkte ${p}`); assert.equal(p[a.s.game.sieger], 3); // 0,0,3: zwei sind gleichzeitig ausgeschieden assert.deepEqual(a.s.abend.stand, p);
    a.send({ type: 'rematch' }); await b.until((x) => x.s.votes.length === 1); assert.equal(a.seite, 'schwimmen', 'erst wenn alle wollen');
    b.send({ type: 'rematch' }); for (const c of cs) await c.until((x) => x.seite === 'abend' && x.s && x.s.lauf);
    assert.equal(a.s.lauf.nr, 1); assert.deepEqual(a.s.lauf.ergebnisse[0].punkte, p); assert.equal(a.s.lauf.fertig, false);

    await wait(200); await stop(srv); srv = await boot(); // Server schläft beim Zwischenstand ein
    for (const c of cs) { c.s = null; await c.weiter(); await c.until((x) => x.s && x.s.lauf); } assert.deepEqual(b.s.lauf.ergebnisse[0].punkte, p);
    assert.equal(a.s.players[0].figur, 'w36');

    a.folgt = false; b.send({ type: 'start' }); // nicht nur der Gastgeber; Anna kommt nicht mit
    await b.until((x) => x.seite === 'stiche' && x.s && x.s.game); assert.equal(b.s.players[0].avatar, 'w36'); assert.equal(b.s.game.runden, 8); assert.equal(b.s.players[0].online, false);
    a.folgt = true; a.seite = 'abend'; a.ws.close(); await a.weiter(); await a.until((x) => x.seite === 'stiche' && x.s && x.s.game); // alte Seite wird umgeleitet
    await spielen(cs, () => a.s?.game?.verlauf.length >= 2);
    await wait(200); await stop(srv); srv = await boot(); // und mitten im Spiel
    for (const c of cs) { c.s = null; await c.weiter(); await c.until((x) => x.s && x.s.game); } assert.equal(a.s.abend.nr, 2);
    await spielen(cs, () => cs.every((c) => c.s && c.s.game && c.s.game.phase === 'gameOver'), 120000);
    const g = a.s.game, q = a.s.abend.punkte; g.stand.forEach((x, i) => { if (x === Math.max(...g.stand)) assert.equal(q[i], 3); });
    b.ws.close(); a.send({ type: 'rematch' }); // wer weg ist, hält niemanden auf
    await a.until((x) => x.seite === 'abend' && x.s && x.s.lauf); assert.equal(a.s.lauf.fertig, true);
    assert.deepEqual(A.stand(a.s.lauf.ergebnisse, 3), p.map((x, i) => x + q[i]));
    b.s = null; b.seite = 'stiche'; await b.weiter(); await b.until((x) => x.seite === 'abend' && x.s && x.s.lauf);
    const chef = a.s.host ? a : b; chef.send({ type: 'toLobby' }); await a.until((x) => x.s && !x.s.lauf); assert.equal(a.s.players.length, 8); assert.equal(a.s.players.filter(Boolean).length, 3);
    assert.ok(!srv.err, srv.err);
  } finally { await stop(srv, 'SIGKILL'); }
});

test('Schafkopf am Spieleabend: nur zu viert, eingestellte Länge, Neustart mittendrin, Punkte nach dem Endstand', { timeout: 240000 }, async () => {
  assert.deepEqual([2, 3, 4, 5].map((n) => A.spiel('schafkopf').passt(n)), [false, false, true, false]); assert.ok(A.STANDARD.spiele.includes('schafkopf'));
  let srv = await boot();
  try {
    const cs = await tisch(['Anna', 'Ben', 'Cleo']), [a, b, c] = cs;
    a.send({ type: 'wahl', wahl: { spiele: ['schafkopf', 'schwimmen'] } }); await a.until((x) => x.s.wahl.spiele.length === 2); a.send({ type: 'start' }); await a.until((x) => /Schafkopf geht nur zu viert/.test(x.fehler()));
    a.send({ type: 'addBot' }); await a.until((x) => x.s.players.filter(Boolean).length === 4); a.send({ type: 'start' });
    await spielen(cs, () => cs.every((x) => x.seite === 'schwimmen' && x.s?.game?.phase === 'gameOver')); const erst = a.s.abend.punkte;
    for (const x of cs) x.send({ type: 'rematch' }); for (const x of cs) await x.until((y) => y.seite === 'abend' && y.s?.lauf); b.send({ type: 'start' });
    for (const x of cs) await x.until((y) => y.seite === 'schafkopf' && y.s?.game); assert.equal(a.s.game.spieleGesamt, 8); assert.equal(a.s.rules.geier, true); assert.deepEqual([a.s.abend.nr, a.s.abend.von], [2, 2]);
    await spielen(cs, () => a.s?.game?.nr >= 3); await wait(200); await stop(srv); srv = await boot(); // Server schläft mitten im Spiel ein
    for (const x of cs) { x.s = null; await x.weiter(); await x.until((y) => y.s?.game); } assert.ok(a.s.game.nr >= 3); assert.equal(a.s.abend.nr, 2);
    await spielen(cs, () => cs.every((x) => x.s?.game?.phase === 'gameOver'), 120000);
    const g = a.s.game, q = a.s.abend.punkte; assert.equal(g.verlauf.length, 8); assert.deepEqual(q, A.punkte(A.plaetze(g.stand))); for (const i of g.sieger) assert.equal(q[i], 3);
    for (const x of cs) x.send({ type: 'rematch' }); for (const x of cs) await x.until((y) => y.seite === 'abend' && y.s?.lauf); assert.equal(c.s.lauf.fertig, true);
    assert.deepEqual(c.s.lauf.ergebnisse.map((e) => e.spiel), ['schwimmen', 'schafkopf']); assert.deepEqual(A.stand(c.s.lauf.ergebnisse, 4), erst.map((x, i) => x + q[i])); assert.ok(!srv.err, srv.err);
  } finally { await stop(srv, 'SIGKILL'); }
});

test('Watten am Spieleabend: Team gewinnt gemeinsam, Partner wechseln, vorzeitig Schluss', { timeout: 240000 }, async () => {
  const srv = await boot();
  try {
    const cs = await tisch(['Anna', 'Ben', 'Cleo', 'Dora']), [a] = cs;
    a.send({ type: 'wahl', wahl: { spiele: ['watten'], runden: 3 } }); a.send({ type: 'start' });
    for (const c of cs) await c.until((x) => x.seite === 'watten' && x.s && x.s.game); const partner1 = a.s.players[(a.s.seat + 2) % 4].name;
    assert.equal(a.s.game.bummerlTarget, 1);
    const t = Date.now(); while (a.s?.game?.phase !== 'gameOver') { // schnell fertig werden: hinschmeißen
      if (Date.now() - t > 100000) throw new Error('Watten hängt in ' + a.s?.game?.phase);
      for (const c of cs) {
        const g = c.s && c.s.game, x = (y) => c.send({ type: 'act', action: y }), me = c.s && c.s.seat; if (!g) continue;
        if (g.phase === 'play' && !g.bid && me === 1) x({ type: 'throwIn' });
        else if (['roundEnd', 'gameEnd'].includes(g.phase) && !g.ready.includes(me)) x({ type: 'ready' });
        else if (g.phase === 'gestrichen' && g.deciding === me % 2) x({ type: 'decide', play: true });
        else if (g.turn === me) { if (g.phase === 'cut') x({ type: 'skipCut' }); else if (g.phase === 'peek') x({ type: 'leave' }); else if (g.sayable?.length) x({ type: g.phase, card: g.sayable[0] }); }
      }
      await wait(110);
    }
    const p = a.s.abend.punkte; assert.deepEqual(p.slice().sort(), [0, 0, 3, 3]); assert.equal(p[0], p[2]); assert.equal(p[1], p[3]);
    a.send({ type: 'toLobby' }); await a.until((x) => x.seite === 'abend' && x.s && x.s.lauf); // Gastgeber darf gleich weiter
    for (const c of cs) await c.until((x) => x.seite === 'abend' && x.s && x.s.lauf); cs[2].send({ type: 'schluss' }); a.send({ type: 'start' }); await a.until((x) => x.seite === 'watten' && x.s && x.s.game); assert.notEqual(a.s.players[(a.s.seat + 2) % 4].name, partner1);
    assert.ok(!srv.err, srv.err);
  } finally { await stop(srv, 'SIGKILL'); }
});
