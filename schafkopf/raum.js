'use strict';
/*
 * Ein Tisch für Schafkopf, immer zu viert. Plätze, Emotes, Wiederverbinden, Vertretung durch Bots, Uhren und Speichern
 * kommen unverändert von den andern Tischen. Hier steht nur, was anders ist.
 */
const crypto = require('crypto');
const { Game } = require('./engine');
const Bots = require('./bots');
const R = require('../public/schafkopf-regeln');
const Z = require('../public/zeichen');

const PLAETZE = 4;

module.exports = ({ StichRaum, UserError, Store, isBot, BOT_TAKEOVER, Abend }) => {
  // So lange dauern die Animationen im Browser. Bots und Uhren warten sie ab.
  const ANIM = { austeilen: 2100, sie: 2600, ansage: 700, zusammen: 300, spiel: 1500, kontra: 900, retour: 900, karte: 420, sau: 700, stich: 0, abraeumen: 380, ergebnis: 500 };
  const TEMPO = Math.max(0.01, Number(process.env.SCHWIMM_TEMPO) || 1); // kleiner = schneller, nur für Tests

  class SchafkopfRaum extends StichRaum {
    constructor(code) {
      super(code);
      this.spiel = 'schafkopf';
      this.seats = Array(PLAETZE).fill(null);
      this.rules = { ...R.STANDARD };
    }

    get figuren() { return Z.AVATARE; }

    static restore(d) {
      const r = new SchafkopfRaum(d.code);
      Object.assign(r, { host: d.host, rules: R.pruefen(d.rules), votes: new Set(d.votes), game: Game.fromJSON(d.game) });
      r.seats = d.seats.map((s) => ({ ...s, ws: null, dropTimer: null }));
      for (const s of r.seats) if (!s.bot) r.startAway(s, BOT_TAKEOVER * 3); // etwas mehr Zeit zum Wiederkommen
      r.runTimer();
      return r;
    }

    addPlayer(ws, name, avatar) {
      if (this.seats.every((s) => s && !s.bot)) throw new UserError('An diesem Tisch sitzen schon vier Spieler.');
      super.addPlayer(ws, name, avatar);
    }

    setRules(ws, x) {
      if (this.game || this.seatOf(ws) < 0) return;
      if (!this.isHost(ws)) throw new UserError('Die Regeln stellt der Gastgeber ein.');
      this.rules = R.pruefen(x);
      this.broadcast();
    }

    /** Freie Plätze füllen Bots. */
    start(ws) {
      if (this.game) return;
      if (!this.isHost(ws)) throw new UserError('Nur der Gastgeber kann starten.');
      const weg = this.seats.find((s) => s && !s.bot && !s.ws);
      if (weg) throw new UserError(`${weg.name} ist gerade getrennt. Wart kurz, nach einer Minute wird der Platz frei.`);
      while (this.seats.includes(null)) this.addBot(ws);
      this.anfangen();
      this.afterAction();
    }

    anfangen() { this.game = new Game({ rules: this.rules }); this.busyUntil = 0; }

    checkVotes() {
      if (!this.game || this.game.phase !== 'gameOver' || !this.votes.size) return false;
      if (!this.seats.every((s, i) => isBot(s) || this.votes.has(i))) return false;
      this.votes.clear();
      if (this.abend) { Abend.zurueck(this); return true; }
      this.game = new Game({ rules: this.rules, geber: (this.game.geber + 1) % PLAETZE });
      this.afterAction();
      return true;
    }

    /** Ohne feste Anzahl beendet der Gastgeber die Partie nach einem Spiel. */
    schluss(ws) {
      const g = this.game;
      if (!g || g.spieleGesamt || g.phase !== 'spielende') return;
      if (!this.isHost(ws)) throw new UserError('Die Partie beendet der Gastgeber.');
      g.schluss();
      this.afterAction();
    }

    toLobby(ws) {
      super.toLobby(ws);
      if (!this.game && this.seats.length > PLAETZE) { this.seats.length = PLAETZE; this.broadcast(); }
    }

    waitingFor() {
      const g = this.game;
      if (!g || g.timer || !['ansage', 'wahl', 'spiel'].includes(g.phase)) return [];
      return [g.turn].filter((i) => this.seats[i].ws && !isBot(this.seats[i]));
    }

    zaehlen(events) {
      for (const e of events) {
        if (e.t !== 'ergebnis') continue;
        this.seats.forEach((s, i) => {
          if (!s.uid) return; // Gäste und Bots zählen nicht
          const p = e.punkte[i], sieg = p > 0 ? 1 : 0, meins = sieg && e.seiteS?.includes(i) ? e.art : '';
          Store.schafkopf(s.uid, {
            spiele: 1, siege: sieg, punkte: p, sauspiele: meins === 'sauspiel' ? 1 : 0, wenze: /wenz|geier/.test(meins) ? 1 : 0,
            soli: meins.startsWith('solo') || meins === 'sie' ? 1 : 0, schneider: sieg && e.schneider ? 1 : 0, gewinn: sieg ? p : null,
          });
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
      const denken = g.phase === 'spielende' ? 300 : g.phase === 'spiel' ? 550 + crypto.randomInt(550) : 800 + crypto.randomInt(700);
      this.botTimer = setTimeout(() => this.runBot(), this.busyUntil - now + denken * TEMPO);
      this.botTimer.unref?.();
    }

    runBot() {
      const g = this.game;
      if (!g || g.phase === 'gameOver') return;
      const alle = g.phase === 'spielende', phase = g.phase; // hier handeln alle Bots auf einmal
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
  return SchafkopfRaum;
};
