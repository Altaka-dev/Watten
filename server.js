'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { Game, RuleError, RULES } = require('./engine');
const Bots = require('./bots');
const Z = require('./public/zeichen');
const R = require('./public/regeln');
const Store = require('./store');
const Konten = require('./konten');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // ohne I und O
const LOBBY_GRACE = 60_000;       // so lange bleibt ein Platz in der Lobby reserviert
const BOT_TAKEOVER = Number(process.env.BOT_TAKEOVER_MS) || 20_000; // danach spielt ein Bot für den, der weg ist
const IDLE = Number(process.env.IDLE_MS) || 30_000;                 // so lange darf jemand überlegen, bis er angestupst wird
const ROOM_TTL = 2 * 3600_000;    // leere Räume nach 2 Stunden aus dem Arbeitsspeicher nehmen

/* ---------- Dateien ausliefern ---------- */

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json; charset=utf-8', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.txt': 'text/plain; charset=utf-8',
};

const SEITEN = { '/': '/start.html', '/watten': '/index.html', '/schwimmen': '/schwimmen.html', '/stiche': '/stiche.html', '/schafkopf': '/schafkopf.html', '/blackjack': '/blackjack.html', '/musikquiz': '/musikquiz.html', '/abend': '/abend.html' };

/** Welche eigenen Kartenbilder liegen schon im Ordner? Für die andern zeigt der Browser den Platzhalter. */
function kartenbilder(res) {
  const dir = path.join(PUBLIC, 'img', 'stiche');
  fs.readdir(dir, (err, namen) => {
    const liste = {};
    for (const n of err ? [] : namen) if (n.endsWith('.webp')) try { liste[n.slice(0, -5)] = Math.round(fs.statSync(path.join(dir, n)).mtimeMs / 1000); } catch { /* gerade gelöscht */ }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' }).end(JSON.stringify(liste));
  });
}

/** Eigene Bilder für Blackjack: Name ohne Endung und die Datei dazu. Was fehlt, zeichnet der Browser selbst. */
function blackjackbilder(res) {
  const dir = path.join(PUBLIC, 'img', 'blackjack');
  fs.readdir(dir, (err, namen) => {
    const liste = {};
    for (const n of err ? [] : namen) { const m = /^([a-z0-9-]+)\.(webp|png|jpg)$/.exec(n); if (m) try { liste[m[1]] = `${n}?v=${Math.round(fs.statSync(path.join(dir, n)).mtimeMs / 1000)}`; } catch { /* gerade gelöscht */ } }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' }).end(JSON.stringify(liste));
  });
}

const server = http.createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(req.url.split('?')[0]); } catch { res.writeHead(400).end(); return; }
  if (p === '/healthz') { res.writeHead(200).end('ok'); return; }
  if (p === '/' && /[?&]tisch=/.test(req.url)) { // Einladungslink: gleich zum richtigen Spiel
    const q = req.url.slice(req.url.indexOf('?')), code = (new URLSearchParams(q).get('tisch') || '').toUpperCase();
    res.writeHead(302, { Location: `/${rooms.get(code)?.spiel || 'watten'}?tisch=${encodeURIComponent(code.slice(0, 5))}`, 'Cache-Control': 'no-store' }).end();
    return;
  }
  if (p === '/img/stiche/liste.json') return kartenbilder(res);
  if (p === '/img/blackjack/liste.json') return blackjackbilder(res);
  p = SEITEN[p] || p;
  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC + path.sep) || p.includes('\0')) { res.writeHead(404).end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404).end('Nicht gefunden'); return; }
    const ext = path.extname(file);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.woff2' ? 'public, max-age=31536000' : ext === '.webp' || ext === '.png' || ext === '.mp3' || ext === '.wav' ? 'public, max-age=86400' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(data);
  });
});

/* ---------- Räume ---------- */

const rooms = new Map();
class UserError extends Error {}
class StoreError extends UserError {}

/** Spielt hier gerade ein Bot? Entweder ein echter oder die Vertretung für jemanden ohne Verbindung. */
const isBot = (s) => !!s && (s.bot || s.standin);

const cleanName = (n) => {
  const s = String(n ?? '').normalize('NFC').replace(/[\p{C}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  if (!s) throw new UserError('Gib bitte einen Namen ein.');
  return s;
};
const newToken = () => crypto.randomBytes(24).toString('base64url');

class Room {
  constructor(code) {
    this.code = code;
    while (!this.code || rooms.has(this.code)) {
      this.code = Array.from({ length: 5 }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join('');
    }
    this.seats = [null, null, null, null]; // { name, token, ws, dropTimer } oder { name, bot, memo }
    this.host = null;                      // Token des Gastgebers
    this.game = null;
    this.timer = null;
    this.timerFor = null;
    this.botTimer = null;
    this.idle = [];                        // Plätze, auf die der Tisch schon lange wartet
    this.idleTimer = null;
    this.bummerl = RULES.bummerl;          // 0: endlos
    this.rules = { ...R.HAUS };            // regionale Regeln, siehe public/regeln.js
    this.votes = new Set();                // Plätze, die einer Revanche zugestimmt haben
    this.frage = null;                     // „Kannst du?“ zum laufenden Stich: { from, to, stich }
    this.absprache = [null, null];         // je Team, wer den laufenden Stich machen soll: { stich, mach }
    this.ask = null;                       // Frage an den Partner beim Bieten: { from, to, answer, bid }
    this.claims = new Map();               // Wiederbeitritt von einem neuen Gerät
    this.abend = null;                     // Teil eines Spieleabends? Siehe abend/raum.js
    this.emptySince = Date.now();
    rooms.set(this.code, this);
  }

  /* ---------- Speichern und nach einem Neustart weiterspielen ---------- */

  toJSON() {
    return {
      code: this.code, host: this.host, bummerl: this.bummerl, rules: this.rules, votes: [...this.votes], game: this.game && this.game.toJSON(), abend: this.abend || undefined,
      seats: this.seats.map((s) => s && { name: s.name, uid: s.uid, token: s.token, bot: s.bot, avatar: s.avatar, memo: s.memo, intel: s.intel }),
    };
  }

  static restore(d) {
    const r = new Room(d.code);
    Object.assign(r, { host: d.host, bummerl: d.bummerl, rules: R.pruefen(d.rules), votes: new Set(d.votes), game: Game.fromJSON(d.game) });
    r.seats = d.seats.map((s) => ({ ...s, ws: null, dropTimer: null }));
    // Alle sind erst einmal weg. Sie bekommen etwas mehr Zeit zum Wiederkommen, bevor Bots einspringen.
    for (const s of r.seats) if (!s.bot) r.startAway(s, BOT_TAKEOVER * 3);
    r.runTimer();
    return r;
  }

  seatOf(ws) { return this.seats.findIndex((s) => s && s.ws === ws); }

  attach(ws, seat) {
    const p = this.seats[seat];
    if (p.ws && p.ws !== ws) {
      const old = p.ws;
      old.room = null;
      send(old, { type: 'replaced' });
      old.close();
    }
    clearTimeout(p.dropTimer);
    clearTimeout(p.awayTimer);
    const wasAway = this.game && !p.ws;
    p.ws = ws;
    p.standin = false;
    ws.room = this;
    // Konto zum Platz: neuer Name nach dem Umbenennen, oder jemand hat sich erst nach dem Hinsetzen angemeldet
    const u = ws.user;
    if (u) {
      if (!p.uid && p.name.toLowerCase() === u.name.toLowerCase() && !this.seats.some((s) => s && s.uid === u.id)) p.uid = u.id;
      if (p.uid === u.id && !this.seats.some((s) => s && s !== p && s.name.toLowerCase() === u.name.toLowerCase())) p.name = u.name;
    }
    send(ws, { type: 'joined', code: this.code, token: p.token });
    if (wasAway) { this.notice('back', p.name, ws); this.watch(); }
    if (this.abend && !this.game) setImmediate(() => Abend.abendLos(this));
  }

  sendAll(msg, except) { for (const s of this.seats) if (s && s.ws && s.ws !== except) send(s.ws, msg); }
  notice(kind, name, except) { this.sendAll({ type: 'notice', kind, name }, except); }

  /** Mitten im Spiel ohne Verbindung: Nach 20 Sekunden übernimmt ein Bot, bis der Spieler zurück ist. */
  startAway(p, ms = BOT_TAKEOVER) {
    this.notice('away', p.name);
    clearTimeout(p.awayTimer);
    p.awayTimer = setTimeout(() => {
      if (!this.game || p.ws || !this.seats.includes(p)) return;
      this.sitIn(p);
      if (!this.checkVotes()) { this.broadcast(); this.scheduleBots(); }
    }, ms);
    p.awayTimer.unref?.();
  }

  /** Ein Bot vertritt den Spieler, bis er zurück ist. */
  sitIn(p) {
    p.standin = true;
    p.memo = p.memo || {};
    if (this.host === p.token) {
      const next = this.seats.find((s) => s && s.ws && !s.standin);
      if (next) this.host = next.token;
    }
    this.notice('bot', p.name);
  }

  /* ---------- Verbunden, aber verträumt ---------- */

  /** Menschen, auf deren Entscheidung das Spiel gerade wartet. */
  waitingFor() {
    const g = this.game;
    if (!g || g.timer) return [];
    const teamSeats = (t) => this.seats.map((_, i) => i).filter((i) => i % 2 === t);
    let w = [];
    if (g.phase === 'cut' || g.phase === 'peek') w = [g.turn];
    else if (g.phase === 'schlag' || g.phase === 'trumpf') w = [g.offer ? g.offer.to : g.turn];
    else if (g.phase === 'gestrichen') w = teamSeats(g.deciding[0]);
    else if (g.phase === 'play') w = g.bid ? teamSeats(1 - g.bid.team) : [g.turn];
    return w.filter((i) => this.seats[i].ws && !isBot(this.seats[i]));
  }

  /** Stellt die Uhr neu. Nach 30 Sekunden ohne Zug: anstupsen, und die andern dürfen einen Bot einwechseln. */
  watch() {
    clearTimeout(this.idleTimer);
    this.idle = [];
    if (!this.waitingFor().length) return;
    const g = this.game;
    const stups = () => {
      if (this.game !== g) return;
      this.idle = this.waitingFor();
      for (const i of this.idle) send(this.seats[i].ws, { type: 'nudge' });
      this.broadcast();
      if (this.idle.length) { this.idleTimer = setTimeout(stups, IDLE); this.idleTimer.unref?.(); }
    };
    this.idleTimer = setTimeout(stups, IDLE + Math.max(0, (this.busyUntil || 0) - Date.now()));
    this.idleTimer.unref?.();
  }

  /** Ein Mitspieler lässt für die Träumer Bots übernehmen. */
  takeOver(ws) {
    const seat = this.seatOf(ws), idle = this.waitingFor().filter((i) => this.idle.includes(i));
    if (seat < 0 || !idle.length || idle.includes(seat)) return;
    for (const i of idle) this.sitIn(this.seats[i]);
    this.watch();
    this.broadcast();
    this.scheduleBots();
  }

  /** Der Vertretene spielt selbst weiter. */
  comeBack(ws) {
    const p = this.seats[this.seatOf(ws)];
    if (!p || !p.standin) return;
    p.standin = false;
    this.notice('back', p.name, ws);
    this.watch();
    this.broadcast();
  }

  get figuren() { return Z.AVATARE; }
  /** Jede Figur gibt es am Tisch nur einmal. Menschen gehen vor: Hat ein Bot die Wunschfigur, bekommt er eine andere. */
  giveAvatar(seat, wish) {
    const s = this.seats[seat], other = (id) => this.seats.find((x, i) => x && i !== seat && x.avatar === id);
    const known = this.figuren.some((a) => a.id === wish), owner = known && other(wish);
    if (known && (!owner || owner.bot)) {
      s.avatar = wish;
      if (owner) { owner.avatar = null; this.giveAvatar(this.seats.indexOf(owner)); }
      return true;
    }
    if (!s.avatar) {
      const free = this.figuren.filter((a) => !this.seats.some((x) => x && x.avatar === a.id));
      s.avatar = free[crypto.randomInt(free.length)].id;
    }
    return false;
  }

  setAvatar(ws, id) {
    const seat = this.seatOf(ws);
    if (this.game || seat < 0) return;
    if (!this.giveAvatar(seat, id)) throw new UserError('Diese Figur hat schon jemand am Tisch.');
    this.broadcast();
  }

  addPlayer(ws, name, avatar) {
    let seat = this.seats.indexOf(null);
    if (seat < 0) seat = this.seats.findLastIndex((s) => s.bot); // Menschen gehen vor
    if (seat < 0) throw new UserError(`An diesem Tisch sitzen schon ${this.size === 2 ? 'zwei' : 'vier'} Spieler.`);
    this.seats[seat] = { name, uid: ws.user?.id, token: newToken(), ws: null, dropTimer: null };
    if (!this.host) this.host = this.seats[seat].token;
    this.giveAvatar(seat, avatar);
    this.attach(ws, seat);
    this.broadcast();
  }

  get size() { return this.seats.length; }

  isHost(ws) { const s = this.seats[this.seatOf(ws)]; return !!s && s.token === this.host; }

  addBot(ws) {
    if (this.game) return;
    if (!this.isHost(ws)) throw new UserError('Bots setzt der Gastgeber dazu.');
    const seat = this.seats.indexOf(null);
    if (seat < 0) return;
    const name = Bots.NAMES.find((n) => !this.seats.some((s) => s && s.name === n));
    this.seats[seat] = { name, bot: true, ws: null, memo: {} };
    this.giveAvatar(seat);
    this.broadcast();
  }

  removeBot(ws, seat) {
    if (this.game || !this.isHost(ws) || !this.seats[seat]?.bot) return;
    this.seats[seat] = null;
    this.broadcast();
  }

  setSize(ws, n) {
    if (this.game || (n !== 2 && n !== 4) || n === this.size) return;
    if (!this.isHost(ws)) throw new UserError('Das stellt der Gastgeber ein.');
    if (n === 4) this.seats.push(null, null);
    else {
      const people = this.seats.filter((s) => s && !s.bot);
      if (people.length > 2) throw new UserError('Zu zweit geht nur, wenn höchstens zwei Leute am Tisch sitzen.');
      const bots = this.seats.filter((s) => s && s.bot);
      this.seats = [...people, ...bots, null, null].slice(0, 2);
    }
    this.broadcast();
  }

  join(ws, name, avatar) {
    // Wer angemeldet ist, bekommt seinen Platz auf jedem Gerät ohne Rückfrage zurück
    const mein = ws.user ? this.seats.findIndex((s) => s && s.uid === ws.user.id) : -1;
    if (mein >= 0) {
      this.seats[mein].token = this.rotate(this.seats[mein].token);
      this.attach(ws, mein);
      this.broadcast();
      return this.scheduleBots();
    }
    const same = this.seats.findIndex((s) => s && s.name.toLowerCase() === name.toLowerCase());
    if (!this.game && !this.abend) {
      if (same >= 0) {
        if (this.seats[same].ws || this.seats[same].bot) throw new UserError('Diesen Namen hat hier schon jemand.');
        this.seats[same].token = this.rotate(this.seats[same].token);
        this.attach(ws, same);
        return this.broadcast();
      }
      return this.addPlayer(ws, name, avatar);
    }
    if (same < 0) throw new UserError('Die Partie läuft schon. Zum Wiedereinsteigen gib genau den Namen ein, mit dem du gespielt hast.');
    if (this.seats[same].bot) throw new UserError('Das ist ein Bot.');
    if (this.seats[same].ws) throw new UserError('Dieser Spieler ist noch verbunden.');
    // Neues Gerät ohne Schlüssel: Der Partner muss bestätigen, sonst könnte jemand fremde Karten sehen.
    // Ohne menschlichen Partner bestätigt ein anderer Mitspieler. Ist sonst nur mit Bots besetzt, geht es direkt weiter.
    if (!this.seats.some((s, i) => s && !s.bot && i !== same)) {
      this.seats[same].token = this.rotate(this.seats[same].token);
      this.attach(ws, same);
      return this.broadcast();
    }
    const id = newToken();
    this.claims.set(id, { ws, seat: same, name: this.seats[same].name });
    ws.claim = { room: this, id };
    send(ws, { type: 'claimWait', partner: this.seats.filter((s, i) => this.mayConfirm(i, same)).map((s) => s.name).join(' oder ') });
    this.broadcast();
  }

  mayConfirm(seat, claimed) {
    if (seat === claimed || seat < 0 || !this.seats[seat] || this.seats[seat].bot) return false;
    const partner = this.size === 4 ? (claimed + 2) % 4 : null;
    if (partner !== null && !this.seats[partner].bot) return seat === partner;
    return true;
  }

  rotate(old) {
    const t = newToken();
    if (this.host === old) this.host = t;
    return t;
  }

  answerClaim(seat, id, ok) {
    const c = this.claims.get(id);
    if (!c || !this.mayConfirm(seat, c.seat)) return;
    this.claims.delete(id);
    c.ws.claim = null;
    if (!ok) send(c.ws, { type: 'error', message: 'Der Wiedereinstieg wurde abgelehnt.', home: true });
    else if (this.seats[c.seat].ws) send(c.ws, { type: 'error', message: 'Dieser Spieler ist wieder verbunden.', home: true });
    else {
      this.seats[c.seat].token = this.rotate(this.seats[c.seat].token);
      this.attach(c.ws, c.seat);
    }
    this.broadcast();
  }

  resume(ws, token) {
    const seat = this.seats.findIndex((s) => s && s.token === token);
    if (seat < 0) throw new UserError('Dein Platz in diesem Raum ist nicht mehr reserviert.');
    this.attach(ws, seat);
    this.broadcast();
    this.scheduleBots();
  }

  dropped(ws) {
    const seat = this.seatOf(ws);
    if (seat < 0) return;
    const p = this.seats[seat];
    p.ws = null;
    if (this.game) this.startAway(p);
    else if (!this.abend) p.dropTimer = setTimeout(() => this.remove(seat, p), LOBBY_GRACE);
    if (!this.seats.some((s) => s && s.ws)) this.emptySince = Date.now();
    this.broadcast();
    this.scheduleBots();
  }

  remove(seat, p) {
    const i = this.seats[seat] === p ? seat : this.seats.indexOf(p);
    if (i < 0 || this.game) return;
    clearTimeout(p.dropTimer);
    this.seats[i] = null;
    if (this.host === p.token) {
      const next = this.seats.find((s) => s && s.ws) || this.seats.find((s) => s && !s.bot);
      this.host = next ? next.token : null;
    }
    this.broadcast();
  }

  leave(ws) {
    const seat = this.seatOf(ws);
    ws.room = null;
    if (seat < 0) return;
    const p = this.seats[seat];
    p.ws = null;
    if (!this.game) { if (!this.abend) this.remove(seat, p); } else { this.startAway(p); this.broadcast(); this.scheduleBots(); }
    if (!this.seats.some((s) => s && s.ws)) this.emptySince = Date.now();
  }

  moveTo(ws, to) {
    if (this.game) return;
    const from = this.seatOf(ws);
    if (from < 0 || !Number.isInteger(to) || to < 0 || to >= this.size || from === to) return;
    [this.seats[from], this.seats[to]] = [this.seats[to], this.seats[from]];
    this.broadcast();
  }

  start(ws) {
    if (this.game) return;
    const seat = this.seatOf(ws);
    if (seat < 0 || this.seats[seat].token !== this.host) throw new UserError('Nur der Gastgeber kann starten.');
    if (!this.seats.every((s) => s && (s.bot || s.ws))) throw new UserError('Es sind noch nicht alle Plätze besetzt.');
    this.anfangen();
    this.afterAction();
  }

  anfangen() { this.game = new Game({ players: this.size, bummerl: this.bummerl, rules: this.rules }); }

  /** Revanche: gleiche Leute, gleiche Plätze. Startet, wenn alle zugestimmt haben; Bots sind immer dabei. */
  rematch(ws) {
    if (!this.game || this.game.phase !== 'gameOver') return;
    this.votes.add(this.seatOf(ws));
    if (!this.checkVotes()) this.broadcast();
  }

  checkVotes() {
    if (!this.game || this.game.phase !== 'gameOver' || !this.votes.size) return false;
    if (!this.seats.every((s, i) => isBot(s) || this.votes.has(i))) return false;
    this.votes.clear();
    if (this.abend) { Abend.zurueck(this); return true; }
    this.game = new Game({ players: this.size, bummerl: this.bummerl, rules: this.rules, dealer: (this.game.dealer + 1) % this.size });
    this.afterAction();
    return true;
  }

  setBummerl(ws, n) {
    const seat = this.seatOf(ws);
    if (this.game || seat < 0) return;
    if (this.seats[seat].token !== this.host) throw new UserError('Das stellt der Gastgeber ein.');
    if (!Number.isInteger(n) || n < 0 || n > RULES.maxBummerl) return;
    this.bummerl = n;
    this.broadcast();
  }

  setRules(ws, x) {
    if (this.game || this.seatOf(ws) < 0) return;
    if (!this.isHost(ws)) throw new UserError('Die Regeln stellt der Gastgeber ein.');
    this.rules = R.pruefen(x);
    this.broadcast();
  }

  /** Nach dem Spiel darf jeder zurück in die Lobby, zwischen zwei Partien nur der Gastgeber. */
  toLobby(ws) {
    const seat = this.seatOf(ws);
    if (!this.game || seat < 0) return;
    if (this.abend) { if (this.game.phase === 'gameOver' && this.isHost(ws)) Abend.zurueck(this); return; }
    const ok = this.game.phase === 'gameOver' || (this.game.phase === 'gameEnd' && this.seats[seat].token === this.host);
    if (!ok) return;
    clearTimeout(this.timer);
    this.timerFor = null;
    clearTimeout(this.botTimer);
    clearTimeout(this.idleTimer);
    this.idle = [];
    Store.dropRoom(this.code);
    this.game = null;
    this.votes.clear();
    for (const [i, p] of this.seats.entries()) {
      if (p) { p.standin = false; clearTimeout(p.awayTimer); clearTimeout(p.signTimer); p.signs = []; }
      if (p && !p.ws && !p.bot) p.dropTimer = setTimeout(() => this.remove(i, p), LOBBY_GRACE);
    }
    this.broadcast();
  }

  act(ws, action) {
    const seat = this.seatOf(ws);
    if (!this.game || seat < 0) return;
    this.game.act(seat, action);
    this.afterAction();
  }

  afterAction() {
    const events = this.game.takeEvents();
    this.idle = [];
    if (this.ask && this.game.bid !== this.ask.bid) this.ask = null;
    if (this.frage && (this.frage.stich !== this.stichNr() || this.liegt(this.frage.to))) this.frage = null;
    this.count(events);
    Abend.werten(this);
    this.updateIntel(events);
    this.broadcast(events);
    this.scheduleBots(events);
    this.planBotSigns(events);
    this.watch();
    this.runTimer();
  }

  runTimer() {
    if (this.game.timer === this.timerFor) return; // Uhr läuft unverändert weiter
    clearTimeout(this.timer);
    this.timerFor = this.game.timer;
    if (this.game.timer) {
      const g = this.game;
      this.timer = setTimeout(() => {
        if (this.game !== g) return;
        g.tick();
        this.afterAction();
      }, g.timer.ms);
      this.timer.unref?.();
    }
  }

  count(events) {
    for (const e of events) {
      const p = e.t === 'trick' && this.seats[e.seat];
      if (p && p.uid) Store.trick(p.uid, p.name); // Gäste und Bots zählen nicht
      if (e.t !== 'partie' || !this.seats.some((s) => s.uid)) continue;
      this.seats.forEach((s, i) => { if (s.uid) Store.game(s.uid, s.name, i % 2 === e.team); });
      Store.verlauf({ id: crypto.randomUUID(), zeit: new Date().toISOString(), sieger: e.team, punkte: [...this.game.score], spieler: this.seats.map((s) => s.uid || null), namen: this.seats.map((s) => s.name) });
    }
  }

  /* ---------- Deuten: Der Server prüft nur Zeitpunkt und Pause, nie ob ein Zeichen stimmt. ---------- */

  sign(seat, m) {
    const g = this.game, s = this.seats[seat];
    if (!g || !s || this.size !== 4 || Date.now() < (s.signUntil || 0)) return false;
    const krit = typeof m.krit === 'string' && ((Object.hasOwn(Z.KRITISCHE_ZEICHEN, m.krit) && R.zeichenKarte(m.krit, g.rules)) || Object.hasOwn(Z.WEITERE_ZEICHEN, m.krit)) ? m.krit : null;
    const right = !krit && m.right === true;
    const left = !krit && Number.isInteger(m.left) ? Math.max(0, Math.min(Z.MAX_LINKS, m.left)) : 0;
    const count = krit ? 1 : left + (right ? 1 : 0);
    if (!count) return false;
    if (krit ? !g.visibleHand(seat).length || ['roundEnd', 'gameEnd', 'gameOver'].includes(g.phase)
      : !['gestrichen', 'play', 'trickEnd'].includes(g.phase)) return false;
    s.signUntil = Date.now() + count * Z.DAUER + Z.PAUSE;
    this.sendAll({ type: 'sign', seat, right, left, krit });
    // Bots schauen zu: beim Partner immer, bei Gegnern nur manchmal
    this.seats.forEach((b, i) => {
      if (i === seat || !isBot(b)) return;
      if (i % 2 !== seat % 2 && Math.random() >= Z.GEGNER_MERKEN) return;
      const k = ((b.intel ??= {})[seat] ??= { haubi: false, schlaege: 0, krit: [] });
      k.nix = krit === 'nix';
      if (k.nix) { k.haubi = false; k.schlaege = 0; k.krit = []; }
      else if (krit) { if (!k.krit.includes(krit)) k.krit.push(krit); } else { if (right) k.haubi = true; if (left) k.schlaege = left; }
    });
    return true;
  }

  /** Was Bots sich gemerkt haben, verfällt mit neuen Karten und mit jeder ausgespielten Karte. */
  updateIntel(events) {
    const g = this.game;
    for (const e of events) for (const b of this.seats) {
      if (e.t === 'shuffle') { b.intel = {}; b.signs = []; clearTimeout(b.signTimer); }
      if (!b.intel) continue;
      if (e.t === 'schoenere') for (const p of e.packets) delete b.intel[p.seat];
      const k = e.t === 'play' && b.intel[e.seat];
      if (!k) continue;
      const sign = Object.keys(Z.KRITISCHE_ZEICHEN).find((x) => R.zeichenKarte(x, g.rules) === e.card);
      if (sign) k.krit = k.krit.filter((x) => x !== sign);
      else if (e.card === g.haubi) k.haubi = false;
      else if (e.card[1] === g.schlag) k.schlaege = Math.max(0, k.schlaege - 1);
    }
  }

  /** Bots deuten ihrem Partner nach dem Austeilen die Kritischen und nach der Ansage Haubi und Schläge. */
  planBotSigns(events) {
    const g = this.game;
    if (this.size !== 4 || !g) return;
    for (const [i, s] of this.seats.entries()) {
      if (!isBot(s)) continue;
      for (const e of events) {
        const fresh = e.t === 'deal' || (e.t === 'schoenere' && e.packets.some((p) => p.seat === i));
        if (e.t === 'deal' && !g.isAnsager(i)) continue; // sieht sein Blatt noch nicht
        const now = e.t === 'trumpf' && !g.isAnsager(i);
        if (fresh || now) s.signs = Object.keys(Z.KRITISCHE_ZEICHEN).filter((x) => R.zeichenKarte(x, g.rules) && Math.random() < 0.8);
        if (e.t === 'trumpf' && Math.random() < 0.85) (s.signs ??= []).push('schultern');
        if (fresh || e.t === 'trumpf') this.nextBotSign(i, this.busyUntil - Date.now() + 700 + crypto.randomInt(1800));
      }
    }
  }

  nextBotSign(seat, wait) {
    const s = this.seats[seat], g = this.game;
    clearTimeout(s.signTimer);
    s.signTimer = setTimeout(() => {
      if (this.game !== g || !isBot(s) || !s.signs?.length || !this.seats.some((x) => x && x.ws)) return;
      const rest = (s.signUntil || 0) - Date.now();
      if (rest > 0) return this.nextBotSign(seat, rest + 200);
      const next = s.signs.shift(), hand = g.hands[seat];
      const krit = R.zeichenKarte(next, g.rules), istKrit = (c) => R.kritische(g.rules).includes(c);
      if (krit) { if (hand.includes(krit)) this.sign(seat, { krit: next }); }
      else {
        const free = hand.filter((c) => !istKrit(c) && c !== R.guater(g.trumpf, g.schlag, g.rules) && c[1] === g.schlag);
        const weak = !free.length && !hand.some(istKrit) && !hand.includes(R.guater(g.trumpf, g.schlag, g.rules)) && hand.filter((c) => R.istTrumpf(c, g.trumpf, g.schlag, g.rules)).length <= 1;
        if (weak) this.sign(seat, { krit: 'nix' });
        else this.sign(seat, { right: free.includes(g.haubi), left: free.filter((c) => c !== g.haubi).length });
      }
      if (s.signs.length) this.nextBotSign(seat, Math.max(0, (s.signUntil || 0) - Date.now()) + 300 + crypto.randomInt(900));
    }, Math.max(0, wait));
    s.signTimer.unref?.();
  }

  /* ---------- Partner fragen: nur wenn die Gegner bieten, einmal pro Gebot ---------- */

  askPartner(seat) {
    const g = this.game;
    if (!g || this.size !== 4 || seat < 0 || g.phase !== 'play' || !g.bid || g.bid.team === seat % 2 || this.ask) return;
    const to = (seat + 2) % 4, ask = this.ask = { from: seat, to, answer: null, bid: g.bid };
    this.watch();
    this.broadcast();
    if (isBot(this.seats[to])) {
      setTimeout(() => { if (this.ask === ask) this.answerAsk(to, Bots.rate(g.view(to))); }, 900 + crypto.randomInt(900)).unref?.();
    }
  }

  answerAsk(seat, n) {
    if (!this.ask || this.ask.to !== seat || this.ask.answer !== null) return;
    if (!Number.isInteger(n) || n < 0 || n >= Z.FRAGE.antworten.length) return;
    this.ask.answer = n;
    this.watch();
    this.broadcast();
  }

  /** Frage und Antwort bekommen nur die zwei Partner, außer FRAGE.alleSehenEs ist an. */
  askFor(seat) {
    const a = this.ask;
    if (!a || (!Z.FRAGE.alleSehenEs && seat !== a.from && seat !== a.to)) return null;
    return { from: a.from, to: a.to, answer: a.answer };
  }

  /* ---------- Absprache zum Stich: nur Gerede, der Server prüft nie, ob es stimmt oder eingehalten wird ---------- */

  stichNr() { const g = this.game; return g && g.phase === 'play' ? `${g.roundNo}.${g.trickNo}` : null; }
  liegt(seat) { return this.game.trick.some((t) => t.seat === seat); }

  /** n: 0 Ich mach ihn, 1 Mach du, 2 Kannst du?, 3 Ja, 4 Nein */
  stich(seat, n) {
    const g = this.game, s = this.seats[seat], pal = (seat + 2) % 4, stich = this.stichNr();
    if (!s || this.size !== 4 || !stich || g.bid || ![0, 1, 2, 3, 4].includes(n)) return;
    if (n >= 3) {
      if (!this.frage || this.frage.to !== seat) return;
      this.frage = null;
    } else {
      if (Date.now() < (s.stichUntil || 0) || this.liegt(n === 0 ? seat : pal)) return;
      s.stichUntil = Date.now() + Z.STICH.pause;
      this.frage = n === 2 ? { from: seat, to: pal, stich } : null;
    }
    // Ja: ich mache ihn. Nein: der Partner muss ran.
    if (n !== 2) this.absprache[seat % 2] = { stich, mach: n === 0 || n === 3 ? seat : pal };
    this.sendAll({ type: 'stich', seat, n });
    this.broadcast();
    if (n === 2 && isBot(this.seats[pal])) {
      const frage = this.frage;
      this.busyUntil = Math.max(this.busyUntil || 0, Date.now() + 1300);
      this.scheduleBots(); // erst antworten, dann legen
      setTimeout(() => { if (this.frage === frage && this.game === g) this.stich(pal, Bots.kann(g.view(pal)) ? 3 : 4); }, 600 + crypto.randomInt(500)).unref?.();
    }
  }

  /** Was ein Bot aus der Absprache seines Teams macht: 'mach', 'spar' oder null. */
  auftrag(seat) {
    const a = this.absprache[seat % 2];
    return !a || a.stich !== this.stichNr() ? null : a.mach === seat ? 'mach' : 'spar';
  }

  emote(seat, n) {
    const s = this.seats[seat];
    if (!this.game || !s || !Number.isInteger(n) || n < 0 || n >= Z.EMOTES.length || Date.now() < (s.emoteUntil || 0)) return;
    s.emoteUntil = Date.now() + Z.EMOTE_PAUSE;
    this.sendAll({ type: 'emote', seat, n });
  }

  /** Der nächste Bot mit etwas zu tun handelt nach einer Denkpause, die auch die Animationen abwartet. */
  scheduleBots(events = []) {
    if (!this.game) return;
    const now = Date.now();
    const anim = { shuffle: 1500, cut: 700, peekEnd: 1100, deal: this.size === 2 ? 1800 : 3000, schoenere: 3200, collect: 500, offer: 500, answer: 700, schlag: 500, trumpf: 600, play: 400, auflegen: 2900 };
    const busy = events.reduce((x, e) => x + (anim[e.t] || 0), 0);
    this.busyUntil = Math.max(this.busyUntil || 0, now) + busy;
    clearTimeout(this.botTimer);
    if (!this.seats.some(isBot) || !this.seats.some((s) => s && s.ws)) return; // ohne Menschen Pause
    const think = ['roundEnd', 'gameEnd'].includes(this.game.phase) ? 300 : 700 + crypto.randomInt(700) + (this.game.phase === 'trumpf' ? 2500 : 0); // Zeit für ein Angebot nach dem Schlag
    this.botTimer = setTimeout(() => this.runBot(), this.busyUntil - now + think);
  }

  runBot() {
    const g = this.game;
    if (!g) return;
    for (const [i, s] of this.seats.entries()) {
      if (!isBot(s)) continue;
      const partner = this.size === 4 ? this.seats[(i + 2) % 4] : null;
      const action = Bots.decide(g.view(i), { partnerHuman: !!(partner && partner.ws && !isBot(partner)), memo: (s.memo ??= {}), intel: s.intel, auftrag: this.auftrag(i) });
      if (!action) continue;
      try { g.act(i, action); } catch (e) { console.error('Bot', action, e.message); continue; }
      return this.afterAction();
    }
  }

  broadcast(events = []) {
    if (this.game) Store.saveRoom(this);
    this.seats.forEach((p, i) => {
      if (!p || !p.ws) return;
      send(p.ws, {
        type: 'state', code: this.code, size: this.size, bummerl: this.bummerl, maxBummerl: RULES.maxBummerl, rules: this.rules, seat: i, host: p.token === this.host,
        players: this.seats.map((s) => s && { name: s.name, online: !!s.bot || !!s.ws, avatar: s.avatar, bot: !!s.bot, standin: !!s.standin, host: !s.bot && s.token === this.host }),
        claims: [...this.claims].filter(([, c]) => this.mayConfirm(i, c.seat)).map(([id, c]) => ({ id, name: c.name })),
        votes: [...this.votes],
        ask: this.askFor(i),
        frage: this.frage && { from: this.frage.from, to: this.frage.to },
        idle: this.idle.filter((k) => this.seats[k].ws && !this.seats[k].standin),
        game: this.game ? this.game.view(i) : null,
        abend: Abend.sicht(this),
        events,
      });
    });
  }

  destroy() {
    clearTimeout(this.timer);
    clearTimeout(this.botTimer);
    clearTimeout(this.idleTimer);
    clearTimeout(this.abendUhr);
    this.seats.forEach((s) => { if (s) for (const t of [s.dropTimer, s.awayTimer, s.signTimer]) clearTimeout(t); });
    rooms.delete(this.code);
  }
}

/* ---------- Verbindungen ---------- */

function send(ws, msg) { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); }

/** Tische für Schwimmen: gleiche Plätze, Anmeldung und Wiederverbinden wie bei Watten, eigener Spielablauf. */
/** Spieleabend: mehrere Spiele hintereinander mit gemeinsamer Wertung. Wird unten gefüllt, weil er alle Tische braucht. */
const Abend = {};
const SchwimmRaum = require('./schwimmen/raum')({ Room, UserError, Store, send, isBot, BOT_TAKEOVER, Abend });
/** Tische für das Stich-Ansage-Spiel, bauen auf denen für Schwimmen auf */
const StichRaum = require('./stiche/raum')({ SchwimmRaum, UserError, Store, isBot, BOT_TAKEOVER, Abend });
/** Tische für Schafkopf, immer zu viert */
const SchafkopfRaum = require('./schafkopf/raum')({ StichRaum, UserError, Store, isBot, BOT_TAKEOVER, Abend });
/** Offene Tische für Blackjack: Kommen und Gehen jederzeit, kein gemeinsamer Start */
const BlackjackRaum = require('./blackjack/raum')({ Room, UserError, Store, send });
/** Musikquiz: alle raten gleichzeitig, die Ausschnitte kommen von Deezer */
const QuizRaum = require('./musikquiz/raum')({ Room, UserError, send });
const RAEUME = { watten: Room, schwimmen: SchwimmRaum, stiche: StichRaum, schafkopf: SchafkopfRaum, blackjack: BlackjackRaum, musikquiz: QuizRaum };
Object.assign(Abend, require('./abend/raum')({ SchwimmRaum, UserError, Store, send, RAEUME }));
RAEUME.abend = Abend.AbendRaum;
/** Welches Spiel wollte der Browser? Ältere und Watten-Seiten schicken nichts mit. */
const spielVon = (m) => (Object.hasOwn(RAEUME, m.spiel) ? m.spiel : 'watten');
const spielIn = (room) => room.spiel || 'watten';

/** Raum im Arbeitsspeicher oder, nach einem Neustart, eine gespeicherte Partie. */
const loading = new Map();
async function findRoom(ws, input) {
  const code = String(input ?? '').trim().toUpperCase();
  let room = rooms.get(code);
  if (!room && /^[A-Z]{5}$/.test(code)) {
    if (!loading.has(code)) {
      loading.set(code, Store.loadRoom(code).then((d) => {
        if (rooms.has(code)) return rooms.get(code);
        const r = d && d.game ? (RAEUME[d.spiel] || Room).restore(d) : null; // null: ein Blackjack-Tisch, der inzwischen geschlossen ist
        return r && Object.assign(r, { abend: d.abend || null });
      }).finally(() => loading.delete(code)));
    }
    try { room = await loading.get(code); } catch (e) {
      console.error('Partie nicht ladbar:', e.message);
      throw new StoreError('Der Spielstand ist gerade nicht erreichbar. Probier es in ein paar Sekunden noch einmal.');
    }
  }
  if (!room) {
    ws.misses = (ws.misses || 0) + 1;
    if (ws.misses > 15) ws.close();
    throw new UserError('Diesen Raum gibt es nicht. Prüf den Code noch einmal.');
  }
  return room;
}

function dropClaim(ws) {
  if (!ws.claim) return;
  const { room, id } = ws.claim;
  ws.claim = null;
  room.claims.delete(id);
  room.broadcast();
}

/** Wer selbst etwas tut, braucht keine Vertretung mehr. */
const ACTIVE = ['act', 'rematch', 'sign', 'emote', 'ask', 'answerAsk', 'stich', 'back'];

/* ---------- Konten ---------- */

const KONTO = {
  neu: async (ws, m) => { if ((ws.neueKonten = (ws.neueKonten || 0) + 1) > 10) throw new UserError('Das waren zu viele Versuche. Lad die Seite neu.'); return Konten.neu(cleanName(m.name), m.pin); },
  anmelden: (ws, m) => Konten.anmelden(cleanName(m.name), m.pin),
  name: async (ws, m) => ({ user: await Konten.umbenennen(ws.user, cleanName(m.name)) }),
  pin: async (ws, m) => { await Konten.neuePin(ws.user, m.alt, m.pin, ws.key); return { user: ws.user }; },
  abmelden: async (ws) => { await Konten.abmelden(ws.key); return { user: null }; },
};

/** Der Browser meldet sich nach dem Verbinden mit dem Schlüssel seines Geräts. */
async function hallo(ws, key) {
  let user;
  try { user = await Konten.nachGeraet(key); } catch (e) {
    console.error('Konto nicht lesbar:', e.message);
    return send(ws, { type: 'konto', gestoert: true }); // Spielen geht trotzdem, dann eben als Gast
  }
  ws.user = user && { id: user.id, name: user.name };
  ws.key = user ? key : null;
  send(ws, { type: 'konto', name: user ? user.name : null });
}

async function konto(ws, m) {
  if (!Object.hasOwn(KONTO, m.was)) return;
  if (!['neu', 'anmelden'].includes(m.was) && !ws.user) throw new UserError('Melde dich bitte neu an.');
  let r;
  try { r = await KONTO[m.was](ws, m); } catch (e) {
    if (e instanceof Konten.KontoError || e instanceof UserError) throw e;
    console.error('Konto:', e.message);
    throw new UserError('Die Konten sind gerade nicht erreichbar. Probier es in ein paar Sekunden noch einmal.');
  }
  ws.user = r.user;
  if (r.key) ws.key = r.key;
  if (!r.user) ws.key = null;
  send(ws, { type: 'konto', name: r.user ? r.user.name : null, key: r.key });
}

/** Unter welchem Namen setzt sich jemand hin? Namen mit PIN sind für Gäste tabu. */
async function tischName(ws, input) {
  if (ws.user) return ws.user.name;
  const name = cleanName(input);
  let belegt = false;
  try { belegt = await Konten.geschuetzt(name); } catch (e) { console.error('Konto nicht lesbar:', e.message); }
  if (belegt) throw Object.assign(new UserError(`„${name}“ ist mit einer PIN geschützt. Melde dich an oder nimm einen anderen Namen.`), { pin: true });
  return name;
}

/** Am Tisch: alle mit Konto. Auf der Startseite: nur man selbst. Dazu die eigenen letzten Partien. */
async function statistik(ws, spiel) {
  const leute = ws.room ? ws.room.seats.filter((s) => s && !s.bot) : ws.user ? [{ uid: ws.user.id, name: ws.user.name }] : [];
  if (spiel !== 'watten') {
    const list = await (spiel === 'stiche' ? Store.sticheStats : spiel === 'schafkopf' ? Store.schafkopfStats : spiel === 'blackjack' ? Store.blackjackStats : Store.schwimmenStats)(leute.filter((s) => s.uid).map((s) => ({ id: s.uid, name: s.name })));
    return send(ws, { type: 'stats', durable: Store.durable, list, gaeste: leute.filter((s) => !s.uid).map((s) => s.name), konto: !!ws.user });
  }
  const list = await Store.stats(leute.filter((s) => s.uid).map((s) => ({ id: s.uid, name: s.name })));
  let ich = null;
  if (ws.user) try { ich = await Store.auswertung(ws.user.id); } catch (e) { console.error('Verlauf nicht lesbar:', e.message); }
  send(ws, { type: 'stats', durable: Store.durable, list, gaeste: leute.filter((s) => !s.uid).map((s) => s.name), konto: !!ws.user, ich });
}

async function handle(ws, m) {
  if (m.type === 'hallo') return (ws.auth = hallo(ws, m.key));
  if (ws.auth) await ws.auth;
  const fresh = ['create', 'join', 'resume'].includes(m.type);
  if (fresh) { dropClaim(ws); if (ws.room) ws.room.leave(ws); }
  const room = ws.room;
  switch (m.type) {
    case 'ping': return send(ws, { type: 'pong' });
    case 'create': {
      const name = await tischName(ws, m.name);
      if (ws.readyState !== 1) return;
      if (ws.room) ws.room.leave(ws);
      if (rooms.size >= 500) throw new UserError('Gerade sind zu viele Räume offen. Versuch es später noch einmal.');
      return new RAEUME[spielVon(m)]().addPlayer(ws, name, m.avatar);
    }
    case 'join': {
      const r = await findRoom(ws, m.code);
      if (spielIn(r) !== spielVon(m)) return send(ws, { type: 'anderesSpiel', spiel: spielIn(r), code: r.code });
      const name = await tischName(ws, m.name);
      if (ws.readyState !== 1) return;
      if (ws.room) ws.room.leave(ws);
      return r.join(ws, name, m.avatar);
    }
    case 'resume': {
      const r = await findRoom(ws, m.code);
      if (ws.readyState !== 1) return;
      // Der Spieleabend ist inzwischen beim nächsten Spiel: Der Browser braucht die andere Seite
      if (m.spiel && m.spiel !== spielIn(r) && r.seats.some((s) => s && s.token === m.token)) return send(ws, { type: 'wechsel', spiel: spielIn(r), code: r.code, token: m.token });
      return r.resume(ws, String(m.token));
    }
    case 'cancelClaim': return dropClaim(ws);
    case 'konto': return konto(ws, m);
    case 'stats': return statistik(ws, spielVon(m));
  }
  if (!room) return;
  if (room.abend && !room.game && !['leave', 'claim'].includes(m.type)) return; // gleich geht es los, einzustellen gibt es nichts
  if (ACTIVE.includes(m.type)) room.comeBack(ws);
  switch (m.type) {
    case 'seat': return room.moveTo(ws, m.seat);
    case 'start': return room.start(ws);
    case 'act': return room.act(ws, m.action);
    case 'rematch': return room.rematch(ws);
    case 'sign': return void room.sign(room.seatOf(ws), m);
    case 'ask': return room.askPartner(room.seatOf(ws));
    case 'answerAsk': return room.answerAsk(room.seatOf(ws), m.n);
    case 'takeOver': return room.takeOver(ws);
    case 'stich': return room.stich(room.seatOf(ws), m.n);
    case 'emote': return room.emote(room.seatOf(ws), m.n);
    case 'toLobby': return room.toLobby(ws);
    case 'avatar': return room.setAvatar(ws, m.id);
    case 'addBot': return room.addBot(ws);
    case 'removeBot': return room.removeBot(ws, m.seat);
    case 'size': return room.setSize(ws, m.n);
    case 'bummerl': return room.setBummerl(ws, m.n);
    case 'rules': return room.setRules(ws, m.rules);
    case 'wahl': return room.setWahl?.(ws, m.wahl);
    case 'figur': return room.setFigur?.(ws, m.id);
    case 'schluss': return room.schluss?.(ws);
    case 'claim': return room.answerClaim(room.seatOf(ws), m.id, m.ok === true);
    case 'leave': return room.leave(ws);
  }
}

let closing = false;
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
wss.on('connection', (ws) => {
  ws.alive = true;
  ws.budget = 40;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', async (raw) => {
    ws.alive = true;
    if (ws.budget-- <= 0 || closing) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    try { await handle(ws, m); } catch (e) {
      if (e instanceof StoreError && m.type === 'resume') return ws.close(); // Browser versucht es gleich wieder
      if (e instanceof RuleError || e instanceof UserError || e instanceof Konten.KontoError) {
        send(ws, { type: 'error', message: e.message, pin: e.pin, home: m.type === 'resume' || m.type === 'join' || m.type === 'create' });
      } else console.error(e);
    }
  });
  ws.on('close', () => { dropClaim(ws); if (ws.room) ws.room.dropped(ws); });
});

setInterval(() => { for (const ws of wss.clients) ws.budget = Math.min(40, ws.budget + 10); }, 1000).unref();
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 15_000).unref();
setInterval(() => {
  for (const r of rooms.values()) {
    if (!r.seats.some((s) => s && s.ws) && Date.now() - r.emptySince > ROOM_TTL) r.destroy();
  }
}, 60_000).unref();

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, async () => {
    if (closing) return;
    closing = true; // Erst alles sichern, dann beenden. Die Browser verbinden sich danach von selbst neu.
    await Promise.race([Store.flush().catch(() => {}), new Promise((r) => setTimeout(r, 8000))]);
    process.exit(0);
  });
}

if (process.env.LIEDER_PRUEFEN) require('./musikquiz/pruefen')(); // schreibt ins Protokoll, welche Lieder Deezer nicht hat
server.listen(PORT, () => console.log(`Watten läuft auf http://localhost:${PORT}`));
