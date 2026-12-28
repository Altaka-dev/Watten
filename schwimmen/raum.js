'use strict';
/*
 * Ein Tisch für Schwimmen. Plätze, Avatare, Emotes, Wiederverbinden, Vertretung durch Bots und Speichern kommen
 * unverändert vom Watten-Tisch (Room in server.js). Hier steht nur, was bei Schwimmen anders ist.
 */
const crypto = require('crypto');
const { Game } = require('./engine');
const Bots = require('./bots');
const R = require('../public/schwimmen-regeln');

module.exports = ({ Room, UserError, Store, send, isBot, BOT_TAKEOVER, Abend }) => {
  // So lange dauern die Animationen im Browser. Bots und Uhren warten sie ab.
  const ANIM = { austeilen: 2300, wahl: 900, tausch: 750, schieben: 450, klopfen: 1300, neueMitte: 1100, aufdecken: 2200 };
  const TEMPO = Math.max(0.01, Number(process.env.SCHWIMM_TEMPO) || 1); // kleiner = schneller, nur für Tests

  class SchwimmRaum extends Room {
    constructor(code) {
      super(code);
      this.spiel = 'schwimmen';
      this.seats = Array(R.MAX).fill(null);
      this.rules = { ...R.STANDARD };
    }

    toJSON() {
      return {
        spiel: this.spiel, code: this.code, host: this.host, rules: this.rules, votes: [...this.votes], game: this.game && this.game.toJSON(), abend: this.abend || undefined,
        seats: this.seats.map((s) => s && { name: s.name, uid: s.uid, token: s.token, bot: s.bot, avatar: s.avatar, memo: s.memo }),
      };
    }

    static restore(d) {
      const r = new SchwimmRaum(d.code);
      Object.assign(r, { host: d.host, rules: R.pruefen(d.rules), votes: new Set(d.votes), game: Game.fromJSON(d.game) });
      r.seats = d.seats.map((s) => ({ ...s, ws: null, dropTimer: null }));
      for (const s of r.seats) if (!s.bot) r.startAway(s, BOT_TAKEOVER * 3); // etwas mehr Zeit zum Wiederkommen
      r.runTimer();
      return r;
    }

    /* ---------- Am Tisch vor dem Spiel ---------- */

    addPlayer(ws, name, avatar) {
      if (this.seats.every((s) => s && !s.bot)) throw new UserError('An diesem Tisch sitzen schon acht Spieler.');
      super.addPlayer(ws, name, avatar);
    }

    addBot(ws) {
      if (this.game) return;
      if (!this.isHost(ws)) throw new UserError('Bots setzt der Gastgeber dazu.');
      const seat = this.seats.indexOf(null);
      if (seat < 0) return;
      this.seats[seat] = { name: Bots.NAMES.find((n) => !this.seats.some((s) => s && s.name === n)), bot: true, ws: null, memo: {} };
      this.giveAvatar(seat);
      this.broadcast();
    }

    setSize() {}
    setBummerl() {}

    setRules(ws, x) {
      if (this.game || this.seatOf(ws) < 0) return;
      if (!this.isHost(ws)) throw new UserError('Die Regeln stellt der Gastgeber ein.');
      this.rules = R.pruefen(x);
      this.broadcast();
    }

    start(ws) {
      if (this.game) return;
      if (!this.isHost(ws)) throw new UserError('Nur der Gastgeber kann starten.');
      const leute = this.seats.filter(Boolean), weg = leute.find((s) => !s.bot && !s.ws);
      if (leute.length < R.MIN) throw new UserError('Ihr müsst mindestens zu zweit sein. Setz sonst einen Bot dazu.');
      if (weg) throw new UserError(`${weg.name} ist gerade getrennt. Wart kurz, nach einer Minute wird der Platz frei.`);
      this.seats = leute; // leere Plätze fallen weg, die Reihenfolge bleibt
      this.anfangen();
      this.afterAction();
    }

    anfangen() { this.game = new Game({ players: this.size, rules: this.rules }); this.busyUntil = 0; }

    checkVotes() {
      if (!this.game || this.game.phase !== 'gameOver' || !this.votes.size) return false;
      if (!this.seats.every((s, i) => isBot(s) || this.votes.has(i))) return false;
      this.votes.clear();
      if (this.abend) { Abend.zurueck(this); return true; }
      this.game = new Game({ players: this.size, rules: this.rules, dealer: (this.game.dealer + 1) % this.size });
      this.afterAction();
      return true;
    }

    /** Spielt noch jemand mit, der verbunden ist? Sonst sehen nur Ausgeschiedene den Bots zu. */
    menschDabei() { return this.seats.some((s, i) => s && !isBot(s) && this.game.dabei(i)); }

    toLobby(ws) {
      const g = this.game;
      if (!g || this.seatOf(ws) < 0) return;
      if (this.abend) return super.toLobby(ws);
      if (g.phase !== 'gameOver' && !(this.isHost(ws) && !this.menschDabei())) return;
      g.phase = 'gameOver'; // erlaubt dem gemeinsamen Teil das Aufräumen
      super.toLobby(ws);
      while (this.seats.length < R.MAX) this.seats.push(null);
      this.broadcast();
    }

    /** Wiedereinstieg von einem neuen Gerät: Jeder andere Mensch am Tisch darf bestätigen, Partner gibt es nicht. */
    mayConfirm(seat, claimed) { return seat >= 0 && seat !== claimed && !!this.seats[seat] && !this.seats[seat].bot; }

    /** Für Ausgeschiedene übernimmt niemand sichtbar, sie haben nichts mehr zu tun. */
    sitIn(p) {
      this.still = this.game && !this.game.dabei(this.seats.indexOf(p));
      super.sitIn(p);
      this.still = false;
    }
    notice(kind, name, except) { if (!(kind === 'bot' && this.still)) super.notice(kind, name, except); }

    /* ---------- Spielablauf ---------- */

    waitingFor() {
      const g = this.game;
      if (!g || g.timer || !['geber', 'zug'].includes(g.phase)) return [];
      return [g.turn].filter((i) => this.seats[i].ws && !isBot(this.seats[i]));
    }

    afterAction() {
      const events = this.game.takeEvents();
      this.idle = [];
      this.zaehlen(events);
      Abend.merken(this, events);
      Abend.werten(this);
      this.scheduleBots(events); // stellt auch fest, wie lange die Animationen dauern
      this.broadcast(events);
      this.watch();
      this.runTimer();
    }

    runTimer() {
      const g = this.game;
      if (g.timer === this.timerFor) return;
      clearTimeout(this.timer);
      this.timerFor = g.timer;
      if (!g.timer) return;
      this.timer = setTimeout(() => {
        if (this.game !== g) return;
        // Ist gar niemand da, wartet der Tisch, statt endlos weiterzuspielen
        if (!this.seats.some((s) => s && s.ws)) { this.timerFor = null; return; }
        g.tick();
        this.afterAction();
      }, g.timer.ms * TEMPO + Math.max(0, (this.busyUntil || 0) - Date.now()));
      this.timer.unref?.();
    }

    attach(ws, seat) {
      super.attach(ws, seat);
      if (this.game && this.game.timer && !this.timerFor) this.runTimer();
    }

    zaehlen(events) {
      for (const e of events) {
        if (e.t !== 'aufdecken') continue;
        this.seats.forEach((s, i) => {
          if (!s.uid) return; // Gäste und Bots zählen nicht
          const d = {
            leben: e.verlierer.includes(i) && !e.raus.includes(i) ? 1 : 0, untergegangen: e.raus.includes(i) ? 1 : 0,
            einunddreissig: e.einund.includes(i) ? 1 : 0, feuer: e.feuer.includes(i) ? 1 : 0,
          };
          if (e.sieger != null) { d.partien = 1; d.siege = e.sieger === i ? 1 : 0; }
          if (Object.values(d).some(Boolean)) Store.schwimmen(s.uid, d);
        });
      }
    }

    scheduleBots(events = []) {
      const g = this.game;
      if (!g) return;
      const now = Date.now(), schnell = !this.menschDabei();
      const dauer = events.reduce((x, e) => x + (ANIM[e.t] || 0) + (e.t === 'aufdecken' && e.raus.length ? 2200 : 0), 0);
      this.busyUntil = Math.max(this.busyUntil || 0, now) + dauer * TEMPO;
      clearTimeout(this.botTimer);
      if (!this.seats.some(isBot) || !this.seats.some((s) => s && s.ws)) return; // ohne Menschen Pause
      let denken = 700 + crypto.randomInt(900);
      if (g.phase === 'aufdecken') denken = schnell ? 3500 : 300;
      else if (schnell) denken = 250;
      this.botTimer = setTimeout(() => this.runBot(), this.busyUntil - now + denken * TEMPO);
      this.botTimer.unref?.();
    }

    runBot() {
      const g = this.game;
      if (!g || g.phase === 'gameOver') return;
      for (const [i, s] of this.seats.entries()) {
        if (!isBot(s) || !g.dabei(i)) continue;
        const a = Bots.decide(g.botView(i), (s.memo ??= {}));
        if (!a) continue;
        try { g.act(i, a); } catch (e) { console.error('Bot', a, e.message); continue; }
        if (a.type === 'ready' && g.phase === 'aufdecken') { this.runBot(); return; } // alle Bots auf einmal
        return this.afterAction();
      }
      if (g.phase === 'aufdecken') this.broadcast();
    }

    broadcast(events = []) {
      if (this.game) Store.saveRoom(this);
      this.seats.forEach((p, i) => {
        if (!p || !p.ws) return;
        send(p.ws, {
          type: 'state', spiel: this.spiel, code: this.code, rules: this.rules, seat: i, host: p.token === this.host,
          players: this.seats.map((s) => s && { name: s.name, online: !!s.bot || !!s.ws, avatar: s.avatar, bot: !!s.bot, standin: !!s.standin, host: !s.bot && s.token === this.host }),
          claims: [...this.claims].filter(([, c]) => this.mayConfirm(i, c.seat)).map(([id, c]) => ({ id, name: c.name })),
          votes: [...this.votes],
          idle: this.idle.filter((k) => this.seats[k].ws && !this.seats[k].standin),
          nurBots: !!this.game && !this.menschDabei(),
          game: this.game ? this.game.view(i) : null,
          abend: Abend.sicht(this),
          events,
        });
      });
    }

    /* Gibt es bei Schwimmen nicht */
    sign() { return false; }
    askPartner() {}
    answerAsk() {}
    stich() {}
  }
  return SchwimmRaum;
};
