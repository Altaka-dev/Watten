'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const os = require('node:os'), fs = require('node:fs'), path = require('node:path');
const WebSocket = require('ws');
const R = require('../public/stiche-regeln');

const PORT = 3997, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stiche-'));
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
  /** Jede Nachricht: nur eigene Karten, Trumpfkarte, offen gespielte Karten und beim Hellsehen die der andern; keine geheimen Ansagen. */
  pruefe(m) {
    const g = m.game; if (!g) return;
    const erlaubt = new Set([...g.hand, g.trumpfkarte, ...g.stich.map((x) => x.karte), ...(g.letzter ? g.letzter.stich.map((x) => x.karte) : []), ...(g.andere || []), ...m.events.flatMap((e) => [e.karte, e.trumpfkarte])]);
    for (const c of JSON.stringify(m).match(/"[RBGYZN]\d+"/g) || []) if (!erlaubt.has(c.slice(1, -1))) this.leck = `${c} in ${g.phase}`;
    if (g.blind && g.hand.some((c) => c !== '?')) this.leck = 'eigene Karte beim Hellsehen';
    if (g.rules.ansage === 'geheim' && !['rundenende', 'gameOver'].includes(g.phase) && (g.ansagen.some((a, i) => a != null && i !== m.seat) || m.events.some((e) => e.t === 'ansage' && 'zahl' in e))) this.leck = 'geheime Ansage';
    if (JSON.stringify(m).includes('gespielt')) this.leck = 'gespielt';
  }
  send(m) { this.ws.send(JSON.stringify(m)); }
  act(a) { this.send({ type: 'act', action: a }); }
  of(t) { return this.log.filter((m) => m.type === t); }
  async until(f, ms = 15000) { const t = Date.now(); while (!f(this)) { if (Date.now() - t > ms) throw new Error('Zeit um: ' + f); await wait(5); } return this; }
  async ask(m, ...types) { const n = this.log.length; this.send(m); let x; await this.until(() => (x = this.log.slice(n).find((y) => types.includes(y.type)))); return x; }
}
const neu = (key) => new C().open(key);
const tisch = async (namen) => { const cs = []; for (const [i, name] of namen.entries()) { const c = await neu(); cs.push(c); c.send({ type: i ? 'join' : 'create', spiel: 'stiche', name, code: i ? cs[0].key.code : undefined }); await c.until((x) => x.s); } return cs; };
/** Spielt einfach: zufällige Ansage, zufällige erlaubte Karte. */
function spiele(c) {
  const g = c.s.game, me = c.s.seat; if (!g || c.s.players[me].standin) return;
  const stand = JSON.stringify([g.runde, g.phase, g.turn, g.ready, g.stich, g.angesagt]); if (c.zuletzt === stand && Date.now() - c.um < 400) return; c.zuletzt = stand; c.um = Date.now();
  const w = (l) => l[Math.floor(Math.random() * l.length)];
  if (g.phase === 'rundenende') { if (!g.ready.includes(me)) c.act({ type: 'ready' }); }
  else if (g.phase === 'trumpfwahl') { if (g.turn === me) c.act({ type: 'trumpf', farbe: w(R.FARBEN) }); }
  else if (g.phase === 'ansage') { if (g.rules.ansage === 'offen' ? g.turn === me : !g.angesagt[me]) c.act({ type: 'ansage', zahl: w([...Array(g.runde + 1).keys()].filter((z) => z !== g.verboten)) }); }
  else if (g.phase === 'spiel' && g.turn === me) c.act({ type: 'karte', karte: g.blind ? '?' : w(R.erlaubt(g.hand, g.stich.map((x) => x.karte))) });
}

test('Seiten, Kartenbilder, Einladungslinks, Verwechslung der Spiele, Name an einer Stelle', { timeout: 30000 }, async () => {
  const srv = await boot();
  try {
    const get = (p) => fetch(`http://127.0.0.1:${PORT}${p}`, { redirect: 'manual' });
    for (const p of ['/', '/watten', '/schwimmen', '/stiche']) assert.equal((await get(p)).status, 200);
    assert.equal(typeof await (await get('/img/stiche/liste.json')).json(), 'object');
    const [s] = await tisch(['Anna']); assert.equal(s.s.spiel, 'stiche'); assert.equal(s.s.players.length, 6);
    assert.equal((await get(`/?tisch=${s.key.code}`)).headers.get('location'), `/stiche?tisch=${s.key.code}`);
    const x = await neu();
    for (const spiel of [undefined, 'schwimmen', 'constructor']) assert.equal((await x.ask({ type: 'join', spiel, code: s.key.code, name: 'Ben' }, 'anderesSpiel', 'joined')).spiel, 'stiche');
    const wurzel = path.join(__dirname, '..'), dateien = ['public/stiche.js', 'public/stiche.html', 'public/start.html', 'public/stiche-karten.js', 'public/stiche.css', 'server.js', 'stiche/engine.js', 'stiche/bots.js', 'stiche/raum.js'];
    for (const d of dateien) assert.ok(!fs.readFileSync(path.join(wurzel, d), 'utf8').includes(R.NAME), `Name steht auch in ${d}`);
  } finally { await stop(srv); }
});

test('Tisch: drei bis sechs, Regeln vom Gastgeber, verbotene Züge', { timeout: 30000 }, async () => {
  const srv = await boot();
  try {
    const cs = await tisch(['A', 'B', 'C', 'D', 'E', 'F']), x = await neu();
    assert.match((await x.ask({ type: 'join', spiel: 'stiche', code: cs[0].key.code, name: 'G' }, 'error')).message, /sechs Spieler/);
    assert.match((await cs[1].ask({ type: 'rules', rules: { eins: true } }, 'error')).message, /Gastgeber/);
    for (const i of [1, 3, 4, 5]) cs[i].send({ type: 'leave' });
    await cs[0].until((c) => c.s.players.filter(Boolean).length === 2);
    assert.match((await cs[0].ask({ type: 'start' }, 'error')).message, /zu dritt/);
    cs[0].send({ type: 'addBot' }); await cs[0].until((c) => c.s.players.filter(Boolean).length === 3);
    cs[0].send({ type: 'rules', rules: { ansage: 'geheim', eins: true, laenge: 'kurz' } }); await cs[0].until((c) => c.s.rules.laenge === 'kurz'); assert.equal(cs[0].s.rules.eins, false);
    cs[0].send({ type: 'start' }); await cs[2].until((c) => c.s.game); assert.equal(cs[2].s.game.runden, 8); assert.deepEqual(cs[2].s.players.map((p) => !!p.bot).sort(), [false, false, true]);
    await cs[0].until((c) => { spiele(cs[2]); if (c.s.game.phase === 'trumpfwahl') spiele(c); return c.s.game.phase === 'ansage'; });
    assert.match((await cs[0].ask({ type: 'act', action: { type: 'ansage', zahl: 5 } }, 'error')).message, /von 0 bis/);
    assert.match((await cs[0].ask({ type: 'act', action: { type: 'quatsch' } }, 'error')).message, /geht nicht/);
  } finally { await stop(srv); }
});

test('Neustart mitten in der Partie, bis zum Ende mit Bots, eigene Statistik, Revanche', { timeout: 120000 }, async () => {
  let srv = await boot();
  try {
    const n1 = 'Resi' + u, n2 = 'Toni' + u, a = await neu(), b = await neu();
    const ka = await a.ask({ type: 'konto', was: 'neu', name: n1, pin: '1234' }, 'konto'), kb = await b.ask({ type: 'konto', was: 'neu', name: n2, pin: '1234' }, 'konto');
    a.send({ type: 'create', spiel: 'stiche', name: '' }); await a.until((c) => c.s);
    b.send({ type: 'join', spiel: 'stiche', code: a.key.code, name: '' }); await b.until((c) => c.s);
    for (let i = 0; i < 2; i++) a.send({ type: 'addBot' });
    a.send({ type: 'rules', rules: { ansage: 'geheim', hellsehen: true, laenge: 'kurz' } });
    await a.until((c) => c.s.players.filter(Boolean).length === 4 && c.s.rules.hellsehen); a.send({ type: 'start' }); await b.until((c) => c.s.game);
    let cs = [a, b]; const t0 = Date.now();
    while (a.s.game.runde < 3 || a.s.game.phase !== 'spiel') { cs.forEach(spiele); await wait(5); assert.ok(Date.now() - t0 < 40000); }
    a.ws.close(); b.ws.close(); await wait(500); // ohne Menschen macht der Tisch Pause
    const datei = async () => { if (!process.env.TEST_DATABASE_URL) return JSON.parse(fs.readFileSync(path.join(dir, 'partien.json')))[a.key.code].data; const { Client } = require('pg'), c = new Client({ connectionString: process.env.TEST_DATABASE_URL }); await c.connect(); const r = await c.query('SELECT data FROM watten_partien WHERE code=$1', [a.key.code]); await c.end(); return r.rows[0].data; };
    const vorher = (await datei()).game;
    await stop(srv); srv = await boot();
    const a2 = await neu(ka.key), b2 = await neu(kb.key);
    a2.send({ type: 'resume', ...a.key }); await a2.until((c) => c.s);
    assert.deepEqual(a2.s.game.stand, vorher.stand); assert.equal(a2.s.game.runde, vorher.runde); assert.deepEqual(a2.s.game.verlauf, vorher.verlauf); assert.ok(a2.s.game.hand.every((c) => vorher.haende[0].includes(c)));
    b2.send({ type: 'join', spiel: 'stiche', code: a.key.code, name: '' }); await b2.until((c) => c.s); assert.equal(b2.s.seat, 1); // mit Konto ohne Rückfrage zurück
    cs = [a2, b2]; const t = Date.now();
    while (a2.s.game.phase !== 'gameOver') { cs.forEach(spiele); await wait(5); assert.ok(Date.now() - t < 80000, `hängt: ${JSON.stringify(a2.s.game)}`); }
    assert.equal([a, b, a2, b2].map((c) => c.leck).filter(Boolean).join(), '', 'Geheimes verschickt');
    const g = a2.s.game, st = await a2.ask({ type: 'stats', spiel: 'stiche' }, 'stats');
    st.list.forEach((p, i) => {
      const pk = g.verlauf.map(([x, y]) => R.punkte(x[i], y[i]));
      assert.deepEqual(p, { name: [n1, n2][i], partien: 1, siege: g.sieger.includes(i) ? 1 : 0, ansagen: 8, treffer: pk.filter((x) => x > 0).length, endstand: g.stand[i], runde: Math.max(...pk) });
    });
    assert.equal((await a2.ask({ type: 'stats' }, 'stats')).list[0].partien, 0); assert.equal((await a2.ask({ type: 'stats', spiel: 'schwimmen' }, 'stats')).list[0].partien, 0, 'Statistiken bleiben getrennt');
    a2.send({ type: 'rematch' }); await b2.until((c) => c.s.votes.length === 1); b2.send({ type: 'rematch' }); await a2.until((c) => c.s.game.phase !== 'gameOver' && c.s.game.runde === 1);
    assert.equal(srv.err || '', '');
  } finally { await stop(srv, 'SIGKILL'); }
});

test('Verbindung weg: Bot springt ein, auch bei gleichzeitiger Ansage; zurück an den Tisch', { timeout: 90000 }, async () => {
  const srv = await boot({ BOT_TAKEOVER_MS: '150', IDLE_MS: '300' });
  try {
    const [a, b, c] = await tisch(['Anna', 'Ben', 'Cilli']);
    a.send({ type: 'rules', rules: { ansage: 'verdeckt', laenge: 'kurz' } }); await a.until((x) => x.s.rules.ansage === 'verdeckt'); a.send({ type: 'start' }); await c.until((x) => x.s.game);
    b.ws.close(); await a.until((x) => x.s.players[1].standin);
    const b2 = await neu(); b2.send({ type: 'resume', ...b.key }); await b2.until((x) => x.s); assert.equal(b2.s.players[1].standin, false);
    // Cilli träumt: Sie wird angestupst, dann übernimmt auf Wunsch ein Bot
    const t = Date.now(); let geholt = false;
    while (a.s.game.phase !== 'gameOver') { spiele(a); spiele(b2); if (a.s.idle.includes(2) && !a.s.players[2].standin) { a.send({ type: 'takeOver' }); geholt = true; await wait(30); } await wait(5); assert.ok(Date.now() - t < 80000, 'hängt'); }
    assert.ok(geholt); assert.ok(c.of('nudge').length);
    a.send({ type: 'toLobby' }); await b2.until((x) => !x.s.game && x.s.players.length === 6);
    assert.equal(srv.err || '', '');
  } finally { await stop(srv, 'SIGKILL'); }
});
