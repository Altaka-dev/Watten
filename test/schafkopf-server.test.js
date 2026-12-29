'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const os = require('node:os'), fs = require('node:fs'), path = require('node:path');
const WebSocket = require('ws');
const R = require('../public/schafkopf-regeln');

const PORT = 3989, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'schafkopf-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const u = Date.now().toString(36).slice(-5);
const boot = async (env = {}) => {
  const p = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT, SAVE_MS: '100', SCHWIMM_TEMPO: '0.02', DATA_DIR: dir, RENDER: '', DATABASE_URL: process.env.TEST_DATABASE_URL || '', ...env } });
  p.stderr.on('data', (d) => { p.err = (p.err || '') + d; });
  await new Promise((r, nein) => { p.once('exit', () => nein(new Error('Server startet nicht: ' + p.err))); p.stdout.on('data', (d) => { if (String(d).includes('läuft')) r(); }); });
  return p;
};
const stop = (p, sig = 'SIGTERM') => new Promise((r) => { p.once('exit', r); p.kill(sig); });
const { Game } = require('../schafkopf/engine');
const Bots = require('../schafkopf/bots');
class C {
  constructor() { this.log = []; }
  async open(key) { this.ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`); this.ws.on('error', () => {}); this.ws.on('message', (d) => { const m = JSON.parse(d); this.log.push(m); if (m.type === 'state') { this.s = m; this.pruefe(m); } if (m.type === 'joined') this.key = { code: m.code, token: m.token }; }); await new Promise((r) => this.ws.once('open', r)); if (key) this.send({ type: 'hallo', key }); return this; }
  /** Jede Nachricht: nur eigene und offen gelegte Karten, keine Augen vor dem Ende, und nie vorzeitig, wer die gerufene Sau hat. */
  pruefe(m) {
    const g = m.game; if (!g) return;
    const ende = ['spielende', 'gameOver'].includes(g.phase), t = JSON.stringify(m), leck = (x) => { this.leck ??= `${x} in ${g.phase}: ${t.slice(0, 3000)}`; };
    if (ende) return;
    const erlaubt = new Set([...g.hand, ...g.stich.map((x) => x.karte), ...(g.letzter ? g.letzter.stich.map((x) => x.karte) : []), g.spiel && g.spiel.sau, ...m.events.flatMap((e) => [e.karte, e.spiel && e.spiel.sau])]);
    for (const c of t.match(/"[EGHS][AXKOU987]"/g) || []) if (!erlaubt.has(c.slice(1, -1))) leck(c);
    for (const w of ['augen', 'haende', 'start', 'alte', 'stichkarten', 'davon', 'gespielt']) if (Object.hasOwn(g, w) || m.events.some((e) => Object.hasOwn(e, w))) leck(w);
    for (const e of m.events) { if (e.t === 'spiel') this.sauLag = false; if (e.t === 'sau') this.sauLag = true; if (e.t === 'karte' && this.sauLag !== true && e.partner != null) leck('Partner im Ereignis'); }
    if (g.spiel && g.spiel.sau && !this.sauLag && g.partner != null && this.durchgehend) leck('Partner verraten');
    if (g.ichPartner && g.partner == null && !g.hand.includes(g.spiel.sau)) leck('falscher Hinweis');
  }
  send(m) { this.ws.send(JSON.stringify(m)); }
  act(a) { this.send({ type: 'act', action: a }); }
  of(t) { return this.log.filter((m) => m.type === t); }
  async until(f, ms = 15000) { const t = Date.now(); while (!f(this)) { if (Date.now() - t > ms) throw new Error('Zeit um: ' + f); await wait(5); } return this; }
  async ask(m, ...types) { const n = this.log.length; this.send(m); let x; await this.until(() => (x = this.log.slice(n).find((y) => types.includes(y.type)))); return x; }
}
const neu = (key) => new C().open(key);
const tisch = async (namen) => { const cs = []; for (const [i, name] of namen.entries()) { const c = await neu(); cs.push(c); c.durchgehend = true; c.send({ type: i ? 'join' : 'create', spiel: 'schafkopf', name, code: i ? cs[0].key.code : undefined }); await c.until((x) => x.s); } return cs; };
const w = (l) => l[Math.floor(Math.random() * l.length)];
/** Spielt einfach: sagt meistens weiter, sonst zufällige erlaubte Züge. */
function spiele(c, lust = 0.3) {
  const g = c.s.game, me = c.s.seat; if (!g || c.s.players[me].standin) return;
  const stand = JSON.stringify([g.nr, g.geber, g.phase, g.turn, g.ready, g.stich, g.gesagt, g.kontra]); if (c.zuletzt === stand && Date.now() - c.um < 400) return; c.zuletzt = stand; c.um = Date.now();
  if (g.phase === 'spielende') { if (!g.ready.includes(me)) c.act({ type: 'ready' }); return; }
  if (g.darfRetour && Math.random() < 0.5) return c.act({ type: 'retour' });
  if (g.darfKontra && Math.random() < 0.2) return c.act({ type: 'kontra' });
  if (g.turn !== me) return;
  if (g.phase === 'ansage') { const o = g.optionen; c.act(o.abgeben ? { type: o.halten && Math.random() < 0.5 ? 'halten' : 'abgeben' } : o.spiele ? { type: Math.random() < lust ? 'spiele' : 'weiter' } : o.hoeher.length && Math.random() < 0.1 ? { type: 'hoeher', art: w(o.hoeher) } : { type: 'weiter' }); }
  else if (g.phase === 'wahl') { const art = g.wahl[0]; c.act({ type: 'spiel', art, farbe: w(R.ARTEN[art].ruf ? R.rufbar(g.hand) : [...R.soloFarben(g.hand), 'E'].slice(0, 1)) }); }
  else if (g.phase === 'spiel') c.act({ type: 'karte', karte: w(R.erlaubt(g.hand, g.stich.map((x) => x.karte), g.spiel, g.gesucht)) });
}
const statLeer = { spiele: 0, siege: 0, punkte: 0, sauspiele: 0, wenze: 0, soli: 0, schneider: 0, gewinn: null };

test('Seite, Einladungslink, Verwechslung der Spiele, immer vier Plätze, Regeln nur vom Gastgeber', { timeout: 30000 }, async () => {
  const srv = await boot();
  try {
    const get = (p) => fetch(`http://127.0.0.1:${PORT}${p}`, { redirect: 'manual' });
    for (const p of ['/', '/watten', '/schwimmen', '/stiche', '/schafkopf', '/abend']) assert.equal((await get(p)).status, 200, p);
    const cs = await tisch(['A', 'B', 'C', 'D']), x = await neu(); assert.equal(cs[0].s.spiel, 'schafkopf'); assert.equal(cs[0].s.players.length, 4);
    assert.equal((await get(`/?tisch=${cs[0].key.code}`)).headers.get('location'), `/schafkopf?tisch=${cs[0].key.code}`);
    assert.match((await x.ask({ type: 'join', spiel: 'schafkopf', code: cs[0].key.code, name: 'E' }, 'error')).message, /vier Spieler/);
    for (const spiel of [undefined, 'schwimmen', 'stiche']) assert.equal((await x.ask({ type: 'join', spiel, code: cs[0].key.code, name: 'E' }, 'anderesSpiel', 'joined')).spiel, 'schafkopf');
    assert.match((await cs[1].ask({ type: 'rules', rules: { kontra: false } }, 'error')).message, /Gastgeber/); assert.match((await cs[1].ask({ type: 'start' }, 'error')).message, /Gastgeber/);
    cs[0].send({ type: 'rules', rules: { kontra: false, spiele: 32, weiter: 'ramsch' } }); await cs[3].until((c) => c.s.rules.spiele === 32); assert.deepEqual(cs[3].s.rules, { weiter: 'ramsch', kontra: false, laufende: true, tout: true, geier: true, farbwenz: true, farbgeier: true, spiele: 32 });
    for (const i of [2, 3]) cs[i].send({ type: 'leave' }); await cs[0].until((c) => c.s.players.filter(Boolean).length === 2);
    cs[0].send({ type: 'start' }); await cs[1].until((c) => c.s.game); assert.deepEqual(cs[1].s.players.map((p) => p.bot), [false, false, true, true], 'freie Plätze füllen Bots');
    assert.equal(cs[0].s.game.hand.length, 8); assert.match((await cs[0].ask({ type: 'act', action: { type: 'quatsch' } }, 'error')).message, /geht nicht/);
  } finally { await stop(srv); }
});

test('Neustart mitten im Spiel, ganze Partie mit zwei Menschen und zwei Bots, Statistik nur mit Konto und getrennt, Revanche', { timeout: 150000 }, async () => {
  let srv = await boot();
  try {
    const n1 = 'Resi' + u, n2 = 'Toni' + u, a = await neu(), b = await neu(); a.durchgehend = b.durchgehend = true;
    const ka = await a.ask({ type: 'konto', was: 'neu', name: n1, pin: '1234' }, 'konto'), kb = await b.ask({ type: 'konto', was: 'neu', name: n2, pin: '1234' }, 'konto');
    a.send({ type: 'create', spiel: 'schafkopf', name: '' }); await a.until((c) => c.s);
    b.send({ type: 'join', spiel: 'schafkopf', code: a.key.code, name: '' }); await b.until((c) => c.s);
    a.send({ type: 'rules', rules: { spiele: 8 } }); await a.until((c) => c.s.rules.spiele === 8); a.send({ type: 'start' }); await b.until((c) => c.s.game);
    const t0 = Date.now(); while (a.s.game.nr < 3 || a.s.game.phase !== 'spiel' || a.s.game.stichNr < 3) { [a, b].forEach((c) => spiele(c)); await wait(5); assert.ok(Date.now() - t0 < 60000); }
    a.ws.close(); b.ws.close(); await wait(500); // ohne Menschen macht der Tisch Pause
    const datei = async () => { if (!process.env.TEST_DATABASE_URL) return JSON.parse(fs.readFileSync(path.join(dir, 'partien.json')))[a.key.code].data; const { Client } = require('pg'), c = new Client({ connectionString: process.env.TEST_DATABASE_URL }); await c.connect(); const r = await c.query('SELECT data FROM watten_partien WHERE code=$1', [a.key.code]); await c.end(); return r.rows[0].data; };
    const vorher = (await datei()).game;
    await stop(srv); srv = await boot();
    const a2 = await neu(ka.key), b2 = await neu(kb.key); a2.send({ type: 'resume', ...a.key }); await a2.until((c) => c.s);
    assert.deepEqual(a2.s.game.stand, vorher.stand); assert.equal(a2.s.game.nr, vorher.nr); assert.deepEqual(a2.s.game.spiel, vorher.spiel); assert.ok(a2.s.game.hand.every((c) => vorher.haende[0].includes(c)));
    b2.send({ type: 'join', spiel: 'schafkopf', code: a.key.code, name: '' }); await b2.until((c) => c.s); assert.equal(b2.s.seat, 1); // mit Konto ohne Rückfrage zurück
    const t = Date.now(); while (a2.s.game.phase !== 'gameOver') { [a2, b2].forEach((c) => spiele(c)); await wait(5); assert.ok(Date.now() - t < 90000, `hängt: ${JSON.stringify(a2.s.game)}`); }
    assert.equal([a, b, a2, b2].map((c) => c.leck).filter(Boolean).join(), '', 'Geheimes verschickt');
    const g = a2.s.game, st = await a2.ask({ type: 'stats', spiel: 'schafkopf' }, 'stats'); assert.equal(g.verlauf.length, 8); assert.equal(g.stand.reduce((x, y) => x + y), 0);
    st.list.forEach((p, i) => { const pk = g.verlauf.map((v) => v.punkte[i]), plus = pk.filter((x) => x > 0); assert.equal(p.name, [n1, n2][i]); assert.equal(p.spiele, 8); assert.equal(p.siege, plus.length); assert.equal(p.punkte, g.stand[i]); assert.equal(p.gewinn, plus.length ? Math.max(...plus) : null); assert.equal(p.soli + p.wenze, g.verlauf.filter((v) => v.spieler === i && v.punkte[i] > 0 && !v.name.startsWith('Sauspiel')).length); });
    assert.equal((await a2.ask({ type: 'stats' }, 'stats')).list[0].partien, 0); assert.equal((await a2.ask({ type: 'stats', spiel: 'stiche' }, 'stats')).list[0].partien, 0, 'Statistiken bleiben getrennt');
    a2.send({ type: 'rematch' }); await b2.until((c) => c.s.votes.length === 1); b2.send({ type: 'rematch' }); await a2.until((c) => c.s.game.phase !== 'gameOver' && c.s.game.nr === 1);
    assert.equal(srv.err || '', '');
  } finally { await stop(srv, 'SIGKILL'); }
});

test('Statistik zählt Sauspiel, Wenz, Solo, Sie und Schneider richtig', async () => {
  const gezaehlt = []; const Raum = require('../schafkopf/raum')({ StichRaum: class { }, UserError: Error, Store: { schafkopf: (id, d) => gezaehlt.push([id, d]) }, isBot: () => false, BOT_TAKEOVER: 1 });
  const seats = [{ uid: 'a' }, { uid: 'b' }, {}, { uid: 'd' }], z = (e) => { gezaehlt.length = 0; Raum.prototype.zaehlen.call({ seats }, [{ t: 'ergebnis', ...e }]); return Object.fromEntries(gezaehlt); };
  let r = z({ art: 'sauspiel', punkte: [2, 2, -2, -2], seiteS: [0, 1], schneider: true });
  assert.deepEqual(r.a, { ...statLeer, spiele: 1, siege: 1, punkte: 2, sauspiele: 1, schneider: 1, gewinn: 2 }); assert.deepEqual(r.d, { ...statLeer, spiele: 1, punkte: -2 }); assert.equal(Object.keys(r).length, 3, 'Gäste zählen nicht');
  r = z({ art: 'wenztout', punkte: [-10, 30, -10, -10], seiteS: [1] }); assert.equal(r.b.wenze, 1); assert.equal(r.a.wenze, 0); for (const art of ['geier', 'farbwenz', 'farbgeier']) { r = z({ art, punkte: [-5, 15, -5, -5], seiteS: [1] }); assert.equal(r.b.wenze, 1, art); assert.equal(r.b.soli, 0); } r = z({ art: 'solo', punkte: [5, -15, 5, 5], seiteS: [1] }); assert.equal(r.b.soli, 0); assert.equal(r.a.soli, 0); assert.equal(r.a.siege, 1); assert.equal(z({ art: 'sie', punkte: [156, -52, -52, -52], seiteS: [0] }).a.soli, 1); assert.equal(z({ art: 'ramsch', punkte: [1, 1, 1, -3] }).a.siege, 1);
});

test('Endlos: nur der Gastgeber beendet nach einem Spiel; Verbindung weg: Bot springt ein; Anstupsen; zurück an den Tisch', { timeout: 120000 }, async () => {
  const srv = await boot({ BOT_TAKEOVER_MS: '150', IDLE_MS: '300' });
  try {
    const cs = await tisch(['Anna', 'Ben', 'Cilli', 'Done']), [a, b, c, d] = cs;
    a.send({ type: 'rules', rules: { spiele: 0, weiter: 'ramsch' } }); await a.until((x) => x.s.rules.spiele === 0); a.send({ type: 'start' }); await d.until((x) => x.s.game);
    b.ws.close(); await a.until((x) => x.s.players[1].standin); const b2 = await neu(); b2.send({ type: 'resume', ...b.key }); await b2.until((x) => x.s && !x.s.players[1].standin);
    let geholt = false; const t = Date.now(), alle = [a, b2, d]; // Cilli träumt
    while (a.s.game.phase !== 'spielende') { alle.forEach((x) => spiele(x)); if (a.s.idle.includes(2) && !a.s.players[2].standin) { a.send({ type: 'takeOver' }); geholt = true; await wait(30); } await wait(5); assert.ok(Date.now() - t < 80000, 'hängt'); }
    assert.ok(geholt); assert.ok(c.of('nudge').length); assert.match((await b2.ask({ type: 'schluss' }, 'error')).message, /Gastgeber/);
    a.send({ type: 'schluss' }); await b2.until((x) => x.s.game.phase === 'gameOver'); assert.equal(b2.s.game.verlauf.length, 1); assert.ok(b2.s.game.sieger.length);
    a.send({ type: 'toLobby' }); await b2.until((x) => !x.s.game && x.s.players.length === 4);
    assert.equal([a, b, c, d, b2].map((x) => x.leck).filter(Boolean).join(), ''); assert.equal(srv.err || '', '');
  } finally { await stop(srv, 'SIGKILL'); }
});

test('Kontra und Retour über den Server, der Partner bekommt keinen Knopf', { timeout: 90000 }, async () => {
  const srv = await boot({ SCHWIMM_TEMPO: '0.05' });
  try {
    const cs = await tisch(['A', 'B', 'C', 'D']); cs[0].send({ type: 'rules', rules: { spiele: 0 } }); cs[0].send({ type: 'start' }); await cs[3].until((x) => x.s.game);
    let gesehen = 0; const t = Date.now();
    while (gesehen < 3) {
      const g = cs[0].s.game; assert.ok(Date.now() - t < 80000);
      if (g.phase === 'spiel' && g.stichNr === 1 && !g.stich.length && g.spiel.sau && g.kontra == null && !g.ergebnis) {
        await wait(60); const darf = cs.map((c) => c.s.game.darfKontra), partner = cs.findIndex((c) => c.s.game.ichPartner);
        if (cs[0].s.game.stich.length || cs[0].s.game.kontra != null) continue;
        assert.equal(darf.filter(Boolean).length, 2); assert.equal(darf[g.spieler], false); assert.equal(darf[partner], false);
        const k = darf.indexOf(true); assert.match((await cs[partner].ask({ type: 'act', action: { type: 'kontra' } }, 'error')).message, /nur die Gegner/);
        cs[k].act({ type: 'kontra' }); await cs[g.spieler].until((c) => c.s.game.darfRetour); assert.equal(cs[partner].s.game.darfRetour, false);
        cs[g.spieler].act({ type: 'retour' }); await cs[k].until((c) => c.s.game.retour); gesehen++;
      } else if (g.phase === 'spiel' && g.stichNr === 1) { for (const c of cs) if (c.s.game.turn === c.s.seat && c.s.game.phase === 'spiel') c.act({ type: 'karte', karte: R.erlaubt(c.s.game.hand, c.s.game.stich.map((x) => x.karte), c.s.game.spiel, c.s.game.gesucht)[0] }); }
      else cs.forEach((c) => { const x = c.s.game; if (x.phase !== 'pause') spiele(c, 0.6); });
      await wait(15);
    }
    assert.equal(cs.map((x) => x.leck).filter(Boolean).join(), '');
  } finally { await stop(srv, 'SIGKILL'); }
});

test('Bots: 1.000 komplette Spiele ohne verbotenen Zug, vernünftige Ansagen, besser als Zufall', { timeout: 120000 }, () => {
  for (const extra of [false, true]) {
  const g = new Game({ rules: { spiele: 0, weiter: 'ramsch', geier: extra, farbwenz: extra, farbgeier: extra } }), z = {}; let gewonnen = 0, sau = 0; const gegenZufall = [0, 0, 0, 0];
  for (let n = 0; n < 1000;) {
    if (g.phase === 'pause') { let e = false; for (const i of [0, 1, 2, 3]) { const a = g.phase === 'pause' && Bots.decide(g.botView(i)); if (a) { g.act(i, a); e = true; } } if (!e) g.tick(); continue; }
    if (g.phase === 'spielende') { n++; z[g.spiel.art] = (z[g.spiel.art] || 0) + 1; if (g.spiel.sau) { sau++; if (g.ergebnis.gewonnen) gewonnen++; } g.ergebnis.punkte.forEach((p, i) => { gegenZufall[i] += p; }); g.naechstes(); continue; }
    if (g.timer) { g.tick(); continue; }
    const i = g.turn, v = g.botView(i), a = Bots.decide(v);
    if (n < 5) for (const x of Object.values(v).flat(3)) assert.ok(!(typeof x === 'string' && /^[EGHS][AXKOU987]$/.test(x) && !g.haende[i].includes(x)) , 'Bot sieht fremde Karten');
    if (a.type === 'karte' && i % 2) a.karte = w(R.erlaubt(g.haende[i], g.stich.map((x) => x.karte), g.spiel, g.gesucht));
    g.act(i, a); // wirft bei einem verbotenen Zug
  }
  assert.ok(gegenZufall[0] + gegenZufall[2] > 300, `Bots gegen Zufall: ${gegenZufall}`); assert.ok(gewonnen / sau > 0.55, `Sauspiele gewonnen: ${gewonnen}/${sau}`); assert.ok(z.ramsch < 300 && z.sauspiel > (extra ? 300 : 400), JSON.stringify(z));
  for (const x of ['geier', 'farbwenz', 'farbgeier']) assert.equal(!!z[x], extra, JSON.stringify(z)); if (extra) console.log('# Bots mit Zusatzspielen', JSON.stringify(z));
  }
});

test('Bots verraten den Partner nicht: gleiche Sicht, gleiche Entscheidung, egal wer die Sau hat', () => {
  const g = new Game({ rules: {}, geber: 3, haende: ['EO GO SU HA HK E7 G7 S7', 'EA E8 HO H7 G8 G9 S8 S9', 'E9 EU H8 H9 GA GX SA SX', 'EX EK SO GU HU HX GK SK'].map((x) => x.split(' ')) });
  for (const i of [0, 1, 2, 3]) g.act(i, { type: i ? 'weiter' : 'spiele' }); g.act(0, { type: 'spiel', art: 'sauspiel', farbe: 'E' });
  for (const i of [0, 2, 3]) { const v = g.botView(i); assert.equal(v.partner, null); assert.equal(v.ichPartner, false); assert.ok(!('haende' in v)); }
  assert.equal(g.botView(1).ichPartner, true);
});
