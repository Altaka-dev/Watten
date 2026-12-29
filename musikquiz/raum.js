'use strict';
/*
 * Ein Tisch fürs Musikquiz. Alle raten gleichzeitig, deshalb gibt es keine Bots und keine Vertretung, und man kann
 * auch mitten im Spiel einsteigen. Anmeldung, Figuren und Wiederverbinden kommen vom gemeinsamen Tisch (Room in server.js).
 */
const crypto = require('crypto');
const { LIEDER } = require('./lieder');
const { Quiz } = require('./spiel');
const { Zeitleiste } = require('./zeitleiste');
const Deezer = require('./deezer');
const Q = require('../public/musikquiz-regeln');

module.exports = ({ Room, UserError, send }) => {
  const TEMPO = Math.max(0.01, Number(process.env.QUIZ_TEMPO) || 1); // kleiner = schneller, nur für Tests
  const WEG = 60_000;          // in der Lobby bleibt ein Platz so lange frei gehalten
  const LADEN = 5000;          // so lange warten wir höchstens, bis alle den Ausschnitt geladen haben
  const VORLAUF = 1200;        // „Gleich geht’s los“

  class QuizRaum extends Room {
    constructor(code) {
      super(code);
      Object.assign(this, { spiel: 'musikquiz', seats: [], rules: { ...Q.STANDARD }, gespielt: new Set(), geladen: new Set(), kaputt: new Set(), ende: 0, vorrat: null, holt: false });
    }

    /* ---------- Kommen und gehen ---------- */

    addPlayer(ws, name, avatar) {
      if (this.seats.length >= Q.MAX) throw new UserError(`An diesem Tisch sitzen schon ${Q.MAX} Leute.`);
      const p = { id: crypto.randomBytes(6).toString('hex'), name, uid: ws.user?.id, token: crypto.randomBytes(24).toString('base64url'), ws: null, avatar: null };
      this.seats.push(p);
      if (!this.host) this.host = p.token;
      p.team = this.kleinstesTeam(p);
      this.giveAvatar(this.seats.length - 1, avatar);
      this.attach(ws, this.seats.length - 1);
      this.broadcast();
    }
    attach(ws, seat) {
      super.attach(ws, seat);
      this.gastgeberSuchen();
      if (this.zl && this.zl.phase === 'legen' && this.ohneTeam && this.teamDa(this.zl.aktiv.nr)) { this.ohneTeam = false; this.legenUhr(); } // das Team ist wieder da
      if (this.game && this.wartet) { const f = this.wartet; this.wartet = null; f(); } // vorher war niemand mehr da
    }
    join(ws, name, avatar) {
      let i = ws.user ? this.seats.findIndex((s) => s.uid === ws.user.id) : -1;
      if (i < 0) {
        i = this.seats.findIndex((s) => s.name.toLowerCase() === name.toLowerCase());
        if (i < 0) return this.addPlayer(ws, name, avatar);
        if (this.seats[i].ws || this.seats[i].uid) throw new UserError('Diesen Namen hat hier schon jemand.');
      }
      this.seats[i].token = this.rotate(this.seats[i].token);
      this.attach(ws, i);
      this.broadcast();
    }
    resume(ws, token) {
      const i = this.seats.findIndex((s) => s.token === token);
      if (i < 0) throw new UserError('Dein Platz an diesem Tisch ist nicht mehr reserviert. Mit dem Code kommst du wieder rein.');
      this.attach(ws, i);
      this.broadcast();
    }
    dropped(ws) {
      const p = this.seats[this.seatOf(ws)];
      if (!p) return;
      p.ws = null;
      if (this.game) this.notice('away', p.name);
      else p.dropTimer = setTimeout(() => this.weg(p), WEG);
      p.dropTimer?.unref?.();
      this.gastgeberSuchen(p);
      this.nachAbgang();
    }
    leave(ws) {
      const p = this.seats[this.seatOf(ws)];
      ws.room = null;
      if (!p) return;
      p.ws = null;
      this.weg(p);
    }
    weg(p) {
      const i = this.seats.indexOf(p);
      if (i < 0 || p.ws) return;
      clearTimeout(p.dropTimer);
      this.seats.splice(i, 1);
      if (this.host === p.token) { this.host = null; this.gastgeberSuchen(); }
      this.nachAbgang();
    }
    /** Ist der Gastgeber weg, übernimmt der Nächste, der da ist. In der Lobby hat er dafür eine Minute Zeit. */
    gastgeberSuchen() {
      const h = this.seats.find((s) => s.token === this.host);
      if (h && (h.ws || !this.game)) return;
      const n = this.seats.find((s) => s.ws) || (h ? null : this.seats[0]);
      if (n) this.host = n.token;
    }
    nachAbgang() {
      if (!this.da().length) this.emptySince = Date.now();
      if (this.game) { this.allesGeladen(); this.alleFertig(); this.teamWeg(); }
      this.broadcast();
    }
    da() { return this.seats.filter((s) => s.ws); }

    /* ---------- Teams für die Zeitleiste ---------- */

    get zl() { return this.game instanceof Zeitleiste ? this.game : null; }
    teamDa(nr) { return this.seats.some((s) => s.ws && s.team === nr); }
    /** Neue kommen in das Team mit den wenigsten Leuten. */
    kleinstesTeam(ausser) {
      const nummern = this.zl ? this.zl.teams.map((t) => t.nr) : Array.from({ length: this.rules.teams }, (_, i) => i);
      const n = (t) => this.seats.filter((s) => s !== ausser && s.team === t).length;
      return nummern.sort((a, b) => n(a) - n(b) || a - b)[0];
    }
    setWahl(ws, x) {
      const p = this.seats[this.seatOf(ws)];
      if (!p || this.game || !x || typeof x !== 'object') return;
      if (x.mischen === true) {
        if (!this.isHost(ws)) throw new UserError('Teams auslosen darf der Gastgeber.');
        const l = [...this.seats]; for (let i = l.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [l[i], l[j]] = [l[j], l[i]]; }
        l.forEach((s, i) => { s.team = i % this.rules.teams; });
      } else if (Number.isInteger(x.team) && x.team >= 0 && x.team < this.rules.teams) p.team = x.team;
      this.broadcast();
    }

    /* ---------- Einstellen und starten ---------- */

    setRules(ws, x) {
      if (this.game || this.seatOf(ws) < 0) return;
      if (!this.isHost(ws)) throw new UserError('Das stellt der Gastgeber ein.');
      this.rules = Q.pruefen(x);
      for (const s of this.seats) if (s.team >= this.rules.teams) { s.team = null; s.team = this.kleinstesTeam(s); }
      this.broadcast();
    }
    menge() { return LIEDER.filter((l) => Q.passt(l, this.rules)).length; }

    start(ws) {
      if (this.game) return;
      if (!this.isHost(ws)) throw new UserError('Nur der Gastgeber kann starten.');
      if (this.menge() < Q.mindestens(this.rules)) throw new UserError('Zu dieser Auswahl gibt es zu wenig Lieder. Nimm noch ein Jahrzehnt oder ein Genre dazu.');
      for (const s of [...this.seats]) if (!s.ws) this.weg(s);
      if (this.rules.modus === 'zeitleiste') {
        const teams = [...new Set(this.seats.map((s) => s.team))];
        if (this.seats.length > 1 && teams.length < 2) throw new UserError('Ihr seid alle im selben Team. Verteilt euch auf mindestens zwei.');
        this.game = new Zeitleiste({ lieder: LIEDER, regeln: this.rules, gespielt: this.gespielt, teams });
      } else this.game = new Quiz({ lieder: LIEDER, regeln: this.rules, gespielt: this.gespielt });
      this.vorrat = null;
      this.weiter();
    }
    /** Nochmal mit denselben Einstellungen, das entscheidet der Gastgeber. */
    rematch(ws) {
      if (!this.game || this.game.phase !== 'gameOver') return;
      if (!this.isHost(ws)) throw new UserError('Die nächste Runde startet der Gastgeber.');
      this.game = null; this.start(ws);
    }
    toLobby(ws) {
      if (!this.game) return;
      if (!this.isHost(ws)) throw new UserError('Das macht der Gastgeber.');
      this.zurLobby();
    }
    zurLobby(grund) {
      this.stopp(); this.game = null; this.vorrat = null;
      for (const s of [...this.seats]) if (!s.ws) this.weg(s);
      this.broadcast();
      if (grund) this.sendAll({ type: 'error', message: grund });
    }

    /* ---------- Ablauf ---------- */

    stopp() { clearTimeout(this.timer); this.timer = null; this.ende = 0; this.wartet = null; }
    uhr(ms, f) {
      const g = this.game;
      clearTimeout(this.timer);
      this.ende = Date.now() + ms * TEMPO;
      this.timer = setTimeout(() => {
        if (this.game !== g) return;
        if (!this.da().length) { this.wartet = f; return; } // niemand da: das Spiel hält an
        f();
      }, ms * TEMPO);
      this.timer.unref?.();
    }

    /** Sucht das nächste Lied, zu dem es einen Ausschnitt gibt. */
    async holen(g) {
      let fehler = 0, lied = null;
      for (;;) {
        lied ??= g.ziehen();
        if (!lied) return null;
        try {
          const media = await Deezer.finde(lied);
          if (media) return { lied, media };
          console.log('Musikquiz, kein Ausschnitt:', lied.id); lied = null;
        } catch (e) {
          console.error('Musikquiz, Deezer:', lied.id, e.message);
          if (++fehler >= 5 || this.game !== g) return { fehler: true };
          await new Promise((r) => setTimeout(r, 1500 * TEMPO)); // meist nur kurz zu viele Anfragen, dann dasselbe Lied noch einmal
        }
      }
    }
    vorausholen() { const g = this.game; if (!this.vorrat && !g.letztes) this.vorrat = this.holen(g); }

    async weiter() {
      const g = this.game;
      if (!g || this.holt) return;
      this.stopp();
      if (g.nr > 0 && g.letztes) return this.schlussstand();
      this.holt = true;
      g.phase = 'laden'; g.media = null;
      this.broadcast();
      const x = await (this.vorrat || this.holen(g));
      this.vorrat = null; this.holt = false;
      if (this.game !== g) { if (this.game) this.weiter(); return; } // inzwischen neu gestartet
      if (x && x.fehler) return this.zurLobby('Deezer ist gerade nicht erreichbar. Probier es in ein paar Minuten noch einmal.');
      if (!x) return g.nr > 0 ? this.schlussstand() : this.zurLobby('Zu dieser Auswahl finde ich gerade keine Ausschnitte.');
      g.naechstes(x.lied, x.media, (nr) => this.teamDa(nr));
      this.gespielt.add(x.lied.id);
      this.geladen.clear(); this.kaputt.clear();
      this.uhr(LADEN, () => this.raten());
      this.broadcast();
    }
    raten() {
      const g = this.game;
      if (!g || g.phase !== 'laden' || !g.media) return;
      g.los();
      if (this.zl) { this.ohneTeam = false; this.legenUhr(); this.teamWeg(); return this.broadcast(); }
      this.uhr(g.regeln.zeit * 1000, () => this.aufloesen());
      this.broadcast();
    }
    aufloesen() {
      const g = this.game;
      if (!g || g.phase !== 'raten') return;
      g.aufloesen(this.seats.map((s) => s.id));
      this.uhr(Q.AUFLOESUNG * 1000, () => this.weiter());
      this.broadcast();
      this.vorausholen();
    }
    schlussstand() { this.stopp(); if (this.zl) this.zl.schluss(); else this.game.phase = 'gameOver'; this.broadcast(); }

    /* ---------- Zeitleiste ---------- */

    legenUhr() { const s = this.rules.bedenken; if (s) this.uhr(s * 1000, () => this.festlegen()); else this.stopp(); }
    /** Vom Team, das dran ist, ist niemand mehr da: nach einer halben Minute geht es ohne sie weiter. */
    teamWeg() {
      const g = this.zl;
      if (!g || g.phase !== 'legen' || this.ohneTeam || this.teamDa(g.aktiv.nr)) return;
      this.ohneTeam = true;
      if (!this.ende || this.ende - Date.now() > 30_000 * TEMPO) this.uhr(30_000, () => this.festlegen());
    }
    festlegen() {
      const g = this.zl;
      if (!g || g.phase !== 'legen') return;
      if (!g.festlegen((nr) => this.teamDa(nr))) return this.zeitAufloesen();
      this.uhr(Q.KLAUEN * 1000, () => this.zeitAufloesen());
      this.broadcast();
    }
    zeitAufloesen() {
      const g = this.zl;
      if (!g || !['legen', 'klauen'].includes(g.phase)) return;
      g.aufloesen();
      this.uhr(Q.ZEIT_AUFLOESUNG * 1000, () => this.weiter());
      this.broadcast();
      this.vorausholen();
    }
    zeitAct(ws, p, a) {
      const g = this.zl, dran = g.aktiv && p.team === g.aktiv.nr;
      let ok = false;
      switch (a.type) {
        case 'abspielen': if (dran && g.phase === 'legen' || g.phase === 'klauen') { g.spielen(a.an !== false); ok = true; } break;
        case 'lage': ok = g.legen(p.team, a.lage); break;
        case 'tipp': ok = g.schreiben(p.team, a); break;
        case 'fest':
          if (g.phase !== 'legen' || !dran) return;
          if (g.lage == null) throw new UserError('Such zuerst eine Stelle in der Zeitleiste aus.');
          return this.festlegen();
        case 'setzen':
          if (g.phase !== 'klauen') return;
          ok = g.setzen(p.team, a.lage);
          if (!ok) throw new UserError('Diese Stelle ist schon belegt.');
          break;
        case 'passen': ok = g.passen(p.team); break;
        case 'zugweg': if (this.isHost(ws) && ['legen', 'klauen'].includes(g.phase)) return this.zeitAufloesen(); break;
        case 'weiter':
          if (g.phase !== 'aufloesung') return;
          if (!this.isHost(ws) && !dran) throw new UserError('Das macht das Team, das dran war, oder der Gastgeber.');
          return this.weiter();
      }
      if (!ok) return;
      if (g.phase === 'klauen' && !g.teams.some((t) => g.kannKlauen(t.nr) && this.teamDa(t.nr))) return this.zeitAufloesen();
      this.broadcast();
    }

    allesGeladen() {
      const g = this.game, da = this.da();
      if (!g || g.phase !== 'laden' || !g.media || !da.length) return;
      if (da.every((s) => this.kaputt.has(s.id))) { console.log('Musikquiz, nicht abspielbar:', g.lied.id); g.verwerfen(); this.weiter(); return; }
      if (da.every((s) => this.geladen.has(s.id) || this.kaputt.has(s.id))) this.uhr(VORLAUF, () => this.raten());
    }
    alleFertig() {
      const g = this.game, da = this.da();
      if (g && !this.zl && g.phase === 'raten' && da.length && da.every((s) => g.fertig(s.id))) this.uhr(400, () => this.aufloesen());
    }

    act(ws, a) {
      const p = this.seats[this.seatOf(ws)], g = this.game;
      if (!p || !g || !a || typeof a !== 'object') return;
      if (a.type === 'geladen' || a.type === 'kaputt') {
        if (a.nr !== g.nr || g.phase !== 'laden' || !g.media || this.geladen.has(p.id) || this.kaputt.has(p.id)) return;
        (a.type === 'geladen' ? this.geladen : this.kaputt).add(p.id);
        return this.allesGeladen();
      }
      if (this.zl) return a.nr === g.nr ? this.zeitAct(ws, p, a) : undefined;
      if (a.type === 'versuch') {
        const neu = a.nr === g.nr ? g.versuch(p.id, a.text) : null;
        if (!neu) return;
        send(ws, { type: 'versuch', nr: g.nr, neu, text: String(a.text ?? '').slice(0, 80) });
        if (neu.length) { this.alleFertig(); this.broadcast(); }
        return;
      }
      if (a.type === 'antwort') {
        if (a.nr !== g.nr || !g.antwort(p.id, a.wert, (this.ende - Date.now()) / (g.regeln.zeit * 1000 * TEMPO))) return;
        this.alleFertig();
        return this.broadcast();
      }
      if (a.type === 'weiter' && g.phase === 'aufloesung') {
        if (!this.isHost(ws)) throw new UserError('Das macht der Gastgeber.');
        return this.weiter();
      }
    }

    broadcast() {
      const rest = this.game && this.ende ? Math.max(0, this.ende - Date.now()) : null, menge = this.game ? null : this.menge();
      for (const [i, p] of this.seats.entries()) {
        if (!p.ws) continue;
        send(p.ws, {
          type: 'state', spiel: this.spiel, code: this.code, seat: i, ich: p.id, host: p.token === this.host, rules: this.rules, menge, rest,
          players: this.seats.map((s) => ({ id: s.id, name: s.name, avatar: s.avatar, online: !!s.ws, host: s.token === this.host, team: s.team })),
          game: this.game ? this.game.view(p.id, p.team) : null,
        });
      }
    }

    destroy() { this.stopp(); super.destroy(); }

    /* Gibt es hier nicht */
    startAway() {} watch() {} scheduleBots() {} addBot() {} removeBot() {} moveTo() {} setSize() {} setBummerl() {} takeOver() {} comeBack() {} sign() { return false; } askPartner() {} answerAsk() {} stich() {} answerClaim() {} emote() {}
  }
  return QuizRaum;
};
