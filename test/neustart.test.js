'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const os = require('node:os'), fs = require('node:fs'), path = require('node:path');
const WebSocket = require('ws');

const PORT = 3998, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watten-n-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const boot = async (env = {}) => {
  const p = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT, IDLE_MS: '700', SAVE_MS: '200', DATA_DIR: dir, RENDER: '', DATABASE_URL: process.env.TEST_DATABASE_URL || '', ...env } });
  p.stderr.on('data', (d) => { p.err = (p.err || '') + d; });
  await new Promise((r) => { p.stdout.on('data', (d) => { if (String(d).includes('läuft')) r(); }); });
  return p;
};
const stop = (p, sig) => new Promise((r) => { p.once('exit', r); p.kill(sig); });
class C {
  constructor() { this.log = []; }
  async open() { this.ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`); this.ws.on('error', () => {}); this.ws.on('message', (d) => { const m = JSON.parse(d); this.log.push(m); if (m.type === 'state') this.s = m; if (m.type === 'joined') this.key = { code: m.code, token: m.token }; }); await new Promise((r) => this.ws.once('open', r)); return this; }
  send(m) { this.ws.send(JSON.stringify(m)); }
  act(a) { this.send({ type: 'act', action: a }); }
  of(t) { return this.log.filter((m) => m.type === t); }
  async until(f, ms = 15000) { const t = Date.now(); while (!f(this)) { if (Date.now() - t > ms) throw new Error('Zeit um: ' + f); await wait(15); } return this; }
}
async function table(names, pin) {
  const cs = [];
  for (const [i, n] of names.entries()) { const c = await new C().open(); cs.push(c); if (pin) { c.send({ type: 'konto', was: 'neu', name: n, pin }); await c.until((x) => x.of('konto').length); } c.send(i ? { type: 'join', code: cs[0].key.code, name: n } : { type: 'create', name: n }); await c.until((x) => x.s); }
  return cs;
}
const uniq = Date.now().toString(36).slice(-5);

test('Verträumt: anstupsen, Bot übernimmt auf Knopfdruck, Rückkehr jederzeit', { timeout: 60000 }, async () => {
  const srv = await boot();
  try {
    const cs = await table(['A', 'B', 'C', 'D']);
    cs[0].send({ type: 'start' }); await Promise.all(cs.map((c) => c.until((x) => x.s.game)));
    const s = cs[0].s.game.turn, dream = cs[s], other = cs[(s + 1) % 4];
    other.send({ type: 'takeOver' }); await wait(80);
    assert.ok(!other.s.players[s].standin, 'nicht vor dem Anstupsen');
    await dream.until((c) => c.of('nudge').length);
    await other.until((c) => c.s.idle.includes(s));
    assert.equal(other.of('nudge').length, 0);
    dream.send({ type: 'takeOver' }); await wait(80);
    assert.ok(!dream.s.players[s].standin, 'nicht für sich selbst');
    other.send({ type: 'takeOver' });
    await other.until((c) => c.s.players[s].standin && c.s.idle.length === 0);
    await other.until((c) => c.s.game.phase !== 'cut' || c.s.game.turn !== s); // Bot handelt
    dream.send({ type: 'back' });
    await other.until((c) => !c.s.players[s].standin);
    assert.ok(other.of('notice').some((n) => n.kind === 'back'));
  } finally { await stop(srv, 'SIGKILL'); }
});

for (const sig of ['SIGTERM', 'SIGKILL']) {
  test(`Neustart mitten in der Runde (${sig}): gleiche Plätze, gleiche Karten, Partie läuft weiter`, { timeout: 60000 }, async () => {
    let srv = await boot({ IDLE_MS: '30000' });
    try {
      const names = ['Anna', 'Ben', 'Cilli', 'Dari'].map((n) => n + uniq + sig[4]);
      const cs = await table(names, '1234');
      cs[0].send({ type: 'start' }); await Promise.all(cs.map((c) => c.until((x) => x.s.game)));
      const G = () => cs[0].s.game, on = async (seat, a) => { cs[seat].act(a); await wait(60); };
      await on(G().turn, { type: 'skipCut' });
      await on(G().turn, { type: 'schlag', card: cs[G().turn].s.game.hand[0] });
      await on(G().turn, { type: 'trumpf', card: cs[G().turn].s.game.hand[0] });
      for (let i = 0; i < 4; i++) await on(G().turn, { type: 'play', card: cs[G().turn].s.game.legal[0] });
      await Promise.all(cs.map((c) => c.until((x) => x.s.game.trickNo === 2))); // bei allen angekommen
      await on(G().turn, { type: 'play', card: cs[G().turn].s.game.legal[0] });
      assert.equal(G().trick.length, 1, 'Karte liegt schon vor dem Neustart nicht');
      const before = cs.map((c) => ({ ...c.s.game })), keys = cs.map((c) => c.key);
      if (sig === 'SIGKILL') await wait(700); // Absturz: Zuletzt Gespeichertes zählt
      await stop(srv, sig); srv = await boot({ IDLE_MS: '30000' });
      const back = [];
      for (const k of keys) { const c = await new C().open(); c.send({ type: 'resume', ...k }); await c.until((x) => x.s?.game); back.push(c); }
      await wait(150);
      for (let i = 0; i < 4; i++) for (const f of ['hand', 'turn', 'trick', 'score', 'schlag', 'trumpf', 'trickNo', 'tricksWon', 'dealer']) assert.deepEqual(back[i].s.game[f], before[i][f], f);
      const t = back[0].s.game.turn;
      back[t].act({ type: 'play', card: back[t].s.game.legal[0] });
      await back[0].until((c) => c.s.game.trick.length === 2);
      const x = await new C().open(); x.send({ type: 'resume', code: keys[0].code, token: 'falsch' }); await x.until((c) => c.of('error').length);
      back[0].send({ type: 'stats' }); await back[0].until((c) => c.of('stats').length);
      assert.equal(back[0].of('stats')[0].durable, true);
      assert.equal(back[0].of('stats')[0].list.reduce((a, e) => a + e.stiche, 0), 1);
    } finally { await stop(srv, 'SIGKILL'); }
  });
}
