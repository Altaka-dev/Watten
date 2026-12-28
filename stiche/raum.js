'use strict';
/*
 * Ein Tisch für das Stich-Ansage-Spiel. Plätze, Avatare, Emotes, Wiederverbinden, Vertretung durch Bots, Uhren und
 * Speichern kommen unverändert vom Tisch für Schwimmen (jeder für sich). Hier steht nur, was anders ist.
 */
const crypto = require('crypto');
const { Game } = require('./engine');
const Bots = require('./bots');
const R = require('../public/stiche-regeln');

module.exports = ({ SchwimmRaum, UserError, Store, isBot, BOT_TAKEOVER, Abend }) => {
  // So lange dauern die Animationen im Browser. Bots und Uhren warten sie ab.
  const ANIM = { austeilen: 1900, trumpfwahl: 1000, ansage: 250, aufgedeckt: 900, karte: 420, stich: 0, abraeumen: 380, wertung: 1500 };
  const TEMPO = Math.max(0.01, Number(process.env.SCHWIMM_TEMPO) || 1); // kleiner = schneller, nur für Tests

  class StichRaum extends SchwimmRaum {
    constructor(code) {
      super(code);
      this.spiel = 'stiche';
      this.seats = Array(R.MAX).fill(null);
      this.rules = { ...R.STANDARD };
    }

    get figuren() { return R.FIGUREN; }

    static restore(d) {
      const r = new StichRaum(d.code);
      Object.assign(r, { host: d.host, rules: R.pruefen(d.rules), votes: new Set(d.votes), game: Game.fromJSON(d.game) });
      r.seats = d.seats.map((s) => ({ ...s, ws: null, dropTimer: null }));
      for (const s of r.seats) if (!s.bot) r.startAway(s, BOT_TAKEOVER * 3); // etwas mehr Zeit zum Wiederkommen
      r.runTimer();
      return r;
    }

    addPlayer(ws, name, avatar) {
      if (this.seats.every((s) => s && !s.bot)) throw new UserError('An diesem Tisch sitzen schon sechs Spieler.');
      super.addPlayer(ws, name, avatar);
    }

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
      if (leute.length < R.MIN) throw new UserError('Ihr müsst mindestens zu dritt sein. Setz sonst Bots dazu.');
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
      this.game = new Game({ players: this.size, rules: this.rules, geber: (this.game.geber + 1) % this.size });
      this.afterAction();
      return true;
    }

    toLobby(ws) {
      super.toLobby(ws);
      if (!this.game && this.seats.length > R.MAX) { this.seats.length = R.MAX; this.broadcast(); }
    }

    waitingFor() {
      const g = this.game;
      if (!g || g.timer || !['trumpfwahl', 'ansage', 'spiel'].includes(g.phase)) return [];
      const w = g.phase === 'ansage' && !g.offen ? g.ansagen.map((_, i) => i).filter((i) => g.ansagen[i] == null) : [g.turn];
      return w.filter((i) => this.seats[i].ws && !isBot(this.seats[i]));
    }

    zaehlen(events) {
      for (const e of events) {
        if (e.t !== 'wertung') continue;
        this.seats.forEach((s, i) => {
          if (!s.uid) return; // Gäste und Bots zählen nicht
          const d = { ansagen: 1, treffer: e.ansagen[i] === e.stiche[i] ? 1 : 0, runde: e.punkte[i] };
          if (e.sieger) Object.assign(d, { partien: 1, siege: e.sieger.includes(i) ? 1 : 0, endstand: e.stand[i] });
          Store.stiche(s.uid, d);
        });
      }
    }

    scheduleBots(events = []) {
      const g = this.game;
      if (!g) return;
      const now = Date.now(), dauer = events.reduce((x, e) => x + (ANIM[e.t] || 0), 0);
      this.busyUntil = Math.max(this.busyUntil || 0, now) + dauer * TEMPO;
      clearTimeout(this.botTimer);
      if (!this.seats.some(isBot) || !this.seats.some((s) => s && s.ws)) return; // ohne Menschen Pause
      const denken = g.phase === 'rundenende' ? 300 : g.phase === 'spiel' ? 450 + crypto.randomInt(500) : 700 + crypto.randomInt(700);
      this.botTimer = setTimeout(() => this.runBot(), this.busyUntil - now + denken * TEMPO);
      this.botTimer.unref?.();
    }

    runBot() {
      const g = this.game;
      if (!g || g.phase === 'gameOver') return;
      const alle = g.phase === 'rundenende' || (g.phase === 'ansage' && !g.offen), phase = g.phase; // hier handeln alle Bots auf einmal
      let etwas = false;
      for (const [i, s] of this.seats.entries()) {
        if (!isBot(s) || g.phase !== phase) continue;
        const a = Bots.decide(g.botView(i));
        if (!a) continue;
        try { g.act(i, a); etwas = true; } catch (e) { console.error('Bot', a, e.message); continue; }
        if (!alle) break;
      }
      if (etwas) this.afterAction();
    }
  }
  return StichRaum;
};
