'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const os = require('node:os'), fs = require('node:fs'), path = require('node:path');
const WebSocket = require('ws');
const R = require('../public/regeln');
const Z = require('../public/zeichen');

const PORT = 3999, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watten-'));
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

test('Server: Deuten, Emotes, Bot-Vertretung, Wiederkommen, Statistik', { timeout: 120000 }, async () => {
  let srv = await boot();
  try {
    const cs = [];
    for (const [i, n] of ['Anna', 'Ben', 'Cilli', 'Dari'].entries()) {
      const c = new C(); await c.open(); cs.push(c);
      c.send({ type: 'konto', was: 'neu', name: n, pin: '1234' }); await c.until((x) => x.of('konto').length);
      c.send(i ? { type: 'join', code: cs[0].key.code, name: n } : { type: 'create', name: n });
      await c.until((x) => x.s);
    }
    // Jede Figur nur einmal am Tisch
    assert.equal(new Set(cs[0].s.players.map((p) => p.avatar)).size, 4);
    const frei = Z.AVATARE.find((a) => !cs[0].s.players.some((p) => p.avatar === a.id)).id;
    cs[0].send({ type: 'avatar', id: frei }); await wait(80);
    cs[1].send({ type: 'avatar', id: frei }); cs[2].send({ type: 'avatar', id: '../x' }); await wait(80);
    assert.deepEqual(cs[3].s.players.map((p) => p.avatar === frei), [true, false, false, false]);
    assert.ok(cs[1].of('error').length && Z.AVATARE.some((a) => a.id === cs[2].s.players[2].avatar));
    cs[0].send({ type: 'start' });
    await cs[0].until((c) => c.s.game);
    cs[0].send({ type: 'sign', right: true, left: 2 }); // vor der Ansage: nichts
    await drive(cs, () => cs[0].s.game.phase === 'play' && cs[0].s.game.trick.length === 0);
    await wait(100);
    assert.equal(cs[1].of('sign').length, 0, 'Schultern erst nach der Ansage');

    // Haubi plus zwei Schläge: Alle vier sehen genau dieselbe Nachricht, kein Text, keine Wertung
    cs[0].send({ type: 'sign', right: true, left: 2 });
    await wait(150);
    for (const c of cs) { const { at, ...m } = c.of('sign')[0]; assert.deepEqual(m, { type: 'sign', seat: cs[0].s.seat, right: true, left: 2, krit: null }); }
    cs[0].send({ type: 'sign', krit: 'max' }); await wait(100);
    assert.equal(cs[1].of('sign').length, 1, 'Pause wird eingehalten');
    cs[1].send({ type: 'sign', krit: 'spitz' }); cs[2].send({ type: 'sign', krit: '__proto__' }); cs[3].send({ type: 'sign', left: 99 }); await wait(100);
    assert.deepEqual(cs[0].of('sign').slice(1).map((m) => m.krit || m.left), ['spitz', 3]);
    await wait(3 * Z.DAUER + Z.PAUSE);
    cs[0].send({ type: 'sign', krit: 'max' }); await wait(100);
    assert.equal(cs[1].of('sign').at(-1).krit, 'max');

    cs[3].send({ type: 'sign', krit: 'nix' }); await wait(100);
    assert.equal(cs[0].of('sign').at(-1).krit, 'nix');

    // Partner fragen: nur bei offenem Gebot der Gegner, Antwort sehen nur die zwei Partner
    cs[0].send({ type: 'ask' }); await wait(60); assert.equal(cs[0].s.ask, null);
    cs[1].send({ type: 'act', action: { type: 'raise' } }); await cs[0].until((c) => c.s.game.bid);
    cs[1].send({ type: 'ask' }); await wait(60); assert.equal(cs[1].s.ask, null, 'Bieter darf nicht fragen');
    cs[0].send({ type: 'ask' }); await cs[2].until((c) => c.s.ask);
    cs[1].send({ type: 'answerAsk', n: 0 }); cs[2].send({ type: 'answerAsk', n: 7 }); await wait(80);
    assert.equal(cs[0].s.ask.answer, null);
    cs[2].send({ type: 'answerAsk', n: 2 }); await cs[0].until((c) => c.s.ask.answer === 2);
    assert.equal(cs[1].s.ask, null); assert.equal(cs[3].s.ask, null);
    assert.ok(!cs[1].of('state').some((m) => m.ask));
    cs[0].send({ type: 'act', action: { type: 'hold' } }); await cs[0].until((c) => !c.s.game.bid && !c.s.ask);

    cs[2].send({ type: 'emote', n: 3, text: 'böse' }); cs[2].send({ type: 'emote', n: 4 }); cs[2].send({ type: 'emote', n: 8 }); await wait(100);
    assert.equal(cs[0].of('emote').length, 1);
    assert.deepEqual(Object.keys(cs[0].of('emote')[0]).sort(), ['at', 'n', 'seat', 'type']);

    // Verbindung weg: Hinweis, dann Bot, dann zurück auf denselben Platz mit denselben Karten
    const hand = cs[1].s.game.hand, seat = cs[1].s.seat, key = cs[1].key;
    cs[1].ws.terminate();
    await cs[0].until((c) => c.of('notice').some((n) => n.kind === 'away' && n.name === 'Ben'));
    assert.ok(!cs[0].s.players[seat].standin);
    const back = new C(); await back.open(); back.send({ type: 'resume', ...key }); await back.until((c) => c.s?.game);
    assert.equal(back.s.seat, seat); assert.deepEqual(back.s.game.hand, hand);
    await cs[0].until((c) => c.of('notice').some((n) => n.kind === 'back'));
    back.ws.terminate();
    await cs[0].until((c) => c.of('notice').some((n) => n.kind === 'bot'));
    assert.ok(cs[0].s.players[seat].standin);
    const three = [cs[0], cs[2], cs[3]], round = cs[0].s.game.roundNo;
    await drive(three, () => cs[0].s.game.roundNo > round || cs[0].s.game.phase === 'roundEnd');
    const b2 = new C(); await b2.open(); b2.send({ type: 'resume', ...key }); await b2.until((c) => c.s?.game);
    assert.equal(b2.s.seat, seat); assert.ok(!b2.s.players[seat].standin);

    cs[0].send({ type: 'stats' }); await cs[0].until((c) => c.of('stats').length);
    const stiche = cs[0].of('stats')[0].list.reduce((x, e) => x + e.stiche, 0);
    assert.ok(stiche >= 3);
    await wait(1200);
    srv.kill('SIGTERM'); await wait(400); srv = await boot(); // Neustart: Werte sind noch da
    const n = new C(); await n.open(); n.send({ type: 'konto', was: 'anmelden', name: 'anna', pin: '1234' }); await n.until((c) => c.of('konto').length); n.send({ type: 'create', name: 'egal' }); await n.until((c) => c.s); n.send({ type: 'stats' }); await n.until((c) => c.of('stats').length);
    assert.equal(n.of('stats')[0].list[0].stiche, cs[0].of('stats')[0].list.find((e) => e.name === 'Anna').stiche);

    // Zu zweit gibt es kein Deuten
    n.send({ type: 'size', n: 2 }); n.send({ type: 'addBot' }); n.send({ type: 'start' }); await n.until((c) => c.s.game?.hand.length === 5 || (c.s.game?.phase === 'cut' && c.s.game.turn === 0 && (c.send({ type: 'act', action: { type: 'skipCut' } }), false)));
    n.send({ type: 'sign', krit: 'max' }); await wait(100);
    assert.equal(n.of('sign').length, 0);
  } finally { srv.kill('SIGKILL'); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Bots gewinnen mit Zeichen des Partners öfter', () => {
  const { Game } = require('../engine'), Bots = require('../bots');
  const info = (hand, g) => { const kr = Object.keys(Z.KRITISCHE_ZEICHEN), k = kr.filter((x) => hand.includes(R.zeichenKarte(x))), f = hand.filter((c) => !kr.some((x) => R.zeichenKarte(x) === c) && c[1] === g.schlag); return { krit: k, haubi: f.includes(g.trumpf + g.schlag), schlaege: f.filter((c) => c[0] !== g.trumpf).length }; };
  let won = 0; const N = 1500;
  for (let i = 0; i < N; i++) {
    const g = new Game({ bummerl: 1 }), memos = [{}, {}, {}, {}]; let k = 0;
    while (g.phase !== 'gameOver') {
      assert.ok(++k < 6000);
      if (g.phase === 'trickEnd') { g.tick(); continue; }
      for (let s = 0; s < 4; s++) {
        const intel = s % 2 === 0 && g.trumpf ? { [(s + 2) % 4]: info(g.hands[(s + 2) % 4], g) } : {};
        const a = Bots.decide(g.view(s), { memo: memos[s], intel });
        if (a) { g.act(s, a); break; }
      }
    }
    if (g.result.team === 0) won++;
  }
  console.log(`# mit Zeichen: ${Math.round((won / N) * 100)} % Siege`);
  assert.ok(won / N > 0.52);
});
