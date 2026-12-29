'use strict';
/*
 * Spieleabend: ein Tisch für mehrere Spiele hintereinander. Der Code und die Plätze bleiben den ganzen Abend gleich.
 * Läuft ein Spiel, sitzt die Runde an einem ganz normalen Tisch dieses Spiels, der sich in room.abend den Abend merkt.
 * Danach geht es mit dem Ergebnis zurück hierher zum Zwischenstand.
 */
const A = require('../public/abend-regeln');
const Z = require('../public/zeichen');
const W = require('../public/stiche-regeln');
const S = require('../public/schafkopf-regeln');

const WARTEN = Number(process.env.ABEND_WARTEN_MS) || 12_000; // so lange wartet ein Spiel, bis alle umgezogen sind

module.exports = ({ SchwimmRaum, UserError, Store, send, RAEUME }) => {
  const LAEUFT = { phase: 'abend' }; // game ist gesetzt, solange der Abend läuft: Plätze bleiben dann reserviert

  class AbendRaum extends SchwimmRaum {
    constructor(code) {
      super(code);
      this.spiel = 'abend';
      this.seats = Array(A.MAX).fill(null);
      this.rules = null;
      this.wahl = A.pruefen(null);
      this.plan = null;
      this.ergebnisse = [];  // je Spiel: { spiel, platz, punkte }, sortiert wie die Plätze hier
    }

    toJSON() {
      return {
        spiel: this.spiel, code: this.code, host: this.host, game: this.game, wahl: this.wahl, plan: this.plan, ergebnisse: this.ergebnisse,
        seats: this.seats.map((s) => s && { name: s.name, uid: s.uid, token: s.token, bot: s.bot, avatar: s.avatar, figur: s.figur }),
      };
    }

    static restore(d) {
      const r = new AbendRaum(d.code);
      Object.assign(r, { host: d.host, game: LAEUFT, wahl: A.pruefen(d.wahl), plan: d.plan, ergebnisse: d.ergebnisse });
      r.seats = d.seats.map((s) => ({ ...s, ws: null, dropTimer: null }));
      return r;
    }

    get nr() { return this.ergebnisse.length; }
    get fertig() { return !!this.plan && this.nr >= this.plan.length; }

    /* ---------- Vor dem Start ---------- */

    setWahl(ws, x) {
      if (this.game || this.seatOf(ws) < 0) return;
      if (!this.isHost(ws)) throw new UserError('Die Spiele wählt der Gastgeber aus.');
      this.wahl = A.pruefen(x);
      this.broadcast();
    }
    setRules() {}

    /** Wunschfigur für das Spiel mit den eigenen Figuren */
    setFigur(ws, id) {
      const s = this.seats[this.seatOf(ws)];
      if (!s || !W.FIGUREN.some((f) => f.id === id)) return;
      s.figur = id;
      this.broadcast();
    }

    start(ws) {
      if (this.game) return this.weiter(ws);
      if (!this.isHost(ws)) throw new UserError('Nur der Gastgeber kann starten.');
      const leute = this.seats.filter(Boolean), weg = leute.find((s) => !s.bot && !s.ws);
      if (!this.wahl.spiele.length) throw new UserError('Wählt mindestens ein Spiel aus.');
      if (leute.length < 2) throw new UserError('Ihr müsst mindestens zu zweit sein. Setz sonst einen Bot dazu.');
      const nein = A.passtNicht(this.wahl, leute.length)[0];
      if (nein) throw new UserError(`${nein.name} geht nur ${nein.leute}. Ihr seid ${leute.length}.`);
      if (weg) throw new UserError(`${weg.name} ist gerade getrennt. Wart kurz, nach einer Minute wird der Platz frei.`);
      this.seats = leute;
      this.plan = A.plan(this.wahl);
      this.ergebnisse = [];
      this.game = LAEUFT;
      this.weiter(ws);
    }

    /* ---------- Während des Abends ---------- */

    /** Alle ziehen an den Tisch des nächsten Spiels um. Das darf jeder anstoßen, nicht nur der Gastgeber. */
    weiter(ws) {
      if (!this.game || this.fertig || this.seatOf(ws) < 0) return;
      const id = this.plan[this.nr], sitz = this.naechsteOrdnung(), alt = this;
      const abend = {
        wahl: this.wahl, plan: this.plan, ergebnisse: this.ergebnisse, sitz, namen: this.seats.map((s) => s.name),
        leute: this.seats.map((s) => ({ avatar: s.avatar, figur: s.figur })),
      };
      umzug(alt, RAEUME[id], sitz.map((i) => this.seats[i]), (neu) => {
        neu.abend = abend;
        if (id === 'watten') neu.bummerl = this.wahl.watten;
        if (id === 'stiche') neu.rules = W.pruefen({ laenge: this.wahl.stiche });
        if (id === 'schafkopf') neu.rules = S.pruefen({ spiele: this.wahl.schafkopf });
        for (const [k, s] of neu.seats.entries()) s.avatar = null, neu.giveAvatar(k, id === 'stiche' ? s.figur : abend.leute[sitz[k]].avatar);
        neu.abendUhr = setTimeout(() => { neu.abendGenug = true; abendLos(neu); }, WARTEN);
        neu.abendUhr.unref?.();
      });
    }
    naechsteOrdnung() { const id = this.plan[this.nr]; return A.sitzordnung(id, this.seats.length, this.ergebnisse.filter((e) => e.spiel === id).length); }

    /** Der Gastgeber macht vorzeitig Schluss: Es zählt, was gespielt ist. */
    schluss(ws) {
      if (!this.game || this.fertig || !this.isHost(ws)) return;
      this.plan = this.plan.slice(0, this.nr);
      this.broadcast();
    }

    /** Nach dem letzten Spiel: gleiche Leute, neue Auswahl. */
    toLobby(ws) {
      if (!this.fertig || !this.isHost(ws)) return;
      Store.dropRoom(this.code);
      Object.assign(this, { game: null, plan: null, ergebnisse: [] });
      while (this.seats.length < A.MAX) this.seats.push(null);
      for (const [i, p] of this.seats.entries()) if (p && !p.ws && !p.bot) p.dropTimer = setTimeout(() => this.remove(i, p), 60_000);
      this.broadcast();
    }

    broadcast() {
      if (this.game) Store.saveRoom(this);
      const lauf = this.game && { plan: this.plan, nr: this.nr, ergebnisse: this.ergebnisse, fertig: this.fertig, sitz: this.fertig ? null : this.naechsteOrdnung() };
      this.seats.forEach((p, i) => {
        if (!p || !p.ws) return;
        send(p.ws, {
          type: 'state', spiel: this.spiel, code: this.code, seat: i, host: p.token === this.host, wahl: this.wahl, lauf,
          players: this.seats.map((s) => s && { name: s.name, online: !!s.bot || !!s.ws, avatar: s.avatar, figur: s.figur, bot: !!s.bot, host: !s.bot && s.token === this.host }),
          claims: [...this.claims].filter(([, c]) => this.mayConfirm(i, c.seat)).map(([id, c]) => ({ id, name: c.name })),
        });
      });
    }

    /** Beim Zwischenstand wartet niemand auf Züge, also übernimmt auch kein Bot. */
    startAway(p) { this.notice('away', p.name); if (this.host === p.token) { const n = this.seats.find((s) => s && s.ws); if (n) this.host = n.token; } }
    menschDabei() { return true; }
    waitingFor() { return []; }
    watch() {}
    scheduleBots() {}
    runTimer() {}
    act() {}
    emote() {}
    rematch() {}
    checkVotes() { return false; }
  }

  /* ---------- Umziehen von einem Tisch zum andern ---------- */

  /** Gleicher Code, gleiche Leute, anderer Tisch. Jeder Browser lädt danach die passende Seite und meldet sich dort wieder. */
  function umzug(alt, Klasse, leute, einrichten) {
    const da = leute.filter((s) => s.ws).map((s) => [s.ws, s.token]);
    for (const c of alt.claims.values()) { c.ws.claim = null; send(c.ws, { type: 'error', message: 'Die Runde wechselt gerade das Spiel. Probier es gleich noch einmal.', home: true }); }
    alt.claims.clear();
    alt.destroy();
    alt.game = null;
    const neu = new Klasse(alt.code);
    neu.seats = leute.map((s) => ({ name: s.name, uid: s.uid, token: s.token, bot: s.bot, avatar: s.avatar, figur: s.figur, memo: s.bot ? {} : undefined, ws: null, dropTimer: null }));
    neu.host = alt.host;
    einrichten(neu);
    if (neu.game) Store.saveRoom(neu);
    for (const [ws, token] of da) { ws.room = null; send(ws, { type: 'wechsel', spiel: neu.spiel || 'watten', code: neu.code, token }); }
    return neu;
  }

  /** Sind alle da (oder ist lang genug gewartet), geht das Spiel los. Ist noch keiner da, wartet der Tisch weiter. */
  function abendLos(r) {
    if (!r.abend || r.game) return;
    const leute = r.seats.filter((s) => !s.bot), da = leute.filter((s) => s.ws);
    if (!da.length || (da.length < leute.length && !r.abendGenug)) return;
    clearTimeout(r.abendUhr);
    if (!da.some((s) => s.token === r.host)) r.host = da[0].token;
    r.anfangen();
    r.afterAction();
    for (const s of leute) if (!s.ws) r.startAway(s);
  }

  /** Am Ende eines Spiels: Plätze und Punkte in der Reihenfolge vom Spieleabend. */
  function werten(r) {
    const a = r.abend, g = r.game;
    if (!a || a.ergebnis || !g || g.phase !== 'gameOver') return;
    let wert; // je Platz am Tisch, größer ist besser
    if (r.spiel === 'schwimmen') wert = r.seats.map((_, i) => (g.sieger === i ? Infinity : (a.raus || []).findIndex((x) => x.includes(i))));
    else if (r.spiel === 'stiche' || r.spiel === 'schafkopf') wert = g.stand;
    else wert = r.seats.map((_, i) => (i % 2 === g.result.team ? 1 : 0));
    const p = A.plaetze(wert), q = A.punkte(p), platz = [], punkte = [];
    a.sitz.forEach((person, i) => { platz[person] = p[i]; punkte[person] = q[i]; });
    a.ergebnis = { spiel: r.spiel || 'watten', platz, punkte };
  }

  /** Mitschreiben, wer in welcher Runde ausgeschieden ist. */
  function merken(r, events) { if (r.abend) for (const e of events) if (e.t === 'aufdecken' && e.raus.length) (r.abend.raus ??= []).push(e.raus); }

  /** Zurück zum Zwischenstand. */
  function zurueck(r) {
    const a = r.abend;
    if (!a || !a.ergebnis) return;
    const leute = [];
    a.sitz.forEach((person, i) => { leute[person] = Object.assign(r.seats[i], a.leute[person]); });
    umzug(r, AbendRaum, leute, (neu) => Object.assign(neu, { game: LAEUFT, wahl: a.wahl, plan: a.plan, ergebnisse: [...a.ergebnisse, a.ergebnis] }));
  }

  /** Was der Browser während eines Spiels vom Abend wissen muss, sortiert wie die Plätze am Tisch. */
  function sicht(r) {
    const a = r.abend;
    if (!a) return undefined;
    const alle = a.ergebnis ? [...a.ergebnisse, a.ergebnis] : a.ergebnisse, st = A.stand(alle, a.sitz.length);
    return {
      nr: a.ergebnisse.length + 1, von: a.plan.length, spiel: a.plan[a.ergebnisse.length], wartet: !r.game,
      stand: a.sitz.map((p) => st[p]), punkte: a.ergebnis ? a.sitz.map((p) => a.ergebnis.punkte[p]) : null,
    };
  }

  return { AbendRaum, abendLos, werten, merken, zurueck, sicht };
};
