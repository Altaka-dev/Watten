'use strict';
/*
 * Blackjack, der offene Tisch ohne Netzwerk: Plätze, Zuschauer, Chips und Rundenablauf. Regeln: public/blackjack-regeln.js.
 * Plätze ändern sich hier laufend, deshalb gehören Kommen und Gehen zum Spiel und nicht zum Server.
 * Phasen: 'setzen', 'versicherung', 'zuege', 'abrechnung'.
 *
 * Chips eines Spielers sind immer an genau einer Stelle: frei (chips), als Einsatz auf dem Tisch (einsatz), in einer Hand
 * (haende[].einsatz) oder als Versicherung. gewinn = alles zusammen minus alles, was er je bekommen hat.
 */
const crypto = require('crypto');
const R = require('../public/blackjack-regeln');
const { RuleError } = require('../engine'); // gleiche Fehlerart wie bei den andern Spielen, damit der Server die Begründung weitergibt

const soll = (ok, text) => { if (!ok) throw new RuleError(text); };
const ZEIT = { setzen: 15_000, versicherung: 10_000, zug: 20_000, zeigen: 2200 };
const PAUSE_RUNDEN = 5;
/* So lange dauern die Animationen im Browser. Die Uhren laufen erst danach. */
const ANIM = { mischen: 1100, los: 250, karte: 260, bank: 520, blackjack: 700, ueberkauft: 450, verdoppelt: 250, geteilt: 350, abrechnung: 900 };

function mischen(k) {
  const a = k.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const neuerStapel = () => mischen(Array.from({ length: R.DECKS }, () => R.DECK).flat());

class Tisch {
  /** stapel: feste Karten für Tests, die erste kommt zuerst. */
  constructor({ rules, stapel, tempo = 1, uhr = Date.now } = {}) {
    Object.assign(this, {
      rules: R.pruefen(rules), rulesNeu: null, tempo,
      plaetze: Array(R.PLAETZE).fill(null), zuschauer: [], staende: {}, gastgeber: null, folge: 0,
      phase: 'setzen', runde: 0, bis: null, bank: [], dabei: [],
      stapel: (stapel ? stapel.slice() : neuerStapel()).reverse(), ablage: [], events: [],
    });
    this.uhr = uhr;
  }
  toJSON() { const { events, uhr, ...rest } = this; return rest; }
  static fromJSON(d, { tempo = 1, uhr = Date.now } = {}) {
    const t = Object.assign(Object.create(Tisch.prototype), d, { events: [], uhr, tempo });
    // Nach einem Neustart sind alle Uhren abgelaufen. Jeder bekommt Zeit zum Wiederkommen.
    const neu = uhr() + 45_000 * tempo;
    if (t.bis) t.bis = neu;
    for (const s of t.plaetze) if (s && s.bis) s.bis = neu;
    return t;
  }
  takeEvents() { const e = this.events; this.events = []; return e; }
  frist(ms) { return this.uhr() + (ms + this.events.reduce((x, e) => x + (ANIM[e.t] || 0), 0)) * this.tempo; }

  /* ---------- Wer ist da? ---------- */

  sitzende() { return this.plaetze.filter(Boolean); }
  menschen() { return this.sitzende().filter((s) => !s.bot); }
  finde(id) { return this.plaetze.find((s) => s && s.id === id) || this.zuschauer.find((s) => s.id === id) || null; }
  platzVon(id) { return this.plaetze.findIndex((s) => s && s.id === id); }
  /** Steckt dieser Spieler in einer laufenden Runde? Nach der Abrechnung nicht mehr. */
  spielt(s) { return ['versicherung', 'zuege'].includes(this.phase) && this.dabei.includes(s.id); }
  liegt(s) { return s.einsatz + (s.haende || []).reduce((x, h) => x + h.einsatz, 0) + s.versicherung; }
  gewinn(s) { return s.chips + this.liegt(s) - s.bekommen; }

  /** schluessel: Konto oder Gastname. Darunter bleibt der Stand liegen, wenn jemand geht. */
  kommen({ id, name, schluessel, bot = false, art = null, nurSchauen = false }) {
    soll(!this.finde(id), 'Du bist schon am Tisch.');
    const alt = this.staende[schluessel];
    const s = {
      id, name, schluessel, bot, art, chips: R.START, bekommen: R.START, runden: 0, blackjacks: 0, beste: null,
      ...alt, einsatz: 0, fertig: false, letzter: alt ? alt.letzter : 0, haende: [], versicherung: 0, vEntschieden: false, handNr: null, bis: null,
      pause: null, fort: false, ohne: 0, geht: false, seit: 0, warten: !nurSchauen, ergebnis: null,
    };
    delete this.staende[schluessel];
    this.zuschauer.push(s);
    this.fuellen();
    return s;
  }

  /** Setzt Wartende auf freie Plätze. Ist keiner frei, macht ein Bot Platz, aber nie mitten in seiner Runde. */
  fuellen() {
    for (const s of this.zuschauer.slice()) {
      if (!s.warten) continue;
      let i = this.plaetze.indexOf(null);
      if (i < 0 && !s.bot) {
        i = this.plaetze.findLastIndex((x) => x.bot && !this.spielt(x));
        if (i >= 0 && this.phase === 'abrechnung') i = -1; // erst nach dem Zeigen des Ergebnisses
        if (i >= 0) this.weg(this.plaetze[i], 'platz');
      }
      if (i < 0) continue;
      this.zuschauer.splice(this.zuschauer.indexOf(s), 1);
      this.plaetze[i] = Object.assign(s, { warten: false, seit: ++this.folge, ohne: 0, geht: false, haende: [], ergebnis: null });
      this.events.push({ t: 'kommt', id: s.id, name: s.name, bot: s.bot });
    }
    this.gastgeberPruefen();
  }

  /** Gastgeber ist ein sitzender Mensch. Geht er, folgt der, der am längsten sitzt; wer verbunden ist, geht vor. */
  gastgeberPruefen() {
    const g = this.gastgeber && this.plaetze.find((s) => s && s.id === this.gastgeber), da = this.menschen().filter((s) => !s.fort);
    if (g && !(g.fort && da.length)) return;
    const n = (da.length ? da : this.menschen()).sort((a, b) => a.seit - b.seit)[0], alt = this.gastgeber;
    this.gastgeber = n ? n.id : null;
    if (n && alt && n.id !== alt) this.events.push({ t: 'gastgeber', id: n.id, name: n.name });
  }

  kartenWeg(s) { this.ablage.push(...(s.haende || []).flatMap((h) => h.karten)); s.haende = []; }
  einsatzZurueck(s) { s.chips += s.einsatz; s.einsatz = 0; s.fertig = false; }

  /** Nimmt jemanden vom Platz. Nur aufrufen, wenn er in keiner Runde steckt. */
  weg(s, grund) {
    this.einsatzZurueck(s); this.kartenWeg(s);
    const i = this.plaetze.indexOf(s);
    if (i >= 0) this.plaetze[i] = null; else this.zuschauer = this.zuschauer.filter((x) => x !== s);
    if (!s.bot) this.staende[s.schluessel] = { chips: s.chips, bekommen: s.bekommen, runden: s.runden, blackjacks: s.blackjacks, beste: s.beste, letzter: s.letzter };
    this.events.push({ t: 'geht', id: s.id, name: s.name, bot: s.bot, grund, sass: i >= 0, uebersicht: { runden: s.runden, gewinn: this.gewinn({ ...s, haende: [], versicherung: 0 }), blackjacks: s.blackjacks, beste: s.beste, chips: s.chips } });
  }

  /** Nach jeder Änderung an den Plätzen: Wartende setzen, Gastgeber prüfen, vielleicht geht es jetzt los. */
  plaetzeGeaendert() { this.fuellen(); this.uhrPruefen(); if (this.phase === 'setzen') this.losPruefen(); }

  aufhoeren(id, grund = 'selbst') {
    const s = this.finde(id); soll(s, 'Du bist nicht am Tisch.');
    if (this.spielt(s)) { s.geht = true; return false; }
    this.weg(s, grund); this.plaetzeGeaendert();
    return true;
  }
  bleiben(id) { const s = this.finde(id); if (s) s.geht = s.schaut = false; }

  pause(id, an) {
    const s = this.finde(id); soll(s && this.platzVon(id) >= 0, 'Du sitzt gerade nicht am Tisch.');
    s.pause = an ? 'selbst' : null;
    if (!an) s.ohne = 0;
    if (an && this.phase === 'setzen') { this.einsatzZurueck(s); this.uhrPruefen(); }
    this.gastgeberPruefen();
    if (this.phase === 'setzen') this.losPruefen();
  }

  /** Verbindung weg: Hände halten, danach Pause. Wer schon fertig gesetzt hat, bleibt mit seinem Einsatz dabei. */
  getrennt(id) {
    const s = this.finde(id); if (!s) return;
    if (this.platzVon(id) < 0) { this.weg(s, 'weg'); return; }
    s.fort = true; if (!s.pause) s.pause = 'weg';
    if (this.phase === 'setzen') { if (!s.fertig) this.einsatzZurueck(s); this.uhrPruefen(); }
    this.gastgeberPruefen();
    if (this.phase === 'versicherung' && this.dabei.includes(id)) { s.vEntschieden = true; this.versicherungPruefen(); }
    if (this.phase === 'zuege' && s.handNr != null) this.allesHalten(s);
    if (this.phase === 'setzen') this.losPruefen();
  }
  zurueck(id) { const s = this.finde(id); if (s) s.fort = false; if (s && s.pause === 'weg') { s.pause = null; s.ohne = 0; } this.gastgeberPruefen(); }

  zuschauen(id) {
    const s = this.finde(id), i = this.platzVon(id); soll(s && i >= 0, 'Du schaust schon zu.');
    if (this.spielt(s)) { s.schaut = true; return; }
    this.einsatzZurueck(s); this.kartenWeg(s);
    this.plaetze[i] = null;
    this.zuschauer.push(Object.assign(s, { warten: false, ergebnis: null, pause: null, schaut: false }));
    this.events.push({ t: 'schaut', id, name: s.name });
    this.plaetzeGeaendert();
  }
  hinsetzen(id) { const s = this.zuschauer.find((x) => x.id === id); soll(s, 'Du sitzt schon.'); s.warten = true; this.plaetzeGeaendert(); }

  nachholen(id) {
    const s = this.finde(id);
    soll(s && !this.spielt(s), 'Neue Chips gibt es zwischen den Runden.');
    soll(s.chips + s.einsatz < R.MIN, 'Neue Chips gibt es erst, wenn du weniger als 10 hast.');
    s.chips += R.START; s.bekommen += R.START;
    this.events.push({ t: 'nachgeholt', id });
  }

  einstellen(rules) { this.rulesNeu = R.pruefen(rules); if (JSON.stringify(this.rulesNeu) === JSON.stringify(this.rules)) this.rulesNeu = null; }

  /* ---------- Setzen ---------- */

  /** Legt genau so viele Chips hin. fertig: Der Einsatz steht. */
  setzen(id, betrag, fertig) {
    soll(this.phase === 'setzen', 'Gerade läuft eine Runde. Du kannst danach setzen.');
    const s = this.finde(id); soll(s && this.platzVon(id) >= 0, 'Du sitzt gerade nicht am Tisch.');
    const alles = s.chips + s.einsatz;
    soll(betrag === 0 || R.einsatzGueltig(betrag, alles), alles < R.MIN ? 'Du hast zu wenig Chips. Hol dir neue.' : `Setzen kannst du 10 bis ${R.maxEinsatz(alles).toLocaleString('de-DE')} Chips.`);
    soll(!fertig || betrag, 'Leg erst einen Einsatz hin.');
    if (s.pause) s.pause = null; // wer setzt, macht wieder mit
    s.chips = alles - betrag; s.einsatz = betrag; s.fertig = !!fertig; s.ohne = 0;
    this.events.push({ t: 'einsatz', id, betrag, fertig: !!fertig });
    if (fertig && !this.bis) this.bis = this.frist(ZEIT.setzen);
    this.uhrPruefen();
    this.losPruefen();
  }
  /** Hat niemand mehr fertig gesetzt, steht die Uhr wieder. Einsätze der Bots zählen dafür nicht. */
  uhrPruefen() { if (this.phase === 'setzen' && !this.menschen().some((s) => s.fertig)) { this.bis = null; for (const s of this.sitzende()) if (s.bot) this.einsatzZurueck(s); } }
  losPruefen() {
    const m = this.menschen();
    if (!m.some((s) => s.fertig)) return;
    if (this.sitzende().every((s) => s.fertig || s.pause || s.chips + s.einsatz < R.MIN)) this.los();
  }

  /* ---------- Runde ---------- */

  ziehe() {
    if (!this.stapel.length) { this.stapel = mischen(this.ablage); this.ablage = []; this.events.push({ t: 'mischen' }); }
    return this.stapel.pop();
  }
  gib(s, h) { const k = this.ziehe(); s.haende[h].karten.push(k); this.events.push({ t: 'karte', id: s.id, h, k }); }

  los() {
    // Wer Chips hingelegt, aber nicht auf „Fertig“ getippt hat, ist auch dabei
    const mit = this.sitzende().filter((s) => s.einsatz >= R.MIN);
    this.dabei = mit.map((s) => s.id);
    if (this.rulesNeu) { this.rules = this.rulesNeu; this.rulesNeu = null; }
    this.runde++; this.bis = null; this.bank = [];
    if (this.stapel.length <= R.MISCHEN_AB) { this.stapel = mischen([...this.stapel, ...this.ablage]); this.ablage = []; this.events.push({ t: 'mischen' }); }
    for (const s of this.sitzende()) {
      Object.assign(s, { haende: [], versicherung: 0, vEntschieden: false, handNr: null, bis: null, ergebnis: null });
      if (this.dabei.includes(s.id)) { s.haende = [{ karten: [], einsatz: s.einsatz }]; s.letzter = s.grund = s.einsatz; s.einsatz = 0; s.ohne = 0; } else if (!s.bot) s.ohne++;
      s.fertig = false;
    }
    this.events.push({ t: 'los', runde: this.runde });
    for (const s of mit) this.gib(s, 0);
    this.bank.push(this.ziehe()); this.events.push({ t: 'bank', k: this.bank[0] });
    for (const s of mit) this.gib(s, 0);
    for (const s of mit) if (R.istBlackjack(s.haende[0].karten)) { s.haende[0].blackjack = s.haende[0].fertig = true; this.events.push({ t: 'blackjack', id: s.id }); }
    const darf = mit.filter((s) => s.chips >= s.haende[0].einsatz / 2 && !s.fort);
    if (this.rules.versicherung && R.kartenwert(this.bank[0]) === 11 && darf.length) {
      this.phase = 'versicherung';
      for (const s of mit) s.vEntschieden = !darf.includes(s);
      this.bis = this.frist(ZEIT.versicherung);
    } else this.zuegeBeginnen();
  }

  versichern(id, ja) {
    const s = this.finde(id);
    soll(this.phase === 'versicherung' && s && this.dabei.includes(id) && !s.vEntschieden, 'Versichern geht gerade nicht.');
    if (ja) {
      const v = s.haende[0].einsatz / 2; soll(s.chips >= v, 'Dafür reichen deine Chips nicht.');
      s.chips -= v; s.versicherung = v; this.events.push({ t: 'versichert', id, betrag: v });
    }
    s.vEntschieden = true;
    this.versicherungPruefen();
  }
  versicherungPruefen() { if (this.dabei.every((id) => this.finde(id).vEntschieden)) this.zuegeBeginnen(); }

  zuegeBeginnen() { this.phase = 'zuege'; this.bis = null; this.weiter(); }

  /** Wer ist jetzt dran? Reihum immer nur einer, sonst alle zugleich. */
  weiter() {
    const mit = this.dabei.map((id) => this.finde(id));
    for (const s of mit) { if (s.handNr != null && s.haende[s.handNr].fertig) s.handNr = null; }
    if (this.rules.gleichzeitig || !mit.some((s) => s.handNr != null)) {
      for (const s of mit) {
        if (s.handNr != null) continue;
        const h = s.haende.findIndex((x) => !x.fertig);
        if (h < 0) { s.bis = null; continue; }
        if (s.fort) { for (const x of s.haende) x.fertig = true; s.bis = null; continue; } // keine Verbindung: halten
        s.handNr = h; s.bis = this.frist(ZEIT.zug);
        if (!this.rules.gleichzeitig) break;
      }
    }
    if (mit.every((s) => s.handNr == null)) this.bankSpielt();
  }
  allesHalten(s) { for (const h of s.haende) h.fertig = true; s.handNr = s.bis = null; this.weiter(); }

  zug(id, art) {
    const s = this.finde(id);
    soll(this.phase === 'zuege' && s && this.dabei.includes(id), 'Gerade gibt es nichts zu ziehen.');
    soll(s.handNr != null, 'Du bist gerade nicht dran.');
    const n = s.handNr, h = s.haende[n];
    soll(R.zuege(h, s.haende, s.chips, this.rules).includes(art), { verdoppeln: 'Verdoppeln geht hier nicht.', teilen: 'Teilen geht hier nicht.', aufgeben: 'Aufgeben geht nur als allererster Zug.' }[art] || 'Das geht gerade nicht.');
    if (art === 'halten') { h.fertig = true; this.events.push({ t: 'halten', id, h: n }); } else if (art === 'aufgeben') { h.fertig = h.aufgegeben = true; this.events.push({ t: 'aufgegeben', id }); } else if (art === 'ziehen') { this.gib(s, n); this.nachKarte(s, n); } else if (art === 'verdoppeln') {
      s.chips -= h.einsatz; h.einsatz *= 2; h.verdoppelt = true;
      this.events.push({ t: 'verdoppelt', id, h: n, betrag: h.einsatz });
      this.gib(s, n); h.fertig = true; this.nachKarte(s, n);
    } else { // teilen
      s.chips -= h.einsatz;
      const ass = R.kartenwert(h.karten[0]) === 11, zweite = { karten: [h.karten.pop()], einsatz: h.einsatz, geteilt: true, ass };
      Object.assign(h, { geteilt: true, ass });
      s.haende.splice(n + 1, 0, zweite);
      this.events.push({ t: 'geteilt', id, h: n });
      for (const x of [n, n + 1]) { this.gib(s, x); if (ass) s.haende[x].fertig = true; this.nachKarte(s, x); }
    }
    s.bis = this.frist(ZEIT.zug);
    this.weiter();
  }
  nachKarte(s, n) {
    const h = s.haende[n], w = R.wert(h.karten).summe;
    if (w >= 21) h.fertig = true;
    if (w > 21) { h.ueberkauft = true; this.events.push({ t: 'ueberkauft', id: s.id, h: n }); }
  }

  /** Die Bank spielt, und im selben Schritt wird abgerechnet. So gibt es nie einen halben Stand. */
  bankSpielt() {
    const mit = this.dabei.map((id) => this.finde(id)), { zweite, weiter } = R.bankBraucht(mit, this.bank);
    const nimm = () => { const k = this.ziehe(); this.bank.push(k); this.events.push({ t: 'bank', k }); };
    if (zweite) nimm();
    if (weiter) while (R.bankZieht(this.bank, this.rules)) nimm();
    const liste = [];
    for (const s of mit) {
      const e = R.abrechnen(s, this.bank, this.rules);
      s.chips += e.zurueck;
      s.ergebnis = { ...e, zurueck: undefined, einsaetze: s.haende.map((h) => h.einsatz), versichert: s.versicherung };
      s.haende.forEach((h, i) => { h.netto = e.haende[i].netto; h.art = e.haende[i].art; h.gesetzt = h.einsatz; h.einsatz = 0; });
      s.versicherung = 0; s.runden++;
      if (s.haende[0].blackjack) s.blackjacks++;
      if (s.beste == null || e.netto > s.beste) s.beste = e.netto;
      liste.push({ id: s.id, netto: e.netto, gewinn: this.gewinn(s), haende: e.haende.map(({ art, netto }) => ({ art, netto })), blackjack: !!s.haende[0].blackjack, versicherung: e.versicherung && { netto: e.versicherung.netto } });
    }
    this.phase = 'abrechnung';
    this.events.push({ t: 'abrechnung', liste });
    this.bis = this.frist(ZEIT.zeigen + Math.max(0, liste.length - 3) * 250);
  }

  neueRunde() {
    this.ablage.push(...this.bank); for (const s of this.sitzende()) this.kartenWeg(s);
    this.bank = []; this.dabei = []; this.phase = 'setzen'; this.bis = null;
    for (const s of this.sitzende()) {
      Object.assign(s, { ergebnis: null, handNr: null, bis: null });
      if (s.geht) this.weg(s, s.bot ? 'platz' : 'selbst');
      else if (s.schaut) this.zuschauen(s.id);
      else if (!s.bot && s.ohne >= PAUSE_RUNDEN) this.weg(s, 'pause');
      else if (s.bot && s.chips < R.MIN) this.nachholen(s.id);
    }
    this.fuellen();
    this.events.push({ t: 'setzen' });
  }

  /* ---------- Uhr ---------- */

  /** Nächster Zeitpunkt, an dem von selbst etwas passiert, oder null. */
  naechsteUhr() { const l = [this.bis, ...(this.phase === 'zuege' ? this.sitzende().filter((s) => s.handNr != null).map((s) => s.bis) : [])].filter(Boolean); return l.length ? Math.min(...l) : null; }
  tick() {
    const jetzt = this.uhr();
    if (this.phase === 'zuege') {
      for (const id of this.dabei.slice()) {
        const s = this.finde(id);
        if (this.phase !== 'zuege' || !s || s.handNr == null || s.bis > jetzt) continue;
        const n = s.handNr; s.haende[n].fertig = true; this.events.push({ t: 'halten', id, h: n, zeit: true }); this.weiter();
      }
      return;
    }
    if (!this.bis || this.bis > jetzt) return;
    if (this.phase === 'setzen') { this.bis = null; if (this.menschen().some((s) => s.fertig)) this.los(); } else if (this.phase === 'versicherung') { for (const id of this.dabei) this.finde(id).vEntschieden = true; this.versicherungPruefen(); } else if (this.phase === 'abrechnung') this.neueRunde();
  }

  /* ---------- Sichten ---------- */

  /** Bei Blackjack liegt alles offen, nur der Stapel ist geheim. Er kommt hier nirgends vor. */
  view(id) {
    const jetzt = this.uhr(), rest = (b) => (b ? Math.max(0, b - jetzt) : null), ich = this.finde(id);
    return {
      phase: this.phase, runde: this.runde, rules: this.rules, rulesNeu: this.rulesNeu, bank: this.bank, rest: rest(this.bis), gastgeber: this.gastgeber,
      plaetze: this.plaetze.map((s) => s && {
        id: s.id, name: s.name, bot: s.bot, chips: s.chips, gewinn: this.gewinn(s), einsatz: s.einsatz, fertig: s.fertig, letzter: s.letzter, pause: s.pause, fort: s.fort, geht: !!s.geht, schaut: !!s.schaut,
        dabei: this.dabei.includes(s.id), haende: s.haende, versicherung: s.versicherung, vEntschieden: s.vEntschieden, handNr: s.handNr, rest: rest(s.bis), ergebnis: s.ergebnis, ohne: s.ohne, runden: s.runden, seit: s.seit,
      }),
      zuschauer: this.zuschauer.map((s) => ({ id: s.id, name: s.name, warten: s.warten, chips: s.chips, gewinn: this.gewinn(s) })),
      ich: id, zuege: ich && this.phase === 'zuege' && ich.handNr != null ? R.zuege(ich.haende[ich.handNr], ich.haende, ich.chips, this.rules) : [],
    };
  }
}

module.exports = { Tisch, ZEIT, ANIM, PAUSE_RUNDEN, neuerStapel };
