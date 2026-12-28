'use strict';
/*
 * Ein Blackjack-Tisch auf dem Server. Anders als bei den andern Spielen gibt es keinen gemeinsamen Start: this.seats ist hier
 * die Liste aller, die am Tisch sind (auch Zuschauer), und wer wo sitzt, entscheidet blackjack/engine.js.
 */
const crypto = require('crypto');
const { Tisch, ANIM } = require('./engine');
const Bots = require('./bots');
const { NAMES } = require('../schwimmen/bots');
const Z = require('../public/zeichen');

module.exports = ({ Room, UserError, Store, send }) => {
  const TEMPO = Math.max(0.001, Number(process.env.SCHWIMM_TEMPO) || 1); // kleiner = schneller, nur für Tests
  const WEG = Number(process.env.WEG_MS) || 6000;            // so lange darf die Verbindung kurz weg sein, etwa beim Neuladen
  const LEER = Number(process.env.LEER_MS) || 30 * 60_000;   // ohne Menschen wird der Tisch danach geschlossen
  const LEUTE = 15;                                          // sieben Plätze und acht Zuschauer
  const neueId = () => crypto.randomBytes(6).toString('hex');

  class BlackjackRaum extends Room {
    constructor(code) {
      super(code);
      Object.assign(this, { spiel: 'blackjack', seats: [], game: new Tisch({ tempo: TEMPO }), leerSeit: Date.now(), busyUntil: 0 });
      this.leerPruefen();
    }

    toJSON() {
      return { spiel: this.spiel, code: this.code, leerSeit: this.leerSeit, game: this.game.toJSON(), seats: this.seats.map(({ id, token, name, uid, avatar, bot, art }) => ({ id, token, name, uid, avatar, bot, art })) };
    }
    /** Nach einem Neustart. Liefert null, wenn der Tisch inzwischen geschlossen wäre. */
    static restore(d) {
      if (d.leerSeit && Date.now() - d.leerSeit > LEER) { Store.dropRoom(d.code); return null; }
      const r = new BlackjackRaum(d.code);
      Object.assign(r, { game: Tisch.fromJSON(d.game, { tempo: TEMPO }), leerSeit: d.leerSeit || Date.now() });
      r.seats = d.seats.map((p) => ({ ...p, ws: null }));
      for (const p of r.seats) if (!p.bot) r.wegUhr(p, WEG * 10); // etwas mehr Zeit zum Wiederkommen
      r.leerPruefen(); r.uhrStellen(); r.scheduleBots();
      return r;
    }

    person(id) { return this.seats.find((p) => p.id === id); }
    isHost(ws) { const p = this.seats[this.seatOf(ws)]; return !!p && p.id === this.game.gastgeber; }

    /* ---------- Kommen ---------- */

    addPlayer(ws, name, avatar) {
      if (this.seats.length >= LEUTE) throw new UserError('An diesem Tisch ist es gerade zu voll, auch zum Zuschauen.');
      const uid = ws.user?.id, p = { id: neueId(), token: crypto.randomBytes(24).toString('base64url'), name, uid, ws: null, avatar: null };
      this.seats.push(p);
      this.giveAvatar(this.seats.length - 1, avatar);
      this.game.kommen({ id: p.id, name, schluessel: uid || `gast:${name.toLowerCase()}` });
      this.attach(ws, p);
    }

    /** Verbindet einen Browser mit seinem Platz. Der alte Stand ist noch da, eine Bestätigung braucht es nicht: Alle Karten liegen offen. */
    attach(ws, p) {
      if (p.ws && p.ws !== ws) { const alt = p.ws; alt.room = null; send(alt, { type: 'replaced' }); alt.close(); }
      clearTimeout(p.wegTimer); p.wegTimer = null;
      const s = this.game.finde(p.id), war = s && s.fort, u = ws.user;
      p.ws = ws; ws.room = this;
      if (u) {
        if (!p.uid && p.name.toLowerCase() === u.name.toLowerCase() && !this.seats.some((x) => x.uid === u.id) && !this.game.staende[u.id]) { p.uid = u.id; s.schluessel = u.id; }
        if (p.uid === u.id && !this.seats.some((x) => x !== p && x.name.toLowerCase() === u.name.toLowerCase())) p.name = s.name = u.name;
      }
      this.game.zurueck(p.id);
      send(ws, { type: 'joined', code: this.code, token: p.token });
      if (war) this.notice('back', p.name, ws);
      this.nachher();
    }

    join(ws, name, avatar) {
      const p = (ws.user && this.seats.find((x) => x.uid === ws.user.id)) || this.seats.find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (!p) return this.addPlayer(ws, name, avatar);
      if ((p.ws || p.bot) && !(ws.user && p.uid === ws.user.id)) throw new UserError('Diesen Namen hat hier schon jemand.');
      p.token = crypto.randomBytes(24).toString('base64url');
      this.attach(ws, p);
    }
    resume(ws, token) {
      const p = this.seats.find((x) => x.token && x.token === token);
      if (!p) throw new UserError('Du bist an diesem Tisch schon aufgestanden. Mit dem Code kannst du dich wieder dazusetzen, dein Stand ist noch da.');
      this.attach(ws, p);
    }

    /* ---------- Gehen ---------- */

    wegUhr(p, ms = WEG) {
      clearTimeout(p.wegTimer);
      p.wegTimer = setTimeout(() => { p.wegTimer = null; if (p.ws || !this.seats.includes(p)) return; if (this.game.platzVon(p.id) >= 0) this.notice('away', p.name); this.game.getrennt(p.id); this.nachher(); }, ms);
      p.wegTimer.unref?.();
    }
    dropped(ws) {
      const p = this.seats[this.seatOf(ws)];
      if (!p) return;
      p.ws = null;
      this.wegUhr(p);
      this.nachher();
    }
    leave(ws) { this.dropped(ws); ws.room = null; }

    /** Ohne Menschen am Platz hält das Spiel an, und nach einer halben Stunde schließt der Tisch. */
    leerPruefen() {
      const da = this.seats.some((p) => p.ws && this.game.platzVon(p.id) >= 0);
      if (da) { this.leerSeit = null; clearTimeout(this.leerTimer); this.leerTimer = null; return; }
      this.leerSeit ??= Date.now();
      if (this.leerTimer) return;
      this.leerTimer = setTimeout(() => this.schliessen(), Math.max(0, this.leerSeit + LEER - Date.now()));
      this.leerTimer.unref?.();
    }
    schliessen() {
      for (const p of this.seats) if (p.ws) { const ws = p.ws; p.ws = null; ws.room = null; send(ws, { type: 'error', home: true, message: 'Der Tisch wurde geschlossen, weil eine halbe Stunde niemand mehr gespielt hat.' }); }
      this.destroy();
      Store.dropRoom(this.code);
    }

    /* ---------- Aktionen ---------- */

    act(ws, a) {
      const p = this.seats[this.seatOf(ws)], g = this.game;
      if (!p || !a || typeof a !== 'object') return;
      switch (a.type) {
        case 'setzen': g.setzen(p.id, a.betrag, a.fertig === true); break;
        case 'versichern': g.versichern(p.id, a.ja === true); break;
        case 'zug': g.zug(p.id, a.zug); break;
        case 'aufhoeren': g.aufhoeren(p.id); break;
        case 'bleiben': g.bleiben(p.id); break;
        case 'pause': g.pause(p.id, a.an === true); break;
        case 'zuschauen': g.zuschauen(p.id); break;
        case 'hinsetzen': g.hinsetzen(p.id); break;
        case 'nachholen': g.nachholen(p.id); break;
        default: throw new UserError('Das geht nicht.');
      }
      this.nachher();
    }

    /** Nach jeder Änderung: Ereignisse verteilen, Statistik, Uhren, Bots. */
    nachher() {
      const events = this.game.takeEvents(), fertig = [];
      for (const e of events) {
        if (e.t === 'abrechnung') this.zaehlen(e.liste);
        if (e.t !== 'geht') continue;
        const p = this.person(e.id);
        if (!p) continue;
        clearTimeout(p.wegTimer);
        this.seats.splice(this.seats.indexOf(p), 1);
        if (p.ws) { fertig.push([p.ws, { type: 'uebersicht', grund: e.grund, name: e.name, code: this.code, ...e.uebersicht }]); p.ws.room = null; }
        delete e.uebersicht; // geht die andern nichts an
      }
      for (const [ws, m] of fertig) send(ws, m);
      this.busyUntil = Math.max(this.busyUntil, Date.now()) + events.reduce((x, e) => x + (ANIM[e.t] || 0), 0) * TEMPO;
      this.leerPruefen();
      this.broadcast(events);
      this.uhrStellen();
      this.scheduleBots();
    }

    zaehlen(liste) {
      for (const x of liste) {
        const p = this.person(x.id);
        if (!p || !p.uid) continue; // Gäste und Bots zählen nicht
        Store.blackjack(p.uid, { haende: x.haende.length, gewonnen: x.haende.filter((h) => h.netto > 0).length, blackjacks: x.blackjack ? 1 : 0, abend: x.gewinn > 0 ? x.gewinn : null, runde: x.netto > 0 ? x.netto : null });
      }
    }

    uhrStellen() {
      clearTimeout(this.timer);
      const um = this.game.naechsteUhr();
      if (!um) return;
      this.timer = setTimeout(() => { this.game.tick(); this.nachher(); }, Math.max(5, um - Date.now() + 5));
      this.timer.unref?.();
    }

    scheduleBots() {
      clearTimeout(this.botTimer);
      const v = this.game.view(null);
      if (!this.seats.some((p) => p.bot && Bots.decide(v, p.id, p.art))) return;
      const denken = this.game.phase === 'zuege' ? 600 + crypto.randomInt(500) : 250 + crypto.randomInt(350);
      this.botTimer = setTimeout(() => this.runBot(), Math.max(0, this.busyUntil - Date.now()) + denken * TEMPO);
      this.botTimer.unref?.();
    }
    runBot() {
      const g = this.game;
      for (const p of this.seats) {
        const a = p.bot && Bots.decide(g.view(p.id), p.id, p.art);
        if (!a) continue;
        try { if (a.type === 'setzen') g.setzen(p.id, a.betrag, true); else if (a.type === 'versichern') g.versichern(p.id, a.ja); else g.zug(p.id, a.zug); } catch (e) { console.error('Bot', a, e.message); return; }
        break;
      }
      this.nachher();
    }

    /* ---------- Gastgeber ---------- */

    addBot(ws) {
      if (!this.isHost(ws)) throw new UserError('Bots setzt der Gastgeber dazu.');
      if (!this.game.plaetze.includes(null) || this.seats.length >= LEUTE) throw new UserError('Es ist gerade kein Platz frei.');
      const p = { id: neueId(), bot: true, art: Bots.ARTEN[crypto.randomInt(Bots.ARTEN.length)], ws: null, avatar: null, name: NAMES.find((n) => !this.seats.some((s) => s.name === n)) || `Bot ${this.seats.length}` };
      this.seats.push(p); this.giveAvatar(this.seats.length - 1);
      this.game.kommen({ id: p.id, name: p.name, schluessel: `bot:${p.id}`, bot: true });
      this.nachher();
    }
    removeBot(ws, id) {
      if (!this.isHost(ws)) throw new UserError('Bots nimmt der Gastgeber weg.');
      const p = this.person(id);
      if (!p || !p.bot) return;
      this.game.aufhoeren(id, 'platz'); this.nachher();
    }
    setRules(ws, x) {
      if (!this.isHost(ws)) throw new UserError('Die Regeln stellt der Gastgeber ein.');
      this.game.einstellen(x); this.broadcast();
    }
    setAvatar(ws, id) {
      const i = this.seatOf(ws);
      if (i < 0) return;
      if (!this.giveAvatar(i, id)) throw new UserError('Diese Figur hat schon jemand am Tisch.');
      this.broadcast();
    }
    emote(i, n) {
      const p = this.seats[i];
      if (!p || !Number.isInteger(n) || n < 0 || n >= Z.EMOTES.length || Date.now() < (p.emoteUntil || 0)) return;
      p.emoteUntil = Date.now() + Z.EMOTE_PAUSE;
      this.sendAll({ type: 'emote', id: p.id, n });
    }

    broadcast(events = []) {
      Store.saveRoom(this);
      const leute = Object.fromEntries(this.seats.map((p) => [p.id, { avatar: p.avatar, online: !!p.bot || !!p.ws }]));
      for (const p of this.seats) if (p.ws) send(p.ws, { type: 'state', spiel: this.spiel, code: this.code, ich: p.id, host: p.id === this.game.gastgeber, leute, game: this.game.view(p.id), events });
    }
    destroy() { clearTimeout(this.leerTimer); for (const p of this.seats) clearTimeout(p.wegTimer); super.destroy(); }

    /* Gibt es hier nicht: kein gemeinsamer Start, keine Vertretung, keine Lobby */
    start() {} rematch() {} toLobby() {} takeOver() {} comeBack() {} moveTo() {} setSize() {} setBummerl() {} sign() { return false; } askPartner() {} answerAsk() {} stich() {} answerClaim() {}
  }
  return BlackjackRaum;
};
