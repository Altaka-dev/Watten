'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const os = require('node:os'), fs = require('node:fs'), path = require('node:path');
const WebSocket = require('ws');
const R = require('../public/regeln');
const Z = require('../public/zeichen');

const PORT = 4036, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watten-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const boot = async () => {
  const p = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT, BOT_TAKEOVER_MS: '800', DATA_DIR: dir, RENDER: '', DATABASE_URL: '' } });
  await new Promise((r) => p.stdout.once('data', r));
  return p;
};
class C {
  constructor() { this.log = []; }
  open() { this.ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`); this.ws.on('message', (d) => { const m = JSON.parse(d); this.log.push({ ...m, at: Date.now() }); if (m.type === 'state') this.s = m; if (m.type === 'joined') this.key = { code: m.code, token: m.token }; }); return new Promise((r) => this.ws.once('open', r)); }
  send(m) { this.ws.send(JSON.stringify(m)); }
  of(t) { return this.log.filter((m) => m.type === t); }
  async until(f, ms = 15000) { const t = Date.now(); while (!f(this)) { if (Date.now() - t > ms) throw new Error('Zeit um: ' + f + ' ' + JSON.stringify(this.s?.game?.phase)); await wait(20); } }
}
/** Spielt für alle Menschen, bis stop() wahr ist. */
async function drive(cs, stop, ms = 60000) {
  const t = Date.now();
  while (!stop()) {
    assert.ok(Date.now() - t < ms, 'Spiel hängt in ' + cs[0].s.game.phase);
    for (const c of cs) {
      const g = c.s?.game; if (!g || c.ws.readyState !== 1) continue;
      const a = (x) => c.send({ type: 'act', action: x }), me = c.s.seat, mine = g.turn === me;
      if (g.phase === 'cut' && mine) a({ type: 'skipCut' });
      else if (g.offer?.to === me) a({ type: 'decline' });
      else if (g.phase === 'schlag' && mine && !g.offer) a({ type: 'schlag', card: g.hand[0] });
      else if (g.phase === 'trumpf' && mine && !g.offer) a({ type: 'trumpf', card: g.hand[0] });
      else if (g.bid && g.bid.team !== me % 2) a({ type: 'hold' });
      else if (g.phase === 'gestrichen' && g.deciding === me % 2) a({ type: 'decide', play: true });
      else if (g.phase === 'play' && mine && g.legal.length) a({ type: 'play', card: g.legal[0] });
      else if (['roundEnd', 'gameEnd'].includes(g.phase) && !g.ready.includes(me)) a({ type: 'ready' });
    }
    await wait(60);
  }
}

const { Game } = require('../engine');
const { decide, kann } = require('../bots');

/** Platz 2 ist der Bot, Platz 0 sein Partner. Trumpf Laub, Schlag Unter. */
function lage(hand, trick, turn = 2) {
  const g = new Game({ dealer: 3 });
  Object.assign(g, { phase: 'play', trumpf: 'G', schlag: 'U', turn, trickNo: 2, trick: trick.map(([seat, card]) => ({ seat, card })), peek: null, bid: null, value: 6 });
  g.hands = [['E8'], ['E9'], hand, ['EX']];
  return g.view(2);
}
const legt = (v, auftrag) => decide(v, { memo: { round: v.roundNo, asked: v.trickNo }, auftrag }).card;

test('Bot spart bei „Ich mach ihn“ und holt bei „Mach du“', () => {
  const hand = ['HK', 'GU', 'GA', 'E7'.replace('7', 'K'), 'H8'];
  const auf = lage(hand, []);
  assert.equal(legt(auf, 'spar'), 'H8');
  assert.equal(legt(auf, 'mach'), 'GU', 'stark genug, der Max bleibt in der Hand');
  assert.equal(legt(lage(hand, [[1, 'E7']]), 'mach'), 'HK');
  assert.equal(legt(lage(hand, [[3, 'E9'], [0, 'E8'], [1, 'EU']]), 'mach'), 'GU', 'als Letzter reicht die kleinste, die sticht');
  assert.equal(legt(lage(['H8', 'E8', 'SA'], [[1, 'HK']]), 'mach'), 'H8', 'geht es nicht, wird nichts verschwendet');
});

test('Hat der Partner schon gelegt und verliert, sticht der Bot trotz „Ich mach ihn“', () => {
  assert.equal(legt(lage(['GU', 'H8'], [[3, 'E9'], [0, 'E8'], [1, 'EA']]), 'spar'), 'GU');
});

test('Bot antwortet auf „Kannst du?“ nach seinem Blatt', () => {
  assert.equal(kann(lage(['HK', 'H8'], [[0, 'E8']], 1)), true);
  assert.equal(kann(lage(['SA', 'H8'], [[0, 'E8']], 1)), false);
  assert.equal(kann(lage(['EU', 'H8'], [[0, 'E8'], [1, 'HK']])), false);
  assert.equal(kann(lage(['GA', 'H8'], [[3, 'E9'], [0, 'E8'], [1, 'EA']])), true);
});

test('Server: Absprache hören alle, Pause, Ja und Nein nur vom Gefragten', { timeout: 60000 }, async () => {
  const srv = await boot();
  try {
    const cs = [];
    for (const [i, n] of ['Anna', 'Ben', 'Cilli', 'Dari'].entries()) {
      const c = new C(); await c.open(); cs.push(c);
      c.send(i ? { type: 'join', code: cs[0].key.code, name: n } : { type: 'create', name: n });
      await c.until((x) => x.s);
    }
    cs[0].send({ type: 'start' }); await cs[0].until((c) => c.s.game);
    cs[0].send({ type: 'stich', n: 0 }); await wait(80);
    assert.equal(cs[1].of('stich').length, 0, 'erst wenn gespielt wird');
    await drive(cs, () => cs[0].s.game.phase === 'play' && cs[0].s.game.trick.length === 0);
    await wait(100);
    const p = (i) => cs.find((c) => c.s.seat === i), los = cs[0].s.game.turn, a = p(los), b = p((los + 1) % 4), pal = p((los + 2) % 4);
    a.send({ type: 'stich', n: 2 }); await wait(100);
    for (const c of cs) { const { at, ...m } = c.of('stich')[0]; assert.deepEqual(m, { type: 'stich', seat: los, n: 2 }); assert.deepEqual(c.s.frage, { from: los, to: pal.s.seat }); }
    b.send({ type: 'stich', n: 3 }); a.send({ type: 'stich', n: 3 }); a.send({ type: 'stich', n: 0 });
    for (const n of [-1, 5, 1.5, '0', null, {}]) pal.send({ type: 'stich', n });
    await wait(100);
    assert.equal(b.of('stich').length, 1, 'Fremde antworten nicht, Pause gilt, Unsinn wird verworfen');
    pal.send({ type: 'stich', n: 4 }); await wait(100);
    assert.deepEqual([a.of('stich')[1].n, a.s.frage], [4, null]);
    pal.send({ type: 'stich', n: 4 }); await wait(80);
    assert.equal(a.of('stich').length, 2, 'nur eine Antwort');
    // Gefragt und dann einfach gelegt: Die Frage ist erledigt
    b.send({ type: 'stich', n: 2 }); await wait(100);
    assert.equal(a.s.frage.to, (los + 3) % 4);
    a.send({ type: 'act', action: { type: 'play', card: a.s.game.legal[0] } }); await wait(100);
    pal.send({ type: 'stich', n: 1 }); await wait(100);
    assert.equal(a.of('stich').length, 3, '„Mach du“ geht nicht mehr, wenn der Partner schon gelegt hat');
    await drive(cs, () => cs[0].s.game.trickNo === 2 || cs[0].s.game.phase !== 'play');
    await wait(100);
    assert.equal(a.s.frage, null);
  } finally { srv.kill('SIGKILL'); }
});
