'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const os = require('node:os'), fs = require('node:fs'), path = require('node:path');
const WebSocket = require('ws');
const R = require('../public/schwimmen-regeln');

const PORT = 3996, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'schwimmen-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const u = Date.now().toString(36).slice(-5);
const boot = async (env = {}) => {
  const p = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT, SAVE_MS: '100', SCHWIMM_TEMPO: '0.02', DATA_DIR: dir, RENDER: '', DATABASE_URL: process.env.TEST_DATABASE_URL || '', ...env } });
  p.stderr.on('data', (d) => { p.err = (p.err || '') + d; });
  await new Promise((r, nein) => { p.once('exit', () => nein(new Error('Server startet nicht: ' + p.err))); p.stdout.on('data', (d) => { if (String(d).includes('läuft')) r(); }); });
  return p;
};
const stop = (p, sig = 'SIGTERM') => new Promise((r) => { p.once('exit', r); p.kill(sig); });
class C {
  constructor() { this.log = []; }
  async open(key) { this.ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`); this.ws.on('error', () => {}); this.ws.on('message', (d) => { const m = JSON.parse(d); this.log.push(m); if (m.type === 'state') { this.s = m; this.pruefe(m); } if (m.type === 'joined') this.key = { code: m.code, token: m.token }; }); await new Promise((r) => this.ws.once('open', r)); if (key) this.send({ type: 'hallo', key }); return this; }
  /** Jede Nachricht: Vor dem Aufdecken stehen nur eigene Karten, die Mitte und offen getauschte Karten drin. */
  pruefe(m) {
    const g = m.game; if (!g || ['aufdecken', 'gameOver'].includes(g.phase)) return;
    const auf = m.events.filter((e) => e.t === 'aufdecken').length; if (auf) return;
    const erlaubt = new Set([...g.hand, ...g.mitte, ...m.events.flatMap((e) => [...(e.gibt || []), ...(e.nimmt || []), ...(e.alt || []), ...(e.mitte || [])])]);
    for (const c of JSON.stringify(m).match(/"[EGHS][789XUOKA]"/g) || []) if (!erlaubt.has(c.slice(1, 3))) this.leck = `${c} in ${g.phase}`;
    if (JSON.stringify(m).includes('bekannt')) this.leck = 'bekannt';
  }
  send(m) { this.ws.send(JSON.stringify(m)); }
  act(a) { this.send({ type: 'act', action: a }); }
  of(t) { return this.log.filter((m) => m.type === t); }
  async until(f, ms = 15000) { const t = Date.now(); while (!f(this)) { if (Date.now() - t > ms) throw new Error('Zeit um: ' + f); await wait(5); } return this; }
  async ask(m, ...types) { const n = this.log.length; this.send(m); let x; await this.until(() => (x = this.log.slice(n).find((y) => types.includes(y.type)))); return x; }
}
const neu = (key) => new C().open(key);
const tisch = async (namen) => { const cs = []; for (const [i, name] of namen.entries()) { const c = await neu(); cs.push(c); c.send({ type: i ? 'join' : 'create', spiel: 'schwimmen', name, code: i ? cs[0].key.code : undefined }); await c.until((x) => x.s); } return cs; };
/** Spielt einfach: Der, der dran ist, tauscht zufällig, schiebt oder klopft. */
function spiele(c) {
  const g = c.s.game, me = c.s.seat; if (!g || c.s.players[me].standin) return;
  const stand = JSON.stringify([g.runde, g.phase, g.turn, g.ready, g.mitte, g.letzte, g.nach]); if (c.zuletzt === stand && Date.now() - c.um < 400) return; c.zuletzt = stand; c.um = Date.now(); // der Server bremst sehr schnelle Browser, dann noch einmal
  if (g.phase === 'aufdecken') { if (g.leben[me] >= 0 && !g.ready.includes(me)) c.act({ type: 'ready' }); return; }
  if (g.turn !== me) return;
  if (g.phase === 'geber') c.act({ type: Math.random() < 0.5 ? 'behalten' : 'anderes' });
  else if (g.nach) c.act({ type: 'fertig' });
  else if (g.klopfen && Math.random() < 0.4) c.act({ type: 'klopfen' });
  else if (!g.schieben || Math.random() < 0.6) c.act({ type: 'tauschen', gib: g.hand[0], nimm: g.mitte[1] });
  else c.act({ type: 'schieben' });
}

test('Seiten, Einladungslinks und Verwechslung der Spiele', { timeout: 30000 }, async () => {
  const srv = await boot();
  try {
    const get = (p) => fetch(`http://127.0.0.1:${PORT}${p}`, { redirect: 'manual' });
    assert.match(await (await get('/')).text(), /<title>Kartenrunde/);
    assert.match(await (await get('/watten')).text(), /<h1>Watten/); assert.match(await (await get('/schwimmen')).text(), /alt="Schwimmen"/);
    const [s] = await tisch(['Anna']), w = await neu(); w.send({ type: 'create', name: 'Ben' }); await w.until((x) => x.s);
    assert.equal(s.s.spiel, 'schwimmen'); assert.equal(s.s.players.length, 8); assert.equal(w.s.size, 4);
    assert.equal((await get(`/?tisch=${s.key.code}`)).headers.get('location'), `/schwimmen?tisch=${s.key.code}`);
    assert.equal((await get(`/?tisch=${w.key.code}`)).headers.get('location'), `/watten?tisch=${w.key.code}`);
    const x = await neu();
    assert.equal((await x.ask({ type: 'join', code: s.key.code, name: 'Cilli' }, 'anderesSpiel', 'joined')).spiel, 'schwimmen');
    assert.equal((await x.ask({ type: 'join', spiel: 'schwimmen', code: w.key.code, name: 'Cilli' }, 'anderesSpiel', 'joined')).spiel, 'watten');
  } finally { await stop(srv); }
});

test('Tisch: acht Plätze, Regeln nur vom Gastgeber, leere Plätze fallen weg, verbotene Züge', { timeout: 30000 }, async () => {
  const srv = await boot();
  try {
    const cs = await tisch(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']), x = await neu();
    assert.match((await x.ask({ type: 'join', spiel: 'schwimmen', code: cs[0].key.code, name: 'I' }, 'error')).message, /acht Spieler/);
    assert.match((await cs[1].ask({ type: 'rules', rules: { leben: 5 } }, 'error')).message, /Gastgeber/);
    assert.match((await cs[1].ask({ type: 'start' }, 'error')).message, /Gastgeber/);
    for (const i of [2, 4, 5, 6, 7]) cs[i].send({ type: 'leave' });
    await cs[0].until((c) => c.s.players.filter(Boolean).length === 3);
    cs[0].send({ type: 'rules', rules: { leben: 5, klopfen: 'Unsinn', feuer: false } });
    await cs[0].until((c) => c.s.rules.leben === 5); assert.deepEqual(cs[0].s.rules, { ...R.STANDARD, leben: 5, feuer: false });
    cs[0].send({ type: 'start' }); await cs[3].until((c) => c.s.game);
    assert.deepEqual(cs[3].s.players.map((p) => p.name), ['A', 'B', 'D']); assert.equal(cs[3].s.seat, 2); assert.deepEqual(cs[3].s.game.leben, [5, 5, 5]);
    const d = [cs[0], cs[1], cs[3]], on = () => d[d[0].s.game.turn];
    while (d[0].s.game.phase === 'geber') { on().act({ type: 'behalten' }); await wait(60); }
    if (d[0].s.game.phase === 'zug') {
      const c = on(), g = c.s.game;
      assert.match((await c.ask({ type: 'act', action: { type: 'klopfen' } }, 'error')).message, /jeder einmal/);
      assert.match((await c.ask({ type: 'act', action: { type: 'tauschen', gib: g.hand.slice(0, 2), nimm: g.mitte.slice(0, 2) } }, 'error')).message, /nicht zwei/);
      assert.match((await d[(g.turn + 1) % 3].ask({ type: 'act', action: { type: 'schieben' } }, 'error')).message, /nicht dran/);
    }
  } finally { await stop(srv); }
});

test('Neustart mitten in der Partie, dann bis zum Ende mit Bots, eigene Statistik, Revanche', { timeout: 90000 }, async () => {
  let srv = await boot();
  try {
    const n1 = 'Luisa' + u, n2 = 'Marc' + u, a = await neu(), b = await neu();
    const ka = await a.ask({ type: 'konto', was: 'neu', name: n1, pin: '1234' }, 'konto'), kb = await b.ask({ type: 'konto', was: 'neu', name: n2, pin: '1234' }, 'konto');
    a.send({ type: 'create', spiel: 'schwimmen', name: '' }); await a.until((c) => c.s);
    b.send({ type: 'join', spiel: 'schwimmen', code: a.key.code, name: '' }); await b.until((c) => c.s);
    for (let i = 0; i < 4; i++) a.send({ type: 'addBot' });
    await a.until((c) => c.s.players.filter(Boolean).length === 6);
    a.send({ type: 'start' }); await b.until((c) => c.s.game);
    let cs = [a, b]; const t0 = Date.now();
    while (a.s.game.runde < 2 || a.s.game.phase !== 'zug') { cs.forEach(spiele); await wait(5); assert.ok(Date.now() - t0 < 30000); }
    a.ws.close(); b.ws.close(); await wait(400); // ohne Menschen macht der Tisch Pause
    const datei = async () => { const { Client } = process.env.TEST_DATABASE_URL ? require('pg') : {}; if (!Client) return JSON.parse(fs.readFileSync(path.join(dir, 'partien.json')))[a.key.code].data; const c = new Client({ connectionString: process.env.TEST_DATABASE_URL }); await c.connect(); const r = await c.query('SELECT data FROM watten_partien WHERE code=$1', [a.key.code]); await c.end(); return r.rows[0].data; };
    const vorher = (await datei()).game;
    await stop(srv); srv = await boot();
    const a2 = await neu(ka.key), b2 = await neu(kb.key);
    a2.send({ type: 'resume', ...a.key }); await a2.until((c) => c.s);
    assert.deepEqual(a2.s.game.hand, vorher.haende[0]); assert.deepEqual(a2.s.game.leben, vorher.leben); assert.equal(a2.s.game.runde, vorher.runde);
    b2.send({ type: 'join', spiel: 'schwimmen', code: a.key.code, name: '' }); await b2.until((c) => c.s); // mit Konto ohne Rückfrage zurück
    assert.equal(b2.s.seat, 1); assert.deepEqual(b2.s.game.hand, vorher.haende[1]);
    cs = [a2, b2]; const t = Date.now();
    while (a2.s.game.phase !== 'gameOver') { cs.forEach(spiele); await wait(5); assert.ok(Date.now() - t < 60000, `Partie hängt: ${JSON.stringify([a2.s.game, a2.s.players, a2.s.idle])}`); }
    assert.equal([a, b, a2, b2].map((c) => c.leck).filter(Boolean).join(), '', 'fremde Karten verschickt');
    const st = await a2.ask({ type: 'stats', spiel: 'schwimmen' }, 'stats');
    assert.deepEqual(st.list.map((p) => [p.name, p.partien]), [[n1, 1], [n2, 1]]);
    for (const p of st.list) { assert.equal(p.siege + p.untergegangen, 1); assert.ok(p.siege || p.leben === 3, 'wer untergeht, hat vorher drei Leben verloren'); }
    assert.equal((await a2.ask({ type: 'stats' }, 'stats')).list[0].partien, 0, 'Watten-Statistik bleibt getrennt');
    a2.send({ type: 'rematch' }); await b2.until((c) => c.s.votes.length === 1); b2.send({ type: 'rematch' });
    await a2.until((c) => c.s.game.phase !== 'gameOver' && c.s.game.leben.some((l) => l > 0) && !c.s.votes.length);
    assert.equal(srv.err || '', '');
  } finally { await stop(srv, 'SIGKILL'); }
});

test('Verbindung weg: Bot springt ein, Rückkehr; Ausgeschiedene schauen zu und halten nichts auf', { timeout: 90000 }, async () => {
  const srv = await boot({ BOT_TAKEOVER_MS: '150', IDLE_MS: '400' });
  try {
    const [a, b] = await tisch(['Anna', 'Ben']);
    a.send({ type: 'addBot' }); await a.until((c) => c.s.players.filter(Boolean).length === 3); a.send({ type: 'rules', rules: { leben: 2 } }); a.send({ type: 'start' }); await b.until((c) => c.s.game);
    b.ws.close(); await a.until((c) => c.s.players[1].standin);
    const b2 = await neu(); b2.send({ type: 'resume', ...b.key }); await b2.until((c) => c.s); assert.equal(b2.s.players[1].standin, false);
    // Ben spielt absichtlich schlecht, bis er raus ist; danach läuft es ohne ihn weiter
    const t = Date.now(); let raus = false;
    while (a.s.game.phase !== 'gameOver') { spiele(a); if (b2.s.game.leben[1] >= 0) spiele(b2); else if (!raus && a.s.game.phase !== 'gameOver') { raus = true; assert.match((await b2.ask({ type: 'act', action: { type: 'schieben' } }, 'error')).message, /ausgeschieden|niemand/); } await wait(5); assert.ok(Date.now() - t < 60000, 'hängt'); }
    a.send({ type: 'toLobby' }); await b2.until((c) => !c.s.game); assert.equal(b2.s.players.length, 8);
    assert.equal(srv.err || '', '');
  } finally { await stop(srv, 'SIGKILL'); }
});
