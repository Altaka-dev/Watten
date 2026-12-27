'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const os = require('node:os'), fs = require('node:fs'), path = require('node:path');
const WebSocket = require('ws');

const PORT = 3997, DB = process.env.TEST_DATABASE_URL || '', dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watten-k-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const u = Date.now().toString(36).slice(-5); // eigene Namen je Lauf
const boot = async () => {
  const p = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT, SAVE_MS: '100', DATA_DIR: dir, RENDER: '', DATABASE_URL: DB } });
  p.stderr.on('data', (d) => process.stderr.write(d));
  await new Promise((r) => p.stdout.on('data', (d) => { if (String(d).includes('läuft')) r(); }));
  return p;
};
const stop = (p) => new Promise((r) => { p.once('exit', r); p.kill('SIGTERM'); });
class C {
  constructor() { this.log = []; }
  async open(key) { this.ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`); this.ws.on('message', (d) => { const m = JSON.parse(d); this.log.push(m); if (m.type === 'state') this.s = m; if (m.type === 'joined') this.key = m; }); await new Promise((r) => this.ws.once('open', r)); if (key) this.send({ type: 'hallo', key }); return this; }
  send(m) { this.ws.send(JSON.stringify(m)); }
  /** Schickt etwas und wartet auf die nächste Antwort dieser Art. */
  async ask(m, ...types) { const n = this.log.length; this.send(m); const t = Date.now(); for (;;) { const x = this.log.slice(n).find((y) => types.includes(y.type)); if (x) return x; assert.ok(Date.now() - t < 8000, 'keine Antwort auf ' + JSON.stringify(m)); await wait(10); } }
  konto(was, x) { return this.ask({ type: 'konto', was, ...x }, 'konto', 'error'); }
}
const neu = async (key) => new C().open(key);

/** Alte Statistik aus der Zeit vor den Konten, unter dem kleingeschriebenen Namen. */
async function altdaten(name) {
  const e = { name, partien: 7, siege: 4, bummerl: 3, stiche: 105 };
  if (!DB) { fs.writeFileSync(path.join(dir, 'statistik.json'), JSON.stringify([e])); return; }
  const { Client } = require('pg'), c = new Client({ connectionString: DB }); await c.connect();
  await c.query('CREATE TABLE IF NOT EXISTS watten_statistik (id text PRIMARY KEY, name text NOT NULL, partien integer NOT NULL DEFAULT 0, siege integer NOT NULL DEFAULT 0, bummerl integer NOT NULL DEFAULT 0, stiche integer NOT NULL DEFAULT 0)');
  await c.query('INSERT INTO watten_statistik VALUES ($1,$2,7,4,3,105)', [name.toLowerCase(), name]); await c.end();
}

test('Konten: anlegen, alte Statistik übernehmen, umbenennen, PIN, Geräte, Verlauf', { timeout: 200000 }, async () => {
  const R = 'Robin' + u, L = 'Luisa' + u, N = 'Robsi' + u;
  await altdaten(R);
  let srv = await boot();
  try {
    const a = await neu();
    for (const pin of ['12', '12345', 'abcd', 1234, null]) assert.match((await a.konto('neu', { name: R, pin })).message, /vier Ziffern/);
    const k = await a.konto('neu', { name: R, pin: '4711' });
    assert.equal(k.name, R); assert.ok(k.key);
    let st = (await a.ask({ type: 'stats' }, 'stats')).list;
    assert.deepEqual(st, [{ name: R, partien: 7, siege: 4, bummerl: 3, stiche: 105 }], 'alte Zahlen übernommen');

    // Name geschützt: weder doppelt anlegen noch als Gast benutzen, auch nicht anders geschrieben
    const b = await neu();
    assert.match((await b.konto('neu', { name: R.toUpperCase(), pin: '0000' })).message, /gibt es schon/);
    const g = await b.ask({ type: 'create', name: R.toLowerCase() }, 'error', 'joined');
    assert.equal(g.type, 'error'); assert.equal(g.pin, true); assert.equal(g.home, true);
    assert.match((await b.konto('anmelden', { name: 'Gibtsnicht' + u, pin: '0000' })).message, /noch nicht/);
    assert.match((await b.konto('name', { name: 'Hacker' })).message, /neu an/);

    // Umbenennen, die Statistik bleibt; der alte Name ist wieder frei, ohne die Zahlen
    const lu = await neu(); const kl = await lu.konto('neu', { name: L, pin: '2222' });
    assert.match((await a.konto('name', { name: L.toLowerCase() })).message, /hat schon jemand/);
    assert.equal((await a.konto('name', { name: N })).name, N);
    st = (await a.ask({ type: 'stats' }, 'stats')).list; assert.equal(st[0].partien, 7); assert.equal(st[0].name, N);
    const c = await neu(); await c.konto('neu', { name: R, pin: '1111' });
    assert.equal((await c.ask({ type: 'stats' }, 'stats')).list[0].partien, 0);

    // Neues Gerät mit PIN, Gerät merkt sich das Konto auch nach einem Neustart
    const d = await neu(); const kd = await d.konto('anmelden', { name: N.toLowerCase(), pin: '4711' }); assert.equal(kd.name, N);
    await stop(srv); srv = await boot();
    const a2 = await neu(k.key); assert.equal((await a2.ask({ type: 'ping' }, 'konto')).name, N);
    // PIN ändern wirft die andern Geräte raus, dieses bleibt
    assert.match((await a2.konto('pin', { alt: '9999', pin: '5555' })).message, /alte PIN/);
    assert.equal((await a2.konto('pin', { alt: '4711', pin: '5555' })).name, N);
    assert.equal((await (await neu(kd.key)).ask({ type: 'ping' }, 'konto')).name, null);
    assert.equal((await (await neu(k.key)).ask({ type: 'ping' }, 'konto')).name, N);

    // Mit Konto am Tisch: Name kommt vom Konto; ein zweites Gerät übernimmt den Platz
    const r = await neu(k.key), l = await neu(kl.key), gast = await neu();
    r.send({ type: 'create', name: 'Quatsch' }); while (!r.s) await wait(10);
    assert.equal(r.s.players[0].name, N);
    const code = r.key.code;
    gast.send({ type: 'join', code, name: 'Gast' + u }); while (!gast.s) await wait(10);
    l.send({ type: 'join', code, name: '' }); while (!l.s) await wait(10);
    r.send({ type: 'addBot' }); while (r.s.players.some((p) => !p)) await wait(10);
    assert.ok(!JSON.stringify(gast.log).includes('sp-'), 'Kontonummern bleiben geheim');
    r.send({ type: 'start' }); while (!r.s.game) await wait(10);
    const l2 = await neu(kl.key); await l2.ask({ type: 'join', code, name: '' }, 'joined'); while (!l2.s) await wait(10);
    assert.equal(l2.s.seat, 2); assert.ok(l.log.some((m) => m.type === 'replaced'));

    // Partie zu Ende spielen: Verlauf und Statistik für die zwei mit Konto
    const cs = [r, gast, l2], t = Date.now();
    while (r.s.game.phase !== 'gameEnd' && r.s.game.phase !== 'gameOver') {
      assert.ok(Date.now() - t < 150000, 'Spiel hängt');
      for (const x of cs) {
        const G = x.s.game, me = x.s.seat, mine = G.turn === me, act = (action) => x.send({ type: 'act', action });
        if (G.phase === 'play' && G.canThrowIn && me === 1) act({ type: 'throwIn' });
        else if (G.phase === 'cut' && mine) act({ type: 'skipCut' });
        else if (G.offer?.to === me) act({ type: 'decline' });
        else if (['schlag', 'trumpf'].includes(G.phase) && mine && !G.offer) act({ type: G.phase, card: G.sayable[0] });
        else if (G.phase === 'gestrichen' && G.deciding === me % 2) act({ type: 'decide', play: true });
        else if (G.bid && G.bid.team !== me % 2) act({ type: 'hold' });
        else if (G.phase === 'play' && mine && G.legal.length) act({ type: 'play', card: G.legal[0] });
        else if (G.phase === 'roundEnd' && !G.ready.includes(me)) act({ type: 'ready' });
      }
      await wait(100);
    }
    const s = await r.ask({ type: 'stats' }, 'stats');
    assert.deepEqual(s.gaeste, ['Gast' + u]);
    assert.equal(s.list.find((x) => x.name === N).partien, 8); assert.equal(s.list.find((x) => x.name === L).partien, 1);
    assert.equal(s.ich.letzte.length, 1); assert.equal(s.ich.letzte[0].mit, L); assert.equal(s.ich.letzte[0].gegen.length, 2);
    assert.deepEqual(s.ich.partner, [{ name: L, partien: 1, siege: s.ich.letzte[0].won ? 1 : 0 }]);
    assert.equal((await gast.ask({ type: 'stats' }, 'stats')).ich, null);

    // Durchprobieren: auch viele gleichzeitige Versuche enden nach fünf falschen, dann hilft nicht einmal die richtige
    const x = await neu();
    for (let i = 0; i < 12; i++) x.send({ type: 'konto', was: 'anmelden', name: L, pin: String(3000 + i) });
    while (x.log.filter((m) => m.type === 'error').length < 12) await wait(20);
    assert.equal(x.log.filter((m) => /stimmt nicht/.test(m.message)).length, 5);
    assert.match((await x.konto('anmelden', { name: L, pin: '2222' })).message, /Zu viele falsche PINs/);
    assert.equal((await (await neu(kl.key)).ask({ type: 'ping' }, 'konto')).name, L, 'angemeldete Geräte bleiben drin');

    // Abmelden
    assert.equal((await (await neu(k.key)).konto('abmelden', {})).name, N); // erste Antwort ist das Hallo
    await wait(200); assert.equal((await (await neu(k.key)).ask({ type: 'ping' }, 'konto')).name, null);
  } finally { await stop(srv); }
});
