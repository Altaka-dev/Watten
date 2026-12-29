'use strict';
/*
 * Ablauf eines Musikquiz ohne Netz und Uhren: Lieder ziehen, Antworten annehmen, Punkte geben.
 * Phasen: laden -> raten -> aufloesung -> laden ... -> gameOver
 */
const crypto = require('crypto');
const Q = require('../public/musikquiz-regeln');
const { titelStimmt, interpretStimmt } = require('./tippen');

const mischen = (l) => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const text = (l) => ({ titel: l.titel, interpret: l.interpret });

class Quiz {
  /** gespielt: Nummern der Lieder, die an diesem Tisch schon dran waren. Sie kommen erst wieder, wenn sonst nichts übrig ist. */
  constructor({ lieder, regeln, gespielt = new Set() }) {
    this.regeln = regeln; this.alle = lieder;
    this.auswahl = lieder.filter((l) => Q.passt(l, regeln));
    const neu = this.auswahl.filter((l) => !gespielt.has(l.id)), alt = this.auswahl.filter((l) => gespielt.has(l.id));
    this.stapel = [...mischen(neu), ...mischen(alt)];
    this.anzahl = Math.min(regeln.anzahl, this.stapel.length);
    this.nr = 0; this.phase = 'laden'; this.lied = null; this.media = null; this.optionen = null;
    this.antworten = new Map(); // Spieler -> { wert, rest }
    this.felder = regeln.modus === 'tippen' ? Q.felder(regeln) : null;
    this.schnell = !!this.felder && regeln.wertung === 'schnellster';
    this.gefunden = new Map(); this.erster = {}; // Selbst tippen: Spieler -> Set mit titel und interpret, und wer am schnellsten war
    this.punkte = new Map(); this.richtig = new Map(); this.ergebnis = null;
  }
  ziehen() { return this.stapel.shift() || null; }

  /** Vier Antworten: möglichst ähnliche Lieder aus derselben Auswahl, jeder Interpret nur einmal. */
  antwortenFuer(lied) {
    const naehe = (l) => Math.abs(l.jahr - lied.jahr) - 8 * l.genres.filter((g) => lied.genres.includes(g)).length + crypto.randomInt(12);
    const sort = (liste) => liste.map((l) => [naehe(l), l]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const falsch = [], wer = new Set([lied.interpret]), was = new Set([lied.titel.toLowerCase()]);
    for (const l of [...sort(this.auswahl), ...sort(this.alle)]) {
      if (falsch.length === 3) break;
      if (wer.has(l.interpret) || was.has(l.titel.toLowerCase())) continue;
      falsch.push(l); wer.add(l.interpret); was.add(l.titel.toLowerCase());
    }
    return mischen([lied, ...falsch]);
  }

  naechstes(lied, media) {
    this.nr++; this.lied = lied; this.media = media; this.phase = 'laden'; this.ergebnis = null; this.antworten.clear(); this.gefunden.clear(); this.erster = {};
    this.optionen = this.regeln.modus === 'wahl' ? this.antwortenFuer(lied) : null;
  }
  /** Der Ausschnitt lässt sich nirgends abspielen: dasselbe noch einmal mit einem andern Lied. */
  verwerfen() { this.nr--; this.phase = 'laden'; this.media = null; this.lied = null; }
  los() { this.phase = 'raten'; }

  /** Nimmt eine Antwort an, jeder hat nur eine. Liefert true, wenn sie zählt. */
  antwort(id, wert, rest) {
    if (this.phase !== 'raten' || this.felder || this.antworten.has(id) || !Number.isInteger(wert)) return false;
    if (this.optionen ? wert < 0 || wert >= this.optionen.length : wert < Q.JAHR_VON || wert > Q.JAHR_BIS) return false;
    this.antworten.set(id, { wert, rest });
    return true;
  }

  /** Selbst tippen: Was in der Eingabe stimmt neu? Beim Schnellsten zählt nur, was noch keiner hat. */
  versuch(id, eingabe) {
    if (this.phase !== 'raten' || !this.felder) return null;
    const text = String(eingabe ?? '').slice(0, 80), habe = this.gefunden.get(id) || new Set(), neu = [];
    for (const f of this.felder) {
      if (habe.has(f) || (this.schnell && this.erster[f])) continue;
      if (!(f === 'titel' ? titelStimmt(text, this.lied.titel) : interpretStimmt(text, this.lied.interpret))) continue;
      habe.add(f); neu.push(f); this.erster[f] ??= id;
    }
    this.gefunden.set(id, habe);
    return neu;
  }
  /** Hat dieser Spieler nichts mehr zu tun? */
  fertig(id) { return !this.felder ? this.antworten.has(id) : this.schnell ? this.felder.every((f) => this.erster[f]) : this.felder.every((f) => this.gefunden.get(id)?.has(f)); }

  aufloesen(ids) {
    this.phase = 'aufloesung';
    this.ergebnis = {};
    for (const id of ids) {
      if (this.felder) {
        const h = this.gefunden.get(id) || new Set();
        this.ergebnis[id] = { wert: null, ok: h.size === this.felder.length, plus: h.size, titel: h.has('titel'), interpret: h.has('interpret') };
        this.punkte.set(id, (this.punkte.get(id) || 0) + h.size); this.richtig.set(id, (this.richtig.get(id) || 0) + (h.size === this.felder.length ? 1 : 0));
        continue;
      }
      const a = this.antworten.get(id);
      const ok = !!a && (this.optionen ? this.optionen[a.wert] === this.lied : a.wert === this.lied.jahr);
      const plus = !a ? 0 : this.optionen ? Q.punkteWahl(ok, a.rest) : Q.punkteJahr(a.wert - this.lied.jahr);
      this.ergebnis[id] = { wert: a ? a.wert : null, ok, plus };
      this.punkte.set(id, (this.punkte.get(id) || 0) + plus);
      if (ok) this.richtig.set(id, (this.richtig.get(id) || 0) + 1);
    }
  }
  get letztes() { return this.nr >= this.anzahl; }

  /** Was ein Spieler sehen darf. Die Lösung geht erst mit der Auflösung raus. */
  view(id) {
    const offen = this.phase === 'aufloesung', m = this.media, habe = this.gefunden.get(id);
    const zeig = {}; // Selbst tippen: Was man selbst oder der Schnellste schon hat, darf dastehen
    if (this.felder && this.phase === 'raten') for (const f of this.felder) if (habe?.has(f) || (this.schnell && this.erster[f])) zeig[f] = this.lied[f];
    return {
      phase: this.phase, nr: this.nr, anzahl: this.anzahl, modus: this.regeln.modus, zeit: this.regeln.zeit,
      ton: m && this.phase !== 'gameOver' ? m.ton : null,
      optionen: this.optionen && (this.phase === 'raten' || offen) ? this.optionen.map(text) : null,
      meine: this.antworten.get(id)?.wert ?? null,
      felder: this.felder, schnell: this.schnell, gefunden: habe ? [...habe] : [], zeig, erster: this.schnell ? this.erster : null,
      fertig: this.felder ? (this.schnell ? [] : [...this.gefunden.keys()].filter((k) => this.fertig(k))) : [...this.antworten.keys()],
      stand: Object.fromEntries(this.punkte), richtig: Object.fromEntries(this.richtig),
      loesung: offen ? { ...text(this.lied), jahr: this.lied.jahr, cover: m.cover, link: m.link, n: this.optionen ? this.optionen.indexOf(this.lied) : null } : null,
      ergebnis: offen ? this.ergebnis : null, letztes: this.letztes,
    };
  }
}
module.exports = { Quiz };
