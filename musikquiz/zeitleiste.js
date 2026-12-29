'use strict';
/*
 * Zeitleiste im Team: Reihum bekommt ein Team ein Lied und legt es in seine Zeitleiste. Titel und Interpret bringen eine Münze,
 * mit einer Münze kann ein anderes Team die Karte klauen, wenn es die richtige Stelle weiß.
 * Phasen: laden -> legen -> (klauen) -> aufloesung -> laden ... -> gameOver. Uhren und Netz stehen in raum.js.
 */
const crypto = require('crypto');
const Q = require('../public/musikquiz-regeln');
const { titelStimmt, interpretStimmt } = require('./tippen');

const mischen = (l) => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const karte = (l, cover = null) => ({ titel: l.titel, interpret: l.interpret, jahr: l.jahr, cover });
const kurz = (s) => String(s ?? '').replace(/[\p{C}]/gu, '').slice(0, 80);

class Zeitleiste {
  /** teams: Nummern der Teams, die mitspielen */
  constructor({ lieder, regeln, gespielt = new Set(), teams }) {
    this.regeln = regeln;
    const auswahl = lieder.filter((l) => Q.passt(l, regeln));
    this.stapel = [...mischen(auswahl.filter((l) => !gespielt.has(l.id))), ...mischen(auswahl.filter((l) => gespielt.has(l.id)))];
    this.teams = mischen(teams).map((nr) => { const l = this.stapel.shift(); gespielt.add(l.id); return { nr, karten: [karte(l)], muenzen: Q.MUENZEN, geklaut: 0 }; });
    this.nr = 0; this.dran = -1; this.phase = 'laden'; this.lied = null; this.media = null; this.sieger = null;
    this.leeren();
  }
  leeren() { this.lage = null; this.tipp = { titel: '', interpret: '' }; this.fest = false; this.einsatz = []; this.gepasst = new Set(); this.ergebnis = null; this.abspiel = 0; this.laeuft = false; }
  ziehen() { return this.stapel.shift() || null; }
  get aktiv() { return this.teams[this.dran] || null; }
  team(nr) { return this.teams.find((t) => t.nr === nr); }
  get letztes() { return this.sieger != null; }

  /** da(nr): Ist von diesem Team gerade jemand verbunden? Teams ohne Leute werden übersprungen. */
  naechstes(lied, media, da = () => true) {
    if (!this.nochmal) for (let i = 0; i < this.teams.length; i++) { this.dran = (this.dran + 1) % this.teams.length; if (da(this.aktiv.nr)) break; }
    this.nochmal = false;
    this.nr++; this.lied = lied; this.media = media; this.phase = 'laden'; this.leeren();
  }
  /** Der Ausschnitt lässt sich nirgends abspielen: dasselbe Team bekommt ein anderes Lied. */
  verwerfen() { this.nr--; this.nochmal = true; this.phase = 'laden'; this.media = null; this.lied = null; }
  los() { this.phase = 'legen'; this.spielen(true); }
  spielen(an) { this.laeuft = an; if (an) this.abspiel++; }

  legen(nr, lage) {
    if (this.phase !== 'legen' || this.fest || nr !== this.aktiv.nr || !Number.isInteger(lage) || lage < 0 || lage > this.aktiv.karten.length) return false;
    this.lage = lage; return true;
  }
  schreiben(nr, t) {
    if (this.phase !== 'legen' || this.fest || nr !== this.aktiv.nr || !t) return false;
    this.tipp = { titel: kurz(t.titel), interpret: kurz(t.interpret) }; return true;
  }
  /** Das Team legt sich fest, oder die Zeit ist um. Liefert true, wenn jetzt noch jemand klauen kann. */
  festlegen(da = () => true) {
    this.fest = true; this.spielen(false);
    if (!this.teams.some((t) => this.kannKlauen(t.nr) && da(t.nr))) return false;
    this.phase = 'klauen'; return true;
  }
  kannKlauen(nr) { const t = this.team(nr); return !!t && t !== this.aktiv && t.muenzen > 0 && !this.gepasst.has(nr) && !this.einsatz.some((e) => e.nr === nr); }
  setzen(nr, lage) {
    if (this.phase !== 'klauen' || !this.kannKlauen(nr) || !Number.isInteger(lage) || lage < 0 || lage > this.aktiv.karten.length) return false;
    if (lage === this.lage || this.einsatz.some((e) => e.lage === lage)) return false;
    this.team(nr).muenzen--; this.einsatz.push({ nr, lage }); return true;
  }
  passen(nr) { if (this.phase !== 'klauen' || !this.kannKlauen(nr)) return false; this.gepasst.add(nr); return true; }

  passt(lage) {
    const k = this.aktiv.karten, j = this.lied.jahr;
    return lage != null && (lage === 0 || k[lage - 1].jahr <= j) && (lage === k.length || j <= k[lage].jahr);
  }
  einordnen(t) { const k = karte(this.lied, this.media.cover); let i = t.karten.length; while (i > 0 && t.karten[i - 1].jahr > k.jahr) i--; t.karten.splice(i, 0, k); }

  aufloesen() {
    const t = this.aktiv, ok = this.passt(this.lage), dieb = ok ? null : this.einsatz.find((e) => this.passt(e.lage));
    const titel = titelStimmt(this.tipp.titel, this.lied.titel), interpret = interpretStimmt(this.tipp.interpret, this.lied.interpret);
    const vorher = t.karten.map((k) => k), muenze = titel && interpret && t.muenzen < Q.MUENZEN_MAX;
    if (muenze) t.muenzen++;
    const wer = ok ? t : dieb ? this.team(dieb.nr) : null;
    if (wer) this.einordnen(wer);
    if (dieb) wer.geklaut++;
    this.ergebnis = { ok, dieb: dieb ? dieb.nr : null, titel, interpret, muenze, voll: titel && interpret && !muenze, tipp: this.tipp, vorher };
    this.phase = 'aufloesung'; this.laeuft = true;
    if (wer && wer.karten.length >= this.regeln.ziel) this.sieger = wer.nr;
  }
  /** Keine Lieder mehr: Wer die meisten Karten hat, gewinnt, danach zählen die Münzen. */
  schluss() { this.sieger ??= [...this.teams].sort((a, b) => b.karten.length - a.karten.length || b.muenzen - a.muenzen)[0].nr; this.phase = 'gameOver'; }

  view(id, nr) {
    const offen = this.phase === 'aufloesung', m = this.media, mein = this.aktiv && this.aktiv.nr === nr;
    return {
      modus: 'zeitleiste', phase: this.phase, nr: this.nr, zeit: this.phase === 'klauen' ? Q.KLAUEN : this.regeln.bedenken, ziel: this.regeln.ziel,
      ton: m && this.phase !== 'gameOver' ? m.ton : null, abspiel: this.abspiel, laeuft: this.laeuft,
      teams: this.teams.map(({ nr: n, karten, muenzen, geklaut }) => ({ nr: n, karten, muenzen, geklaut })), dran: this.aktiv ? this.aktiv.nr : null,
      lage: this.lage, tipp: mein ? this.tipp : null, einsatz: this.einsatz, gepasst: [...this.gepasst], kannKlauen: this.phase === 'klauen' && this.kannKlauen(nr),
      loesung: offen ? { ...karte(this.lied, m.cover), link: m.link } : null, ergebnis: offen ? this.ergebnis : null, sieger: this.sieger, letztes: this.letztes,
    };
  }
}
module.exports = { Zeitleiste };
