'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const os = require('node:os'), fs = require('node:fs'), path = require('node:path');
const WebSocket = require('ws');
const R = require('../public/blackjack-regeln');

const PORT = 3983, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blackjack-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const u = Date.now().toString(36).slice(-5);
const boot = async (env = {}) => {
  const p = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT, SAVE_MS: '100', SCHWIMM_TEMPO: '0.02', DATA_DIR: dir, RENDER: '', DATABASE_URL: process.env.TEST_DATABASE_URL || '', ...env } });
  p.stderr.on('data', (d) => { p.err = (p.err || '') + d; });
  await new Promise((r, nein) => { p.once('exit', () => nein(new Error('Server startet nicht: ' + p.err))); p.stdout.on('data', (d) => { if (String(d).includes('läuft')) r(); }); });
  return p;
};
const stop = (p, sig = 'SIGTERM') => new Promise((r) => { p.once('exit', r); p.kill(sig); });
const Bots = require('../blackjack/bots');
class C {
  constructor() { this.log = []; }
  async open(key) { this.ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`); this.ws.on('error', () => {}); this.ws.on('message', (d) => { const m = JSON.parse(d); this.log.push(m); if (m.type === 'state') { this.s = m; this.pruefe(m, String(d)); } if (m.type === 'joined') this.key = { code: m.code, token: m.token }; }); await new Promise((r) => this.ws.once('open', r)); if (key) this.send({ type: 'hallo', key }); return this; }
  /** Der Browser darf nie etwas über den Stapel erfahren, auch nicht über eigene Schlüssel anderer. */
  pruefe(m, t) { for (const w of ['"stapel"', '"ablage"', '"staende"', '"token"', '"schluessel"', '"uid"', '"grund"', '"art":"mutig"', '"art":"locker"']) if (t.includes(w) && !(w === '"grund"' && m.events.some((e) => e.t === 'geht'))) this.leck ??= w; const alle = [...m.game.bank, ...m.game.plaetze.filter(Boolean).flatMap((p) => p.haende.flatMap((h) => h.karten))].length, da = (t.match(/"[KPHR][2-9XBDKA]"/g) || []).length; if (da > alle + m.events.filter((e) => e.k).length) this.leck ??= 'Karte zu viel'; }
  send(m) { this.ws.send(JSON.stringify(m)); }
  act(type, x = {}) { this.send({ type: 'act', action: { type, ...x } }); }
  of(t) { return this.log.filter((m) => m.type === t); }
  get ich() { return this.s.game.plaetze.find((p) => p && p.id === this.s.ich); }
  async until(f, ms = 15000) { const t = Date.now(); while (!f(this)) { if (Date.now() - t > ms) throw new Error('Zeit um: ' + f); await wait(5); } return this; }
  async ask(m, ...types) { const n = this.log.length; this.send(m); let x; await this.until(() => (x = this.log.slice(n).find((y) => types.includes(y.type)))); return x; }
}
const neu = (key) => new C().open(key), auf = async (name = 'A', key) => { const c = await neu(key); c.send({ type: 'create', spiel: 'blackjack', name }); return c.until((x) => x.s); };
const dazu = async (a, name, key) => { const c = await neu(key); c.send({ type: 'join', spiel: 'blackjack', name, code: a.key.code }); return c.until((x) => x.s); };
/** Ein Schritt nach der Tipp-Hilfe, höchstens einer je Zustand */
function spiele(c, betrag = 50) {
  const g = c.s.game, p = c.ich; if (!p) return; const k = JSON.stringify([g.runde, g.phase, p.handNr, p.haende.map((h) => h.karten), p.fertig, p.vEntschieden, p.pause]); if (c.k === k && Date.now() - c.um < 300) return; c.k = k; c.um = Date.now();
  if (g.phase === 'setzen' && !p.pause && !p.fertig) { if (p.chips + p.einsatz < 10) c.act('nachholen'); else c.act('setzen', { betrag: Math.min(betrag, R.maxEinsatz(p.chips + p.einsatz)), fertig: true }); }
  if (g.phase === 'versicherung' && p.dabei && !p.vEntschieden) c.act('versichern', { ja: false });
  if (p.handNr != null) c.act('zug', { zug: R.tipp(p.haende[p.handNr].karten, g.bank[0], g.zuege).zug });
}
async function runden(cs, n) { const ziel = cs[0].s.game.runde + n, t = Date.now(); while (!(cs[0].s.game.runde >= ziel && cs[0].s.game.phase === 'setzen')) { cs.forEach((c) => spiele(c)); await wait(4); assert.ok(Date.now() - t < 60000, `hängt: ${JSON.stringify(cs[0].s.game).slice(0, 1500)}`); } }
const sauber = (srv, ...cs) => { assert.equal(cs.map((c) => c.leck).filter(Boolean).join(), ''); assert.equal(srv.err || '', ''); };

test('Seite, Bilderliste, Einladungslink, falsches Spiel; allein sofort spielen, andere kommen mitten in der Runde dazu', { timeout: 60000 }, async () => {
  const srv = await boot();
  try {
    const get = (p) => fetch(`http://127.0.0.1:${PORT}${p}`, { redirect: 'manual' });
    for (const p of ['/', '/watten', '/schwimmen', '/stiche', '/schafkopf', '/blackjack', '/abend', '/img/stiche/liste.json']) assert.equal((await get(p)).status, 200, p); assert.equal((await get('/img/blackjack/liste.json')).status, 200);
    const a = await auf(); assert.equal(a.s.host, true); assert.equal(a.s.game.phase, 'setzen'); assert.equal((await get(`/?tisch=${a.key.code}`)).headers.get('location'), `/blackjack?tisch=${a.key.code}`);
    const x = await neu(); assert.equal((await x.ask({ type: 'join', name: 'X', code: a.key.code }, 'anderesSpiel')).spiel, 'blackjack');
    while (a.s.game.phase !== 'zuege') { spiele(a); await wait(5); if (a.s.game.phase === 'abrechnung') await runden([a], 0); }
    const b = await dazu(a, 'B'); assert.ok(b.ich); assert.equal(b.ich.dabei, false); assert.match((await b.ask({ type: 'act', action: { type: 'setzen', betrag: 10, fertig: true } }, 'error')).message, /läuft eine Runde/); assert.match((await b.ask({ type: 'act', action: { type: 'zug', zug: 'ziehen' } }, 'error')).message, /nichts zu ziehen/);
    assert.match((await x.ask({ type: 'join', spiel: 'blackjack', name: 'b', code: a.key.code }, 'error')).message, /schon jemand/); assert.match((await b.ask({ type: 'rules', rules: {} }, 'error')).message, /Gastgeber/); assert.match((await b.ask({ type: 'addBot' }, 'error')).message, /Gastgeber/); assert.match((await a.ask({ type: 'act', action: { type: 'quatsch' } }, 'error')).message, /geht nicht/);
    for (const zug of ['__proto__', 5, null, 'constructor']) assert.ok((await a.ask({ type: 'act', action: { type: 'zug', zug } }, 'error')).message); await runden([a, b], 5); assert.ok(b.ich.runden >= 4); sauber(srv, a, b);
  } finally { await stop(srv, 'SIGKILL'); }
});

test('Konto: Statistik nach jeder Runde, getrennt; Neustart mitten in der Runde; Aufhören, Übersicht, alter Stand', { timeout: 150000 }, async () => {
  let srv = await boot();
  try {
    const n1 = 'Ace' + u, v = await neu(), kv = await v.ask({ type: 'konto', was: 'neu', name: n1, pin: '1234' }, 'konto'); v.ws.close();
    let a = await auf('', kv.key), b = await dazu(a, 'Gast'); a.send({ type: 'addBot' }); await a.until((c) => c.s.game.plaetze.filter(Boolean).length === 3); await runden([a, b], 12);
    let haende = 0, gewonnen = 0, bj = 0, runde = null, abend = null; const zaehl = (c) => { const seen = new Set(); for (const m of c.of('state')) for (const e of m.events) if (e.t === 'abrechnung') { const x = e.liste.find((y) => y.id === m.ich); if (!x || seen.has(m.game.runde)) continue; seen.add(m.game.runde); haende += x.haende.length; gewonnen += x.haende.filter((h) => h.netto > 0).length; bj += x.blackjack ? 1 : 0; if (x.netto > 0) runde = Math.max(runde || 0, x.netto); if (x.gewinn > 0) abend = Math.max(abend || 0, x.gewinn); } };
    zaehl(a); const st = await a.ask({ type: 'stats', spiel: 'blackjack' }, 'stats'); assert.deepEqual(st.list, [{ name: n1, haende, gewonnen, blackjacks: bj, abend, runde }]); assert.deepEqual(st.gaeste, ['Gast']); assert.equal((await a.ask({ type: 'stats', spiel: 'schafkopf' }, 'stats')).list[0].spiele, 0);
    const t = Date.now(); while (!(a.s.game.phase === 'zuege' && a.ich.dabei)) { [a, b].forEach((c) => c.s.game.phase !== 'zuege' && spiele(c)); if (a.s.game.phase === 'zuege') break; await wait(4); assert.ok(Date.now() - t < 20000); }
    await wait(300); const vorher = a.s, code = a.key.code; await stop(srv); srv = await boot(); const alt = [a, b];
    a = await neu(kv.key); a.send({ type: 'resume', spiel: 'blackjack', ...alt[0].key }); await a.until((c) => c.s); assert.equal(a.s.game.runde, vorher.game.runde); assert.deepEqual(a.ich.haende.map((h) => h.karten), vorher.game.plaetze.find((p) => p && p.id === vorher.ich).haende.map((h) => h.karten)); assert.equal(a.ich.gewinn, vorher.game.plaetze.find((p) => p && p.id === vorher.ich).gewinn);
    b = await neu(); b.send({ type: 'resume', spiel: 'blackjack', ...alt[1].key }); await b.until((c) => c.s); await runden([a, b], 2);
    const stand = a.ich.chips + a.ich.einsatz, gew = a.ich.gewinn; const e = await a.ask({ type: 'act', action: { type: 'aufhoeren' } }, 'uebersicht'); assert.equal(e.gewinn, gew); assert.equal(e.chips, stand); assert.ok(e.runden >= 14); await b.until((c) => c.s.host && !c.s.game.plaetze.some((p) => p && p.name === n1)); assert.ok(b.of('state').some((m) => m.events.some((x) => x.t === 'geht' && x.name === n1 && !x.uebersicht)));
    await runden([b], 2); a.s = null; a.send({ type: 'join', spiel: 'blackjack', name: '', code }); await a.until((c) => c.s); assert.equal(a.ich.chips, stand); assert.equal(a.ich.gewinn, gew); assert.equal(a.s.host, false); await runden([a, b], 2); sauber(srv, ...alt, a, b);
  } finally { await stop(srv, 'SIGKILL'); }
});

test('Verbindung weg: gehalten, Pause, andere spielen weiter, zurück am selben Platz; kurz weg ist egal', { timeout: 60000 }, async () => {
  const srv = await boot({ WEG_MS: '120' });
  try {
    const a = await auf(), b = await dazu(a, 'B'); a.act('setzen', { betrag: 50, fertig: true }); b.act('setzen', { betrag: 50, fertig: true }); await b.until((c) => c.s.game.phase !== 'setzen'); b.ws.close(); await a.until((c) => c.s.game.plaetze[1].pause === 'weg'); await runden([a], 3); assert.equal(a.s.game.plaetze[1].runden, 1);
    const b2 = await neu(); b2.send({ type: 'resume', spiel: 'blackjack', ...b.key }); await b2.until((c) => c.s && c.ich && c.ich.pause === null); await runden([a, b2], 2); assert.ok(b2.ich.runden >= 2);
    const b3 = await neu(); b2.ws.close(); await wait(20); b3.send({ type: 'resume', spiel: 'blackjack', ...b.key }); await b3.until((c) => c.s); await wait(250); assert.equal(b3.ich.pause, null);
    b3.ws.close(); await wait(20); const b4 = await neu(); b4.send({ type: 'join', spiel: 'blackjack', name: 'B', code: a.key.code }); await b4.until((c) => c.s); assert.equal(b4.ich.runden, b3.ich.runden, 'auch über Name und Code'); a.ws.close(); await b4.until((c) => c.s.host); sauber(srv, a, b, b2, b3, b4);
  } finally { await stop(srv, 'SIGKILL'); }
});

test('Voller Tisch mit Zuschauern und Bots, zwei hören gleichzeitig auf, letzter Mensch geht, Tisch schließt', { timeout: 90000 }, async () => {
  const srv = await boot({ LEER_MS: '700', WEG_MS: '60' });
  try {
    const a = await auf(); for (let i = 0; i < 6; i++) a.send({ type: 'addBot' }); await a.until((c) => c.s.game.plaetze.every(Boolean)); assert.match((await a.ask({ type: 'addBot' }, 'error')).message, /kein Platz/); await runden([a], 2);
    const b = await dazu(a, 'B'), c = await dazu(a, 'C'); await runden([a, b, c], 3); assert.ok(b.ich && c.ich); assert.equal(a.s.game.plaetze.filter((p) => p.bot).length, 4); assert.ok(b.ich.runden >= 1);
    b.act('aufhoeren'); c.act('aufhoeren'); await b.until((x) => x.of('uebersicht').length); await c.until((x) => x.of('uebersicht').length); await runden([a], 2);
    const bot = a.s.game.plaetze.find((p) => p && p.bot); a.send({ type: 'removeBot', seat: bot.id }); await a.until((x) => !x.s.game.plaetze.some((p) => p && p.id === bot.id)); a.send({ type: 'emote', n: 2 }); await a.until((x) => x.of('emote').length); assert.equal(a.of('emote')[0].id, a.s.ich); a.send({ type: 'rules', rules: { gleichzeitig: true, aufgeben: true } }); await a.until((x) => x.s.game.rulesNeu); await runden([a], 1); assert.equal(a.s.game.rules.gleichzeitig, true); await runden([a], 3);
    const z = await dazu(a, 'Z'); z.act('zuschauen'); await z.until((x) => !x.ich); const r = a.s.game.runde; a.act('aufhoeren'); await a.until((x) => x.of('uebersicht').length); await wait(250); assert.ok(z.s.game.runde <= r + 1); const r2 = z.s.game.runde; await wait(200); assert.equal(z.s.game.runde, r2, 'Bots spielen nicht allein'); await z.until((x) => x.of('error').some((e) => /geschlossen/.test(e.message))); assert.match((await a.ask({ type: 'join', spiel: 'blackjack', name: 'A', code: a.key.code }, 'error')).message, /gibt es nicht/); sauber(srv, a, b, c, z);
  } finally { await stop(srv, 'SIGKILL'); }
});

test('Bots kennen den Stapel nicht, setzen erst nach einem Menschen, machen nur manchmal Fehler', () => {
  const { Tisch } = require('../blackjack/engine'); let fehler = 0, zuege = 0; const betraege = {};
  for (const art of Bots.ARTEN) {
    const t = new Tisch({ uhr: () => 1, rules: { aufgeben: true } }); t.kommen({ id: 'm', name: 'M', schluessel: 'm' }); t.kommen({ id: 'x', name: 'X', schluessel: 'x', bot: true }); assert.equal(Bots.decide(t.view('x'), 'x', art), null); betraege[art] = [];
    for (let i = 0; i < 400; i++) {
      t.finde('m').chips = 1000; t.finde('x').chips = 1000; t.setzen('m', 10, true); const e = Bots.decide(t.view('x'), 'x', art); assert.ok(R.einsatzGueltig(e.betrag, 1000)); betraege[art].push(e.betrag); t.setzen('x', e.betrag, true);
      if (t.phase === 'versicherung') { t.versichern('m', false); const v = Bots.decide(t.view('x'), 'x', art); if (v) t.versichern('x', v.ja); }
      while (t.phase === 'zuege') { if (t.finde('m').handNr != null) { t.zug('m', 'halten'); continue; } const v = t.view('x'), s = t.finde('x'), h = s.haende[s.handNr], z = Bots.decide(v, 'x', art).zug; zuege++; if (z !== R.tipp(h.karten, t.bank[0], v.zuege).zug) fehler++; t.zug('x', z); }
      t.neueRunde();
    }
  }
  const m = (l) => l.reduce((x, y) => x + y) / l.length; assert.ok(m(betraege.mutig) > 3 * m(betraege.vorsichtig)); assert.ok(fehler / zuege > 0.02 && fehler / zuege < 0.2, `${fehler}/${zuege}`);
});
